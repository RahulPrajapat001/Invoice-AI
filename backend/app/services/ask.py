"""Ask your books: answer plain-English questions about the invoice data.

    question -> SQL (written by the AI, or by simple rules in demo mode)
             -> SAFETY CHECKS -> run on a READ-ONLY connection -> rows
             -> short answer in words (+ chart hint)

Safety (never run AI-written SQL with write access):
  1. validate_sql(): one statement only, must start with SELECT/WITH, no write
     keywords, no comments, only the allowed tables.
  2. The query runs on a read-only connection (SQLite: mode=ro + query_only;
     PostgreSQL: READ ONLY transaction + statement timeout).
  3. Results are capped (LIMIT) and the query is stopped after a few seconds.
"""
import re
import sqlite3
import time
from datetime import date

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import engine
from ..models import Invoice, Vendor
from . import llm
from .locate import indian_format

MAX_ROWS = 200
TIMEOUT_SECONDS = 5
ALLOWED_TABLES = {"invoices", "invoice_items", "vendors"}
# Column names can follow FROM inside EXTRACT(year FROM invoice_date) / SUBSTRING(x FROM 1)
ALLOWED_COLUMNS = {"invoice_date", "created_at", "processed_at", "reviewed_at", "last_seen", "vendor_name",
                   "invoice_number", "vendor_gstin", "description"}
FORBIDDEN = re.compile(
    r"\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|grant|revoke|truncate|"
    r"copy|exec|execute|merge|into|call|load_extension|sqlite_master|sqlite_schema|pg_\w+|information_schema)\b",
    re.I,
)

SCHEMA_DOC = """Tables (read-only):
invoices(id, status TEXT  -- 'approved' | 'needs_review' | 'queued' | 'processing' | 'rejected' | 'failed',
         source, original_filename, vendor_name, vendor_gstin, buyer_name, buyer_gstin,
         invoice_number, invoice_date DATE, subtotal REAL  -- taxable value before GST,
         cgst REAL, sgst REAL, igst REAL, total REAL  -- grand total incl. GST,
         created_at TIMESTAMP)
invoice_items(id, invoice_id -> invoices.id, description, hsn_code, qty REAL, rate REAL, amount REAL)
vendors(id, gstin, name, invoice_count)
Notes: GST paid = cgst + sgst + igst. Money is in Indian rupees.
Use status = 'approved' for spend / GST figures unless the question says otherwise.
The Indian financial year runs April to March; Q1 = Apr-Jun."""


class AskError(ValueError):
    pass


# ---------- Safety ----------

def validate_sql(sql: str) -> str:
    s = (sql or "").strip().rstrip(";").strip()
    if not s:
        raise AskError("Empty query")
    if ";" in s:
        raise AskError("Only one SQL statement is allowed")
    if "--" in s or "/*" in s:
        raise AskError("SQL comments are not allowed")
    if not re.match(r"^(select|with)\b", s, re.I):
        raise AskError("Only SELECT queries are allowed")
    bad = FORBIDDEN.search(s)
    if bad:
        raise AskError(f"Keyword not allowed: {bad.group(0)}")
    ctes = {m.lower() for m in re.findall(r"(?:\bwith\s+|,\s*)([a-zA-Z_]\w*)\s+as\s*\(", s, re.I)}
    for name in re.findall(r"\b(?:from|join)\s+([a-zA-Z_][\w.]*)", s, re.I):
        if name.lower() not in ALLOWED_TABLES | ctes | ALLOWED_COLUMNS:
            raise AskError(f"Table not allowed: {name}")
    return s


def _sqlite_path() -> str | None:
    url = get_settings().database_url
    return url.replace("sqlite:///", "", 1) if url.startswith("sqlite:///") else None


def run_readonly(sql: str, params: dict | None = None) -> tuple[list[str], list[list]]:
    safe = validate_sql(sql)
    wrapped = f"SELECT * FROM ({safe}) AS q LIMIT {MAX_ROWS}"
    path = _sqlite_path()
    if path:
        conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=5)
        try:
            conn.execute("PRAGMA query_only = ON")
            deadline = time.monotonic() + TIMEOUT_SECONDS
            conn.set_progress_handler(lambda: 1 if time.monotonic() > deadline else 0, 10_000)
            try:
                cur = conn.execute(wrapped, params or {})
            except sqlite3.Error as e:
                raise AskError(f"Query failed: {e}") from e
            cols = [d[0] for d in cur.description or []]
            return cols, [list(r) for r in cur.fetchall()]
        finally:
            conn.close()
    with engine.connect() as conn:  # PostgreSQL and others
        trans = conn.begin()
        try:
            conn.execute(text("SET TRANSACTION READ ONLY"))
            conn.execute(text(f"SET LOCAL statement_timeout = {TIMEOUT_SECONDS * 1000}"))
            res = conn.execute(text(wrapped), params or {})
            cols = list(res.keys())
            rows = [list(r) for r in res.fetchall()]
        except Exception as e:  # noqa: BLE001
            raise AskError(f"Query failed: {e}") from e
        finally:
            trans.rollback()
        return cols, rows


