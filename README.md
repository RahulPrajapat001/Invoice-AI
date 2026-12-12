# Bahi: invoice automation for small businesses

Bahi reads GST invoices (PDF), pulls out vendor, GSTIN, items, tax and totals with an AI model, **re-checks every number with plain code**, and only asks a human when something doesn't add up.

- **Backend:** Python, FastAPI, SQLAlchemy, a database-backed job queue, pdfplumber, PyMuPDF, Claude or OpenAI
- **Frontend:** Next.js 14, Tailwind CSS, Framer Motion, three.js (react-three-fiber) for the 3D hero, dark-blue theme
- **Works without an API key:** demo mode reads the sample invoices with simple rules, so you can run everything first and add AI later.

---

## 1. Run it (about 5 minutes)

You need **Python 3.11+** and **Node.js 18+**. You need three terminals.

### Terminal 1: API server
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # Windows: copy .env.example .env
uvicorn app.main:app --reload
```
Open http://localhost:8000/docs to see and try every endpoint.

### Terminal 2: worker (does the slow AI work)
```bash
cd backend
# activate the same .venv
python -m app.worker
```

### Terminal 3: website
```bash
cd frontend
npm install
npm run dev
```
Open **http://localhost:3000**, click **Open the app**, and drop the PDFs from `backend/samples/` into the inbox.

What you should see:

| Sample | Result | Why |
|---|---|---|
| 01_clean_same_state | Verified | All checks pass (CGST + SGST, same state) |
| 02_clean_inter_state | Verified | All checks pass (IGST, different states) |
| 03_items_dont_add_up | Check | Items add up to ₹11,375 but subtotal says ₹11,500 |
| 04_wrong_gst_type | Check | Tamil Nadu → Karnataka should be IGST, not CGST + SGST |
| 05_bad_gstin | Check | GSTIN checksum digit is wrong |
| 06_scanned_copy | Failed in demo mode | A scan needs a real vision model (step 2) |

Open an invoice marked **Check**, fix the number, press **Save and re-check** (Ctrl/⌘ + S), and watch it turn **Verified**. Keyboard: `A` approves, `N` opens the next invoice to check.

### Or run everything with Docker
```bash
cp backend/.env.example backend/.env
docker compose up --build
```

---

## 2. Advanced features (v3)

All of these work in demo mode with the sample files.

| Feature | Where | Try it |
|---|---|---|
| **Highlight on the original** | Review screen | Click any field (Total, GSTIN…): a glowing box shows where it was read on the page. Failed checks are outlined in red. Click a value on the page to jump to its field. (Digital PDFs; scans have no word positions.) |
| **Vendor memory** | Review screen + **Vendors** page | Fix a vendor's name on T1, then upload T5 (same vendor): the fix is applied automatically and shown under "Learned from past corrections". With a real AI, past corrections are also sent as hints. New rules flag a vendor's unusual GST rate or an unusually large amount. |
| **GSTR-2B reconciliation** | **GSTR-2B match** page | Upload `backend/test_invoices/sample_gstr2b_dec2026.json` (or the `.xlsx`). See Matched / Mismatch / Missing in 2B (ITC at risk) / Missing in books, export to Excel. |
| **Tally export** | **Tally export** page | Set ledger names, preview the Dr/Cr lines, download the XML for TallyPrime import, or send directly to TallyPrime's XML server (port 9000). Supplier ledger names per vendor on the Vendors page. |
| **Ask your books** | **Ask your books** page | "How much GST did we pay this quarter?", "Top vendors", "Invoices above ₹50,000". Demo mode understands common questions; with Claude/OpenAI you can ask anything. AI-written SQL is checked (SELECT only, allowed tables only) and run on a **read-only** connection. |

Upgrading from v2: just replace the code. On start, Bahi adds the new tables/columns to your existing database automatically; your invoices stay.

---

## 3. Turn on real AI

Edit `backend/.env`, then restart the API and the worker:

```env
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
```
or
```env
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
```
Model names are set in the same file (`ANTHROPIC_MODEL`, `OPENAI_MODEL`). Now real invoices from any vendor work, and scanned PDFs are read with vision. Use **Re-read** on the failed scan to try it again.

**Optional extras in `.env`:**
- `EMAIL_ENABLED=true` plus IMAP details: the worker checks your inbox every 2 minutes and queues PDF attachments. For Gmail, create an *App password*.
- `SUMMARY_ENABLED=true` plus SMTP details: a daily summary email after `SUMMARY_HOUR`.
- `DATABASE_URL=postgresql+psycopg://...` to use PostgreSQL instead of SQLite (also `pip install psycopg[binary]`).

