"""The heart of the project: process ONE invoice from file to verified data.

    read PDF -> (text or images) -> AI extraction (+ vendor hints)
             -> learned fixes -> validation + vendor insights
             -> duplicate check -> save -> approved | needs_review
"""
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Invoice, InvoiceItem, Vendor
from ..schemas import ExtractedInvoice
from . import gstin as gst
from .extractor import BaseExtractor, get_extractor
from .pdf_reader import read_pdf
from .validator import validate
from .vendor_memory import apply_learned_fixes, hints_for_text, vendor_insights


def process_invoice(db: Session, invoice: Invoice, extractor: BaseExtractor | None = None) -> Invoice:
    extractor = extractor or get_extractor()

    content = read_pdf(invoice.file_path)
    if content.is_scanned:
        data, raw = extractor.extract_from_images(content.images_png)
        method = "vision"
    else:
        text = content.text
        hints = hints_for_text(db, text) if extractor.name != "demo" else None
        if hints:  # few-shot: tell the AI what humans corrected before for this vendor
            text = f"Notes from past human corrections for this vendor (use them):\n{hints}\n\n---\nInvoice text:\n{text}"
        data, raw = extractor.extract_from_text(text)
        method = "text"
    if extractor.name == "demo":
        method = "demo"

    apply_extraction(db, invoice, data)
    invoice.notes = apply_learned_fixes(db, invoice) or None
    invoice.raw_llm_json = raw if isinstance(raw, dict) else {"raw": str(raw)}
    invoice.extraction_method = method
    invoice.processed_at = datetime.now(timezone.utc)
    invoice.error = None
    revalidate(db, invoice)
    db.commit()
    db.refresh(invoice)
    return invoice


def apply_extraction(db: Session, invoice: Invoice, data: ExtractedInvoice) -> None:
    invoice.vendor_name = data.vendor_name.strip()
    invoice.vendor_gstin = gst.normalize(data.vendor_gstin)
    invoice.buyer_name = (data.buyer_name or "").strip() or None
    invoice.buyer_gstin = gst.normalize(data.buyer_gstin)
    invoice.invoice_number = data.invoice_number.strip()
    invoice.invoice_date = data.invoice_date
    invoice.subtotal = data.subtotal
    invoice.cgst, invoice.sgst, invoice.igst = data.cgst, data.sgst, data.igst
    invoice.total = data.total
    invoice.items.clear()
    for item in data.items:
        invoice.items.append(InvoiceItem(**item.model_dump()))
    db.flush()


def to_extracted(invoice: Invoice) -> ExtractedInvoice:
    """Turn the DB row back into the schema so the same validator can run again after edits."""
    return ExtractedInvoice(
        vendor_name=invoice.vendor_name or "",
        vendor_gstin=invoice.vendor_gstin,
        buyer_name=invoice.buyer_name,
        buyer_gstin=invoice.buyer_gstin,
        invoice_number=invoice.invoice_number or "",
        invoice_date=invoice.invoice_date,
        items=[
            {"description": i.description, "hsn_code": i.hsn_code, "qty": i.qty, "rate": i.rate, "amount": i.amount}
            for i in invoice.items
        ],
        subtotal=invoice.subtotal or 0,
        cgst=invoice.cgst or 0,
        sgst=invoice.sgst or 0,
        igst=invoice.igst or 0,
        total=invoice.total or 0,
    )


def find_duplicate(db: Session, invoice: Invoice) -> Invoice | None:
    """Same vendor GSTIN + same invoice number = the same invoice sent twice."""
    if not invoice.vendor_gstin or not invoice.invoice_number:
        return None
    return db.scalar(
        select(Invoice)
        .where(
            Invoice.id != invoice.id,
            Invoice.vendor_gstin == invoice.vendor_gstin,
            Invoice.invoice_number == invoice.invoice_number,
            Invoice.status.not_in(["rejected", "failed"]),
        )
        .order_by(Invoice.id)
    )


def revalidate(db: Session, invoice: Invoice) -> None:
    """Run all rules and set the status. Used after AI extraction AND after human edits."""
    issues = validate(to_extracted(invoice))
    issues += vendor_insights(db, invoice)
    dup = find_duplicate(db, invoice)
    invoice.duplicate_of = dup.id if dup else None
    if dup:
        issues.insert(0, f"Possible duplicate of invoice #{dup.id} (same vendor GSTIN and invoice number)")
    invoice.issues = issues
    invoice.status = "needs_review" if issues else "approved"
    if invoice.status == "approved":
        remember_vendor(db, invoice)


def remember_vendor(db: Session, invoice: Invoice) -> None:
    if not invoice.vendor_gstin or not invoice.vendor_name:
        return
    vendor = db.scalar(select(Vendor).where(Vendor.gstin == invoice.vendor_gstin))
    if vendor is None:
        vendor = Vendor(gstin=invoice.vendor_gstin, name=invoice.vendor_name, invoice_count=0)
        db.add(vendor)
    vendor.invoice_count = (vendor.invoice_count or 0) + 1
    vendor.last_seen = datetime.now(timezone.utc)
