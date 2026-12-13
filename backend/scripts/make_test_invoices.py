"""Generate 5 extra test invoices with different designs and test cases.

Run:  python scripts/make_test_invoices.py
Output: ./test_invoices/

All businesses are fictional and every page is marked "SAMPLE - FOR TESTING".
Text labels follow the same pattern as ./samples, so demo mode can read them too.

  T1_clean_many_items.pdf   Karnataka -> Karnataka, 8 lines, CGST+SGST      -> Verified
  T2_clean_gujarat.pdf      Gujarat -> Karnataka, IGST                       -> Verified
  T3_line_math_error.pdf    one line's amount is wrong (qty x rate)          -> Check
  T4_total_mismatch.pdf     grand total doesn't equal subtotal + GST         -> Check
  T5_duplicate_of_T1.pdf    same vendor GSTIN + invoice no as T1             -> Check (upload after T1)
"""
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.gstin import checksum_char  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "test_invoices"


def gstin(state: str, pan: str) -> str:
    first14 = f"{state}{pan}1Z"
    return first14 + checksum_char(first14)


def money(x: float) -> str:
    return f"{x:,.2f}"


BUYER = ("Prajapat Traders", "41 Jayanagar 4th Block, Bengaluru 560011", gstin("29", "AYPPP1234Q"))

VENDORS = {
    "malnad": ("Malnad Spices & Dry Fruits", "22 Mysore Road, Bengaluru 560026", gstin("29", "AAMFM5562H"),
               "#2F5D50"),
    "surat": ("Tapti Textiles Pvt Ltd", "Ring Road, Surat, Gujarat 395002", gstin("24", "AACCT8841B"),
              "#7A2E3A"),
    "hubli": ("Hubballi Hardware Mart", "Station Road, Hubballi 580020", gstin("29", "ABHFH3390D"),
              "#8A5A12"),
    "chennai": ("Marina Stationery Co", "45 Mount Road, Chennai 600002", gstin("33", "AAQFM7015P"),
                "#23466E"),
}


def draw(path: Path, vendor_key: str, inv_no: str, inv_date: str, lines, tax: str,
         wrong_amount_line: int | None = None, total_override: float | None = None):
    """lines: (description, hsn, qty, rate, gst_rate). tax: 'intra' or 'inter'."""
    name, addr, g, accent = VENDORS[vendor_key]
    c = canvas.Canvas(str(path), pagesize=A4)
    W, H = A4
    x0 = 18 * mm
    acc = colors.HexColor(accent)

    # Header band with a simple monogram (fictional brand)
    c.setFillColor(acc)
    c.rect(0, H - 34 * mm, W, 34 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.circle(x0 + 7 * mm, H - 17 * mm, 7 * mm, stroke=0, fill=1)
    c.setFillColor(acc)
    c.setFont("Helvetica-Bold", 13)
    c.drawCentredString(x0 + 7 * mm, H - 19 * mm, "".join(w[0] for w in name.split()[:2]))
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 16)
    c.drawRightString(W - x0, H - 15 * mm, "TAX INVOICE")
    c.setFont("Helvetica", 8)
    c.drawRightString(W - x0, H - 21 * mm, "SAMPLE - FOR TESTING ONLY")

    y = H - 46 * mm
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(x0, y, f"Seller: {name}")
    c.setFont("Helvetica", 9.5)
    c.drawString(x0, y - 5 * mm, addr)
    c.drawString(x0, y - 10 * mm, f"Seller GSTIN: {g}")

    c.setFont("Helvetica-Bold", 11)
    c.drawString(x0, y - 20 * mm, f"Buyer: {BUYER[0]}")
    c.setFont("Helvetica", 9.5)
    c.drawString(x0, y - 25 * mm, BUYER[1])
    c.drawString(x0, y - 30 * mm, f"Buyer GSTIN: {BUYER[2]}")

    c.drawString(x0, y - 40 * mm, f"Invoice No: {inv_no}")
    c.drawString(x0, y - 45 * mm, f"Invoice Date: {inv_date}")

    # Items table
    y -= 57 * mm
    cols = [x0, x0 + 9 * mm, x0 + 84 * mm, x0 + 106 * mm, x0 + 124 * mm, x0 + 152 * mm]
    c.setFillColor(acc)
    c.rect(x0 - 2 * mm, y - 2.5 * mm, 178 * mm, 7.5 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9.5)
    for col, label in zip(cols, ["#", "Description", "HSN", "Qty", "Rate", "Amount"]):
        c.drawString(col, y, label)
    c.setFillColor(colors.black)
    c.setFont("Helvetica", 9.5)
    y -= 8 * mm

    subtotal = 0.0
    tax_total = 0.0
    for n, (desc, hsn, qty, rate, gst_rate) in enumerate(lines, start=1):
        amount = round(qty * rate, 2)
        subtotal += amount
        tax_total += amount * gst_rate
        printed = amount + 900.0 if wrong_amount_line == n else amount
        if n % 2 == 0:
            c.setFillColor(colors.HexColor("#F4F1EA"))
            c.rect(x0 - 2 * mm, y - 2 * mm, 178 * mm, 6.5 * mm, stroke=0, fill=1)
            c.setFillColor(colors.black)
        for col, val in zip(cols, [str(n), desc, hsn, f"{qty:g}", money(rate), money(printed)]):
            c.drawString(col, y, val)
        y -= 6.5 * mm
    if wrong_amount_line:
        subtotal += 900.0  # vendor added the wrong line amount into the subtotal too

    tax_total = round(tax_total if not wrong_amount_line else subtotal * lines[0][4], 2)
    y -= 4 * mm
    c.setStrokeColor(acc)
    c.line(x0, y + 3 * mm, x0 + 175 * mm, y + 3 * mm)
    rows = [("Subtotal", subtotal)]
    if tax == "intra":
        half = round(tax_total / 2, 2)
        rows += [("CGST", half), ("SGST", half)]
        tax_total = 2 * half
    else:
        rows += [("IGST", tax_total)]
    rows.append(("Total", total_override if total_override is not None else subtotal + tax_total))
    for label, val in rows:
        bold = label == "Total"
        c.setFont("Helvetica-Bold" if bold else "Helvetica", 11 if bold else 9.5)
        c.drawString(cols[3], y, label)
        c.drawString(cols[5], y, money(val))
        y -= 6 * mm

    c.setFont("Helvetica-Oblique", 8)
    c.setFillColor(colors.HexColor("#666666"))
    c.drawString(x0, 18 * mm, "Fictional business. Generated for software testing; not a real tax document.")
    c.save()


