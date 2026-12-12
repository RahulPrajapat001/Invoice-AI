"""Export approved invoices to Excel (two sheets: Invoices and Line items)."""
from datetime import date
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import Invoice

HEADER_FILL = PatternFill("solid", fgColor="1B2430")
HEADER_FONT = Font(bold=True, color="F7F4EE")
MONEY = "#,##,##0.00"  # Indian digit grouping


def export_xlsx(db: Session, status: str = "approved", date_from: date | None = None,
                date_to: date | None = None) -> bytes:
    q = select(Invoice).options(selectinload(Invoice.items)).order_by(Invoice.invoice_date, Invoice.id)
    if status != "all":
        q = q.where(Invoice.status == status)
    if date_from:
        q = q.where(Invoice.invoice_date >= date_from)
    if date_to:
        q = q.where(Invoice.invoice_date <= date_to)
    invoices = db.scalars(q).all()

    wb = Workbook()
    ws = wb.active
    ws.title = "Invoices"
    head = ["ID", "Status", "Invoice date", "Invoice no", "Vendor", "Vendor GSTIN", "Buyer GSTIN",
            "Subtotal", "CGST", "SGST", "IGST", "Total"]
    ws.append(head)
    for inv in invoices:
        ws.append([inv.id, inv.status, inv.invoice_date, inv.invoice_number, inv.vendor_name, inv.vendor_gstin,
                   inv.buyer_gstin, inv.subtotal, inv.cgst, inv.sgst, inv.igst, inv.total])

    items = wb.create_sheet("Line items")
    items.append(["Invoice ID", "Invoice no", "Description", "HSN", "Qty", "Rate", "Amount"])
    for inv in invoices:
        for it in inv.items:
            items.append([inv.id, inv.invoice_number, it.description, it.hsn_code, it.qty, it.rate, it.amount])

    for sheet, money_cols in ((ws, "HIJKL"), (items, "FG")):
        for cell in sheet[1]:
            cell.fill, cell.font = HEADER_FILL, HEADER_FONT
        for col in money_cols:
            for cell in sheet[col][1:]:
                cell.number_format = MONEY
        for column in sheet.columns:
            width = max(len(str(c.value or "")) for c in column)
            sheet.column_dimensions[column[0].column_letter].width = min(max(width + 2, 10), 45)
        sheet.freeze_panes = "A2"
    for cell in ws["C"][1:]:
        cell.number_format = "DD-MM-YYYY"

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
