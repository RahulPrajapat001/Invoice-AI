<<<<<<< HEAD
# Bahi: AI invoice processing for Indian small businesses (v6, all Next.js)

Upload GST invoices (PDF). AI reads them. Plain code re-checks every number, GSTIN and tax rule.
Clean invoices are approved automatically; the rest wait for a person, with the problem highlighted
on the PDF. Then reconcile with GSTR-2B, export to Tally or Excel, or ask questions about your books.

**v6 change:** the Python backend has been moved into Next.js. The website and the server are now
**one project**, so the whole thing deploys to Vercel. Gemini (free key) is now the default AI.

---

## 1. How it fits together

```
 Browser (pages in app/app/...)
    │  fetch("/api/...")          same website, no separate backend
    ▼
 API routes  (app/api/**/route.ts)       ← this used to be FastAPI
    │
    ├── server/services/*.ts   extractor, validator, vendor memory, GSTR-2B, Tally, Ask…
    ├── server/services/llm.ts → Gemini / Claude / OpenAI / demo
    └── server/db.ts           → Postgres (Neon on Vercel) or a local file DB on your PC
```

Analogy: before, Bahi was a shop (website) plus a separate godown (Python server) across the road,
and you had to run both. Now the godown is inside the shop. One building, one key, one address.

| Folder | What's inside |
|---|---|
| `app/` | Pages (`app/page.tsx` landing, `app/app/*` dashboard) and **API routes** (`app/api/*`) |
| `server/` | All backend logic: `config.ts` (reads .env), `db.ts`, `services/*` |
| `components/`, `lib/` | UI pieces; `lib/api.ts` = every call the pages make to the API |
| `middleware.ts` | Password lock (`APP_PASSWORD`) |
| `samples/`, `test_invoices/` | Test PDFs and a sample GSTR-2B |
| `tests/` | 36 automated tests (`npm test`) |
| `vercel.json` | Daily cron job at 8 PM IST |

### What changed because Vercel is "serverless"
* **No always-running worker.** After an upload, the inbox page calls `/api/jobs/run`, which reads
  queued invoices for up to ~45 seconds, then the page calls it again until the queue is empty.
  Think of a waiter who only moves when called, instead of a cook standing by the stove all day.
