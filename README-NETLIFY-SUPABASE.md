# Vilsun ERP — direct Netlify + Supabase deployment

This project deploys the React/Vite frontend and Express API together. The API runs as a Netlify Function and connects to Supabase PostgreSQL. No separate API host or GitHub repository is required.

## 1. Supabase database
1. In Supabase, open **SQL Editor → New query**.
2. Run the complete `backend/schema.supabase.sql` once.
3. Use the Supabase **Session pooler** connection URI. Keep the password private. The connection URI belongs only in Netlify environment variables and your local root `.env` file.

## 2. Netlify environment variables
In Netlify → **vilsun-erp** → **Site configuration → Environment variables**, set:
- `SUPABASE_DB_URL`: your Session Pooler PostgreSQL URI (the `postgresql://...` URI, normally port `5432` for Session mode).
- `JWT_SECRET`: a long random secret (at least 32 characters).

Do not use a `VITE_` prefix. Never put either value in frontend files.

## 3. Deploy directly from Windows PowerShell
1. Extract this ZIP.
2. Open PowerShell in the extracted `vilsun-erp-main` folder.
3. Install Netlify CLI if needed: `npm install -g netlify-cli`
4. Link the folder to the existing site: `netlify link` and select **vilsun-erp**.
5. Deploy: `netlify deploy --build --prod`

The build settings are in `netlify.toml`. The frontend is published from `frontend/dist`; `/api/*` requests are routed to `netlify/functions/api.js`.

## 4. Verify after deployment
Open `https://vilsun-erp.netlify.app/api/health`. A successful response is:
`{"ok":true,"database":"connected"}`

Then test the admin login. If the health endpoint fails, check the latest Netlify Function logs and confirm the two environment variables are set for the **Production** deploy context.

## 5. Create or update the admin login
Create a root `.env` file from `.env.example` only on your own computer. Set `SUPABASE_DB_URL`, `JWT_SECRET`, `ADMIN_USER`, and `ADMIN_PASS`. Do not send this file to anyone or include it in the ZIP. Run:
`npm run seed:admin`

The seed script safely creates the admin or updates the existing admin password hash for the username specified by `ADMIN_USER`.

## Security
- `.env` is excluded from the ZIP and ignored by Git.
- Database credentials and JWT secret stay server-side; never place them in `frontend/.env` or any `VITE_*` variable.
- Rotate any database password or JWT secret that has been exposed.
- Test core ERP workflows before entering production business data.


## 6. IRIS IRP sandbox integration (configuration preparation)
This project now includes an admin-only configuration check:
- `GET /api/iris/config-status` (requires the VILSUN admin bearer token)
- It reports whether required IRIS sandbox variables are present. It never returns credential values.
- This check is **not** an IRIS authentication test and does not generate an IRN.

In Netlify → Site configuration → Environment variables, add:
- `IRIS_ENV` = `sandbox`
- `IRIS_BASE_URL` = exact base URL copied from IRIS → Sandbox → Sandbox Settings → Sandbox End Point
- `IRIS_CLIENT_ID` and `IRIS_CLIENT_SECRET` = Sandbox credentials
- `IRIS_GSTIN` = the dummy Test GSTIN created in Sandbox
- `IRIS_IRP_USERNAME` and `IRIS_IRP_PASSWORD` = IRP credentials created for that dummy GSTIN (not the IRIS portal sign-in)
- `IRIS_PUBLIC_KEY` = the sandbox API public key provided by IRIS for request encryption

Do not put these values in frontend files, VITE_ variables, source control, or chat.
After saving variables, trigger a new Netlify deploy.

**Important:** The IRIS core authentication contract requires encrypting the taxpayer password and AppKey using the correct environment-specific public key. IRIS states that the public key is provided to API partners and differs by environment. This ZIP intentionally does not guess that key or the encryption payload. Before enabling the live authentication / IRN routes, obtain the current Sandbox public key and the current authentication sample/request contract from IRIS Developer Console / Swagger or IRIS API support. Do not switch `IRIS_ENV` to production until IRIS has approved production access and issued production credentials.
