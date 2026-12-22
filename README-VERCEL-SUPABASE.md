# Vilsun ERP — Vercel + Supabase deployment

This repository keeps the existing React/Vite ERP frontend and Express API. Vercel serves the frontend and runs the Express API through `api/[...path].js`. The API connects directly to Supabase PostgreSQL using a server-side connection string. No Supabase service-role key or database password is placed in browser code.

## 1. Prepare the Supabase database

1. Open your Supabase project.
2. Go to **SQL Editor → New query**.
3. Open `SUPABASE-SETUP.sql` from this repository, copy its complete contents into the SQL Editor, and run it once.
4. This setup includes the base ERP tables and the later upgrade tables/columns needed for purchases, approvals, stock, chat, files, audit history, employee numbers, and departments.
5. Keep the SQL Editor result open and check for errors. Do not run the legacy MySQL file `backend/schema.sql`.

If you already ran the earlier Supabase schema and upgrade, this consolidated setup is designed to be rerunnable for the included `CREATE TABLE IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS` statements. Review any SQL error before proceeding.

## 2. Add Vercel environment variables

In Vercel, open the project connected to this repository:

**Settings → Environment Variables**

Add these variables for **Production**, and also Preview/Development if you use those environments:

| Name | Value |
|---|---|
| `SUPABASE_DB_URL` | Supabase PostgreSQL connection URI from **Connect → Session pooler** |
| `JWT_SECRET` | A unique random secret of at least 32 characters |

For a serverless Vercel deployment, use the Supabase pooler URI (not a `VITE_` variable). Copy the full URI exactly, including the password and port. If your database password contains URL-special characters, use the URI supplied by Supabase or URL-encode the password.

Do not add either value to `frontend/.env`, do not prefix them with `VITE_`, and do not commit a real `.env` file.

After saving environment variables, redeploy the project so the function receives them.

## 3. Build settings

The included `vercel.json` sets:
- Build command: `npm run build`
- Output directory: `frontend/dist`
- API function: `api/[...path].js`
- SPA fallback: routes other than `/api/*` return the React app.

If Vercel asks for a Root Directory, choose the repository root (the folder containing this README and `vercel.json`), not `frontend` or `backend`.

## 4. Create the first admin account

The login screen does not create an admin automatically. On your own computer:

1. Copy `.env.example` to `.env` in the repository root.
2. Fill in `SUPABASE_DB_URL`, `JWT_SECRET`, `ADMIN_USER`, and `ADMIN_PASS`.
3. Open a terminal in the repository root and run:

```bash
npm install
npm run seed:admin
```

The password must be at least 12 characters. This creates the admin or resets the password for the username in `ADMIN_USER`. Do not upload or share `.env`.

## 5. Verify the deployment

Open:

`https://YOUR-VERCEL-DOMAIN/api/health`

Expected response:

```json
{"ok":true,"database":"connected"}
```

Then open the ERP login page and sign in with the admin username/password you seeded. Test login, dashboard, documents, purchases, attendance, and chat before entering production data.

If `/api/health` reports a database error, check that `SUPABASE_DB_URL` is set for Production and that the password/host/port are copied correctly. If Vercel shows a build error, open the deployment's Build Logs. If the function returns a 500, inspect its Function Logs.

## Security notes

- Never expose `SUPABASE_DB_URL`, `JWT_SECRET`, IRIS credentials, or GST provider credentials in frontend variables.
- The ERP API uses its server-side PostgreSQL connection and application JWT role checks. The SQL setup enables RLS on ERP tables; the backend database connection must use a privileged database role that can access those tables.
- Rotate credentials if they are ever exposed.
- `backend/schema.sql` is the legacy MySQL schema. Use `SUPABASE-SETUP.sql` for Supabase PostgreSQL.
