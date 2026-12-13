"""Generate realistic sample GST invoices for testing.

Run:  python scripts/make_samples.py
Creates PDFs in ./samples:
  01_clean_same_state.pdf       -> should be APPROVED
  02_clean_inter_state.pdf      -> should be APPROVED
  03_items_dont_add_up.pdf      -> NEEDS REVIEW (math error)
  04_wrong_gst_type.pdf         -> NEEDS REVIEW (CGST+SGST across states)
  05_bad_gstin.pdf              -> NEEDS REVIEW (GSTIN checksum wrong)
  06_scanned_copy.pdf           -> image-only PDF: needs a real LLM (vision)
"""
import sys
from pathlib import Path

import pymupdf
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.gstin import checksum_char  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "samples"


def gstin(state: str, pan: str, entity: str = "1") -> str:
    first14 = f"{state}{pan}{entity}Z"
    return first14 + checksum_char(first14)


SELLERS = {
    "ka": ("Shree Balaji Distributors", "No. 14, 2nd Cross, Chickpet, Bengaluru 560053", gstin("29", "AAKFS4821M")),
    "mh": ("Western Packaging Industries", "Plot 22, MIDC Bhosari, Pune 411026", gstin("27", "AABCW7350R")),
    "ka2": ("Nandi Office Supplies", "88 Residency Road, Bengaluru 560025", gstin("29", "AFNPN2214K")),
    "tn": ("Kaveri Electricals", "12 Ritchie Street, Chennai 600002", gstin("33", "AAGFK9087C")),
}
BUYER = ("Prajapat Traders", "41 Jayanagar 4th Block, Bengaluru 560011", gstin("29", "AYPPP1234Q"))


def money(x: float) -> str:
    return f"{x:,.2f}"


def draw_invoice(path: Path, seller, inv_no, inv_date, items, tax_mode, subtotal_override=None,
                 seller_gstin_override=None):
    s_name, s_addr, s_gstin = seller
    if seller_gstin_override:
        s_gstin = seller_gstin_override
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    x0, y = 18 * mm, h - 22 * mm

    c.setFont("Helvetica-Bold", 18)
    c.drawString(x0, y, "TAX INVOICE")
    y -= 12 * mm

    c.setFont("Helvetica-Bold", 11)
    c.drawString(x0, y, f"Seller: {s_name}")
    c.setFont("Helvetica", 10)
    y -= 5 * mm
    c.drawString(x0, y, s_addr)
    y -= 5 * mm
    c.drawString(x0, y, f"Seller GSTIN: {s_gstin}")
    y -= 10 * mm

    c.setFont("Helvetica-Bold", 11)
    c.drawString(x0, y, f"Buyer: {BUYER[0]}")
    c.setFont("Helvetica", 10)
    y -= 5 * mm
    c.drawString(x0, y, BUYER[1])
    y -= 5 * mm
    c.drawString(x0, y, f"Buyer GSTIN: {BUYER[2]}")
    y -= 10 * mm

    c.drawString(x0, y, f"Invoice No: {inv_no}")
    y -= 5 * mm
    c.drawString(x0, y, f"Invoice Date: {inv_date}")
    y -= 10 * mm

    cols = [x0, x0 + 10 * mm, x0 + 85 * mm, x0 + 110 * mm, x0 + 130 * mm, x0 + 155 * mm]
    c.setFillColor(colors.HexColor("#EDEAE2"))
    c.rect(x0 - 2 * mm, y - 2 * mm, 178 * mm, 7 * mm, stroke=0, fill=1)
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 10)
    for col, label in zip(cols, ["#", "Description", "HSN", "Qty", "Rate", "Amount"]):
        c.drawString(col, y, label)
    y -= 8 * mm
    c.setFont("Helvetica", 10)
    subtotal = 0.0
    for n, (desc, hsn, qty, rate) in enumerate(items, start=1):
        amount = qty * rate
        subtotal += amount
        for col, val in zip(cols, [str(n), desc, hsn, f"{qty:g}", money(rate), money(amount)]):
            c.drawString(col, y, val)
        y -= 6 * mm
    if subtotal_override is not None:
        subtotal = subtotal_override

    y -= 4 * mm
    c.line(x0, y + 3 * mm, x0 + 175 * mm, y + 3 * mm)
    lines = [("Subtotal", subtotal)]
    tax = 0.0
    if tax_mode == "intra":
        half = round(subtotal * 0.09, 2)
        lines += [("CGST @ 9%", half), ("SGST @ 9%", half)]
        tax = 2 * half
    else:
        igst = round(subtotal * 0.18, 2)
        lines += [("IGST @ 18%", igst)]
        tax = igst
    lines.append(("Total", subtotal + tax))
    for label, val in lines:
        bold = label == "Total"
        c.setFont("Helvetica-Bold" if bold else "Helvetica", 11 if bold else 10)
        c.drawString(cols[3], y, label)
        c.drawString(cols[5], y, money(val))
        y -= 6 * mm

    y -= 10 * mm
    c.setFont("Helvetica-Oblique", 9)
    c.setFillColor(colors.HexColor("#555555"))
    c.drawString(x0, y, "This is a computer generated invoice. Sample data for testing.")
    c.save()


