"""GSTR-2B reconciliation.

GSTR-2B is the monthly statement on the GST portal that lists the purchase
invoices your suppliers have filed. Input tax credit (ITC) can be claimed
only for invoices that appear there. The accountant downloads it (JSON or
Excel) and uploads it here; we match it against the invoices in Bahi.

Results:
  matched           in both, amounts agree
  mismatch          in both, but taxable value / tax / total differ
  missing_in_2b     in Bahi but not in 2B -> supplier hasn't filed, ITC at risk
  missing_in_books  in 2B but not in Bahi -> invoice never received/uploaded

Matching key: supplier GSTIN + invoice number. Invoice numbers are compared
after normalising ("INV/0458" == "inv-0458"), with a fuzzy fallback.
"""
import json
import re
from dataclasses import asdict, dataclass, field
from datetime import date, datetime
from difflib import SequenceMatcher
from io import BytesIO

from openpyxl import Workbook, load_workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Invoice
from . import gstin as gst
from .locate import indian_format

TOLERANCE = 1.0


@dataclass
class TwoBRecord:
    gstin: str
    trade_name: str | None
    invoice_number: str
    invoice_date: date | None
    taxable: float
    igst: float
    cgst: float
    sgst: float
    total: float


@dataclass
class ParsedTwoB:
    records: list[TwoBRecord]
    period: str | None  # YYYY-MM from the file, if it says
    warnings: list[str] = field(default_factory=list)


class TwoBError(ValueError):
    pass


def norm_number(s: str | None) -> str:
    s = re.sub(r"[^0-9A-Za-z]", "", (s or "")).upper()
    return re.sub(r"(?<=[A-Z])0+(?=\d)", "", s)  # INV0458 -> INV458 (leading zeros after letters)


def _num(v) -> float:
    if v is None or v == "":
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    return float(re.sub(r"[^0-9.\-]", "", str(v)) or 0)


def _date(v) -> date | None:
    if v is None or v == "":
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    for fmt in ("%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d-%b-%Y", "%d-%m-%y"):
        try:
            return datetime.strptime(str(v).strip(), fmt).date()
        except ValueError:
            continue
    return None


# ---------- Parsing ----------

