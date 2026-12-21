require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

(async () => {
  const { SUPABASE_DB_URL, ADMIN_USER = 'admin', ADMIN_PASS } = process.env;
  if (!SUPABASE_DB_URL || !ADMIN_PASS || ADMIN_PASS.length < 12) {
    throw new Error('Set SUPABASE_DB_URL and ADMIN_PASS (at least 12 characters) in the root .env file.');
  }

  const pool = new Pool({
    connectionString: SUPABASE_DB_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000
  });

  try {
    const hash = bcrypt.hashSync(ADMIN_PASS, 12);
    const result = await pool.query(
      `INSERT INTO users(name, username, password_hash, role, active)
       VALUES($1, $2, $3, 'admin', 1)
       ON CONFLICT(username) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role = 'admin',
         active = 1
       RETURNING id`,
      ['Main Admin', ADMIN_USER, hash]
    );
    console.log(`Admin account ready: ${ADMIN_USER} (id ${result.rows[0].id})`);
  } finally {
    await pool.end();
  }
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