def make_scanned_copy(src: Path, dst: Path):
    """Turn a digital PDF into an image-only PDF, like a scan."""
    with pymupdf.open(str(src)) as doc, pymupdf.open() as out:
        for page in doc:
            pix = page.get_pixmap(dpi=110)
            new = out.new_page(width=page.rect.width, height=page.rect.height)
            new.insert_image(new.rect, stream=pix.tobytes("png"))
        out.save(str(dst))


def main():
    OUT.mkdir(exist_ok=True)
    draw_invoice(OUT / "01_clean_same_state.pdf", SELLERS["ka"], "SBD/2026/1187", "02-12-2026", [
        ("Basmati Rice 25kg bag", "1006", 20, 1850.0),
        ("Toor Dal 1kg pack", "0713", 50, 142.0),
        ("Sunflower Oil 15L tin", "1512", 6, 2150.0),
    ], "intra")
    draw_invoice(OUT / "02_clean_inter_state.pdf", SELLERS["mh"], "WPI-24-0932", "04-12-2026", [
        ("Corrugated Box 5-ply", "4819", 400, 38.5),
        ("BOPP Tape 48mm", "3919", 120, 42.0),
    ], "inter")
    draw_invoice(OUT / "03_items_dont_add_up.pdf", SELLERS["ka2"], "NOS-5521", "05-12-2026", [
        ("A4 Copier Paper 75gsm ream", "4802", 30, 245.0),
        ("Ball Pen box of 50", "9608", 10, 310.0),
        ("Stapler HD-45", "8472", 5, 185.0),
    ], "intra", subtotal_override=11500.0)
    draw_invoice(OUT / "04_wrong_gst_type.pdf", SELLERS["tn"], "KE/26/0441", "06-12-2026", [
        ("LED Panel Light 18W", "9405", 40, 465.0),
        ("Copper Wire 1.5 sqmm 90m", "8544", 8, 1720.0),
    ], "intra")
    bad = SELLERS["ka"][2][:-1] + ("A" if SELLERS["ka"][2][-1] != "A" else "B")
    draw_invoice(OUT / "05_bad_gstin.pdf", SELLERS["ka"], "SBD/2026/1203", "07-12-2026", [
        ("Sugar 50kg bag", "1701", 10, 2240.0),
    ], "intra", seller_gstin_override=bad)
    make_scanned_copy(OUT / "01_clean_same_state.pdf", OUT / "06_scanned_copy.pdf")
    for p in sorted(OUT.glob("*.pdf")):
        print("wrote", p.name)


if __name__ == "__main__":
    main()
