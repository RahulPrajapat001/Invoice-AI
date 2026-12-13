"""Upload the sample invoices through the API, run the worker, check the results."""
from fastapi.testclient import TestClient

from app.main import app
from app.worker import run_once
from conftest import SAMPLES

EXPECTED = {
    "01_clean_same_state.pdf": "approved",
    "02_clean_inter_state.pdf": "approved",
    "03_items_dont_add_up.pdf": "needs_review",
    "04_wrong_gst_type.pdf": "needs_review",
    "05_bad_gstin.pdf": "needs_review",
    "06_scanned_copy.pdf": "failed",  # demo mode can't read scans
}


def test_full_flow():
    with TestClient(app) as client:
        files = [("files", (name, (SAMPLES / name).read_bytes(), "application/pdf")) for name in EXPECTED]
        r = client.post("/api/invoices/upload", files=files)
        assert r.status_code == 200, r.text
        ids = {row["filename"]: row["id"] for row in r.json()}
        assert all(row["status"] == "queued" for row in r.json())

        assert run_once() == len(EXPECTED)

        for name, expected in EXPECTED.items():
            inv = client.get(f"/api/invoices/{ids[name]}").json()
            assert inv["status"] == expected, (name, inv["status"], inv["issues"], inv["error"])

        clean = client.get(f"/api/invoices/{ids['01_clean_same_state.pdf']}").json()
        assert clean["vendor_name"] == "Shree Balaji Distributors"
        assert clean["total"] == 67260.0 and len(clean["items"]) == 3

        # Human fixes the subtotal on invoice 03 -> rules run again -> approved
        bad_id = ids["03_items_dont_add_up.pdf"]
        bad = client.get(f"/api/invoices/{bad_id}").json()
        real_subtotal = sum(i["amount"] for i in bad["items"])
        tax = round(real_subtotal * 0.09, 2)
        fixed = client.patch(f"/api/invoices/{bad_id}", json={
            "subtotal": real_subtotal, "cgst": tax, "sgst": tax, "total": real_subtotal + 2 * tax,
        }).json()
        assert fixed["status"] == "approved", fixed["issues"]

        # Uploading the same invoice again is caught as a duplicate
        r = client.post("/api/invoices/upload", files=[
            ("files", ("again.pdf", (SAMPLES / "01_clean_same_state.pdf").read_bytes(), "application/pdf"))])
        assert r.json()[0]["duplicate_file_of"] == ids["01_clean_same_state.pdf"]
        run_once()
        again = client.get(f"/api/invoices/{r.json()[0]['id']}").json()
        assert again["status"] == "needs_review" and again["duplicate_of"] == ids["01_clean_same_state.pdf"]

        stats = client.get("/api/stats").json()
        assert stats["by_status"]["approved"] == 3

        xlsx = client.get("/api/exports/xlsx")
        assert xlsx.status_code == 200 and xlsx.content[:2] == b"PK"

        assert client.post("/api/invoices/upload",
                           files=[("files", ("x.pdf", b"hello", "application/pdf"))]).status_code == 400