---

## 4. How it works

```
Upload / Email ─► API saves file + row (status = queued) ─► replies instantly
                                   │
                              jobs table (the queue)
                                   ▼
Worker: read PDF ─► digital? send TEXT to AI : send PAGE IMAGES to vision AI
        ─► AI answers in the exact Pydantic schema (forced tool call / JSON schema)
        ─► validator.py re-checks everything ─► duplicate check
        ─► approved  or  needs_review (with reasons)
                                   ▼
Human on the review screen: fix ─► all rules run again ─► approve / reject
                                   ▼
Dashboard · Excel export (Indian number format, two sheets)
```

### The checks (`backend/app/services/validator.py`)
1. Required fields present
2. Every line: qty × rate = amount
3. Items add up to the subtotal
4. Subtotal + GST = total (±₹1 for round-off)
5. Never IGST and CGST/SGST together; CGST = SGST
6. GST not above the highest slab
7. GSTIN format, state code and **checksum digit** (catches single misread characters)
8. Place of supply: same state → CGST + SGST, different states → IGST
9. Invoice date not in the future or older than 2 years
10. Duplicate: same vendor GSTIN + invoice number already exists

### Project map
```
backend/
  app/main.py              FastAPI app
  app/config.py            all settings from .env
  app/db.py, models.py     database + tables (invoices, invoice_items, vendors, jobs)
  app/schemas.py           Pydantic shapes: ExtractedInvoice is the AI's contract
  app/api/invoices.py      upload, list, detail, page images, edit, approve, reject, reprocess
  app/api/misc.py          stats, vendors (+ edit), Excel export, health
  app/api/recon.py         GSTR-2B upload, saved runs, Excel export
  app/api/tally.py         Tally settings, preview, XML, push
  app/api/ask.py           Ask your books
  app/services/
    pdf_reader.py          text from digital PDFs, images from scans
    extractor.py           Anthropic / OpenAI / Demo readers, schema-forced output + retry
    validator.py           the rules above
    gstin.py               GSTIN checksum + state codes
    pipeline.py            one invoice end to end, revalidate after edits
    storage.py             save file, create queue job
    email_intake.py        IMAP polling
    summary.py, stats.py   daily email + dashboard numbers
    exporter.py            Excel export
    locate.py              where each value sits on the PDF page (highlight boxes)
    vendor_memory.py       corrections, learned fixes, AI hints, vendor insight rules
    gstr2b.py              GSTR-2B JSON/Excel parser, matcher, Excel export
    tally.py               Tally XML vouchers + direct push
    ask.py                 Ask your books: demo planner, AI text-to-SQL, SQL safety, read-only runner
    llm.py                 small helper for JSON answers from Claude/OpenAI
  app/worker.py            the queue worker with retries (1, 2, 4 min backoff)
  scripts/make_samples.py  regenerates the sample invoices
  tests/                   pytest: rules + full upload → worker → review flow
frontend/
  app/page.tsx             landing page: 3D hero, features, scroll-tilt showcase, steps, checks, FAQ
  components/three/        the three.js scene (HeroScene.tsx) + textures drawn in code (textures.ts)
  components/landing/      TiltCard (3D mouse tilt), ScrollTiltShowcase, Reveal, FAQ
  app/app/page.tsx         inbox: upload, filters, search, live status
  app/app/invoices/[id]    review desk: original page | extracted fields
  app/app/dashboard        stats, 7-day chart, top vendors
  app/app/ask              Ask your books (chat, charts, SQL shown)
  app/app/reconcile        GSTR-2B reconciliation
  app/app/vendors          vendor memory + Tally ledger names
  app/app/tally            Tally export
  components/              Stamp, HeroAnimation, UploadDrop, Sidebar...
  tailwind.config.ts       the design system: navy surfaces, blue/violet brand, status colours, fonts
```

### Extra test invoices
`backend/test_invoices/` has 5 more PDFs (clean, IGST, line-math error, total mismatch, duplicate).
Regenerate them with `python scripts/make_test_invoices.py`.
`sample_gstr2b_dec2026.json/.xlsx` is a matching GSTR-2B (`python scripts/make_sample_gstr2b.py`).

### Run the tests
```bash
cd backend
pytest -q
```

---

## 5. Ideas for what to build next
- Multiple clients (add a `clients` table and a `client_id` on invoices, plus login)
- WhatsApp daily summary
- Swap the DB queue for Celery + Redis when volume grows
- Decode the signed e-invoice QR code to cross-check the AI's answer
- Highlight boxes for scanned invoices (ask the vision model for coordinates, or use OCR with positions)
