# Vilsun ERP upgrade – how to put it live

Do these in order. Take a Supabase backup first (Database → Backups).

1. **Database (once).** Supabase → SQL Editor → New query → paste all of `backend/upgrade.sql` → Run.
   It only adds tables and columns, and copies your old raw-material purchases into the new Purchase register.
   For a brand-new database, run `backend/schema.supabase.sql` first, then `upgrade.sql`.
2. **Secrets.** The zip has no `.env` file. Keep using your own `.env` and your Netlify environment variables.
3. **Deploy** (same as before): `netlify deploy --build --prod`
4. **Check:** open `/api/health`, log in, then:
   - Logins & roles: create one login for each person who will chat.
   - Staff & workers: check employee numbers (VIL-001…), add photos and positions.
   - Invoices: for your first new invoice, type the number you want (for example NOV/26-27/020); later ones continue from it.

## Who can do what (new features)
| Feature | Admin | Accounts | Production head | HR / Supervisor |
|---|---|---|---|---|
| Chat and files | yes | yes | yes | yes |
| Enter purchase bill / request | yes (approved at once) | yes (needs approval) | yes (needs approval) | no |
| Approve / reject purchases | yes | no | no | no |
| Pay suppliers | yes | yes | no | no |
| Issue material | yes | no | yes | no |
| GST report | yes | yes | no | no |

## GST number auto-fill
Type or paste the 15-character GSTIN. Without any setup it fills state, PAN, tax type and every party you have saved before.
New parties are **saved automatically** when you save a quotation, invoice or purchase bill, so the second time everything fills by itself.

For a **new** company the GST portal (services.gst.gov.in/services/searchtp) must be used with its captcha. The portal has no free public API and the captcha cannot be skipped, so use the two buttons under the GSTIN box:
1. **Verify on GST portal** copies the number and opens the portal in a new tab. Paste the number, enter the captcha, press Search.
2. On the result page press Ctrl+A, Ctrl+C. Back in the ERP press **Paste details**, paste, and the name, address and status are filled.

Fully automatic lookup needs a paid GST Suvidha Provider (GSP) or GST API service. If you buy one, add these Netlify environment variables:
- `GST_API_URL` - their lookup address with `{gstin}` where the number goes
- `GST_API_HEADER` - for example `x-api-key: YOUR_KEY` (leave out if the key is in the address)
This has not been tested against a live provider; response field names may need a small change in `backend/features.js`.

## Second upgrade (audit, reports, ticks)
**Run `backend/upgrade.sql` again in the Supabase SQL editor.** It is safe to run many times. It adds the activity log table, `last_seen` (for delivered ticks) and staff departments.
- **Activity log**: every add, change, delete, approval and payment is recorded with the person's name. Admin sees it from the Activity button (Everyone tab) or Admin > Activity log (filters and CSV). Quotation and invoice lists show *Made by*.
- **Chat ticks**: one grey tick = sent, two grey = delivered (the other person's ERP was open after you sent it), two blue = read. In groups, blue means everyone has read it.
- **Discount** is a percentage on quotations and invoices.
- **Reports** (Accounts menu): Receivable and Payable (party wise, expand to see each bill, overdue days, CSV), Purchase report (date range, by supplier and by category, CSV). Departments report is under HR & Payroll; set each person's department in Staff & workers.

## Limits
- Files and bill photos: 3 MB each, stored in your database (large photos are shrunk automatically).
  Watch your Supabase database size.
- Chat refreshes every few seconds while open. Each refresh is one Netlify function call, so check your Netlify usage after the first week.
- Muster: 1 = present, HD = half day (counts 0.5), ABS = absent, W/OFF = Sunday. Holidays are left blank.

## Run on your own computer
Backend: `node backend/server.js` (port 4000). Frontend: `cd frontend`, then `set VITE_API=http://localhost:4000/api` and `npm run dev`.
