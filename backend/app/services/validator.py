"""Validation rules: plain Python checks the AI's work.

LLMs are good readers but not reliable calculators, so every number is
re-checked here with deterministic code. No issues -> "approved".
Any issue -> "needs_review", and the reasons are shown to the human.
"""
from datetime import date, timedelta

from ..schemas import ExtractedInvoice
from . import gstin as gst

TOLERANCE = 1.0  # rupees; allows for round-off lines on real invoices


def _money(x: float) -> str:
    return f"₹{x:,.2f}"


def validate(inv: ExtractedInvoice, today: date | None = None) -> list[str]:
    today = today or date.today()
    issues: list[str] = []

    # 1. Required basics
    if not inv.vendor_name.strip():
        issues.append("Vendor name is missing")
    if not inv.invoice_number.strip():
        issues.append("Invoice number is missing")
    if not inv.items:
        issues.append("No line items found")

    # 2. Each line: qty x rate = amount
    for n, item in enumerate(inv.items, start=1):
        expected = item.qty * item.rate
        if abs(expected - item.amount) > TOLERANCE:
            issues.append(
                f"Line {n} ({item.description[:30]}): {item.qty:g} x {_money(item.rate)} = "
                f"{_money(expected)}, but invoice says {_money(item.amount)}"
            )

    # 3. Items add up to subtotal
    if inv.items:
        items_sum = sum(i.amount for i in inv.items)
        if abs(items_sum - inv.subtotal) > TOLERANCE:
            issues.append(f"Items add up to {_money(items_sum)}, but subtotal is {_money(inv.subtotal)}")

    # 4. Subtotal + tax = total
    tax = inv.cgst + inv.sgst + inv.igst
    if abs(inv.subtotal + tax - inv.total) > TOLERANCE:
        issues.append(
            f"Subtotal {_money(inv.subtotal)} + GST {_money(tax)} = {_money(inv.subtotal + tax)}, "
            f"but total is {_money(inv.total)}"
        )

    # 5. GST logic: either CGST+SGST (same state) or IGST (other state), never both
    if inv.igst > 0 and (inv.cgst > 0 or inv.sgst > 0):
        issues.append("Both IGST and CGST/SGST are charged; an invoice should have one or the other")
    if abs(inv.cgst - inv.sgst) > TOLERANCE:
        issues.append(f"CGST ({_money(inv.cgst)}) and SGST ({_money(inv.sgst)}) should be equal")
    if inv.subtotal > 0 and tax / inv.subtotal > 0.41:
        issues.append(f"GST is {tax / inv.subtotal:.0%} of subtotal, higher than any GST slab")

    # 6. GSTIN checks
    vendor_g = gst.normalize(inv.vendor_gstin)
    buyer_g = gst.normalize(inv.buyer_gstin)
    if not vendor_g:
        issues.append("Vendor GSTIN is missing")
    else:
        problem = gst.check(vendor_g)
        if problem:
            issues.append(f"Vendor GSTIN {vendor_g}: {problem}")
    if buyer_g:
        problem = gst.check(buyer_g)
        if problem:
            issues.append(f"Buyer GSTIN {buyer_g}: {problem}")

    # 7. Place of supply: same state -> CGST+SGST, different state -> IGST
    v_state, b_state = gst.state_code(vendor_g), gst.state_code(buyer_g)
    if v_state and b_state and tax > 0:
        if v_state == b_state and inv.igst > 0:
            issues.append(
                f"Vendor and buyer are both in {gst.STATES[v_state]}, so CGST+SGST is expected, not IGST"
            )
        if v_state != b_state and (inv.cgst > 0 or inv.sgst > 0):
            issues.append(
                f"Vendor ({gst.STATES[v_state]}) and buyer ({gst.STATES[b_state]}) are in different "
                "states, so IGST is expected, not CGST+SGST"
            )

    # 8. Date sanity
    if inv.invoice_date > today + timedelta(days=1):
        issues.append(f"Invoice date {inv.invoice_date} is in the future")
    elif inv.invoice_date < today - timedelta(days=730):
        issues.append(f"Invoice date {inv.invoice_date} is more than 2 years old")

    return issues
