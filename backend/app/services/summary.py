"""Daily summary email, e.g. "42 invoices processed, 3 need review"."""
import smtplib
from datetime import datetime
from email.message import EmailMessage
from pathlib import Path

from ..config import get_settings
from ..db import SessionLocal
from .stats import compute_stats

MARKER = Path("./storage/.last_summary")


def build_text(stats: dict) -> str:
    s = stats["by_status"]
    return (
        f"Invoices received today: {stats['today']}\n"
        f"Approved (all time): {s.get('approved', 0)}\n"
        f"Need review: {s.get('needs_review', 0)}\n"
        f"Failed: {s.get('failed', 0)}\n"
        f"Approved amount: ₹{stats['amount_approved']:,.2f} (GST ₹{stats['gst_approved']:,.2f})\n"
    )


def send_summary() -> str:
    s = get_settings()
    with SessionLocal() as db:
        text = build_text(compute_stats(db))
    msg = EmailMessage()
    msg["Subject"] = "Daily invoice summary"
    msg["From"] = s.smtp_user
    msg["To"] = s.summary_to
    msg.set_content(text)
    with smtplib.SMTP(s.smtp_host, s.smtp_port) as smtp:
        smtp.starttls()
        smtp.login(s.smtp_user, s.smtp_password)
        smtp.send_message(msg)
    return text


def send_if_due() -> None:
    """Called by the worker loop; sends once per day after SUMMARY_HOUR (local time)."""
    s = get_settings()
    now = datetime.now()
    today = now.date().isoformat()
    if now.hour < s.summary_hour:
        return
    if MARKER.exists() and MARKER.read_text().strip() == today:
        return
    send_summary()
    MARKER.parent.mkdir(parents=True, exist_ok=True)
    MARKER.write_text(today)
