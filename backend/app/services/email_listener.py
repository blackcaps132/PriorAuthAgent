import email
import email.message
from email.header import decode_header
import imaplib
import logging
import os
import re
import threading
import time
import uuid
from typing import Optional

from dotenv import load_dotenv

logger = logging.getLogger(__name__)

ENV_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    ".env"
)

_stop_event = threading.Event()
_listener_thread: Optional[threading.Thread] = None


def _decode_str(header_value: str) -> str:
    """Decodes MIME encoded header strings safely."""
    if not header_value:
        return ""
    try:
        decoded_fragments = decode_header(header_value)
        pieces = []
        for fragment, encoding in decoded_fragments:
            if isinstance(fragment, bytes):
                pieces.append(fragment.decode(encoding or "utf-8", errors="replace"))
            else:
                pieces.append(str(fragment))
        return "".join(pieces)
    except Exception:
        return str(header_value)


def _extract_plain_text(msg: email.message.Message) -> str:
    """Extracts plain text content from a multipart or singlepart email message."""
    body_parts = []
    if msg.is_multipart():
        for part in msg.walk():
            content_type = part.get_content_type()
            content_disposition = str(part.get("Content-Disposition") or "")
            if "attachment" in content_disposition:
                continue
            if content_type == "text/plain":
                payload = part.get_payload(decode=True)
                if payload:
                    charset = part.get_content_charset() or "utf-8"
                    body_parts.append(payload.decode(charset, errors="replace"))
            elif content_type == "text/html" and not body_parts:
                payload = part.get_payload(decode=True)
                if payload:
                    charset = part.get_content_charset() or "utf-8"
                    html_text = payload.decode(charset, errors="replace")
                    # Simple html-to-text stripping
                    clean_text = re.sub(r"<[^>]+>", " ", html_text)
                    body_parts.append(clean_text)
    else:
        payload = msg.get_payload(decode=True)
        if payload:
            charset = msg.get_content_charset() or "utf-8"
            body_parts.append(payload.decode(charset, errors="replace"))

    full_body = "\n".join(body_parts).strip()
    return full_body


