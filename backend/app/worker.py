"""The background worker: picks jobs from the queue and processes invoices.

Run it in a second terminal:   python -m app.worker

Analogy: the bank's cashier. The API hands out tokens (jobs) instantly;
the cashier serves them one by one. If something fails (AI API down),
the job is retried later with a growing wait (1 min, 2 min, 4 min...).

This queue lives in the database, so no Redis is needed to start. When you
outgrow it, the same idea maps directly onto Celery/RQ + Redis.
"""
import logging
import signal
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update

from .config import get_settings
from .db import SessionLocal, init_db
from .models import Invoice, Job
from .services.pipeline import process_invoice

log = logging.getLogger("worker")
running = True


def _stop(*_):
    global running
    running = False
    log.info("Stopping after the current job...")


def claim_next_job(db) -> Job | None:
    """Take the oldest waiting job. The conditional UPDATE makes sure two workers never take the same one."""
    now = datetime.now(timezone.utc)
    job = db.scalar(
        select(Job).where(Job.status == "queued", Job.run_after <= now).order_by(Job.id).limit(1)
    )
    if job is None:
        return None
    claimed = db.execute(
        update(Job).where(Job.id == job.id, Job.status == "queued").values(status="running")
    ).rowcount
    db.commit()
    if not claimed:
        return None
    db.refresh(job)
    return job


def run_job(db, job: Job) -> None:
    settings = get_settings()
    invoice = db.get(Invoice, job.invoice_id)
    if invoice is None:
        job.status = "done"
        db.commit()
        return

    invoice.status = "processing"
    job.attempts += 1
    db.commit()

    try:
        process_invoice(db, invoice)
        job.status = "done"
        job.last_error = None
        log.info("Invoice #%s -> %s", invoice.id, invoice.status)
    except Exception as e:  # noqa: BLE001  (we want to catch everything and retry)
        db.rollback()
        invoice = db.get(Invoice, job.invoice_id)
        job = db.get(Job, job.id)
        job.last_error = f"{type(e).__name__}: {e}"
        if job.attempts >= settings.max_attempts or "Demo mode" in str(e):
            job.status = "failed"
            invoice.status = "failed"
            invoice.error = str(e)
            log.warning("Invoice #%s failed: %s", invoice.id, e)
        else:
            job.status = "queued"
            job.run_after = datetime.now(timezone.utc) + timedelta(minutes=2 ** (job.attempts - 1))
            invoice.status = "queued"
            invoice.error = f"Attempt {job.attempts} failed, will retry: {e}"
            log.warning("Invoice #%s attempt %s failed, retrying later: %s", invoice.id, job.attempts, e)
    db.commit()


def run_once() -> int:
    """Process every job that is ready right now. Returns how many were processed (used by tests)."""
    count = 0
    with SessionLocal() as db:
        while (job := claim_next_job(db)) is not None:
            run_job(db, job)
            count += 1
    return count


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    init_db()
    settings = get_settings()
    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)

    from .services import email_intake, summary

    log.info("Worker started (provider=%s). Waiting for jobs...", settings.llm_provider)
    last_email_check = 0.0
    while running:
        with SessionLocal() as db:
            job = claim_next_job(db)
            if job:
                run_job(db, job)
                continue

        now = time.time()
        if settings.email_enabled and now - last_email_check >= settings.email_poll_seconds:
            last_email_check = now
            try:
                n = email_intake.poll_inbox()
                if n:
                    log.info("Email: queued %s new invoice(s)", n)
            except Exception as e:  # noqa: BLE001
                log.warning("Email check failed: %s", e)

        if settings.summary_enabled:
            try:
                summary.send_if_due()
            except Exception as e:  # noqa: BLE001
                log.warning("Summary failed: %s", e)

        time.sleep(settings.worker_poll_seconds)


if __name__ == "__main__":
    main()
