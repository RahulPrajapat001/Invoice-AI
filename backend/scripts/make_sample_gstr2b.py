"""Generate a sample GSTR-2B (Dec 2026) that matches the sample + test invoices.

Run:  python scripts/make_sample_gstr2b.py
Writes test_invoices/sample_gstr2b_dec2026.json (GST portal JSON format)
   and test_invoices/sample_gstr2b_dec2026.xlsx (portal-style Excel, B2B sheet).

Upload samples/01-05 and test_invoices/T1-T4 first, then upload this file on the
Reconcile page. Expected result:
  Matched (4):          01 Shree Balaji, 02 Western Packaging (number written differently),
                        T1 Malnad Spices, T2 Tapti Textiles (number has an extra zero)
  Mismatch (3):         03 Nandi (2B has the correct subtotal), T3 Hubballi, T4 Marina (total differs)
  Missing in 2B (2):    04 Kaveri, 05 Shree Balaji with a misread GSTIN   -> ITC at risk
  Missing in books (1): Deccan Logistics (never uploaded)
"""
import json
import sys
from pathlib import Path

from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.make_samples import SELLERS  # noqa: E402
from scripts.make_test_invoices import VENDORS, gstin  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "test_invoices"

# (gstin, trade name, invoice number as the supplier filed it, date, taxable, igst, cgst, sgst)
ROWS = [
    (SELLERS["ka"][2], SELLERS["ka"][0], "SBD/2026/1187", "02-12-2026", 57000.00, 0, 5130.00, 5130.00),
    (SELLERS["mh"][2], SELLERS["mh"][0], "WPI/24/0932", "04-12-2026", 20440.00, 3679.20, 0, 0),
    (SELLERS["ka2"][2], SELLERS["ka2"][0], "NOS-5521", "05-12-2026", 11375.00, 0, 1023.75, 1023.75),
    (VENDORS["malnad"][2], VENDORS["malnad"][0], "MSD/26-27/0458", "08-12-2026", 55780.00, 0, 1394.50, 1394.50),
    (VENDORS["surat"][2], VENDORS["surat"][0], "TT/GJ/2026/03371", "09-12-2026", 61600.00, 3080.00, 0, 0),
    (VENDORS["hubli"][2], VENDORS["hubli"][0], "HHM-7782", "10-12-2026", 22300.00, 0, 2007.00, 2007.00),
    (VENDORS["chennai"][2], VENDORS["chennai"][0], "MSC/0926", "10-12-2026", 15350.00, 2763.00, 0, 0),
    (gstin("29", "AADFD6620L"), "Deccan Logistics", "DL/1123", "11-12-2026", 8000.00, 0, 720.00, 720.00),
]


def main():
    OUT.mkdir(exist_ok=True)
    suppliers: dict[str, dict] = {}
    for g, name, inum, dt, txval, igst, cgst, sgst in ROWS:
        sup = suppliers.setdefault(g, {"ctin": g, "trdnm": name, "supfildt": "11-12-2026", "supprd": "122026", "inv": []})
        sup["inv"].append({
            "inum": inum, "typ": "R", "dt": dt, "val": round(txval + igst + cgst + sgst, 2), "pos": g[:2] if igst == 0 else "29",
            "rev": "N", "itcavl": "Y", "rsn": "", "diffprcnt": 1, "srctyp": "",
            "items": [{"num": 1, "rt": round((igst + cgst + sgst) / txval * 100), "txval": txval,
                       "igst": igst, "cgst": cgst, "sgst": sgst, "cess": 0}],
        })
    doc = {"chksum": "sample", "data": {"gstin": "29AYPPP1234Q1ZL", "rtnprd": "122026", "version": "1.0",
                                         "gendt": "14-01-2027", "docdata": {"b2b": list(suppliers.values())}}}
    (OUT / "sample_gstr2b_dec2026.json").write_text(json.dumps(doc, indent=2))

    wb = Workbook()
    ws = wb.active
    ws.title = "B2B"
    ws.append(["Goods and Services Tax - GSTR 2B"])
    ws.append(["Taxable inward supplies received from registered persons (SAMPLE)"])
    ws.append(["GSTIN of supplier", "Trade/Legal name", "Invoice Details", None, None, None, "Place of supply",
               "Supply Attract Reverse Charge", "Taxable Value (₹)", "Tax Amount", None, None, None])
    ws.append([None, None, "Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)", None, None, None,
               "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)"])
    for g, name, inum, dt, txval, igst, cgst, sgst in ROWS:
        ws.append([g, name, inum, "Regular", dt, round(txval + igst + cgst + sgst, 2), "Karnataka", "No",
                   txval, igst, cgst, sgst, 0])
    wb.save(OUT / "sample_gstr2b_dec2026.xlsx")
    print("wrote sample_gstr2b_dec2026.json and .xlsx")


if __name__ == "__main__":
    main()
