# Kamaju · Surat Tugas (ST) & Deklarasi

Web app (Next.js, for Vercel) where employees fill **Form ST** (Form-052-002) and **Form Deklarasi** (Form-052-001), sign on screen, and one admin checks, stamps the approvers' signatures in order and downloads the PDF. No paid database: data lives in a Google Sheet, files in Google Drive, behind a small Google Apps Script API.

## How it works

```
Browser (submitters: no login; admin: password)
   │
Next.js on Vercel ── draws the PDFs itself (pdf-lib) from a template extracted from your Excel
   │  POST + shared secret
Google Apps Script web app (runs as a dedicated Kamaju Google account)
   ├─ Google Sheet  (tabs Records, Settings)
   └─ Drive folder  (submitter signatures, admin signatures, receipts)
```

**PDF layout.** The two sheets of `DKL DAN ST.xlsx` were converted to JSON templates (`src/lib/pdf/templates/*.json`: column widths, row heights, merges, borders, fills, fonts, static text) by `scripts/extract_template.py`. The PDF is drawn from that grid, so the layout, labels and notes are the workbook's. Nothing is exported through Google Sheets because Sheets drops the Excel text boxes/shapes (document-number box, name brackets) on import.

### Flow

| Document | Steps | PDF download |
|---|---|---|
| Surat Tugas | Submitter fills + signs → admin presses **Paraf Andi Wijaya** (paraf goes inside the Pemberi Tugas box, right side, no name) → admin presses **Edy Saputra** | admin any time (preview/partial); submitter once fully approved |
| Tambahan Uang Muka (TUM) | Submitter enters an approved ST code, the ST data is copied in, they tick the extra costs + sign → same steps as ST. PDF = workbook sheet "Form ST (3)" | same as ST |
| Deklarasi | Submitter (needs an approved ST code) fills, uploads receipts, signs → **Maulyna** → **Andi Wijaya** → **Edy Saputra** | admin after every step (partial); submitter once fully approved |

Limits: ST total ≤ Rp 5.000.000, TUM total ≤ Rp 3.000.000, one TUM per ST (a rejected one may be sent again), no TUM before the ST is approved or after its Deklarasi is in. Deklarasi uang muka = ST + approved TUM.

The admin keeps the approvers' names and signature images (menu *Penanggung jawab*) and the order is enforced by the server. "Batalkan persetujuan terakhir" undoes a mistaken stamp; "Tolak" rejects with a reason shown on the status page.

Rules implemented: required fields (*), Beban always PERUSAHAAN, Status Job always FIELD, Jumlah Hari computed as `HARI` (difference of the dates, as in the sample sheet: 8 Dec → 7 Jan = 30), 12-item estimate checklist with ≥1 ticked and an amount for each tick, Total Estimasi = sum of ticked items, "Total Estimasi diluar Tiket by GAD" and "Uang Muka Yang Diizinkan" stay empty, Pemberi Tugas = EDY SAPUTRA, Mengetahui box blank, Deklarasi uang muka = ST total estimate, Kembali ke Karyawan / Kembali ke PT. KAMAJU filled automatically, more than 9 expense lines add rows, up to 4 destinations, receipts (photos auto-compressed, or PDF ≤ 3 MB) are printed after the form.

## Setup

### 1. Google side (about 10 minutes, one Google account)
Use one Google account that will own the data (a dedicated Kamaju Gmail is best; a personal Gmail works too). The Sheet and Drive folder are created in that account's Drive and are not shared with anyone. If the account is a company Google Workspace account and step 3 only offers "Anyone within <company>", use a normal Gmail account instead, because Vercel must reach the script without signing in.

1. Open <https://script.google.com> → **New project**. Paste the contents of `apps-script/Code.gs` over the default file. Save.
2. Choose function **`setup`** → **Run** → accept the permissions. (Creates the Sheet and Drive folder and a random secret.) Open **View → Logs** and copy the line `SECRET …`.
3. **Deploy → New deployment → Web app**: *Execute as: Me*, *Who has access: Anyone*. Copy the **Web app URL** (ends in `/exec`).
   The URL is public but every call must contain the secret, and the sheet/folder are not shared with anyone.
4. After changing `Code.gs` later, use *Deploy → Manage deployments → Edit → New version*.

