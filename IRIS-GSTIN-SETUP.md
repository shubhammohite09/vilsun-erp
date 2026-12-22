# IRIS IRP GSTIN auto-fetch - setup and testing

When a user types a valid 15-character GSTIN in any form, the **server** signs in to IRIS IRP, fetches the GSTIN details
and the form fills by itself (name, address, status ...). All fields stay editable. The browser never talks to IRIS and
never sees any IRIS credential.

## Environment variables (server only)
| Name | What it is |
|---|---|
| `IRIS_ENV` | `sandbox` |
| `IRIS_BASE_URL` | `https://api.sandbox.core.irisirp.com` (https only) |
| `IRIS_CLIENT_ID`, `IRIS_CLIENT_SECRET` | partner credentials from IRIS |
| `IRIS_GSTIN` | the sandbox test GSTIN (IRIS > Sandbox > Test GSTINs) |
| `IRIS_IRP_USERNAME`, `IRIS_IRP_PASSWORD` | IRP API user of that test GSTIN (not your IRIS portal login) |
| `IRIS_PUBLIC_KEY` | sandbox Core API public key from IRIS, PEM (or certificate) |
| `IRIS_TIMEOUT_MS` | optional, default 10000 |

`IRIS_PUBLIC_KEY` in Netlify: paste the PEM as **one line with `\n` between lines**, exactly like
`-----BEGIN PUBLIC KEY-----\nMIIB...\n-----END PUBLIC KEY-----`.

## Netlify
1. Netlify > your site > **Site configuration > Environment variables > Add a variable**.
2. Add every variable from the table (scope: Functions / all). Do not put them in the repository or in `frontend/.env`.
3. **Deploys > Trigger deploy > Clear cache and deploy site.**
4. Sign in as admin and open `https://YOUR-SITE/api/iris/test` while logged in (or call it with your admin token).
   It reports `heartbeat`, `auth` and `gstin_lookup` separately, and never prints secrets. Fix the first line that is not `ok`.

## Local test
```
cp backend/.env.example backend/.env      # fill SUPABASE_DB_URL, JWT_SECRET and the IRIS_* values
npm install && npm --prefix frontend ci && npm --prefix frontend run build
node backend/server.js                    # API on :4000
```
Admin: `GET /api/iris/test`. Users: type a GSTIN in New invoice, New quotation, Purchase or Customers & suppliers.

## What the form shows
- Valid GSTIN: "Fetching GST details..." then "Details fetched from IRIS: NAME (Active)" and a "View all GST details" block.
- Invalid format: "This is not a valid GSTIN."
- Not found / sign-in failed / IRIS down / settings missing: a clear message, and the form still works by hand.
- Fields IRIS does not send (constitution of business, nature of business) are left empty, never invented.
- Lookup starts 650 ms after the last key, once per GSTIN (also on leaving the field), and is cached 10 minutes on the server.
- Existing saved parties still fill phone/email, and fill everything if IRIS is unavailable.

## Database
No schema change. Existing tables and records are untouched.
