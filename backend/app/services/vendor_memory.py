"""Vendor memory: Bahi learns from every human correction.

1. record_corrections()   when a person fixes a field, remember "for vendor X,
                          field F was read as A but is really B".
2. hints_for_text()       before the AI reads a new invoice from a known vendor,
                          give it those past corrections as hints (few-shot prompting).
3. apply_learned_fixes()  after reading, auto-fix values we have seen corrected before
                          (vendor/buyer names, buyer GSTIN), and standardise the vendor name.
4. vendor_insights()      compare the invoice with the vendor's history:
                          unusual GST rate, unusually large amount.
"""
import re
import statistics
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Correction, Invoice, Vendor

TRACKED_FIELDS = ["vendor_name", "vendor_gstin", "buyer_name", "buyer_gstin", "invoice_number", "invoice_date",
                  "subtotal", "cgst", "sgst", "igst", "total"]
AUTO_FIX_FIELDS = ["vendor_name", "buyer_name", "buyer_gstin"]  # stable per vendor, safe to auto-apply
GSTIN_IN_TEXT = re.compile(r"\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b")


def _s(v) -> str | None:
    if v is None or v == "":
        return None
    if isinstance(v, float):
        return f"{v:.2f}"
    return str(v)


def snapshot(inv: Invoice) -> dict:
    return {f: _s(getattr(inv, f)) for f in TRACKED_FIELDS}


def record_corrections(db: Session, inv: Invoice, before: dict) -> int:
    after = snapshot(inv)
    gstin = inv.vendor_gstin or before.get("vendor_gstin")
    count = 0
    for field in TRACKED_FIELDS:
        if before.get(field) != after.get(field):
            db.add(Correction(vendor_gstin=gstin, field=field, wrong_value=before.get(field),
                              right_value=after.get(field), invoice_id=inv.id))
            count += 1
    if before.get("vendor_name") != after.get("vendor_name") and gstin and inv.vendor_name:
        vendor = db.scalar(select(Vendor).where(Vendor.gstin == gstin))
        if vendor:
            vendor.name = inv.vendor_name  # the human's spelling becomes the standard
    return count


def hints_for_text(db: Session, text: str) -> str | None:
    """Find known vendor GSTINs in the invoice text and return their past corrections as hints."""
    gstins = set(GSTIN_IN_TEXT.findall(text or ""))
    if not gstins:
        return None
    rows = db.scalars(
        select(Correction).where(Correction.vendor_gstin.in_(gstins)).order_by(Correction.id.desc()).limit(8)
    ).all()
    vendors = db.scalars(select(Vendor).where(Vendor.gstin.in_(gstins))).all()
    lines = []
    for v in vendors:
        lines.append(f"- Vendor {v.gstin} is usually named \"{v.name}\".")
    for c in rows:
        lines.append(f"- On a past invoice from {c.vendor_gstin}, {c.field} was read as \"{c.wrong_value}\" "
                     f"but the correct value was \"{c.right_value}\".")
    return "\n".join(lines) if lines else None


def apply_learned_fixes(db: Session, inv: Invoice) -> list[str]:
    notes: list[str] = []
    if not inv.vendor_gstin:
        return notes
    vendor = db.scalar(select(Vendor).where(Vendor.gstin == inv.vendor_gstin))
    if vendor and inv.vendor_name and inv.vendor_name.strip().lower() != vendor.name.strip().lower():
        notes.append(f"Vendor name standardised to \"{vendor.name}\" (was read as \"{inv.vendor_name}\").")
        inv.vendor_name = vendor.name

    fixes = db.scalars(
        select(Correction).where(Correction.vendor_gstin == inv.vendor_gstin, Correction.field.in_(AUTO_FIX_FIELDS))
        .order_by(Correction.id.desc())
    ).all()
    done = set()
    for c in fixes:
        if c.field in done or not c.wrong_value or not c.right_value:
            continue
        current = _s(getattr(inv, c.field))
        if current == c.wrong_value:
            setattr(inv, c.field, c.right_value)
            notes.append(f"Learned fix applied: {c.field.replace('_', ' ')} \"{c.wrong_value}\" → \"{c.right_value}\".")
            done.add(c.field)
    return notes


def _history(db: Session, inv: Invoice) -> list[Invoice]:
    if not inv.vendor_gstin:
        return []
    return list(db.scalars(
        select(Invoice).where(Invoice.vendor_gstin == inv.vendor_gstin, Invoice.status == "approved",
                              Invoice.id != inv.id, Invoice.subtotal > 0)
    ).all())


def gst_rate(inv: Invoice) -> float | None:
    if not inv.subtotal:
        return None
    return ((inv.cgst or 0) + (inv.sgst or 0) + (inv.igst or 0)) / inv.subtotal


def vendor_insights(db: Session, inv: Invoice) -> list[str]:
    """Issues found by comparing this invoice with the same vendor's approved history."""
    issues = []
    past = _history(db, inv)
    name = inv.vendor_name or inv.vendor_gstin
    rate = gst_rate(inv)
    if len(past) >= 2 and rate is not None:
        usual = statistics.median([gst_rate(p) for p in past])
        if abs(rate - usual) > 0.02:
            issues.append(f"{name} usually charges about {usual:.0%} GST; this invoice is {rate:.0%}")
    if len(past) >= 3 and inv.total:
        biggest = max(p.total or 0 for p in past)
        if biggest > 0 and inv.total > 3 * biggest:
            issues.append(f"Unusually large: ₹{inv.total:,.2f} is more than 3× this vendor's largest "
                          f"previous invoice (₹{biggest:,.2f})")
    return issues


def vendor_profile(db: Session, vendor: Vendor) -> dict:
    invoices = db.scalars(select(Invoice).where(Invoice.vendor_gstin == vendor.gstin)).all()
    approved = [i for i in invoices if i.status == "approved"]
    rates = [r for r in (gst_rate(i) for i in approved) if r is not None]
    corrections = db.scalars(
        select(Correction).where(Correction.vendor_gstin == vendor.gstin).order_by(Correction.id.desc())
    ).all()
    field_counts = Counter(c.field for c in corrections)
    return {
        "id": vendor.id,
        "gstin": vendor.gstin,
        "name": vendor.name,
        "tally_ledger": vendor.tally_ledger,
        "invoice_count": len(invoices),
        "approved_count": len(approved),
        "total_spend": round(sum(i.total or 0 for i in approved), 2),
        "usual_gst_rate": round(statistics.median(rates), 4) if rates else None,
        "last_invoice_date": max((i.invoice_date for i in invoices if i.invoice_date), default=None),
        "corrections_count": len(corrections),
        "corrected_fields": dict(field_counts),
        "recent_corrections": [
            {"field": c.field, "wrong": c.wrong_value, "right": c.right_value, "invoice_id": c.invoice_id,
             "at": c.created_at.isoformat() if c.created_at else None}
            for c in corrections[:10]
        ],
    }
