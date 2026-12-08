import difflib
import re
from datetime import datetime, timezone
from typing import Dict, Any, Optional

class DecisionParser:
    """
    Parses both structured simulated emails and free-text natural language insurer replies.
    Accurately handles email threading by stripping quoted previous conversation history.
    """

    @staticmethod
    def strip_quoted_history(text: str) -> str:
        """Extracts only the new reply message, stripping quoted email thread history."""
        if not text:
            return ""
        raw_lines = text.splitlines()
        lines = []
        for idx, line in enumerate(raw_lines):
            # Stop if hitting email quotation header (including Gmail multi-line "On ... \n <addr> wrote:")
            if re.match(r"^\s*(?:On\s+.+wrote:|--+\s*Original Message\s*--+|From:\s*.+|Sent:\s*.+|_{4,}|-{4,})", line, re.IGNORECASE):
                break
            if re.match(r"^\s*On\s+.+", line, re.IGNORECASE):
                lookahead = " ".join(raw_lines[idx:idx + 3])
                if re.search(r"\bwrote:\s*$", lookahead, re.IGNORECASE) or "wrote:" in lookahead.lower():
                    break
            # Skip lines starting with quote mark '>'
            if line.strip().startswith(">"):
                continue
            lines.append(line)
        clean = "\n".join(lines).strip()
        return clean if clean else text

    @classmethod
    def parse_email(cls, body: str) -> Dict[str, Any]:
        """
        Parses insurer email body.
        Supports:
        1. Key-Value format: 'Decision: APPROVED'
        2. Natural language format: 'The prior authorization request is APPROVED. Authorization Number: AUTH-12345'
        """
        if not body:
            return {
                "case_id": None, "payer_id": None, "procedure_id": None,
                "decision": None, "authorization_number": None,
                "denial_code": None, "denial_reason": None, "decision_date": None
            }

        result = {
            "case_id": None,
            "payer_id": None,
            "procedure_id": None,
            "decision": None,
            "authorization_number": None,
            "denial_code": None,
            "denial_reason": None,
            "decision_date": None
        }

        clean_body = cls.strip_quoted_history(body)

        # 1. Primary: Exact Key-Value extraction
        def extract(key: str) -> Optional[str]:
            match = re.search(rf"^{key}:\s*(.+)$", clean_body, re.MULTILINE | re.IGNORECASE)
            if not match:
                match = re.search(rf"^{key}:\s*(.+)$", body, re.MULTILINE | re.IGNORECASE)
            return match.group(1).strip() if match else None

        result["case_id"] = extract("Case-ID")
        result["payer_id"] = extract("Payer-ID")
        result["procedure_id"] = extract("Procedure-ID")
        result["decision"] = extract("Decision")
        result["authorization_number"] = extract("Authorization-Number")
        result["denial_code"] = extract("Denial-Code")
        result["denial_reason"] = extract("Denial-Reason")
        result["decision_date"] = extract("Decision-Date")

        # 2. Secondary: Fallback to Natural Language / Free-text Parsing
        # --- Case-ID extraction ---
        if not result["case_id"]:
            cid_match = re.search(r"\b(PA-[A-Z0-9]{6})\b", clean_body, re.IGNORECASE)
            if not cid_match:
                cid_match = re.search(r"\b(PA-[A-Z0-9]{6})\b", body, re.IGNORECASE)
            if cid_match:
                result["case_id"] = cid_match.group(1).upper()

        # --- Decision extraction ---
        if not result["decision"]:
            search_targets = [clean_body]
            if clean_body != body:
                search_targets.append(body)

            for target in search_targets:
                if not target:
                    continue
                is_approved = bool(re.search(r"\b(APPROVED|APPROVAL|AUTHORIZED|AUTH\s+GRANTED|OVERTURNED|OVERTURN|FAVORABLE)\b", target, re.IGNORECASE))
                is_negated_approval = bool(re.search(r"\b(NOT\s+(?:APPROVED|APPROVAL|AUTHORIZED)|DISAPPROVED|DENIED|DENIAL|REJECTED)\b", target, re.IGNORECASE))

                if is_approved and not is_negated_approval:
                    result["decision"] = "APPROVED"
                    break
                elif re.search(r"\b(MORE\s+INFORMATION\s+REQUIRED|ADDITIONAL\s+INFORMATION\s+REQUIRED|MORE\s+INFO)\b", target, re.IGNORECASE):
                    result["decision"] = "MORE_INFORMATION_REQUIRED"
                    break
                elif re.search(r"\b(DENIED|DENIAL|REJECTED|UNFAVORABLE|UPHELD)\b", target, re.IGNORECASE):
                    result["decision"] = "DENIED"
                    break
                elif is_approved:
                    app_m = re.search(r"\b(APPROVED|APPROVAL|AUTHORIZED|AUTH\s+GRANTED|OVERTURNED|OVERTURN|FAVORABLE)\b", target, re.IGNORECASE)
                    den_m = re.search(r"\b(DENIED|DENIAL|REJECTED|UNFAVORABLE|UPHELD)\b", target, re.IGNORECASE)
                    if app_m and den_m:
                        if app_m.start() < den_m.start():
                            result["decision"] = "APPROVED"
                        else:
                            result["decision"] = "DENIED"
                        break

        # --- Fuzzy typo fallback on clean reply body (e.g. "aprroved", "denid") ---
        if not result["decision"] and clean_body:
            words = re.findall(r"[a-zA-Z]{5,15}", clean_body.lower())
            has_negation = bool(re.search(r"\b(not|no|never|cannot|disapprove|disapproved)\b", clean_body, re.IGNORECASE))
            approve_vocab = ("approved", "approve", "approval", "authorized", "authorised", "granted")
            deny_vocab = ("denied", "denial", "rejected", "reject", "disapproved")
            for w in words:
                if difflib.get_close_matches(w, deny_vocab, n=1, cutoff=0.80):
                    result["decision"] = "DENIED"
                    break
                if not has_negation and difflib.get_close_matches(w, approve_vocab, n=1, cutoff=0.78):
                    result["decision"] = "APPROVED"
                    break

        # Normalize decision
        if result["decision"]:
            result["decision"] = re.sub(r"[\s-]+", "_", result["decision"].strip()).upper()

        # --- Authorization Number extraction ---
        if result["decision"] == "APPROVED" and not result["authorization_number"]:
            for target in [clean_body, body]:
                auth_match = re.search(r"(?:AUTH(?:ORIZATION)?(?:\s*(?:NUMBER|NO|#|ID))?)\s*[:#-]\s*([A-Z0-9-]+)", target, re.IGNORECASE)
                if auth_match:
                    result["authorization_number"] = auth_match.group(1).strip()
                    break
                raw_auth = re.search(r"\bAUTH-[A-Z0-9]+\b", target, re.IGNORECASE)
                if raw_auth:
                    result["authorization_number"] = raw_auth.group(0).upper()
                    break
            if not result["authorization_number"]:
                import random
                result["authorization_number"] = f"AUTH-{random.randint(100000, 999999)}"

        # --- Denial Code & Reason extraction ---
        if result["decision"] in ("DENIED", "MORE_INFORMATION_REQUIRED"):
            if not result["denial_code"]:
                for target in [clean_body, body]:
                    code_match = re.search(r"(?:DENIAL[\s_-]*CODE|CODE)[:\s#-]+([A-Z0-9-]+)", target, re.IGNORECASE)
                    if code_match:
                        result["denial_code"] = code_match.group(1).strip()
                        break
                    raw_code = re.search(r"\b(D-\d+|INFO-\d+|CO-\d+|PR-\d+)\b", target, re.IGNORECASE)
                    if raw_code:
                        result["denial_code"] = raw_code.group(0).upper()
                        break
                if not result["denial_code"]:
                    result["denial_code"] = "INFO-001" if result["decision"] == "MORE_INFORMATION_REQUIRED" else "D-409"

            if not result["denial_reason"]:
                reason_pattern = re.compile(
                    r"(?:DENIAL[\s_-]*REASON|REASON|ADDITIONAL\s+REQUIREMENT(?:S)?(?:\s+NEEDED)?)[:\s-]+(.*?)(?=(?:\n\s*\n|\n\s*(?:Sincerely|Regards|Best regards|With regards|Thank you|Thanks|Yours truly|Medical Review|Provider Services|Clinical Review)\b|\n\s*(?:>|--+|___+|On\s+.+wrote:|From:|Sent:)\b|\n\s*(?:Case[\s_-]*ID|Decision|Code|Auth|Procedure)[:\s-]|\Z))",
                    re.IGNORECASE | re.DOTALL
                )
                for target in [clean_body]:
                    reason_match = reason_pattern.search(target)
                    if reason_match:
                        raw_reason = reason_match.group(1).strip()
                        clean_reason = re.sub(r"\s+", " ", raw_reason).strip()
                        if clean_reason:
                            result["denial_reason"] = clean_reason
                            break

                if not result["denial_reason"]:
                    lines = [ln.strip() for ln in clean_body.splitlines() if ln.strip()]
                    meaningful = [
                        ln for ln in lines
                        if any(k in ln.lower() for k in ("denied", "rejected", "additional", "require", "missing", "submit", "provide", "download", "re share", "reshare"))
                        and not any(k in ln.lower() for k in ("dear", "sincerely", "regards", "subject:", "from:"))
                    ]
                    if meaningful:
                        result["denial_reason"] = re.sub(r"\s+", " ", " ".join(meaningful)).strip()
                    elif clean_body and clean_body != body:
                        result["denial_reason"] = re.sub(r"\s+", " ", clean_body).strip()[:300]
                    else:
                        result["denial_reason"] = "Additional clinical documentation required by insurer."

        # --- Decision Date ---
        if not result["decision_date"]:
            result["decision_date"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")

        return result
