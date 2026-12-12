"""Pydantic schemas: the "shape" of an invoice, used everywhere.

The SAME ExtractedInvoice class is:
  1. given to the LLM as the JSON schema it must answer in,
  2. used to check the LLM's answer (wrong shape -> error -> retry),
  3. used by the API.
"""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class LineItem(BaseModel):
    description: str = Field(description="Item / service description as written")
    hsn_code: str | None = Field(default=None, description="HSN or SAC code if printed")
    qty: float = Field(description="Quantity")
    rate: float = Field(description="Price per unit, before tax")
    amount: float = Field(description="Line amount before tax (usually qty x rate)")


class ExtractedInvoice(BaseModel):
    vendor_name: str = Field(description="Seller / supplier business name")
    vendor_gstin: str | None = Field(default=None, description="Seller's 15-character GSTIN")
    buyer_name: str | None = Field(default=None, description="Buyer / bill-to business name")
    buyer_gstin: str | None = Field(default=None, description="Buyer's 15-character GSTIN")
    invoice_number: str = Field(description="Invoice number exactly as printed")
    invoice_date: date = Field(description="Invoice date in YYYY-MM-DD")
    items: list[LineItem]
    subtotal: float = Field(description="Taxable value: total before GST")
    cgst: float = Field(default=0, description="Total CGST amount, 0 if absent")
    sgst: float = Field(default=0, description="Total SGST/UTGST amount, 0 if absent")
    igst: float = Field(default=0, description="Total IGST amount, 0 if absent")
    total: float = Field(description="Grand total payable")


# ---------- API shapes ----------

class ItemOut(LineItem):
    model_config = ConfigDict(from_attributes=True)
    id: int


class InvoiceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    source: str
    original_filename: str
    vendor_name: str | None
    vendor_gstin: str | None
    invoice_number: str | None
    invoice_date: date | None
    total: float | None
    issues: list[str]
    created_at: datetime


class InvoiceDetail(InvoiceSummary):
    buyer_name: str | None
    buyer_gstin: str | None
    subtotal: float | None
    cgst: float
    sgst: float
    igst: float
    extraction_method: str | None
    error: str | None
    duplicate_of: int | None
    notes: list[str] | None = None
    tally_exported_at: datetime | None = None
    processed_at: datetime | None
    reviewed_at: datetime | None
    items: list[ItemOut]


class InvoiceUpdate(BaseModel):
    """What a human may correct on the review screen. Everything optional."""

    vendor_name: str | None = None
    vendor_gstin: str | None = None
    buyer_name: str | None = None
    buyer_gstin: str | None = None
    invoice_number: str | None = None
    invoice_date: date | None = None
    subtotal: float | None = None
    cgst: float | None = None
    sgst: float | None = None
    igst: float | None = None
    total: float | None = None
    items: list[LineItem] | None = None


class UploadResult(BaseModel):
    id: int
    filename: str
    status: str
    duplicate_file_of: int | None = None


class Stats(BaseModel):
    total: int
    today: int
    by_status: dict[str, int]
    amount_approved: float
    gst_approved: float
    top_vendors: list[dict]
    last_7_days: list[dict]
