"""GSTR-2B reconciliation endpoints."""
import re

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import ReconRun
from ..services import gstr2b

router = APIRouter(prefix="/api/recon", tags=["gstr-2b"])


def _out(run: ReconRun) -> dict:
    return {"id": run.id, "filename": run.filename, "period": run.period, "summary": run.summary,
            "rows": run.rows, "created_at": run.created_at}


@router.post("/gstr2b")
async def upload_2b(file: UploadFile = File(...), period: str | None = Form(None), db: Session = Depends(get_db)):
    """Upload a GSTR-2B (.json from the GST portal, or .xlsx) and match it against the invoices in Bahi."""
    data = await file.read()
    try:
        parsed = gstr2b.parse_file(file.filename or "", data)
    except gstr2b.TwoBError as e:
        raise HTTPException(400, str(e)) from e
    if period and not re.fullmatch(r"\d{4}-\d{2}", period):
        raise HTTPException(400, "period must look like 2026-12")
    period = period or gstr2b.infer_period(parsed)
    books = gstr2b.books_for_period(db, period)
    summary, rows = gstr2b.reconcile(books, parsed.records)
    run = ReconRun(filename=file.filename or "gstr2b", period=period, summary=summary, rows=rows)
    db.add(run)
    db.commit()
    db.refresh(run)
    return _out(run)


@router.get("/runs")
def runs(db: Session = Depends(get_db)):
    rows = db.scalars(select(ReconRun).order_by(ReconRun.id.desc()).limit(20)).all()
    return [{"id": r.id, "filename": r.filename, "period": r.period, "summary": r.summary, "created_at": r.created_at}
            for r in rows]


@router.get("/runs/{run_id}")
def get_run(run_id: int, db: Session = Depends(get_db)):
    run = db.get(ReconRun, run_id)
    if run is None:
        raise HTTPException(404, "Reconciliation not found")
    return _out(run)


@router.get("/runs/{run_id}/xlsx")
def export_run(run_id: int, db: Session = Depends(get_db)):
    run = db.get(ReconRun, run_id)
    if run is None:
        raise HTTPException(404, "Reconciliation not found")
    data = gstr2b.export_xlsx(run.summary, run.rows, run.period)
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="gstr2b_recon_{run.period}.xlsx"'})
