"""Email intake: read unread emails over IMAP and queue their PDF attachments.

For Gmail: turn on 2-step verification, create an "App password", and use it
as IMAP_PASSWORD. Each processed email is marked as read so it is not taken twice.
"""
import email
import imaplib
from email.header import decode_header

from ..config import get_settings
from ..db import SessionLocal
from .pdf_reader import is_pdf
from .storage import save_and_enqueue


def _decode(value: str | None) -> str:
    if not value:
        return "invoice.pdf"
    parts = []
    for text, enc in decode_header(value):
        parts.append(text.decode(enc or "utf-8", errors="replace") if isinstance(text, bytes) else text)
    return "".join(parts)


def poll_inbox() -> int:
    s = get_settings()
    queued = 0
    with imaplib.IMAP4_SSL(s.imap_host) as imap:
        imap.login(s.imap_user, s.imap_password)
        imap.select(s.imap_folder)
        _, data = imap.search(None, "UNSEEN")
        for num in data[0].split():
            _, msg_data = imap.fetch(num, "(RFC822)")
            msg = email.message_from_bytes(msg_data[0][1])
            for part in msg.walk():
                if part.get_content_disposition() != "attachment":
                    continue
                payload = part.get_payload(decode=True) or b""
                if not is_pdf(payload):
                    continue
                with SessionLocal() as db:
                    save_and_enqueue(db, payload, _decode(part.get_filename()), source="email")
                queued += 1
            imap.store(num, "+FLAGS", "\\Seen")
    return queued