* **No disk.** PDFs are stored inside Postgres (`invoice_files` table), not in a folder.
* **Max ~4 MB per PDF** (Vercel's request limit). Files are uploaded one at a time.
* **PDF pages are drawn in your browser** (pdf.js), not turned into images on the server.

---

## 2. Run it on your computer (10 minutes)

**You need:** Node.js 20 or newer (`node -v`).

```bash
npm install                 # downloads the libraries (once)
cp .env.example .env.local  # your private settings file
npm run dev                 # open http://localhost:3000
```

With an empty `.env.local` you're in **demo mode**: it reads only the sample PDFs in `samples/`.
The database is created automatically in a `.data/` folder.

### Turn on Gemini (free)
1. Go to **https://aistudio.google.com/apikey**, sign in with Google, click **Create API key**.
2. Open `.env.local` and paste it: `GEMINI_API_KEY=AIza...`
3. Stop `npm run dev` (Ctrl+C) and start it again. The sidebar now says **Gemini**.

> ⚠️ **Free tier, real clients:** on the free tier Google may use what you send to improve its
> products, and it allows only a few requests per minute and per day. Use it for testing and demos.
> Before you process real clients' invoices, turn on billing for the key in AI Studio (paid tier
> data isn't used that way, and it costs very little with the Flash model).
> If you hit the limit, Bahi keeps the invoice queued, waits 30 seconds and tries again.

---

## 3. Put it on the internet (Vercel)

### Step A: a free Postgres database (Neon)
Vercel can't keep a database file, so we use an online Postgres.
1. Sign up at **https://neon.tech** → **Create project** (pick the Singapore or Mumbai region if offered).
2. On the dashboard click **Connect**, turn **Connection pooling ON**, copy the URL.
   It contains `-pooler` and ends with `?sslmode=require`.
3. That URL is your `DATABASE_URL`. Bahi creates its tables by itself on first use.

### Step B: put the code on GitHub
```bash
git init && git add . && git commit -m "Bahi v6"
# create an empty repo on github.com, then:
git remote add origin https://github.com/<you>/bahi.git
git push -u origin main
```
`.gitignore` already keeps `.env.local`, `.data/` and `node_modules/` out of GitHub.

### Step C: import into Vercel
1. **https://vercel.com** → **Add New → Project** → pick the `bahi` repo. Framework: Next.js (auto).
2. Before clicking Deploy, open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `GEMINI_API_KEY` | your key from AI Studio |
   | `DATABASE_URL` | the Neon `-pooler` URL |
   | `APP_PASSWORD` | a password for the dashboard (**don't skip this**) |
   | `CRON_SECRET` | any long random text |
3. Click **Deploy**. In ~2 minutes you get `https://bahi-xxxx.vercel.app`.
4. Open `/app`; the browser asks for a login: any username + your `APP_PASSWORD`.

Changing a variable later: Project → Settings → Environment Variables → edit → **Redeploy**
(variables are read when the app starts).

> **Vercel plan:** the free *Hobby* plan is for personal, non-commercial use. For paid client work,
> use the Pro plan (or deploy on the client's own Vercel account).

---

## 4. Every setting in `.env` explained

`.env.example` is the template (safe to share; no secrets). Your real values go in
**`.env.local`** on your computer and in **Vercel → Settings → Environment Variables** online.

| Variable | Needed? | What it does |
|---|---|---|
| `LLM_PROVIDER` | no | `gemini`, `anthropic`, `openai` or `demo`. Empty = Gemini if a key exists, else demo |
| `GEMINI_API_KEY` | for real use | Free key from aistudio.google.com. The AI that reads invoices |
| `GEMINI_MODEL` | no | Default `gemini-3.8-flash` |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | no | Use Claude instead (paid) |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | no | Use OpenAI instead (paid) |
| `DATABASE_URL` | on Vercel: yes | Postgres URL (Neon). Empty = local `.data/` database |
| `MAX_UPLOAD_MB` | no | Default 4. Don't raise it on Vercel |
| `APP_PASSWORD` | on Vercel: yes | Locks the dashboard and API |
| `CRON_SECRET` | recommended | Protects `/api/cron` (the daily job) |
| `EMAIL_ENABLED`, `IMAP_*` | no | Read PDF attachments from an inbox (Gmail needs an App Password) |
| `SUMMARY_ENABLED`, `SMTP_*`, `SUMMARY_TO` | no | Daily summary email |
| `GEMINI_BASE_URL` | never | Only used by the tests |

Rule of thumb: anything with KEY, PASSWORD, SECRET or a URL with a password inside is secret.
Never paste these into code, screenshots or GitHub.

---

## 5. Features and their limits online
* **Email intake:** runs with the daily cron (once a day on the Hobby plan); `POST /api/email/check` runs it on demand.
* **Tally "Send directly":** Tally runs on a PC in the shop; a Vercel server on the internet usually
  can't reach it. Online, use **Download XML** and import it in Tally. Direct send works when you run
  `npm run dev` on the same network as Tally.
* **Ask your books:** the AI writes SQL, but Bahi only runs it inside a read-only transaction and blocks
  anything other than a single SELECT on the invoice tables.

## 6. Tests
```bash
npm test                 # 36 tests, in-memory database, fake Gemini server (no key needed)
TEST_DATABASE_URL=postgresql://... npm test   # same tests on a real Postgres (it gets emptied!)
npm run typecheck
```
=======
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
>>>>>>> fafba3d0d57053b843e0ece4f75dae2bb346818b
