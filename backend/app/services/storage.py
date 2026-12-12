"""Save uploaded files and create their queue jobs."""
import hashlib
import re
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Invoice, Job


def safe_name(name: str) -> str:
    name = Path(name or "invoice.pdf").name
    return re.sub(r"[^A-Za-z0-9._-]+", "_", name)[:120] or "invoice.pdf"


def save_and_enqueue(db: Session, data: bytes, filename: str, source: str = "upload") -> tuple[Invoice, int | None]:
    """Store the file, create the invoice row + a queue job. Returns (invoice, duplicate_file_of)."""
    file_hash = hashlib.sha256(data).hexdigest()
    existing = db.scalar(select(Invoice).where(Invoice.file_hash == file_hash).order_by(Invoice.id))

    stored = get_settings().storage_path / f"{uuid.uuid4().hex}_{safe_name(filename)}"
    stored.write_bytes(data)

    inv = Invoice(
        source=source,
        original_filename=safe_name(filename),
        file_path=str(stored),
        file_hash=file_hash,
        status="queued",
        issues=[],
    )
    db.add(inv)
    db.flush()
    db.add(Job(invoice_id=inv.id))
    db.commit()
    db.refresh(inv)
    return inv, existing.id if existing else None
