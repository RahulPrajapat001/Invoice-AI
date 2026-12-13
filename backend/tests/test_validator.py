from datetime import date

from app.schemas import ExtractedInvoice
from app.services.gstin import check, checksum_char
from app.services.validator import validate

TODAY = date(2026, 12, 10)


def make(**overrides) -> ExtractedInvoice:
    vendor = "29AAKFS4821M1Z" + checksum_char("29AAKFS4821M1Z")
    buyer = "29AYPPP1234Q1Z" + checksum_char("29AYPPP1234Q1Z")
    data = dict(
        vendor_name="Shree Balaji", vendor_gstin=vendor, buyer_name="Prajapat Traders", buyer_gstin=buyer,
        invoice_number="A-1", invoice_date=date(2026, 12, 2),
        items=[{"description": "Rice", "qty": 10, "rate": 100, "amount": 1000}],
        subtotal=1000, cgst=90, sgst=90, igst=0, total=1180,
    )
    data.update(overrides)
    return ExtractedInvoice(**data)


def test_clean_invoice_has_no_issues():
    assert validate(make(), TODAY) == []


def test_line_math_error():
    issues = validate(make(items=[{"description": "Rice", "qty": 10, "rate": 100, "amount": 1100}],
                           subtotal=1100, cgst=99, sgst=99, total=1298), TODAY)
    assert any("Line 1" in i for i in issues)


def test_items_dont_add_up():
    issues = validate(make(subtotal=1200, cgst=108, sgst=108, total=1416), TODAY)
    assert any("Items add up" in i for i in issues)


def test_total_mismatch():
    assert any("but total is" in i for i in validate(make(total=1500), TODAY))


def test_igst_and_cgst_together():
    issues = validate(make(igst=180, total=1360), TODAY)
    assert any("Both IGST" in i for i in issues)


def test_cross_state_needs_igst():
    mh = "27AABCW7350R1Z" + checksum_char("27AABCW7350R1Z")
    issues = validate(make(vendor_gstin=mh), TODAY)
    assert any("different states" in i for i in issues)


def test_gstin_checksum():
    good = "29AAKFS4821M1Z" + checksum_char("29AAKFS4821M1Z")
    assert check(good) is None
    bad = good[:-1] + ("A" if good[-1] != "A" else "B")
    assert "checksum" in check(bad)


def test_future_date():
    assert any("future" in i for i in validate(make(invoice_date=date(2027, 6, 1)), TODAY))
