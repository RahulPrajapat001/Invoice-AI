"""Invoice endpoints: upload, list, detail, correct, approve/reject, reprocess."""
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
import pymupdf
from fastapi.responses import FileResponse, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import Invoice, InvoiceItem, Job
from ..schemas import InvoiceDetail, InvoiceSummary, InvoiceUpdate, UploadResult
from ..services.pdf_reader import is_pdf
from ..services.pipeline import remember_vendor, revalidate
from ..services.locate import locate_fields
from ..services.storage import save_and_enqueue
from ..services.vendor_memory import record_corrections, snapshot

router = APIRouter(prefix="/api/invoices", tags=["invoices"])

MAX_FILE_MB = 15


def _get(db: Session, invoice_id: int) -> Invoice:
    inv = db.scalar(select(Invoice).options(selectinload(Invoice.items)).where(Invoice.id == invoice_id))
    if inv is None:
        raise HTTPException(404, "Invoice not found")
    return inv


@router.post("/upload", response_model=list[UploadResult])
async def upload(files: list[UploadFile] = File(...), db: Session = Depends(get_db)):
    """Accept one or more PDFs. Replies instantly; the worker does the slow AI part."""
    results = []
    for f in files:
        data = await f.read()
        if len(data) > MAX_FILE_MB * 1024 * 1024:
            raise HTTPException(413, f"{f.filename} is larger than {MAX_FILE_MB} MB")
        if not is_pdf(data):
            raise HTTPException(400, f"{f.filename} is not a PDF")
        inv, dup_file = save_and_enqueue(db, data, f.filename or "invoice.pdf")
        results.append(UploadResult(id=inv.id, filename=inv.original_filename, status=inv.status,
                                    duplicate_file_of=dup_file))
    return results


@router.get("", response_model=dict)
def list_invoices(
    status: str | None = None,
    q: str | None = Query(None, description="Search vendor, invoice number, GSTIN or file name"),
    limit: int = Query(50, le=200),
    offset: int = 0,
    db: Session = Depends(get_db),
):
    query = select(Invoice)
    if status and status != "all":
        query = query.where(Invoice.status == status)
    if q:
        like = f"%{q}%"
        query = query.where(or_(Invoice.vendor_name.ilike(like), Invoice.invoice_number.ilike(like),
                                Invoice.vendor_gstin.ilike(like), Invoice.original_filename.ilike(like)))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(query.order_by(Invoice.id.desc()).limit(limit).offset(offset)).all()
    return {"total": total, "items": [InvoiceSummary.model_validate(r).model_dump(mode="json") for r in rows]}


@router.get("/{invoice_id}", response_model=InvoiceDetail)
def get_invoice(invoice_id: int, db: Session = Depends(get_db)):
    return _get(db, invoice_id)


@router.get("/{invoice_id}/file")
def get_file(invoice_id: int, db: Session = Depends(get_db)):
    inv = _get(db, invoice_id)
    if not Path(inv.file_path).exists():
        raise HTTPException(404, "File missing from storage")
    return FileResponse(inv.file_path, media_type="application/pdf",
                        headers={"Content-Disposition": f'inline; filename="{inv.original_filename}"'})


@router.get("/{invoice_id}/pages")
def page_count(invoice_id: int, db: Session = Depends(get_db)):
    inv = _get(db, invoice_id)
    with pymupdf.open(inv.file_path) as doc:
        return {"pages": len(doc)}


@router.get("/{invoice_id}/pages/{page}.png")
def page_image(invoice_id: int, page: int, db: Session = Depends(get_db)):
    """Render one page as an image, so every browser shows the original the same way."""
    inv = _get(db, invoice_id)
    with pymupdf.open(inv.file_path) as doc:
        if page < 1 or page > len(doc):
            raise HTTPException(404, "No such page")
        png = doc[page - 1].get_pixmap(dpi=130).tobytes("png")
    return Response(png, media_type="image/png", headers={"Cache-Control": "max-age=3600"})


@router.get("/{invoice_id}/boxes")
def field_boxes(invoice_id: int, db: Session = Depends(get_db)):
    """Where each extracted value sits on the page (fractions of page width/height)."""
    inv = _get(db, invoice_id)
    if inv.invoice_date is None:
        return {"available": False, "reason": "Not read yet.", "fields": {}, "items": []}
    return locate_fields(inv)


@router.patch("/{invoice_id}", response_model=InvoiceDetail)
def update_invoice(invoice_id: int, body: InvoiceUpdate, db: Session = Depends(get_db)):
    """A human corrects fields. All rules run again, so fixing the mistake clears the issue."""
    inv = _get(db, invoice_id)
    if inv.status in ("queued", "processing"):
        raise HTTPException(409, "Invoice is still being processed")
    if inv.invoice_date is None and body.invoice_date is None:
        raise HTTPException(400, "Invoice has no data yet; reprocess it first")
    before = snapshot(inv)
    changes = body.model_dump(exclude_unset=True)
    items = changes.pop("items", None)
    for key, value in changes.items():
        setattr(inv, key, value)
    if items is not None:
        inv.items.clear()
        for it in items:
            inv.items.append(InvoiceItem(**it))
    db.flush()
    record_corrections(db, inv, before)  # vendor memory: learn from the fix
    db.flush()
    revalidate(db, inv)
    inv.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return _get(db, invoice_id)


@router.post("/{invoice_id}/approve", response_model=InvoiceDetail)
def approve(invoice_id: int, db: Session = Depends(get_db)):
    """Human override: approve even if rules flagged something (the human checked it)."""
    inv = _get(db, invoice_id)
    if inv.invoice_date is None:
        raise HTTPException(400, "Cannot approve an invoice with no extracted data")
    inv.status = "approved"
    inv.reviewed_at = datetime.now(timezone.utc)
    remember_vendor(db, inv)
    db.commit()
    return _get(db, invoice_id)


@router.post("/{invoice_id}/reject", response_model=InvoiceDetail)
def reject(invoice_id: int, db: Session = Depends(get_db)):
    inv = _get(db, invoice_id)
    inv.status = "rejected"
    inv.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return _get(db, invoice_id)


@router.post("/{invoice_id}/reprocess", response_model=InvoiceDetail)
def reprocess(invoice_id: int, db: Session = Depends(get_db)):
    """Send it through the AI again (e.g. after switching provider)."""
    inv = _get(db, invoice_id)
    inv.status = "queued"
    inv.error = None
    db.add(Job(invoice_id=inv.id))
    db.commit()
    return _get(db, invoice_id)


@router.delete("/{invoice_id}", status_code=204)
def delete(invoice_id: int, db: Session = Depends(get_db)):
    inv = _get(db, invoice_id)
    for job in db.scalars(select(Job).where(Job.invoice_id == inv.id)):
        db.delete(job)
    Path(inv.file_path).unlink(missing_ok=True)
    db.delete(inv)
    db.commit()