# ---------- Periods ----------

def _fy_start(d: date) -> date:
    return date(d.year if d.month >= 4 else d.year - 1, 4, 1)


def parse_period(q: str, today: date) -> tuple[date, date, str] | None:
    """Return (start, end_exclusive, label) for phrases like 'this month', 'last quarter', 'this year'."""
    def month_start(d):
        return d.replace(day=1)

    def add_months(d, n):
        m = d.month - 1 + n
        return date(d.year + m // 12, m % 12 + 1, 1)

    if "last month" in q:
        start = add_months(month_start(today), -1)
        return start, month_start(today), "last month"
    if "this month" in q:
        return month_start(today), add_months(month_start(today), 1), "this month"
    q_start = add_months(month_start(today), -((today.month - 4) % 3))
    if "last quarter" in q:
        return add_months(q_start, -3), q_start, "last quarter"
    if "this quarter" in q or "quarter" in q:
        return q_start, add_months(q_start, 3), "this quarter"
    if "last year" in q or "last financial year" in q:
        fy = _fy_start(today)
        return date(fy.year - 1, 4, 1), fy, "last financial year"
    if "this year" in q or "financial year" in q or " fy" in q:
        fy = _fy_start(today)
        return fy, date(fy.year + 1, 4, 1), "this financial year"
    return None


def _rupees(x) -> str:
    return "₹" + indian_format(float(x or 0))


# ---------- Demo planner (no AI): understands common questions ----------

def _find_vendor(db: Session, q: str) -> tuple[str, str] | None:
    vendors = {(v.gstin, v.name) for v in db.scalars(select(Vendor)).all()}
    for g, n in db.execute(select(Invoice.vendor_gstin, Invoice.vendor_name).where(Invoice.vendor_gstin.is_not(None)).distinct()).all():
        if n:
            vendors.add((g, n))
    best = None
    for gstin, name in vendors:
        words = [w for w in re.findall(r"[a-z0-9]+", name.lower()) if len(w) >= 4]
        if name.lower() in q or (words and words[0] in q) or gstin.lower() in q:
            best = (gstin, name)
    return best


def demo_plan(db: Session, question: str, today: date) -> dict | None:
    q = " " + question.lower().strip() + " "
    period = parse_period(q, today)
    where, params, label = "", {}, ""
    if period:
        where = " AND invoice_date >= :start AND invoice_date < :end"
        params = {"start": period[0].isoformat(), "end": period[1].isoformat()}
        label = f" ({period[2]})"

    vendor = _find_vendor(db, q)
    if vendor and re.search(r"\b(gst|tax|spend|spent|paid|pay|total|purchase|bought|how much)\b", q):
        params["g"] = vendor[0]
        return {
            "title": f"{vendor[1]}{label}",
            "sql": "SELECT vendor_name, COUNT(*) AS invoices, ROUND(SUM(subtotal), 2) AS taxable, "
                   "ROUND(SUM(cgst + sgst + igst), 2) AS gst, ROUND(SUM(total), 2) AS total "
                   f"FROM invoices WHERE status = 'approved' AND vendor_gstin = :g{where} GROUP BY vendor_name",
            "params": params, "chart": None,
            "answer": lambda cols, rows: (
                f"For {vendor[1]}{label}: {rows[0][1]} approved invoice(s), GST paid {_rupees(rows[0][3])}, "
                f"total {_rupees(rows[0][4])}." if rows else f"No approved invoices from {vendor[1]}{label}."),
        }
    if re.search(r"\b(review|check|flagged|problem|wrong|issue)", q):
        return {
            "title": "Invoices that need a look",
            "sql": "SELECT id, vendor_name, invoice_number, invoice_date, total FROM invoices "
                   f"WHERE status = 'needs_review'{where} ORDER BY invoice_date DESC",
            "params": params, "chart": None,
            "answer": lambda cols, rows: (f"{len(rows)} invoice(s) need a look{label}." if rows
                                          else f"Nothing needs review{label}."),
        }
    m = re.search(r"(above|over|more than|greater than|bigger than|>)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|l|lakh|lakhs|cr|crore)?\b", q)
    if m:
        n = float(m.group(2).replace(",", ""))
        n *= {"k": 1e3, "thousand": 1e3, "l": 1e5, "lakh": 1e5, "lakhs": 1e5, "cr": 1e7, "crore": 1e7}.get(m.group(3) or "", 1)
        params["n"] = n
        return {
            "title": f"Invoices above {_rupees(n)}{label}",
            "sql": "SELECT id, vendor_name, invoice_number, invoice_date, status, total FROM invoices "
                   f"WHERE total > :n AND status NOT IN ('rejected', 'failed'){where} ORDER BY total DESC",
            "params": params, "chart": None,
            "answer": lambda cols, rows: f"{len(rows)} invoice(s) above {_rupees(n)}{label}.",
        }
    if re.search(r"\b(top|biggest|largest|most|main)\b.*\b(vendor|vendors|supplier|suppliers)\b|\b(vendor|supplier)s? .*\b(most|top)\b", q):
        return {
            "title": f"Top vendors by approved spend{label}",
            "sql": "SELECT vendor_name, COUNT(*) AS invoices, ROUND(SUM(total), 2) AS total FROM invoices "
                   f"WHERE status = 'approved'{where} GROUP BY vendor_name ORDER BY total DESC LIMIT 10",
            "params": params, "chart": {"type": "bar", "x": "vendor_name", "y": "total"},
            "answer": lambda cols, rows: (f"Your biggest supplier{label} is {rows[0][0]} with {_rupees(rows[0][2])} "
                                          f"across {rows[0][1]} invoice(s)." if rows else "No approved invoices yet."),
        }
    if re.search(r"\b(month|monthly|trend|over time|by month)\b", q):
        return {
            "title": "Approved purchases by month",
            "sql": "SELECT substr(CAST(invoice_date AS TEXT), 1, 7) AS month, COUNT(*) AS invoices, "
                   "ROUND(SUM(total), 2) AS total, ROUND(SUM(cgst + sgst + igst), 2) AS gst FROM invoices "
                   f"WHERE status = 'approved' AND invoice_date IS NOT NULL{where} GROUP BY month ORDER BY month",
            "params": params, "chart": {"type": "line", "x": "month", "y": "total"},
            "answer": lambda cols, rows: (f"Purchases over {len(rows)} month(s); latest month {rows[-1][0]}: "
                                          f"{_rupees(rows[-1][2])}." if rows else "No approved invoices yet."),
        }
    if re.search(r"\b(gst|tax|itc|cgst|sgst|igst)\b", q):
        return {
            "title": f"GST on approved invoices{label}",
            "sql": "SELECT COUNT(*) AS invoices, ROUND(SUM(cgst), 2) AS cgst, ROUND(SUM(sgst), 2) AS sgst, "
                   "ROUND(SUM(igst), 2) AS igst, ROUND(SUM(cgst + sgst + igst), 2) AS total_gst FROM invoices "
                   f"WHERE status = 'approved'{where}",
            "params": params, "chart": None,
            "answer": lambda cols, rows: (f"Total GST on approved invoices{label}: {_rupees(rows[0][4])} "
                                          f"(CGST {_rupees(rows[0][1])}, SGST {_rupees(rows[0][2])}, IGST {_rupees(rows[0][3])})."
                                          if rows and rows[0][0] else f"No approved invoices{label}."),
        }
    if re.search(r"\b(spend|spent|purchases?|bought|total)\b", q):
        return {
            "title": f"Total approved purchases{label}",
            "sql": "SELECT COUNT(*) AS invoices, ROUND(SUM(subtotal), 2) AS taxable, ROUND(SUM(total), 2) AS total "
                   f"FROM invoices WHERE status = 'approved'{where}",
            "params": params, "chart": None,
            "answer": lambda cols, rows: (f"Approved purchases{label}: {_rupees(rows[0][2])} across {rows[0][0]} invoice(s)."
                                          if rows and rows[0][0] else f"No approved invoices{label}."),
        }
    if re.search(r"\b(how many|count|number of)\b", q) or "status" in q:
        return {
            "title": "Invoices by status",
            "sql": f"SELECT status, COUNT(*) AS invoices FROM invoices WHERE 1 = 1{where} GROUP BY status ORDER BY invoices DESC",
            "params": params, "chart": {"type": "bar", "x": "status", "y": "invoices"},
            "answer": lambda cols, rows: f"{sum(r[1] for r in rows)} invoice(s){label}: "
                                         + ", ".join(f"{r[1]} {r[0].replace('_', ' ')}" for r in rows) + ".",
        }
    return None


DEMO_HELP = ("In demo mode I understand questions like: \"How much GST did we pay this quarter?\", "
             "\"Which invoices need review?\", \"Top vendors\", \"Invoices above ₹50,000\", "
             "\"Purchases by month\", \"How much did we spend with Malnad Spices?\". "
             "Connect Claude or OpenAI in .env to ask anything.")


# ---------- AI planner ----------

PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "sql": {"type": "string", "description": "One read-only SELECT query"},
        "title": {"type": "string", "description": "Short title for the result"},
        "chart_type": {"type": "string", "enum": ["bar", "line", "none"]},
        "chart_x": {"type": "string", "description": "Column for the x axis / labels, or empty"},
        "chart_y": {"type": "string", "description": "Numeric column for the y axis, or empty"},
    },
    "required": ["sql", "title", "chart_type"],
}
ANSWER_SCHEMA = {"type": "object", "properties": {"answer": {"type": "string"}}, "required": ["answer"]}


