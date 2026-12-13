"""Export approved invoices to TallyPrime as Purchase vouchers.

Two ways:
  1. Download an XML file -> in TallyPrime: Import > Vouchers (or Masters & Vouchers) > choose the file.
  2. Send directly: TallyPrime listens for XML on http://localhost:9000 when its
     XML server is on (F1 Help > Settings > Connectivity > "TallyPrime acts as: Both/Server").

Each invoice becomes one Purchase voucher:
    Debit   Purchase ledger           subtotal
    Debit   Input CGST / SGST / IGST  tax
    Debit/Credit Round Off            any small difference
    Credit  Vendor (party) ledger     total  (with a bill reference = invoice number)

Tally sign convention in XML: debit = ISDEEMEDPOSITIVE Yes + negative AMOUNT,
credit = ISDEEMEDPOSITIVE No + positive AMOUNT. Every voucher must sum to zero.
"""
import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Invoice, Setting, Vendor

DEFAULTS = {
    "company_name": "",
    "purchase_ledger": "Purchase",
    "cgst_ledger": "Input CGST",
    "sgst_ledger": "Input SGST",
    "igst_ledger": "Input IGST",
    "round_off_ledger": "Round Off",
    "party_group": "Sundry Creditors",
    "create_party_ledgers": True,
    "tally_url": "http://localhost:9000",
}


def get_settings(db: Session) -> dict:
    row = db.get(Setting, "tally")
    return {**DEFAULTS, **(row.value if row and isinstance(row.value, dict) else {})}


def save_settings(db: Session, values: dict) -> dict:
    clean = {k: v for k, v in values.items() if k in DEFAULTS}
    row = db.get(Setting, "tally")
    merged = {**get_settings(db), **clean}
    if row is None:
        db.add(Setting(key="tally", value=merged))
    else:
        row.value = merged
    db.commit()
    return merged


def pending_invoices(db: Session, include_exported: bool = False) -> list[Invoice]:
    q = select(Invoice).where(Invoice.status == "approved").order_by(Invoice.invoice_date, Invoice.id)
    if not include_exported:
        q = q.where(Invoice.tally_exported_at.is_(None))
    return list(db.scalars(q).all())


def _amt(x: float) -> str:
    return f"{x:.2f}"


def _sub(parent, tag, text=None):
    el = ET.SubElement(parent, tag)
    if text is not None:
        el.text = str(text)
    return el


def _entry(parent, ledger: str, amount: float, debit: bool, bill_ref: str | None = None):
    e = _sub(parent, "ALLLEDGERENTRIES.LIST")
    _sub(e, "LEDGERNAME", ledger)
    _sub(e, "ISDEEMEDPOSITIVE", "Yes" if debit else "No")
    _sub(e, "AMOUNT", _amt(-amount if debit else amount))
    if bill_ref:
        b = _sub(e, "BILLALLOCATIONS.LIST")
        _sub(b, "NAME", bill_ref)
        _sub(b, "BILLTYPE", "New Ref")
        _sub(b, "AMOUNT", _amt(amount))
    return e


def party_ledger(db: Session, inv: Invoice) -> str:
    vendor = db.scalar(select(Vendor).where(Vendor.gstin == inv.vendor_gstin)) if inv.vendor_gstin else None
    return (vendor.tally_ledger if vendor and vendor.tally_ledger else None) or inv.vendor_name or "Unknown supplier"


def voucher_lines(inv: Invoice, settings: dict, party: str) -> list[tuple[str, float, bool]]:
    """(ledger, amount, is_debit) for one invoice. Debits and credits always balance."""
    lines = [(settings["purchase_ledger"], round(inv.subtotal or 0, 2), True)]
    for key, ledger in (("cgst", "cgst_ledger"), ("sgst", "sgst_ledger"), ("igst", "igst_ledger")):
        value = round(getattr(inv, key) or 0, 2)
        if value:
            lines.append((settings[ledger], value, True))
    total = round(inv.total or 0, 2)
    debit_sum = round(sum(a for _, a, _ in lines), 2)
    diff = round(total - debit_sum, 2)
    if diff > 0:
        lines.append((settings["round_off_ledger"], diff, True))
    elif diff < 0:
        lines.append((settings["round_off_ledger"], -diff, False))
    lines.append((party, total, False))
    return lines


