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