def main():
    OUT.mkdir(exist_ok=True)
    t1_lines = [
        ("Cardamom 8mm 1kg", "0908", 5, 2850.0, 0.05),
        ("Black Pepper 500g", "0904", 20, 410.0, 0.05),
        ("Cashew W320 1kg", "0801", 10, 980.0, 0.05),
        ("Almonds California 1kg", "0802", 8, 1120.0, 0.05),
        ("Cloves 250g", "0907", 12, 360.0, 0.05),
        ("Cinnamon Sticks 250g", "0906", 15, 140.0, 0.05),
        ("Turmeric Powder 1kg", "0910", 25, 190.0, 0.05),
        ("Raisins Golden 1kg", "0806", 10, 340.0, 0.05),
    ]
    draw(OUT / "T1_clean_many_items.pdf", "malnad", "MSD/26-27/0458", "08-12-2026", t1_lines, "intra")
    draw(OUT / "T2_clean_gujarat.pdf", "surat", "TT/GJ/2026/3371", "09-12-2026", [
        ("Cotton Bedsheet Double", "6304", 60, 420.0, 0.05),
        ("Polyester Curtain 7ft", "6303", 40, 385.0, 0.05),
        ("Bath Towel 500 GSM", "6302", 100, 210.0, 0.05),
    ], "inter")
    draw(OUT / "T3_line_math_error.pdf", "hubli", "HHM-7782", "10-12-2026", [
        ("PVC Pipe 1 inch 6m", "3917", 25, 310.0, 0.18),
        ("Ball Valve 1 inch", "8481", 30, 245.0, 0.18),
        ("Wall Putty 20kg", "3214", 10, 720.0, 0.18),
    ], "intra", wrong_amount_line=2)
    draw(OUT / "T4_total_mismatch.pdf", "chennai", "MSC/0926", "10-12-2026", [
        ("Spiral Notebook A5", "4820", 200, 48.0, 0.18),
        ("Whiteboard Marker set", "9608", 50, 115.0, 0.18),
    ], "inter", total_override=17900.0)
    draw(OUT / "T5_duplicate_of_T1.pdf", "malnad", "MSD/26-27/0458", "08-12-2026", t1_lines[:6], "intra")
    for p in sorted(OUT.glob("*.pdf")):
        print("wrote", p.name)


if __name__ == "__main__":
    main()
