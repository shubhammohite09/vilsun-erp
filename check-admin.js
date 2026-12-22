
require('dotenv').config();

const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false }
});

async function checkAdmin() {
  try {
    const result = await pool.query(
      'SELECT username, password_hash, active FROM users WHERE username = $1',
      ['admin']
    );

    console.log('Admin found:', result.rowCount === 1);

    if (result.rows.length > 0) {
      const admin = result.rows[0];

      console.log(
        'Password matches:',
        bcrypt.compareSync(
          process.env.ADMIN_PASS || '',
          admin.password_hash
        )
      );

      console.log('Active:', admin.active);
    }
  } catch (error) {
    console.log('Database error:', error.message);
  } finally {
    await pool.end();
  }
}

checkAdmin();
