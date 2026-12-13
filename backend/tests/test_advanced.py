"""Tests for the 5 advanced features + database upgrade from the previous version."""
import shutil
import sqlite3
import tempfile
import threading
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.main import app
from app.worker import run_once
from conftest import SAMPLES, TEST_INVOICES


def upload(client, *paths):
    ids = []
    for p in paths:
        r = client.post("/api/invoices/upload", files=[("files", (p.name, p.read_bytes(), "application/pdf"))])
        assert r.status_code == 200, r.text
        ids.append(r.json()[0]["id"])
        run_once()
    return ids


# ---------- 1. Highlight boxes ----------

def test_highlight_boxes():
    with TestClient(app) as c:
        (i,) = upload(c, SAMPLES / "01_clean_same_state.pdf")
        b = c.get(f"/api/invoices/{i}/boxes").json()
        assert b["available"]
        f = b["fields"]
        for key in ("vendor_name", "vendor_gstin", "invoice_number", "invoice_date", "subtotal", "cgst", "sgst", "total"):
            assert key in f, key
            assert 0 <= f[key]["x"] < 1 and 0 <= f[key]["y"] < 1 and f[key]["page"] == 1
        # CGST, SGST, subtotal and total are on different lines, top to bottom
        assert f["subtotal"]["y"] < f["cgst"]["y"] < f["sgst"]["y"] < f["total"]["y"]
        assert all("amount" in it and "description" in it for it in b["items"])

        # Boxes follow human edits: after fixing the subtotal on invoice 03 the new value is not on the page
        (j,) = upload(c, SAMPLES / "03_items_dont_add_up.pdf")
        assert "subtotal" in c.get(f"/api/invoices/{j}/boxes").json()["fields"]
        c.patch(f"/api/invoices/{j}", json={"subtotal": 11375.0})
        assert "subtotal" not in c.get(f"/api/invoices/{j}/boxes").json()["fields"]


def test_highlight_not_available_for_scans():
    from app.db import SessionLocal
    from app.models import Invoice
    from app.services.locate import locate_fields

    with TestClient(app) as c:
        (i,) = upload(c, SAMPLES / "01_clean_same_state.pdf")
    with SessionLocal() as db:
        inv = db.get(Invoice, i)
        inv.extraction_method = "vision"
        assert locate_fields(inv)["available"] is False


# ---------- 2. Vendor memory ----------

def test_vendor_memory_learns_from_corrections():
    from app.db import SessionLocal
    from app.services.vendor_memory import hints_for_text

    with TestClient(app) as c:
        (t1,) = upload(c, TEST_INVOICES / "T1_clean_many_items.pdf")
        assert c.get(f"/api/invoices/{t1}").json()["status"] == "approved"
        # A person corrects the vendor's name
        c.patch(f"/api/invoices/{t1}", json={"vendor_name": "Malnad Spices and Dry Fruits LLP"})
        vendors = c.get("/api/vendors").json()
        malnad = next(v for v in vendors if v["gstin"].startswith("29AAMFM"))
        assert malnad["name"] == "Malnad Spices and Dry Fruits LLP"
        assert malnad["corrections_count"] == 1
        assert malnad["recent_corrections"][0]["wrong"] == "Malnad Spices & Dry Fruits"

        # Next invoice from the same vendor: the learned name is applied automatically
        (t5,) = upload(c, TEST_INVOICES / "T5_duplicate_of_T1.pdf")
        inv = c.get(f"/api/invoices/{t5}").json()
        assert inv["vendor_name"] == "Malnad Spices and Dry Fruits LLP"
        assert inv["notes"] and "standardised" in inv["notes"][0]

        # Hints the AI would get for this vendor's next invoice
        with SessionLocal() as db:
            hints = hints_for_text(db, f"Seller GSTIN: {malnad['gstin']}")
        assert "Malnad Spices and Dry Fruits LLP" in hints and "was read as" in hints

        # Vendor tally ledger can be set
        r = c.patch(f"/api/vendors/{malnad['id']}", json={"tally_ledger": "Malnad Spices (Creditor)"})
        assert r.json()["tally_ledger"] == "Malnad Spices (Creditor)"


def _make_invoice(tmp: Path, name: str, inv_no: str, day: int, rate: float, qty: float = 10):
    from scripts.make_test_invoices import draw

    path = tmp / name
    draw(path, "hubli", inv_no, f"{day:02d}-12-2026", [("PVC Pipe 1 inch 6m", "3917", qty, 310.0, rate)], "intra")
    return path