def ai_plan(question: str, today: date, error: str | None = None) -> dict:
    dialect = engine.dialect.name
    system = (f"You turn questions about a business's purchase invoices into ONE read-only {dialect} SELECT query.\n"
              f"{SCHEMA_DOC}\nToday is {today.isoformat()}. Never modify data. No comments. "
              "Name aggregate columns clearly. Suggest a bar chart for categories, line for time, none for single values.")
    user = question if not error else f"{question}\n\nYour previous query failed: {error}. Fix it."
    plan = llm.complete_json(system, user, PLAN_SCHEMA, name="sql_plan")
    chart = None
    if plan.get("chart_type") in ("bar", "line") and plan.get("chart_x") and plan.get("chart_y"):
        chart = {"type": plan["chart_type"], "x": plan["chart_x"], "y": plan["chart_y"]}
    return {"sql": plan["sql"], "title": plan.get("title") or "Result", "chart": chart, "params": {}}


def ai_answer(question: str, cols: list[str], rows: list[list]) -> str:
    preview = "\n".join(", ".join(str(v) for v in r) for r in rows[:25])
    system = ("Answer the question in 1-2 short sentences using ONLY the query result. "
              "Write money as ₹ with Indian digit grouping. If the result is empty, say so.")
    user = f"Question: {question}\nColumns: {', '.join(cols)}\nRows ({len(rows)} total):\n{preview}"
    return llm.complete_json(system, user, ANSWER_SCHEMA, name="answer", max_tokens=400)["answer"]


