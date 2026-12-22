# Vilsun ERP

The deployment-ready Netlify + Supabase version is documented in [README-NETLIFY-SUPABASE.md](README-NETLIFY-SUPABASE.md).

- React/Vite frontend: `frontend/`
- Netlify Function API: `netlify/functions/api.js`
- Express API routes: `backend/server.js`
- PostgreSQL connection adapter: `backend/pg-compat.js`
- Supabase PostgreSQL schema: `backend/schema.supabase.sql`

Do not use the legacy MySQL schema in `backend/schema.sql` for the Supabase project.
