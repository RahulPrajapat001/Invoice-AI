"""AI extraction: invoice text or page images -> ExtractedInvoice.

Three providers share one interface:
  extract_from_text(text)      for digital PDFs   (cheap)
  extract_from_images(pngs)    for scanned PDFs   (vision)

* AnthropicExtractor: Claude, forced to call a "record_invoice" tool whose
  input schema IS our Pydantic schema -> always structured output.
* OpenAIExtractor: GPT with response_format = JSON schema.
* DemoExtractor: no AI at all, regex rules that only understand the sample
  invoices in ./samples. Lets you run the whole app with no API key.

If the model's JSON doesn't fit the schema, we tell it the error and retry once.
"""
import base64
import json
import re
from datetime import datetime

from pydantic import ValidationError

from ..config import get_settings
from ..schemas import ExtractedInvoice

SYSTEM_PROMPT = """You are an expert accounts assistant for Indian businesses.
You read GST tax invoices and record their data exactly.

Rules:
- Copy values exactly as printed. Never invent or "fix" numbers; if the invoice's own math is wrong, record what is printed.
- Amounts are plain numbers in rupees: no commas, no currency symbol.
- invoice_date must be YYYY-MM-DD. Indian invoices usually write dates as DD-MM-YYYY or DD/MM/YYYY.
- subtotal is the taxable value before GST. cgst, sgst, igst are total tax amounts (0 if not charged).
- vendor = the seller who issued the invoice. buyer = bill-to party.
- GSTINs are 15 characters, uppercase, no spaces.
- Include every line item; amount is the line value before tax."""


class ExtractionError(Exception):
    pass


def _inline_refs(schema: dict) -> dict:
    """Replace {"$ref": "#/$defs/X"} with the definition itself (some APIs dislike $refs)."""
    defs = schema.get("$defs", {})

    def walk(node):
        if isinstance(node, dict):
            if "$ref" in node:
                return walk(defs[node["$ref"].split("/")[-1]])
            return {k: walk(v) for k, v in node.items() if k != "$defs"}
        if isinstance(node, list):
            return [walk(v) for v in node]
        return node

    return walk(schema)


INVOICE_SCHEMA = _inline_refs(ExtractedInvoice.model_json_schema())


def _parse(data: dict | str) -> ExtractedInvoice:
    if isinstance(data, str):
        data = json.loads(data)
    return ExtractedInvoice.model_validate(data)


class BaseExtractor:
    name = "base"

    def extract_from_text(self, text: str) -> tuple[ExtractedInvoice, dict]:
        return self._with_retry(lambda fb: self._call_text(text, fb))

    def extract_from_images(self, images: list[bytes]) -> tuple[ExtractedInvoice, dict]:
        return self._with_retry(lambda fb: self._call_images(images, fb))

    def _with_retry(self, call) -> tuple[ExtractedInvoice, dict]:
        raw = call(None)
        try:
            return _parse(raw), raw
        except (ValidationError, json.JSONDecodeError) as e:
            feedback = f"Your previous answer did not match the schema: {e}. Answer again, fixing this."
            raw = call(feedback)
            try:
                return _parse(raw), raw
            except (ValidationError, json.JSONDecodeError) as e2:
                raise ExtractionError(f"Model output did not match the invoice schema: {e2}") from e2

    def _call_text(self, text: str, feedback: str | None) -> dict:
        raise NotImplementedError

    def _call_images(self, images: list[bytes], feedback: str | None) -> dict:
        raise NotImplementedError


class AnthropicExtractor(BaseExtractor):
    name = "anthropic"

    def __init__(self):
        import anthropic

        s = get_settings()
        if not s.anthropic_api_key:
            raise ExtractionError("ANTHROPIC_API_KEY is not set")
        self.client = anthropic.Anthropic(api_key=s.anthropic_api_key)
        self.model = s.anthropic_model

    def _send(self, content: list, feedback: str | None) -> dict:
        if feedback:
            content = content + [{"type": "text", "text": feedback}]
        msg = self.client.messages.create(
            model=self.model,
            max_tokens=4096,
            system=SYSTEM_PROMPT,
            tools=[{
                "name": "record_invoice",
                "description": "Record the data extracted from the invoice.",
                "input_schema": INVOICE_SCHEMA,
            }],
            tool_choice={"type": "tool", "name": "record_invoice"},
            messages=[{"role": "user", "content": content}],
        )
        for block in msg.content:
            if block.type == "tool_use":
                return block.input
        raise ExtractionError("Claude did not return invoice data")

    def _call_text(self, text, feedback):
        return self._send([{"type": "text", "text": f"Extract this invoice:\n\n{text}"}], feedback)

    def _call_images(self, images, feedback):
        content = [
            {"type": "image", "source": {"type": "base64", "media_type": "image/png",
                                         "data": base64.b64encode(img).decode()}}
            for img in images
        ]
        content.append({"type": "text", "text": "Extract this scanned invoice."})
        return self._send(content, feedback)


