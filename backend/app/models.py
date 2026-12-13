"""Database tables.

invoices       one row per invoice (the header: vendor, date, totals, status)
invoice_items  many rows per invoice (the line items)  -> "normalization"
vendors        known vendors, learned from approved invoices
corrections    what humans fixed, per vendor -> "vendor memory"
settings       key/value app settings (Tally ledger names etc.)
recon_runs     saved GSTR-2B reconciliation results
jobs           the work queue the worker reads from

Status life cycle of an invoice:
    queued -> processing -> approved | needs_review | failed
    needs_review -> approved | rejected   (a human decides)
"""
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


class Invoice(Base):
    __tablename__ = "invoices"

    id: Mapped[int] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)
    source: Mapped[str] = mapped_column(String(20), default="upload")  # upload | email
    original_filename: Mapped[str] = mapped_column(String(255))
    file_path: Mapped[str] = mapped_column(String(500))
    file_hash: Mapped[str] = mapped_column(String(64), index=True)

    # Extracted fields (empty until processed)
    vendor_name: Mapped[str | None] = mapped_column(String(255))
    vendor_gstin: Mapped[str | None] = mapped_column(String(15), index=True)
    buyer_name: Mapped[str | None] = mapped_column(String(255))
    buyer_gstin: Mapped[str | None] = mapped_column(String(15))
    invoice_number: Mapped[str | None] = mapped_column(String(100), index=True)
    invoice_date: Mapped[date | None] = mapped_column(Date)
    subtotal: Mapped[float | None] = mapped_column(Float)
    cgst: Mapped[float] = mapped_column(Float, default=0)
    sgst: Mapped[float] = mapped_column(Float, default=0)
    igst: Mapped[float] = mapped_column(Float, default=0)
    total: Mapped[float | None] = mapped_column(Float)

    # Processing info
    extraction_method: Mapped[str | None] = mapped_column(String(30))  # text | vision | demo
    issues: Mapped[list] = mapped_column(JSON, default=list)
    raw_llm_json: Mapped[dict | None] = mapped_column(JSON)
    error: Mapped[str | None] = mapped_column(Text)
    duplicate_of: Mapped[int | None] = mapped_column(Integer)
    notes: Mapped[list | None] = mapped_column(JSON)  # e.g. learned fixes applied automatically
    tally_exported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    items: Mapped[list["InvoiceItem"]] = relationship(
        back_populates="invoice", cascade="all, delete-orphan", order_by="InvoiceItem.id"
    )


class InvoiceItem(Base):
    __tablename__ = "invoice_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id", ondelete="CASCADE"), index=True)
    description: Mapped[str] = mapped_column(String(500))
    hsn_code: Mapped[str | None] = mapped_column(String(20))
    qty: Mapped[float] = mapped_column(Float)
    rate: Mapped[float] = mapped_column(Float)
    amount: Mapped[float] = mapped_column(Float)

    invoice: Mapped[Invoice] = relationship(back_populates="items")


class Vendor(Base):
    __tablename__ = "vendors"

    id: Mapped[int] = mapped_column(primary_key=True)
    gstin: Mapped[str] = mapped_column(String(15), unique=True)
    name: Mapped[str] = mapped_column(String(255))
    invoice_count: Mapped[int] = mapped_column(Integer, default=0)
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    tally_ledger: Mapped[str | None] = mapped_column(String(255))  # ledger name in Tally, if different


class Correction(Base):
    """One human fix: on invoices from this vendor, `field` was read as `wrong_value` but is `right_value`."""

    __tablename__ = "corrections"

    id: Mapped[int] = mapped_column(primary_key=True)
    vendor_gstin: Mapped[str | None] = mapped_column(String(15), index=True)
    field: Mapped[str] = mapped_column(String(50))
    wrong_value: Mapped[str | None] = mapped_column(String(500))
    right_value: Mapped[str | None] = mapped_column(String(500))
    invoice_id: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[dict | list | str | None] = mapped_column(JSON)


class ReconRun(Base):
    __tablename__ = "recon_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(String(255))
    period: Mapped[str] = mapped_column(String(20))  # YYYY-MM
    summary: Mapped[dict] = mapped_column(JSON)
    rows: Mapped[list] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Job(Base):
    """One row = one piece of work waiting for the worker (a token at the bank)."""

    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)  # queued|running|done|failed
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    run_after: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
