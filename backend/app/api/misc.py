"""Dashboard stats, vendors, exports, health."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import Vendor
from ..schemas import Stats
from ..services.exporter import export_xlsx
from ..services.stats import compute_stats
from ..services.vendor_memory import vendor_profile

router = APIRouter(prefix="/api", tags=["misc"])


@router.get("/health")
def health():
    return {"ok": True, "provider": get_settings().llm_provider}


@router.get("/stats", response_model=Stats)
def stats(db: Session = Depends(get_db)):
    return compute_stats(db)


class VendorUpdate(BaseModel):
    name: str | None = None
    tally_ledger: str | None = None


@router.get("/vendors")
def vendors(db: Session = Depends(get_db)):
    """Known vendors with what Bahi has learned about them (vendor memory)."""
    rows = db.scalars(select(Vendor).order_by(Vendor.invoice_count.desc())).all()
    return [{**vendor_profile(db, v), "last_seen": v.last_seen} for v in rows]


@router.patch("/vendors/{vendor_id}")
def update_vendor(vendor_id: int, body: VendorUpdate, db: Session = Depends(get_db)):
    v = db.get(Vendor, vendor_id)
    if v is None:
        raise HTTPException(404, "Vendor not found")
    if body.name is not None and body.name.strip():
        v.name = body.name.strip()
    if body.tally_ledger is not None:
        v.tally_ledger = body.tally_ledger.strip() or None
    db.commit()
    return vendor_profile(db, v)


@router.get("/exports/xlsx")
def export(status: str = "approved", date_from: date | None = None, date_to: date | None = None,
           db: Session = Depends(get_db)):
    data = export_xlsx(db, status, date_from, date_to)
    name = f"invoices_{status}_{date.today().isoformat()}.xlsx"
    return Response(
        data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )
