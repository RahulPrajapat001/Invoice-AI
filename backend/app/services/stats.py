"""Numbers for the dashboard and the daily summary."""
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Invoice


def _start_of(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=timezone.utc)


def compute_stats(db: Session) -> dict:
    today = datetime.now(timezone.utc).date()
    by_status = dict(db.execute(select(Invoice.status, func.count()).group_by(Invoice.status)).all())
    total = sum(by_status.values())
    today_count = db.scalar(
        select(func.count()).select_from(Invoice).where(Invoice.created_at >= _start_of(today))
    ) or 0

    approved = select(Invoice).where(Invoice.status == "approved").subquery()
    amount = db.scalar(select(func.coalesce(func.sum(approved.c.total), 0))) or 0
    gst = db.scalar(
        select(func.coalesce(func.sum(approved.c.cgst + approved.c.sgst + approved.c.igst), 0))
    ) or 0

    top = db.execute(
        select(Invoice.vendor_name, func.count(), func.coalesce(func.sum(Invoice.total), 0))
        .where(Invoice.status == "approved", Invoice.vendor_name.is_not(None))
        .group_by(Invoice.vendor_name)
        .order_by(func.sum(Invoice.total).desc())
        .limit(5)
    ).all()

    last_7 = []
    for d in range(6, -1, -1):
        day = today - timedelta(days=d)
        count = db.scalar(
            select(func.count()).select_from(Invoice).where(
                Invoice.created_at >= _start_of(day), Invoice.created_at < _start_of(day + timedelta(days=1))
            )
        ) or 0
        last_7.append({"date": day.isoformat(), "count": count})

    return {
        "total": total,
        "today": today_count,
        "by_status": by_status,
        "amount_approved": round(float(amount), 2),
        "gst_approved": round(float(gst), 2),
        "top_vendors": [{"name": n, "count": c, "amount": round(float(a), 2)} for n, c, a in top],
        "last_7_days": last_7,
    }
