import logging
import smtplib
import threading
import uuid
from email.message import EmailMessage
import os
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

ENV_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    ".env"
)
if os.path.exists(ENV_PATH):
    load_dotenv(ENV_PATH, override=True)

# In-process outbox so a message can be read back by Message-ID when no real
# mail server (Mailpit) is available. Without this the simulated payer response
# could never be parsed back into the workflow.
_OUTBOX = {}
_OUTBOX_LOCK = threading.Lock()


def _remember(message_id: str, recipient: str, subject: str, body: str, html_body: str = None) -> None:
    with _OUTBOX_LOCK:
        _OUTBOX[message_id] = {"recipient": recipient, "subject": subject, "body": body, "html_body": html_body}


class EmailService:
    def send_email(
        self,
        recipient: str,
        subject: str,
        body: str,
        attachment_name: str = None,
        attachment_content: str = None,
        attachments: list = None,
        html_body: str = None
    ) -> str:
        """
        Sends an email using the configured SMTP server.
        Supports plain text, rich HTML alternatives, and multiple binary/text attachments.
        Returns the Message-ID on success.
        """
        if os.path.exists(ENV_PATH):
            load_dotenv(ENV_PATH, override=True)

        smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
        smtp_port = int(os.getenv("SMTP_PORT", "587"))
        smtp_username = os.getenv("SMTP_USERNAME", "")
        smtp_password = os.getenv("SMTP_PASSWORD", "")
        from_email = os.getenv("SUBMISSION_FROM_EMAIL", "") or smtp_username or "billing@clinicalcare.org"
        use_tls = os.getenv("SMTP_USE_TLS", "").lower() in ("true", "1", "yes") or smtp_port == 587

        message_id = f"<{uuid.uuid4().hex}@priorauth-system.com>"

        msg = EmailMessage()
        msg.set_content(body)
        if html_body:
            msg.add_alternative(html_body, subtype='html')

        msg['Subject'] = subject
        msg['From'] = from_email
        msg['To'] = recipient
        msg['Message-ID'] = message_id

        # 1. Single attachment (backward compatibility)
        if attachment_name and attachment_content:
            msg.add_attachment(
                attachment_content.encode('utf-8') if isinstance(attachment_content, str) else attachment_content,
                maintype='text',
                subtype='plain',
                filename=attachment_name
            )

        # 2. Multi-attachment support (for physical PDFs and other files)
        if attachments:
            for att in attachments:
                fname = att.get("filename", "document.pdf")
                content = att.get("content")
                if content is None:
                    continue
                if isinstance(content, str):
                    content = content.encode('utf-8')

                mtype = att.get("maintype")
                stype = att.get("subtype")
                if not mtype or not stype:
                    if fname.lower().endswith(".pdf"):
                        mtype, stype = "application", "pdf"
                    elif fname.lower().endswith((".txt", ".json")):
                        mtype, stype = "text", "plain"
                    else:
                        mtype, stype = "application", "octet-stream"

                msg.add_attachment(
                    content,
                    maintype=mtype,
                    subtype=stype,
                    filename=fname
                )

        _remember(message_id, recipient, subject, body, html_body)

        try:
            if smtp_port == 465:
                with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=10) as server:
                    if smtp_username and smtp_password:
                        server.login(smtp_username, smtp_password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                    if use_tls:
                        server.starttls()
                    if smtp_username and smtp_password:
                        server.login(smtp_username, smtp_password)
                    server.send_message(msg)
            
            logger.info(f"Email successfully delivered to {recipient} with subject: {subject}")
            return message_id
        except Exception as e:
            logger.warning(f"SMTP delivery warning ({e}); message retained in local outbox.")
            if "localhost" in smtp_host or "127.0.0.1" in smtp_host or not smtp_password:
                return message_id
            raise e

    def get_email(self, message_id: str) -> dict:
        """
        Retrieves an email by Message-ID.
        Looks in the local outbox first, then falls back to the Mailpit API.
        Returns a dict with 'subject' and 'body'.
        """
        import urllib.request
        import urllib.error
        import json

        with _OUTBOX_LOCK:
            stored = _OUTBOX.get(message_id)
        if stored:
            return {"subject": stored["subject"], "body": stored["body"]}

        try:
            # Try Mailpit API (usually port 8025)
            api_host = SMTP_HOST if SMTP_HOST not in ["", "localhost"] else "127.0.0.1"
            req = urllib.request.Request(f"http://{api_host}:8025/api/v1/message/{message_id}")
            with urllib.request.urlopen(req, timeout=2) as response:
                data = json.loads(response.read().decode())
                # Mailpit structure: data['Subject'], data['Text']
                return {
                    "subject": data.get("Subject", ""),
                    "body": data.get("Text", "")
                }
        except Exception as e:
            logger.warning(f"Could not fetch message {message_id} from Mailpit API ({e}).")
            return {"subject": "", "body": ""}