# ---------- Entry point ----------

def _jsonable(v):
    if isinstance(v, (date,)):
        return v.isoformat()
    return v


def ask(db: Session, question: str, today: date | None = None) -> dict:
    question = (question or "").strip()
    if not question:
        raise AskError("Type a question first")
    if len(question) > 500:
        raise AskError("Please keep the question under 500 characters")
    today = today or date.today()

    if llm.provider() in ("anthropic", "openai"):
        plan = ai_plan(question, today)
        try:
            cols, rows = run_readonly(plan["sql"], plan["params"])
        except AskError as e:  # one retry with the error message
            plan = ai_plan(question, today, error=str(e))
            cols, rows = run_readonly(plan["sql"], plan["params"])
        answer = ai_answer(question, cols, rows)
        mode = "ai"
    else:
        plan = demo_plan(db, question, today)
        if plan is None:
            return {"mode": "demo", "answer": DEMO_HELP, "title": None, "columns": [], "rows": [],
                    "chart": None, "sql": None}
        cols, rows = run_readonly(plan["sql"], plan["params"])
        answer = plan["answer"](cols, rows)
        mode = "demo"

    return {"mode": mode, "answer": answer, "title": plan["title"], "columns": cols,
            "rows": [[_jsonable(v) for v in r] for r in rows], "chart": plan["chart"], "sql": plan["sql"]}


EXAMPLES = [
    "How much GST did we pay this quarter?",
    "Which invoices need review?",
    "Who are our top vendors?",
    "Show invoices above ₹50,000",
    "Purchases by month",
    "How many invoices by status?",
]


def examples(db: Session) -> list[str]:
    out = list(EXAMPLES)
    v = db.scalar(select(Vendor).order_by(Vendor.invoice_count.desc()).limit(1))
    if v:
        out.insert(1, f"How much did we spend with {v.name}?")
    return out[:6]