def build_xml(db: Session, invoices: list[Invoice]) -> bytes:
    settings = get_settings(db)
    env = ET.Element("ENVELOPE")
    header = _sub(env, "HEADER")
    _sub(header, "TALLYREQUEST", "Import Data")
    body = _sub(env, "BODY")
    imp = _sub(body, "IMPORTDATA")
    desc = _sub(imp, "REQUESTDESC")
    _sub(desc, "REPORTNAME", "All Masters")
    if settings["company_name"]:
        sv = _sub(desc, "STATICVARIABLES")
        _sub(sv, "SVCURRENTCOMPANY", settings["company_name"])
    data = _sub(imp, "REQUESTDATA")

    if settings["create_party_ledgers"]:  # create supplier ledgers that may not exist yet
        seen = set()
        for inv in invoices:
            name = party_ledger(db, inv)
            if name in seen:
                continue
            seen.add(name)
            msg = _sub(data, "TALLYMESSAGE")
            led = ET.SubElement(msg, "LEDGER", NAME=name, ACTION="Create")
            names = _sub(led, "NAME.LIST")
            _sub(names, "NAME", name)
            _sub(led, "PARENT", settings["party_group"])
            _sub(led, "ISBILLWISEON", "Yes")
            if inv.vendor_gstin:
                _sub(led, "PARTYGSTIN", inv.vendor_gstin)

    for inv in invoices:
        party = party_ledger(db, inv)
        msg = _sub(data, "TALLYMESSAGE")
        v = ET.SubElement(msg, "VOUCHER", VCHTYPE="Purchase", ACTION="Create", OBJVIEW="Accounting Voucher View")
        _sub(v, "DATE", inv.invoice_date.strftime("%Y%m%d") if inv.invoice_date else "")
        _sub(v, "VOUCHERTYPENAME", "Purchase")
        _sub(v, "VOUCHERNUMBER", inv.invoice_number or str(inv.id))
        _sub(v, "REFERENCE", inv.invoice_number or "")
        _sub(v, "REFERENCEDATE", inv.invoice_date.strftime("%Y%m%d") if inv.invoice_date else "")
        _sub(v, "PARTYLEDGERNAME", party)
        if inv.vendor_gstin:
            _sub(v, "PARTYGSTIN", inv.vendor_gstin)
        _sub(v, "NARRATION", f"Bahi invoice #{inv.id}: {inv.invoice_number} from {inv.vendor_name}")
        for ledger, amount, debit in voucher_lines(inv, settings, party):
            _entry(v, ledger, amount, debit, bill_ref=(inv.invoice_number or str(inv.id)) if ledger == party and not debit else None)

    ET.indent(env)
    return ET.tostring(env, encoding="utf-8", xml_declaration=True)


def parse_response(text: str) -> dict:
    def tag(name):
        m = re.search(rf"<{name}>\s*(-?\d+)\s*</{name}>", text)
        return int(m.group(1)) if m else 0

    errors = re.findall(r"<LINEERROR>(.*?)</LINEERROR>", text, re.S)
    return {"created": tag("CREATED"), "altered": tag("ALTERED"), "errors": tag("ERRORS"),
            "exceptions": tag("EXCEPTIONS"), "line_errors": [e.strip() for e in errors][:10]}


def push_to_tally(url: str, xml: bytes, timeout: float = 15) -> dict:
    req = urllib.request.Request(url, data=xml, headers={"Content-Type": "text/xml; charset=utf-8"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            text = resp.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        raise ConnectionError(
            f"Could not reach Tally at {url}. Is TallyPrime open with a company loaded and its XML server "
            "turned on (port 9000)? You can also download the XML file and import it instead."
        ) from e
    return {**parse_response(text), "raw": text[:2000]}