def test_vendor_insights_flag_unusual_rate_and_amount():
    tmp = Path(tempfile.mkdtemp())
    with TestClient(app) as c:
        ids = upload(c, *[_make_invoice(tmp, f"h{i}.pdf", f"HHM-90{i}", i + 1, 0.05) for i in range(3)])
        assert all(c.get(f"/api/invoices/{i}").json()["status"] == "approved" for i in ids)

        (odd_rate,) = upload(c, _make_invoice(tmp, "h_rate.pdf", "HHM-950", 8, 0.18))
        inv = c.get(f"/api/invoices/{odd_rate}").json()
        assert inv["status"] == "needs_review"
        assert any("usually charges about 5% GST; this invoice is 18%" in i for i in inv["issues"])

        (huge,) = upload(c, _make_invoice(tmp, "h_big.pdf", "HHM-960", 9, 0.05, qty=400))
        inv = c.get(f"/api/invoices/{huge}").json()
        assert any("Unusually large" in i for i in inv["issues"])


# ---------- 3. GSTR-2B reconciliation ----------

def _load_books(c):
    paths = sorted(SAMPLES.glob("0[1-5]*.pdf")) + sorted(TEST_INVOICES.glob("T[1-4]*.pdf"))
    return dict(zip([p.name for p in paths], upload(c, *paths)))


@pytest.mark.parametrize("ext", ["json", "xlsx"])
def test_gstr2b_reconciliation(ext):
    with TestClient(app) as c:
        ids = _load_books(c)
        f = TEST_INVOICES / f"sample_gstr2b_dec2026.{ext}"
        r = c.post("/api/recon/gstr2b", files={"file": (f.name, f.read_bytes())})
        assert r.status_code == 200, r.text
        run = r.json()
        assert run["period"] == "2026-12"
        s = run["summary"]
        assert (s["matched"], s["mismatch"], s["missing_in_2b"], s["missing_in_books"]) == (4, 3, 2, 1)
        assert s["itc_at_risk"] > 0
        by_inv = {row["invoice_id"]: row for row in run["rows"] if row["invoice_id"]}
        assert by_inv[ids["02_clean_inter_state.pdf"]]["status"] == "matched"  # WPI-24-0932 vs WPI/24/0932
        assert by_inv[ids["T2_clean_gujarat.pdf"]]["note"]  # matched by similar number
        assert by_inv[ids["04_wrong_gst_type.pdf"]]["status"] == "missing_in_2b"
        assert "Taxable value" in by_inv[ids["03_items_dont_add_up.pdf"]]["diffs"][0]

        assert c.get(f"/api/recon/runs/{run['id']}/xlsx").content[:2] == b"PK"
        assert c.get("/api/recon/runs").json()[0]["id"] == run["id"]
        assert c.get(f"/api/recon/runs/{run['id']}").json()["summary"] == s


def test_gstr2b_rejects_bad_files():
    with TestClient(app) as c:
        assert c.post("/api/recon/gstr2b", files={"file": ("x.json", b"not json")}).status_code == 400
        assert c.post("/api/recon/gstr2b", files={"file": ("x.json", b'{"data": {}}')}).status_code == 400
        assert c.post("/api/recon/gstr2b", files={"file": ("x.pdf", b"%PDF-1.4")}).status_code == 400


# ---------- 4. Tally ----------

class _FakeTally(BaseHTTPRequestHandler):
    received = b""

    def do_POST(self):  # noqa: N802
        _FakeTally.received = self.rfile.read(int(self.headers["Content-Length"]))
        body = (b"<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><IMPORTRESULT>"
                b"<CREATED>3</CREATED><ALTERED>0</ALTERED><DELETED>0</DELETED><ERRORS>0</ERRORS><EXCEPTIONS>0</EXCEPTIONS>"
                b"</IMPORTRESULT></DATA></BODY></ENVELOPE>")
        self.send_response(200)
        self.send_header("Content-Type", "text/xml")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def test_tally_export_and_push():
    with TestClient(app) as c:
        ids = _load_books(c)
        # A human approves T4 even though the total is off by ₹213 -> needs a Round Off line
        c.post(f"/api/invoices/{ids['T4_total_mismatch.pdf']}/approve")
        preview = c.get("/api/tally/preview").json()
        assert preview["count"] == 5

        c.put("/api/tally/settings", json={"company_name": "Prajapat Traders", "purchase_ledger": "Purchase @ GST"})
        assert c.get("/api/tally/settings").json()["purchase_ledger"] == "Purchase @ GST"

        xml = c.get("/api/tally/xml").content
        root = ET.fromstring(xml)
        assert root.findtext(".//SVCURRENTCOMPANY") == "Prajapat Traders"
        vouchers = root.findall(".//VOUCHER")
        assert len(vouchers) == 5
        for v in vouchers:
            amounts = [float(e.findtext("AMOUNT")) for e in v.findall("ALLLEDGERENTRIES.LIST")]
            assert abs(sum(amounts)) < 0.01, "voucher must balance"
        t4 = next(v for v in vouchers if v.findtext("VOUCHERNUMBER") == "MSC/0926")
        ledgers = [e.findtext("LEDGERNAME") for e in t4.findall("ALLLEDGERENTRIES.LIST")]
        assert "Round Off" in ledgers and "Purchase @ GST" in ledgers
        assert len(root.findall(".//LEDGER")) == 5  # party ledgers created

        # Push to a fake Tally server
        server = HTTPServer(("127.0.0.1", 0), _FakeTally)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        c.put("/api/tally/settings", json={"tally_url": f"http://127.0.0.1:{server.server_port}"})
        res = c.post("/api/tally/push", json={}).json()
        server.shutdown()
        assert res["created"] == 3 and res["marked_exported"] is True and res["sent"] == 5
        assert b"<VOUCHER" in _FakeTally.received
        assert c.get("/api/tally/preview").json()["count"] == 0
        assert c.get("/api/tally/preview?include_exported=true").json()["count"] == 5
        assert c.get("/api/tally/xml").status_code == 404

        # Tally not running -> clear error, nothing marked
        c.post(f"/api/tally/reset/{ids['01_clean_same_state.pdf']}")
        c.put("/api/tally/settings", json={"tally_url": "http://127.0.0.1:9"})
        r = c.post("/api/tally/push", json={})
        assert r.status_code == 502 and "Could not reach Tally" in r.json()["detail"]
        assert c.get("/api/tally/preview").json()["count"] == 1