class OpenAIExtractor(BaseExtractor):
    name = "openai"

    def __init__(self):
        import openai

        s = get_settings()
        if not s.openai_api_key:
            raise ExtractionError("OPENAI_API_KEY is not set")
        self.client = openai.OpenAI(api_key=s.openai_api_key)
        self.model = s.openai_model

    def _send(self, content: list, feedback: str | None) -> dict:
        if feedback:
            content = content + [{"type": "text", "text": feedback}]
        resp = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": content},
            ],
            response_format={
                "type": "json_schema",
                "json_schema": {"name": "invoice", "schema": INVOICE_SCHEMA, "strict": False},
            },
        )
        text = resp.choices[0].message.content or ""
        return json.loads(text)

    def _call_text(self, text, feedback):
        return self._send([{"type": "text", "text": f"Extract this invoice:\n\n{text}"}], feedback)

    def _call_images(self, images, feedback):
        content = [
            {"type": "image_url",
             "image_url": {"url": "data:image/png;base64," + base64.b64encode(img).decode()}}
            for img in images
        ]
        content.append({"type": "text", "text": "Extract this scanned invoice."})
        return self._send(content, feedback)


class DemoExtractor(BaseExtractor):
    """Rule-based reader for the sample invoices. NOT for real invoices."""

    name = "demo"

    def _call_images(self, images, feedback):
        raise ExtractionError(
            "This is a scanned (image-only) PDF. Demo mode can only read digital PDFs. "
            "Set LLM_PROVIDER=anthropic or openai in .env to read scans."
        )

    def _call_text(self, text, feedback):
        def find(pattern, default=None):
            m = re.search(pattern, text, re.MULTILINE | re.IGNORECASE)
            return m.group(1).strip() if m else default

        def num(s):
            return float(s.replace(",", "")) if s else 0.0

        raw_date = find(r"Invoice Date:\s*([0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{4})")
        iso_date = None
        if raw_date:
            iso_date = datetime.strptime(raw_date.replace("/", "-"), "%d-%m-%Y").date().isoformat()

        items = []
        row = re.compile(
            r"^\s*\d+\s+(.+?)\s{2,}(\d{4,8})\s+([\d.]+)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$",
            re.MULTILINE,
        )
        for m in row.finditer(text):
            items.append({
                "description": m.group(1).strip(), "hsn_code": m.group(2),
                "qty": num(m.group(3)), "rate": num(m.group(4)), "amount": num(m.group(5)),
            })

        return {
            "vendor_name": find(r"Seller:\s*(.+?)\s*$", ""),
            "vendor_gstin": find(r"Seller GSTIN:\s*([0-9A-Z]{15})"),
            "buyer_name": find(r"Buyer:\s*(.+?)\s*$"),
            "buyer_gstin": find(r"Buyer GSTIN:\s*([0-9A-Z]{15})"),
            "invoice_number": find(r"Invoice No:\s*(\S+)", ""),
            "invoice_date": iso_date,
            "items": items,
            "subtotal": num(find(r"Subtotal\s+([\d,]+\.\d{2})")),
            "cgst": num(find(r"CGST[^\n]*?([\d,]+\.\d{2})\s*$")),
            "sgst": num(find(r"SGST[^\n]*?([\d,]+\.\d{2})\s*$")),
            "igst": num(find(r"IGST[^\n]*?([\d,]+\.\d{2})\s*$")),
            "total": num(find(r"^\s*Total\s+([\d,]+\.\d{2})")),
        }


def get_extractor() -> BaseExtractor:
    provider = get_settings().llm_provider.lower()
    if provider == "anthropic":
        return AnthropicExtractor()
    if provider == "openai":
        return OpenAIExtractor()
    return DemoExtractor()
