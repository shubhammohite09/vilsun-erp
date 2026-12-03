# Vilsun ERP — Netlify + Supabase deployment

This version keeps the existing React/Vite frontend and Express API routes, but runs the API as a Netlify Function. The API connects to Supabase PostgreSQL using a server-side connection string. No separate Express hosting service is needed.

## 1. Create the Supabase database

1. Create a Supabase project.
2. Open **SQL Editor → New query**.
3. Paste and run all of `backend/schema.supabase.sql`.
4. In **Project Settings → Database**, copy the PostgreSQL connection URI. Prefer the Supabase Session Pooler URI if the direct database host is not reachable from your environment. Keep the password private.

## 2. Create the first administrator

On your computer, create a root `.env` file (same folder as this README) using `.env.example` as a template. Add:

- `SUPABASE_DB_URL` — the Supabase PostgreSQL URI
- `JWT_SECRET` — a long random secret (at least 32 random characters)
- `ADMIN_USER` — desired first admin username
- `ADMIN_PASS` — a strong first admin password (at least 12 characters)

Install root dependencies and run `npm run seed:admin` once. Do not commit `.env`.

## 3. Deploy to Netlify

1. Push the project to a private GitHub repository. Do not include `.env` files or `node_modules`.
2. In Netlify choose **Add new site → Import an existing project** and select the repository.
3. Build settings are defined in `netlify.toml`: publish directory `frontend/dist`; build command `npm --prefix frontend ci && npm --prefix frontend run build`.
4. In Netlify **Site configuration → Environment variables**, add `SUPABASE_DB_URL` and `JWT_SECRET`. Add `SITE_URL` only if you later configure a strict CORS allowlist.
5. Deploy the site.

The frontend calls `/api`; `netlify.toml` rewrites those requests to the `api` Netlify Function.

## 4. Important security notes

- Never put the Supabase database password, Supabase `service_role` key, or JWT secret in any `VITE_*` variable. Vite variables are public in the browser bundle.
- The API uses a private PostgreSQL connection from the Netlify Function. Do not expose database credentials to the browser.
- The SQL schema does not enable RLS because all database access is intended to pass through the private function. Do not add direct browser database access without designing and testing RLS policies.
- Rotate any database/JWT/admin credentials that were present in the previously shared ZIP.
- Netlify Functions have execution limits and database connection limits. The code uses a small PostgreSQL pool to reduce connection pressure.

## 5. Local development

For the API locally, install root dependencies and create root `.env` with the same server-side values. Start the API with a local function emulator or adapt the app to listen locally. For the frontend, `cd frontend && npm ci && npm run dev`.

## Compatibility note

The legacy API used MySQL SQL syntax. `backend/pg-compat.js` translates the SQL patterns used by this project to PostgreSQL. This is a compatibility bridge, not a substitute for testing against a real Supabase project. Test login, invoices, payments, attendance, wages, parties, enquiries, and material stock after deployment before using production data.
