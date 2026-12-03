require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
(async()=>{
  const { SUPABASE_DB_URL, ADMIN_USER='admin', ADMIN_PASS } = process.env;
  if(!SUPABASE_DB_URL || !ADMIN_PASS || ADMIN_PASS.length < 12) {
    throw new Error('Set SUPABASE_DB_URL and ADMIN_PASS (at least 12 characters) in the root .env file.');
  }
  const pool = new Pool({ connectionString: SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  try {
    const hash = bcrypt.hashSync(ADMIN_PASS, 12);
    const result = await pool.query(
      `INSERT INTO users(name,username,password_hash,role,active) VALUES($1,$2,$3,'admin',1) ON CONFLICT(username) DO NOTHING RETURNING id`,
      ['Main Admin', ADMIN_USER, hash]
    );
    console.log(result.rowCount ? `Admin account created: ${ADMIN_USER}` : `Username already exists; no account changed: ${ADMIN_USER}`);
  } finally { await pool.end(); }
})().catch(e=>{console.error(e.message);process.exit(1)});
