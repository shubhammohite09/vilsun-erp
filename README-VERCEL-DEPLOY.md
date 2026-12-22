# Vilsun ERP — Vercel deployment

This project uses a Vite frontend in `frontend/` and an Express API in `backend/`.
`api/[...path].js` adapts the existing Express app to a Vercel Node.js function.
The frontend uses the same-origin `/api` path.

## Required Vercel environment variables

Set these as Sensitive/Encrypted values for Production (and Preview/Development if needed):

- `SUPABASE_DB_URL`: PostgreSQL connection URI from Supabase. Prefer the Supabase Session Pooler URI for serverless hosting, with SSL enabled.
- `JWT_SECRET`: a long random secret generated specifically for this application.

Optional IRIS integration variables are documented in `backend/.env.example`. Do not enable production IRIS credentials until IRIS production onboarding is approved.

## Database

The existing database should be compared against `backend/schema.supabase.sql` before any migration is run. Do not apply the schema file blindly to an existing database.
