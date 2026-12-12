"""Read a PDF: get its text if it has a text layer, otherwise render page images.

The "cheapest method first" idea:
  * Digital PDF (made by software)  -> has real text -> pdfplumber reads it for free.
  * Scanned PDF (photo of paper)    -> no text      -> render pages to PNG for a vision LLM.
"""
from dataclasses import dataclass, field
from pathlib import Path

import pdfplumber
import pymupdf

MIN_TEXT_CHARS = 50   # less than this = probably a scan
MAX_PAGES = 5         # invoices are short; protects cost on huge files
RENDER_DPI = 150


@dataclass
class PdfContent:
    page_count: int
    text: str
    is_scanned: bool
    images_png: list[bytes] = field(default_factory=list)


def read_pdf(path: str | Path) -> PdfContent:
    with pdfplumber.open(str(path)) as pdf:
        page_count = len(pdf.pages)
        parts = []
        for page in pdf.pages[:MAX_PAGES]:
            # layout=True keeps columns roughly aligned, which helps with tables
            parts.append(page.extract_text(layout=True) or "")
        text = "\n\n--- page break ---\n\n".join(parts).strip()

    if len(text.replace(" ", "")) >= MIN_TEXT_CHARS:
        return PdfContent(page_count=page_count, text=text, is_scanned=False)

    return PdfContent(
        page_count=page_count,
        text="",
        is_scanned=True,
        images_png=render_pages(path),
    )


def render_pages(path: str | Path) -> list[bytes]:
    images = []
    with pymupdf.open(str(path)) as doc:
        for page in list(doc)[:MAX_PAGES]:
            pix = page.get_pixmap(dpi=RENDER_DPI)
            images.append(pix.tobytes("png"))
    return images


def is_pdf(data: bytes) -> bool:
    return data[:5] == b"%PDF-"