def check_inbox_for_payer_replies(target_case_id: Optional[str] = None) -> int:
    """
    Connects to the IMAP mailbox, inspects unread emails (and read replies matching
    ``target_case_id`` during an explicit Check Inbox request) for Case IDs,
    parses insurer replies, updates case decisions, and advances workflows.
    Returns the number of processed replies.
    """
    if os.path.exists(ENV_PATH):
        load_dotenv(ENV_PATH, override=True)

    imap_host = os.getenv("IMAP_HOST", "imap.gmail.com")
    imap_port = int(os.getenv("IMAP_PORT", "993"))
    username = os.getenv("SMTP_USERNAME", "")
    password = os.getenv("SMTP_PASSWORD", "")

    if not username or not password or "localhost" in imap_host:
        return 0

    processed_count = 0
    mail = None

    try:
        mail = imaplib.IMAP4_SSL(imap_host, imap_port, timeout=10)
        mail.login(username, password)
        mail.select("INBOX")

        # Search for unread emails; during explicit per-case inbox check, also inspect
        # read messages matching that Case ID in case Gmail marked a self-reply as \Seen.
        msg_num_set = []
        seen_ids = set()

        status, search_data = mail.search(None, "UNSEEN")
        if status == "OK" and search_data and search_data[0]:
            for num in search_data[0].split():
                if num not in seen_ids:
                    seen_ids.add(num)
                    msg_num_set.append(num)

        if target_case_id:
            status2, subj_data = mail.search(None, f'(SUBJECT "{target_case_id}")')
            if status2 == "OK" and subj_data and subj_data[0]:
                for num in subj_data[0].split()[-10:]:
                    if num not in seen_ids:
                        seen_ids.add(num)
                        msg_num_set.append(num)

        if not msg_num_set:
            return 0

        for num in msg_num_set:
            try:
                fetch_status, data = mail.fetch(num, "(RFC822)")
                if fetch_status != "OK" or not data or not data[0]:
                    continue

                raw_email_bytes = data[0][1]
                msg = email.message_from_bytes(raw_email_bytes)

                subject = _decode_str(msg.get("Subject", ""))
                sender = _decode_str(msg.get("From", ""))
                message_id = msg.get("Message-ID") or f"imap-{uuid.uuid4().hex[:12]}"

                # Filter out emails created and dispatched by this system
                clean_msg_id = message_id.strip()
                if "@priorauth-system.com" in clean_msg_id.lower() or "@priorauth-poc.test" in clean_msg_id.lower():
                    logger.debug(f"Skipping system-dispatched email {clean_msg_id}")
                    mail.store(num, "+FLAGS", "\\Seen")
                    continue

                from app.db.session import SessionLocal
                from app.models.domain import Submission
                db_chk = SessionLocal()
                try:
                    existing_sub = db_chk.query(Submission).filter(
                        (Submission.message_id == clean_msg_id) |
                        (Submission.message_id == f"<{clean_msg_id.strip('<>')}>")
                    ).first()
                    if existing_sub:
                        logger.info(f"Skipping agent-dispatched submission email {clean_msg_id}")
                        mail.store(num, "+FLAGS", "\\Seen")
                        continue
                finally:
                    db_chk.close()

                clean_sub = subject.strip()
                is_reply = bool(
                    re.match(r"^(re|fwd|reply):\s*", clean_sub, re.IGNORECASE) or
                    msg.get("In-Reply-To") or
                    msg.get("References")
                )
                if not is_reply and (
                    clean_sub.lower().startswith("prior authorization request -") or
                    clean_sub.lower().startswith("prior authorization appeal -")
                ):
                    logger.info(f"Skipping outgoing unreplied message: {clean_sub}")
                    mail.store(num, "+FLAGS", "\\Seen")
                    continue

                # Look for Case ID (e.g. PA-001001 or PA-RG23JD)
                case_id_match = re.search(r"\b(PA-[A-Z0-9]{6})\b", subject, re.IGNORECASE)
                body_text = _extract_plain_text(msg)

                if not case_id_match:
                    # Fallback to searching body text
                    case_id_match = re.search(r"\b(PA-[A-Z0-9]{6})\b", body_text, re.IGNORECASE)

                if not case_id_match:
                    # Not a prior auth case reply, leave unread or skip
                    continue

                case_id = case_id_match.group(1).upper()
                logger.info(f"Incoming insurer reply caught for {case_id} from {sender} (Subject: {subject})")

                # Process the email through our API handler
                from app.db.session import SessionLocal
                from app.api.v1.endpoints.insurer_response import _process, ProcessEmailRequest
                db = SessionLocal()
                try:
                    req_payload = ProcessEmailRequest(
                        message_id=message_id,
                        sender=sender,
                        subject=subject,
                        body=body_text
                    )
                    request_id = f"imap-auto-{uuid.uuid4().hex[:8]}"
                    res = _process(case_id, req_payload, db, request_id)
                    logger.info(f"Automated reply processing for {case_id} result: {res.message}")
                    if res.success and (not res.data or res.data.get("status") not in ("ALREADY_PROCESSED", "UNRECOGNIZED")):
                        processed_count += 1

                    # Mark email as read in IMAP mailbox
                    mail.store(num, "+FLAGS", "\\Seen")
                except Exception as proc_err:
                    logger.warning(f"Error processing captured email for {case_id}: {proc_err}")
                finally:
                    db.close()

            except Exception as single_err:
                logger.warning(f"Error parsing IMAP message {num}: {single_err}")

    except Exception as imap_err:
        logger.debug(f"IMAP poll notice: {imap_err}")
    finally:
        if mail:
            try:
                mail.close()
            except Exception:
                pass
            try:
                mail.logout()
            except Exception:
                pass

    return processed_count


def _listener_loop():
    """Background polling loop checking for insurer email replies every 15 seconds."""
    logger.info("Background IMAP Insurer Email Listener started.")
    poll_interval = int(os.getenv("EMAIL_POLL_INTERVAL", "15"))

    while not _stop_event.is_set():
        try:
            check_inbox_for_payer_replies()
        except Exception as e:
            logger.debug(f"Listener loop notice: {e}")

        # Sleep in small slices so stop_event is responsive
        for _ in range(poll_interval):
            if _stop_event.is_set():
                break
            time.sleep(1)

    logger.info("Background IMAP Insurer Email Listener stopped.")


def start_email_listener():
    """Starts the background email listener thread if not already running."""
    global _listener_thread, _stop_event
    if _listener_thread and _listener_thread.is_alive():
        return
    _stop_event.clear()
    _listener_thread = threading.Thread(target=_listener_loop, daemon=True, name="IMAPEmailListener")
    _listener_thread.start()


def stop_email_listener():
    """Signals the email listener thread to stop."""
    global _stop_event
    _stop_event.set()
