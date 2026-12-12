"""Find WHERE each extracted value sits on the original PDF page.

Feature: click "Total" on the review screen -> a box lights up around the
total on the invoice image.

How: a digital PDF knows the exact position of every word. We search the
page's words for the value we extracted (in the formats invoices usually
print it) and return the box as fractions of the page size (0..1), so the
frontend can draw it over the page image at any zoom.

Scanned PDFs have no word positions, so boxes are not available for them.
"""
import re
from dataclasses import dataclass
from datetime import date

import pdfplumber

from ..models import Invoice

MAX_PAGES = 5
LINE_TOLERANCE = 3.0  # points: words this close vertically are "on the same line"

# Words that usually sit on the same line as each money field
LABELS = {
    "subtotal": {"subtotal", "sub-total", "taxable", "sub"},
    "cgst": {"cgst"},
    "sgst": {"sgst", "utgst"},
    "igst": {"igst"},
    "total": {"total", "grand", "payable", "amount"},
}


@dataclass
class Word:
    page: int
    text: str
    norm: str
    x0: float
    x1: float
    top: float
    bottom: float
    pw: float
    ph: float


def _norm(text: str) -> str:
    t = text.strip().lower()
    t = re.sub(r"^(₹|rs\.?|inr)", "", t)
    return t.strip(" ,:;()")


def indian_format(v: float) -> str:
    """12345678.5 -> 1,23,45,678.50"""
    neg = v < 0
    whole, frac = f"{abs(v):.2f}".split(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups + [tail])
    return ("-" if neg else "") + whole + "." + frac


def money_variants(v: float) -> set[str]:
    out = {f"{v:,.2f}", f"{v:.2f}", indian_format(v)}
    if float(v).is_integer():
        out |= {f"{int(v):,}", str(int(v)), indian_format(v)[:-3]}
    return out


def date_variants(d: date) -> set[str]:
    fmts = ["%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%Y-%m-%d", "%d-%b-%Y", "%d-%m-%y", "%d/%m/%y"]
    return {d.strftime(f).lower() for f in fmts}


def read_words(path: str) -> list[Word]:
    words: list[Word] = []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages[:MAX_PAGES], start=1):
            for w in page.extract_words(keep_blank_chars=False, use_text_flow=False):
                words.append(Word(i, w["text"], _norm(w["text"]), w["x0"], w["x1"], w["top"], w["bottom"],
                                  float(page.width), float(page.height)))
    return words


def _box(ws: list[Word]) -> dict:
    x0, x1 = min(w.x0 for w in ws), max(w.x1 for w in ws)
    top, bottom = min(w.top for w in ws), max(w.bottom for w in ws)
    p = ws[0]
    return {"page": p.page, "x": x0 / p.pw, "y": top / p.ph, "w": (x1 - x0) / p.pw, "h": (bottom - top) / p.ph}


def _same_line(words: list[Word], w: Word) -> list[Word]:
    return [o for o in words if o.page == w.page and abs(o.top - w.top) <= LINE_TOLERANCE]


def find_sequence(words: list[Word], value: str) -> list[Word] | None:
    """Find consecutive words that spell `value` (case-insensitive, ignoring punctuation at edges)."""
    tokens = [_norm(t) for t in value.split() if _norm(t)]
    if not tokens:
        return None
    for i in range(len(words) - len(tokens) + 1):
        chunk = words[i:i + len(tokens)]
        if all(c.norm == t for c, t in zip(chunk, tokens)) and len({c.page for c in chunk}) == 1:
            return chunk
    # Value glued to its label, e.g. "No:INV-1" or "GSTIN:29ABC..."
    if len(tokens) == 1:
        for w in words:
            if w.norm.endswith(tokens[0]) and len(tokens[0]) >= 6:
                return [w]
    return None


def find_money(words: list[Word], value: float, field: str | None = None, near: list[Word] | None = None) -> list[Word] | None:
    variants = money_variants(value)
    hits = [w for w in words if w.norm in variants]
    if not hits:
        return None
    if near:  # e.g. an item's amount must be on the same line as its description
        anchor = near[0]
        same = [h for h in hits if h.page == anchor.page and abs(h.top - anchor.top) <= LINE_TOLERANCE]
        return [same[-1]] if same else None
    if field in LABELS:
        labelled = [h for h in hits if any(o.norm in LABELS[field] for o in _same_line(words, h))]
        if field == "total":  # "Subtotal" must not count as "Total"
            labelled = [h for h in labelled if not any(o.norm.startswith("sub") for o in _same_line(words, h))] or labelled
        if labelled:
            return [labelled[-1]]
    return [hits[-1]]  # totals usually come last on the page


def locate_fields(inv: Invoice) -> dict:
    if inv.extraction_method == "vision":
        return {"available": False, "reason": "Scanned invoice: word positions are not available.", "fields": {}, "items": []}
    try:
        words = read_words(inv.file_path)
    except Exception as e:  # noqa: BLE001
        return {"available": False, "reason": f"Could not read the PDF: {e}", "fields": {}, "items": []}
    if not words:
        return {"available": False, "reason": "No text layer in this PDF.", "fields": {}, "items": []}

    fields: dict[str, dict] = {}

    def put(name: str, found: list[Word] | None):
        if found:
            fields[name] = _box(found)

    for name in ("vendor_name", "buyer_name", "vendor_gstin", "buyer_gstin", "invoice_number"):
        value = getattr(inv, name)
        if value:
            put(name, find_sequence(words, str(value)))
    if inv.invoice_date:
        variants = date_variants(inv.invoice_date)
        hit = next((w for w in words if w.norm in variants), None)
        put("invoice_date", [hit] if hit else None)
    for name in ("subtotal", "cgst", "sgst", "igst", "total"):
        value = getattr(inv, name)
        if value:
            put(name, find_money(words, float(value), name))

    items = []
    for i, item in enumerate(inv.items):
        desc = find_sequence(words, item.description)
        amount = find_money(words, item.amount, near=desc) if desc else None
        entry = {"index": i}
        if desc:
            entry["description"] = _box(desc)
        if amount:
            entry["amount"] = _box(amount)
        items.append(entry)

    return {"available": True, "reason": None, "fields": fields, "items": items}