# ---------- 5. Ask your books ----------

@pytest.mark.parametrize("sql", [
    "DELETE FROM invoices",
    "SELECT * FROM invoices; DROP TABLE invoices",
    "UPDATE invoices SET total = 0",
    "SELECT * FROM sqlite_master",
    "SELECT * FROM jobs",
    "SELECT * FROM corrections",
    "ATTACH DATABASE 'x.db' AS x",
    "SELECT 1 -- comment",
    "PRAGMA table_info(invoices)",
    "WITH x AS (SELECT 1) DELETE FROM invoices",
])
def test_ask_blocks_unsafe_sql(sql):
    from app.services.ask import AskError, validate_sql

    with pytest.raises(AskError):
        validate_sql(sql)


def test_ask_allows_normal_queries_and_connection_is_read_only():
    from app.services import ask

    assert ask.validate_sql("WITH t AS (SELECT vendor_name, total FROM invoices) SELECT * FROM t")
    assert ask.validate_sql("SELECT EXTRACT(year FROM invoice_date) FROM invoices")
    cols, rows = ask.run_readonly("SELECT COUNT(*) AS n FROM invoices")
    assert cols == ["n"]
    conn = sqlite3.connect(f"file:{ask._sqlite_path()}?mode=ro", uri=True)
    with pytest.raises(sqlite3.OperationalError):
        conn.execute("DELETE FROM invoices")
    conn.close()


def test_ask_demo_questions():
    with TestClient(app) as c:
        _load_books(c)
        cases = {
            "Which invoices need review?": ("need a look", 5),
            "Who are our top vendors?": ("biggest supplier", 4),
            "Show invoices above ₹50,000": ("above ₹50,000.00", 3),
            "How many invoices by status?": ("9 invoice(s)", 2),
            "How much did we spend with Malnad Spices?": ("GST paid ₹2,789.00", 1),
            "Total GST on approved invoices": ("Total GST", 1),
        }
        for q, (text, n_rows) in cases.items():
            r = c.post("/api/ask", json={"question": q})
            assert r.status_code == 200, r.text
            a = r.json()
            assert text in a["answer"], (q, a["answer"])
            assert len(a["rows"]) == n_rows, (q, a["rows"])
            assert a["sql"].lower().startswith("select")
        assert c.post("/api/ask", json={"question": "Purchases by month"}).json()["chart"]["type"] == "line"
        assert "demo mode" in c.post("/api/ask", json={"question": "tell me a joke"}).json()["answer"]
        assert c.post("/api/ask", json={"question": "  "}).status_code == 400
        assert len(c.get("/api/ask/examples").json()["examples"]) >= 5


# ---------- Upgrade from the previous version's database ----------

def test_upgrade_old_database():
    from app.db import Base, add_missing_columns
    from app.models import Invoice

    tmp = Path(tempfile.mkdtemp()) / "old.db"
    shutil.copy(Path(__file__).parent / "fixtures" / "v2_database.db", tmp)
    eng = create_engine(f"sqlite:///{tmp}")
    Base.metadata.create_all(bind=eng)
    add_missing_columns(eng)
    with Session(eng) as db:
        rows = db.scalars(select(Invoice)).all()
        assert len(rows) == 2 and rows[0].notes is None and rows[0].tally_exported_at is None
        rows[0].notes = ["ok"]
        db.commit()
    cols = {r[1] for r in sqlite3.connect(tmp).execute("PRAGMA table_info(vendors)")}
    assert "tally_ledger" in cols
