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
| Deklarasi | Submitter (needs an approved ST code) fills, uploads receipts, signs → **Maulyna** → **Andi Wijaya** → **Edy Saputra** | admin after every step (partial); submitter once fully approved |

The admin keeps the approvers' signature images (menu *Tanda tangan*) and the order is enforced by the server. "Batalkan persetujuan terakhir" undoes a mistaken stamp; "Tolak" rejects with a reason shown on the status page.

Rules implemented: required fields (*), Beban always PERUSAHAAN, Status Job always FIELD, Jumlah Hari computed as `HARI` (difference of the dates, as in the sample sheet: 8 Dec → 7 Jan = 30), 12-item estimate checklist with ≥1 ticked and an amount for each tick, Total Estimasi = sum of ticked items, "Total Estimasi diluar Tiket by GAD" and "Uang Muka Yang Diizinkan" stay empty, Pemberi Tugas = EDY SAPUTRA, Mengetahui box blank, Deklarasi uang muka = ST total estimate, Kembali ke Karyawan / Kembali ke PT. KAMAJU filled automatically, more than 9 expense lines add rows, up to 4 destinations, receipts (photos auto-compressed, or PDF ≤ 3 MB) are printed after the form.

## Setup

### 1. Google side (about 10 minutes, use a dedicated Kamaju Google account)
1. Open <https://script.google.com> → **New project**. Paste the contents of `apps-script/Code.gs` over the default file. Save.
2. Choose function **`setup`** → **Run** → accept the permissions. (Creates the Sheet and Drive folder and a random secret.) Open **View → Logs** and copy the line `SECRET …`.
3. **Deploy → New deployment → Web app**: *Execute as: Me*, *Who has access: Anyone*. Copy the **Web app URL** (ends in `/exec`).
   The URL is public but every call must contain the secret, and the sheet/folder are not shared with anyone.
4. After changing `Code.gs` later, use *Deploy → Manage deployments → Edit → New version*.

### 2. Vercel
Import the repo/folder, framework Next.js, and set Environment Variables:

| Name | Value |
|---|---|
| `GAS_URL` | the Web app URL |
| `GAS_SECRET` | the `SECRET` from the Apps Script log |
| `ADMIN_PASSWORD` | the admin's password |
| `SESSION_SECRET` | random string, 32+ chars (`openssl rand -base64 32`) |

Deploy, open `/admin`, log in, go to **Tanda tangan** and upload the 4 images (paraf Andi, Edy, Maulyna, Andi). Done.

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
