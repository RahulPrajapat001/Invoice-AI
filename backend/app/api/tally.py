"""Tally endpoints: settings, preview, XML download, direct push."""
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import get_db
from ..services import tally

router = APIRouter(prefix="/api/tally", tags=["tally"])


class TallySettings(BaseModel):
    company_name: str | None = None
    purchase_ledger: str | None = None
    cgst_ledger: str | None = None
    sgst_ledger: str | None = None
    igst_ledger: str | None = None
    round_off_ledger: str | None = None
    party_group: str | None = None
    create_party_ledgers: bool | None = None
    tally_url: str | None = None


class PushBody(BaseModel):
    include_exported: bool = False


@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    return tally.get_settings(db)


@router.put("/settings")
def put_settings(body: TallySettings, db: Session = Depends(get_db)):
    return tally.save_settings(db, body.model_dump(exclude_none=True))


@router.get("/preview")
def preview(include_exported: bool = False, db: Session = Depends(get_db)):
    settings = tally.get_settings(db)
    invoices = tally.pending_invoices(db, include_exported)
    out = []
    for inv in invoices:
        party = tally.party_ledger(db, inv)
        out.append({
            "id": inv.id, "invoice_number": inv.invoice_number, "invoice_date": inv.invoice_date,
            "vendor_name": inv.vendor_name, "party_ledger": party, "total": inv.total,
            "exported_at": inv.tally_exported_at,
            "lines": [{"ledger": l, "amount": a, "side": "Dr" if d else "Cr"}
                      for l, a, d in tally.voucher_lines(inv, settings, party)],
        })
    return {"count": len(out), "invoices": out}


@router.get("/xml")
def download_xml(include_exported: bool = False, mark_exported: bool = False, db: Session = Depends(get_db)):
    invoices = tally.pending_invoices(db, include_exported)
    if not invoices:
        raise HTTPException(404, "No approved invoices waiting for Tally export")
    xml = tally.build_xml(db, invoices)
    if mark_exported:
        stamp = datetime.now(timezone.utc)
        for inv in invoices:
            inv.tally_exported_at = stamp
        db.commit()
    return Response(xml, media_type="application/xml",
                    headers={"Content-Disposition": f'attachment; filename="tally_purchases_{date.today().isoformat()}.xml"'})


@router.post("/push")
def push(body: PushBody, db: Session = Depends(get_db)):
    invoices = tally.pending_invoices(db, body.include_exported)
    if not invoices:
        raise HTTPException(404, "No approved invoices waiting for Tally export")
    settings = tally.get_settings(db)
    xml = tally.build_xml(db, invoices)
    try:
        result = tally.push_to_tally(settings["tally_url"], xml)
    except ConnectionError as e:
        raise HTTPException(502, str(e)) from e
    ok = result["errors"] == 0 and result["exceptions"] == 0 and (result["created"] + result["altered"]) > 0
    if ok:
        stamp = datetime.now(timezone.utc)
        for inv in invoices:
            inv.tally_exported_at = stamp
        db.commit()
    return {**result, "sent": len(invoices), "marked_exported": ok}


@router.post("/reset/{invoice_id}")
def reset(invoice_id: int, db: Session = Depends(get_db)):
    """Allow an invoice to be exported again."""
    from ..models import Invoice

    inv = db.get(Invoice, invoice_id)
    if inv is None:
        raise HTTPException(404, "Invoice not found")
    inv.tally_exported_at = None
    db.commit()
    return {"ok": True}