`setup` also installs a **daily cleanup** (around 02:00 in the script's time zone; see *Triggers* in the Apps Script editor). Run `setup` again after pasting a new `Code.gs`; it replaces the trigger, it doesn't add a second one.

### 2. Vercel (deployed by GitHub Actions)
Vercel Hobby refuses Git-integration deploys of private repos when the commit author is not the account owner, so `.github/workflows/deploy.yml` deploys with the Vercel CLI instead: push to `main` = production, any other branch = preview.

One-time setup, logged in to Vercel as the account that owns the site:
1. On vercel.com create a project (**Add New → Project**; any placeholder import is fine, or run `npx vercel link` locally). Do **not** rely on its Git integration.
2. Run `npx vercel link` in this folder; it writes `.vercel/project.json` with `orgId` and `projectId` (git-ignored).
3. Create a token: vercel.com → Account Settings → Tokens.
4. In the GitHub repo → Settings → Secrets and variables → Actions, add secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` (= orgId) and `VERCEL_PROJECT_ID` (= projectId).
5. Push to `main`.

`.env.local` and `.data/` are git-ignored and never uploaded. Set these Environment Variables (Project → Settings → Environment Variables, for Production), then redeploy:

| Name | Value |
|---|---|
| `GAS_URL` | the Web app URL |
| `GAS_SECRET` | the `SECRET` from the Apps Script log |
| `ADMIN_PASSWORD` | the admin's password |
| `SESSION_SECRET` | random string, 32+ chars (`openssl rand -base64 32`) |

Deploy, open `/admin`, log in, go to **Penanggung jawab** and fill the three roles (Admin / Pemeriksa, SPV with paraf, Dept Head) with a name and an uploaded or drawn signature. Then submit one test ST from the home page, approve it and download the PDF. The Sheet tab *Records* should show the row and the Drive folder the signature files. Done.

Notes: Vercel Hobby is meant for non-commercial use; a company deployment may need Pro. Requests are capped at 4.5 MB, which is why photos are shrunk in the browser and files go up one by one.

### Local development
```
npm install
cp .env.example .env.local   # leave GAS_URL empty → data is kept in ./.data (dev only)
npm run dev
npm test                      # PDF unit tests
rm -rf .data && BASE=http://localhost:3000 npx tsx scripts/e2e.ts   # end-to-end smoke test
npm run samples               # writes sample PDFs to out-samples/
```

## Layout choices to confirm
- **Paraf position:** inside the Pemberi Tugas box, at its right side. To put it just outside the box instead, set `PARAF_PLACEMENT = "outside"` in `src/lib/pdf/st.ts`.
- **Deklarasi "Note" block** (Lokasi site / Jumlah hari / Tanggal / s.d) shows the first destination.
- ST has no number field; the **ST code** (e.g. `ST-261216-AB12C`) is printed in the Deklarasi "NO.ST" line.
- Fonts are Helvetica/Times (the workbook uses Arial/Tahoma), so text widths differ very slightly.

## Changing who signs (no code needed)

Admin menu **Penanggung jawab** (`/admin/signatures`) holds three roles: Admin / Pemeriksa, Supervisor (SPV) and Dept Head / Pemberi Tugas. Each is a package of name + signature (the SPV also has a paraf). Upload a photo of the signature on paper (the paper background is removed in the browser, with a slider for faint ink or shadows) or let the person sign full screen on a laptop or phone. The names printed on ST, TUM and Deklarasi come from here. Every approval stores the name and image used at that moment, so documents that were already signed keep the old signer after a change. The settings live in the store setting `signers` (Google Sheet tab Settings in production), images in Drive.

## Storage: what is kept and what is deleted after 30 days

Drive folder `Kamaju ST + Deklarasi (files)` has three subfolders:

| Subfolder | Holds | Kept |
|---|---|---|
| `uploads` | submitter signatures, receipt photos and receipt PDFs | 30 days after the document was submitted, if the document is finished |
| `final` | one saved PDF per finished document (ST, TUM, Deklarasi with receipts merged in) | forever |
| `signers` | approver signatures and paraf (Penanggung jawab) | forever |

- When a document is fully approved (or rejected) the app saves its PDF to `final`. Downloads of finished documents serve that saved copy. Older finished documents without one get it on their next download.
- The daily cleanup moves a document's uploads to the Drive trash only when it is finished, its saved PDF exists and it was submitted more than 30 days ago. Documents still waiting for approval keep everything. Receipts uploaded for a form that was never sent are removed after 30 days too.
- The Sheet row stays (every typed field, the ST / TUM / DKL code, approvals), so it can still be searched on the dashboard and the PDF downloaded at any time. The admin page shows a note on purged documents, and their last approval can no longer be undone.
- Change the period with the Script property `RETENTION_DAYS`. Drive empties its trash by itself after 30 days.