def parse_json(data: bytes) -> ParsedTwoB:
    """GST portal GSTR-2B JSON: data.docdata.b2b[].{ctin, trdnm, inv[].{inum, dt, val, items[]}}"""
    try:
        doc = json.loads(data.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise TwoBError(f"Not a valid JSON file: {e}") from e
    root = doc.get("data", doc)
    docdata = root.get("docdata", root)
    b2b = docdata.get("b2b")
    if b2b is None:
        raise TwoBError("This JSON has no B2B section (data.docdata.b2b). Is it a GSTR-2B file?")

    period = None
    rtn = str(root.get("rtnprd") or doc.get("rtnprd") or "")
    if re.fullmatch(r"\d{6}", rtn):  # MMYYYY
        period = f"{rtn[2:]}-{rtn[:2]}"

    records = []
    for supplier in b2b:
        ctin = gst.normalize(supplier.get("ctin")) or ""
        for inv in supplier.get("inv", []):
            items = inv.get("items") or []

            def total_of(key):
                if key in inv:
                    return _num(inv[key])
                return sum(_num(it.get(key)) for it in items)

            taxable, igst, cgst, sgst = total_of("txval"), total_of("igst"), total_of("cgst"), total_of("sgst")
            records.append(TwoBRecord(
                gstin=ctin, trade_name=supplier.get("trdnm"), invoice_number=str(inv.get("inum", "")),
                invoice_date=_date(inv.get("dt")), taxable=taxable, igst=igst, cgst=cgst, sgst=sgst,
                total=_num(inv.get("val")) or round(taxable + igst + cgst + sgst, 2),
            ))
    return ParsedTwoB(records=records, period=period)


HEADER_KEYS = {
    "gstin": ("gstin",),
    "trade_name": ("trade", "legal name", "supplier name"),
    "invoice_number": ("invoice number", "invoice no", "inum"),
    "invoice_date": ("invoice date", "date"),
    "total": ("invoice value", "inv value"),
    "taxable": ("taxable",),
    "igst": ("integrated", "igst"),
    "cgst": ("central", "cgst"),
    "sgst": ("state/ut", "state", "sgst", "utgst"),
}


def parse_excel(data: bytes) -> ParsedTwoB:
    """GSTR-2B Excel (B2B sheet) or any sheet with similar column names.
    The portal's sheet has a two-row header, so header cells from two rows are combined."""
    try:
        wb = load_workbook(BytesIO(data), data_only=True, read_only=True)
    except Exception as e:  # noqa: BLE001
        raise TwoBError(f"Could not open the Excel file: {e}") from e
    sheet = next((wb[n] for n in wb.sheetnames if n.strip().upper() == "B2B"), wb[wb.sheetnames[0]])
    rows = [list(r) for r in sheet.iter_rows(values_only=True)]

    header_idx = next((i for i, r in enumerate(rows[:15])
                       if any(c and "gstin" in str(c).lower() for c in r)), None)
    if header_idx is None:
        raise TwoBError("Could not find a header row with a 'GSTIN' column.")
    width = max(len(r) for r in rows)
    head = [" ".join(str(rows[j][k] or "") for j in (header_idx, header_idx + 1) if j < len(rows) and k < len(rows[j])).lower()
            for k in range(width)]

    cols: dict[str, int] = {}
    for key, needles in HEADER_KEYS.items():
        for k, h in enumerate(head):
            if k in cols.values():
                continue
            if any(n in h for n in needles):
                if key == "invoice_date" and "number" in h:
                    continue
                cols[key] = k
                break
    for need in ("gstin", "invoice_number"):
        if need not in cols:
            raise TwoBError(f"Could not find the '{need.replace('_', ' ')}' column.")

    records = []
    for r in rows[header_idx + 1:]:
        g = gst.normalize(str(r[cols["gstin"]]) if cols["gstin"] < len(r) and r[cols["gstin"]] else None)
        if not g or not gst.GSTIN_RE.match(g):
            continue  # second header row, blank or summary rows

        def get(key):
            k = cols.get(key)
            return r[k] if k is not None and k < len(r) else None

        taxable, igst, cgst, sgst = (_num(get(k)) for k in ("taxable", "igst", "cgst", "sgst"))
        records.append(TwoBRecord(
            gstin=g, trade_name=get("trade_name"), invoice_number=str(get("invoice_number") or ""),
            invoice_date=_date(get("invoice_date")), taxable=taxable, igst=igst, cgst=cgst, sgst=sgst,
            total=_num(get("total")) or round(taxable + igst + cgst + sgst, 2),
        ))
    return ParsedTwoB(records=records, period=None)


def parse_file(filename: str, data: bytes) -> ParsedTwoB:
    name = filename.lower()
    if name.endswith(".json"):
        parsed = parse_json(data)
    elif name.endswith((".xlsx", ".xlsm")):
        parsed = parse_excel(data)
    else:
        raise TwoBError("Upload the GSTR-2B as .json or .xlsx")
    if not parsed.records:
        raise TwoBError("No B2B invoices found in this file.")
    return parsed


def infer_period(parsed: ParsedTwoB) -> str:
    if parsed.period:
        return parsed.period
    months = [r.invoice_date.strftime("%Y-%m") for r in parsed.records if r.invoice_date]
    return max(set(months), key=months.count) if months else date.today().strftime("%Y-%m")


# ---------- Matching ----------

def _amounts_inv(inv: Invoice) -> dict:
    return {"taxable": inv.subtotal or 0, "igst": inv.igst or 0, "cgst": inv.cgst or 0, "sgst": inv.sgst or 0,
            "total": inv.total or 0}


def _amounts_2b(r: TwoBRecord) -> dict:
    return {"taxable": r.taxable, "igst": r.igst, "cgst": r.cgst, "sgst": r.sgst, "total": r.total}


def _tax(a: dict) -> float:
    return a["igst"] + a["cgst"] + a["sgst"]


def books_for_period(db: Session, period: str) -> list[Invoice]:
    y, m = (int(x) for x in period.split("-"))
    start = date(y, m, 1)
    end = date(y + (m == 12), m % 12 + 1, 1)
    return list(db.scalars(
        select(Invoice).where(Invoice.invoice_date >= start, Invoice.invoice_date < end,
                              Invoice.status.in_(["approved", "needs_review"]))
        .order_by(Invoice.invoice_date, Invoice.id)
    ).all())


def reconcile(books: list[Invoice], twob: list[TwoBRecord]) -> tuple[dict, list[dict]]:
    rows: list[dict] = []
    unmatched_books = {inv.id: inv for inv in books}
    by_key: dict[tuple, Invoice] = {}
    for inv in books:
        by_key.setdefault((inv.vendor_gstin, norm_number(inv.invoice_number)), inv)

    for rec in twob:
        inv = by_key.get((rec.gstin, norm_number(rec.invoice_number)))
        if inv is not None and inv.id not in unmatched_books:
            inv = None
        note = None
        if inv is None:  # fuzzy: same supplier, similar number, or same amount within 3 days
            best, best_score = None, 0.0
            for cand in unmatched_books.values():
                if cand.vendor_gstin != rec.gstin:
                    continue
                score = SequenceMatcher(None, norm_number(cand.invoice_number), norm_number(rec.invoice_number)).ratio()
                same_amount = abs((cand.total or 0) - rec.total) <= TOLERANCE
                close_date = (cand.invoice_date and rec.invoice_date
                              and abs((cand.invoice_date - rec.invoice_date).days) <= 3)
                if same_amount and close_date:
                    score = max(score, 0.9)
                if score > best_score:
                    best, best_score = cand, score
            if best is not None and best_score >= 0.8:
                inv = best
                note = "Matched by similar invoice number / same amount"
        two = _amounts_2b(rec)
        if inv is None:
            rows.append({"status": "missing_in_books", "gstin": rec.gstin, "vendor": rec.trade_name,
                         "invoice_number_books": None, "invoice_number_2b": rec.invoice_number,
                         "date": rec.invoice_date.isoformat() if rec.invoice_date else None,
                         "books": None, "twob": two, "diffs": [], "invoice_id": None,
                         "note": "In GSTR-2B but not uploaded to Bahi"})
            continue
        unmatched_books.pop(inv.id, None)
        mine = _amounts_inv(inv)
        labels = {"taxable": "Taxable value", "igst": "IGST", "cgst": "CGST", "sgst": "SGST", "total": "Total"}
        diffs = [f"{labels[k]}: ₹{indian_format(mine[k])} in books vs ₹{indian_format(two[k])} in 2B"
                 for k in labels if abs(mine[k] - two[k]) > TOLERANCE]
        rows.append({"status": "mismatch" if diffs else "matched", "gstin": rec.gstin,
                     "vendor": inv.vendor_name or rec.trade_name,
                     "invoice_number_books": inv.invoice_number, "invoice_number_2b": rec.invoice_number,
                     "date": (inv.invoice_date or rec.invoice_date).isoformat() if (inv.invoice_date or rec.invoice_date) else None,
                     "books": mine, "twob": two, "diffs": diffs, "invoice_id": inv.id, "note": note})

    for inv in unmatched_books.values():
        mine = _amounts_inv(inv)
        rows.append({"status": "missing_in_2b", "gstin": inv.vendor_gstin, "vendor": inv.vendor_name,
                     "invoice_number_books": inv.invoice_number, "invoice_number_2b": None,
                     "date": inv.invoice_date.isoformat() if inv.invoice_date else None,
                     "books": mine, "twob": None, "diffs": [], "invoice_id": inv.id,
                     "note": "Supplier has not filed this invoice: input tax credit at risk"})

    order = {"mismatch": 0, "missing_in_2b": 1, "missing_in_books": 2, "matched": 3}
    rows.sort(key=lambda r: (order[r["status"]], r["date"] or ""))

    def count(s):
        return sum(1 for r in rows if r["status"] == s)

    summary = {
        "matched": count("matched"),
        "mismatch": count("mismatch"),
        "missing_in_2b": count("missing_in_2b"),
        "missing_in_books": count("missing_in_books"),
        "itc_in_2b": round(sum(_tax(r["twob"]) for r in rows if r["twob"]), 2),
        "itc_matched": round(sum(_tax(r["twob"]) for r in rows if r["status"] == "matched"), 2),
        "itc_at_risk": round(sum(_tax(r["books"]) for r in rows if r["status"] == "missing_in_2b"), 2),
        "books_count": len(books),
        "twob_count": len(twob),
    }
    return summary, rows


def export_xlsx(summary: dict, rows: list[dict], period: str) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Reconciliation"
    labels = {"matched": "Matched", "mismatch": "Mismatch", "missing_in_2b": "Missing in 2B",
              "missing_in_books": "Missing in books"}
    ws.append([f"GSTR-2B reconciliation for {period}"])
    ws.append([f"Matched {summary['matched']} · Mismatch {summary['mismatch']} · Missing in 2B "
               f"{summary['missing_in_2b']} · Missing in books {summary['missing_in_books']} · "
               f"ITC at risk ₹{summary['itc_at_risk']:,.2f}"])
    ws.append([])
    ws.append(["Status", "Supplier GSTIN", "Supplier", "Invoice no (books)", "Invoice no (2B)", "Date",
               "Taxable (books)", "Tax (books)", "Total (books)", "Taxable (2B)", "Tax (2B)", "Total (2B)", "Differences"])
    for r in rows:
        b, t = r["books"], r["twob"]
        ws.append([labels[r["status"]], r["gstin"], r["vendor"], r["invoice_number_books"], r["invoice_number_2b"],
                   r["date"], b and b["taxable"], b and round(_tax(b), 2), b and b["total"],
                   t and t["taxable"], t and round(_tax(t), 2), t and t["total"], "; ".join(r["diffs"]) or r["note"]])
    for col in "GHIJKL":
        for cell in ws[col][4:]:
            cell.number_format = "#,##,##0.00"
    for column in ws.iter_cols(min_row=4):
        ws.column_dimensions[column[0].column_letter].width = min(max(len(str(c.value or "")) for c in column) + 2, 50)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def records_as_dicts(parsed: ParsedTwoB) -> list[dict]:
    return [{**asdict(r), "invoice_date": r.invoice_date.isoformat() if r.invoice_date else None} for r in parsed.records]
