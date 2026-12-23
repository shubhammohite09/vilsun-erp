// Small MySQL-to-PostgreSQL compatibility layer for the existing ERP API.
const { Pool, types } = require('pg');
// Match the number behavior the old mysql2 pool exposed to the ERP calculations.
types.setTypeParser(20, value => Number.parseInt(value, 10)); // int8 / COUNT / BIGINT
types.setTypeParser(1082, value => value); // DATE stays 'YYYY-MM-DD' (no timezone shift)
types.setTypeParser(1700, value => Number.parseFloat(value)); // numeric / decimal
const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) throw new Error('Missing SUPABASE_DB_URL environment variable');
let parsed;
try { parsed = new URL(connectionString); }
catch { throw new Error('SUPABASE_DB_URL is not a valid PostgreSQL connection URL'); }
if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
  throw new Error('SUPABASE_DB_URL must use the postgres:// or postgresql:// protocol');
}
const pool = new Pool({
  connectionString,
  ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false },
  // Set the session timezone during PostgreSQL connection startup. Running
  // client.query() from Pool's "connect" event races the first application
  // query on that client and triggers pg's "client.query() already executing"
  // warning; startup options avoid that race entirely.
  options: '-c timezone=Asia/Kolkata',
  max: 3,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000
});

function splitArgs(s) {
  const out=[]; let start=0, depth=0, quote=null;
  for(let i=0;i<s.length;i++) { const c=s[i]; if(quote){ if(c===quote && s[i-1]!=='\\\\') quote=null; continue; }
    if(c==="'"||c=='"'){quote=c;continue;} if(c==='(')depth++; else if(c===')')depth--; else if(c===','&&depth===0){out.push(s.slice(start,i).trim());start=i+1;} }
  out.push(s.slice(start).trim()); return out;
}
function rewriteIf(sql) {
  // whole word only: NULLIF( and DATEDIFF( must not be mistaken for IF(
  const next=(from)=>{const re=/\\bIF\\(/gi;re.lastIndex=from;const m=re.exec(sql);return m?m.index:-1};
  let at=next(0);
  while(at!==-1){ let i=at+3,depth=0,quote=null,end=-1;
    for(;i<sql.length;i++){const c=sql[i];if(quote){if(c===quote&&sql[i-1]!== '\\\\')quote=null;continue;}if(c==="'"){quote=c;continue;}if(c==='(')depth++;else if(c===')'){if(depth===0){end=i;break;}depth--;}}
    if(end<0)break; const args=splitArgs(sql.slice(at+3,end)); if(args.length!==3)break;
    const replacement=`(CASE WHEN ${args[0]} THEN ${args[1]} ELSE ${args[2]} END)`;
    sql=sql.slice(0,at)+replacement+sql.slice(end+1); at=next(at+replacement.length);
  }
  return sql;
}
function translate(sql) {
  sql=sql.replace(/DATE_SUB\\(CURDATE\\(\\),\\s*INTERVAL\\s+(\\d+)\\s+MONTH\\)/gi,"(date_trunc('month', CURRENT_DATE - interval '$1 months'))");
  sql=sql.replace(/\\bCURDATE\\(\\)/gi,'CURRENT_DATE');
  sql=sql.replace(/\\bDATE_FORMAT\\(([^,()]+),\\s*'%Y-%m'\\)/gi,"to_char(\\$1::date, 'YYYY-MM')");
  sql=sql.replace(/\\bDATE_FORMAT\\(([^,()]+),\\s*'%Y-%m-01'\\)/gi,"to_char(\\$1::date, 'YYYY-MM-01')");
  sql=sql.replace(/DATE_FORMAT\\(\\(date_trunc\\('month', CURRENT_DATE - interval '(\\d+) months'\\)\\),\\s*'%Y-%m-01'\\)/gi,"to_char(date_trunc('month', CURRENT_DATE - interval '$1 months'), 'YYYY-MM-01')");
  sql=sql.replace(/DATEDIFF\\(CURRENT_DATE,\\s*([^()]+)\\)/gi,'(CURRENT_DATE - ($1)::date)');
  sql=rewriteIf(sql);
  sql=sql.replace(/SUM\\(\\s*([a-zA-Z_][\\w.]*\\s*=\\s*'[^']+')\\s*\\)/g,'SUM(($1)::int)');
  sql=sql.replace(/ON DUPLICATE KEY UPDATE[\\s\\S]*$/i, (m)=>{
    const updates=m.replace(/^ON DUPLICATE KEY UPDATE/i,'').split(',').map(x=>x.trim().replace(/VALUES\\((\\w+)\\)/gi,'EXCLUDED.$1'));
    return 'ON CONFLICT (staff_id, date) DO UPDATE SET '+updates.join(', ');
  });
  let n=0; sql=sql.replace(/\\?/g,()=>`$${++n}`);
  return sql;
}
async function query(sql, params=[]) {
  if (Array.isArray(params) && params[0] && !Array.isArray(params[0]) && typeof params[0]==='object') {
    const obj=params[0];
    let m=sql.match(/^\\s*INSERT\\s+INTO\\s+(\\w+)\\s+SET\\s+\\?/i);
    if(m){const keys=Object.keys(obj);const vals=keys.map(k=>obj[k]);const cols=keys.map(k=>'"'+k+'"').join(',');const marks=keys.map((_,i)=>'$'+(i+1)).join(',');const r=await pool.query(`INSERT INTO "${m[1]}" (${cols}) VALUES (${marks}) RETURNING id`,vals);return [{insertId:r.rows[0]?.id,affectedRows:r.rowCount},[]];}
    m=sql.match(/^\\s*UPDATE\\s+(\\w+)\\s+SET\\s+\\?\\s+WHERE\\s+id\\s*=\\s*\\?/i);
    if(m){const keys=Object.keys(obj), vals=keys.map(k=>obj[k]);const where=params[1];const sets=keys.map((k,i)=>`"${k}"=$${i+1}`).join(',');vals.push(where);const r=await pool.query(`UPDATE "${m[1]}" SET ${sets} WHERE id=$${vals.length}`,vals);return [{affectedRows:r.rowCount},[]];}
  }
  const r=await pool.query(translate(sql),params);
  if(/^\\s*(SELECT|WITH)\\b/i.test(sql)) return [r.rows,[]];
  return [{affectedRows:r.rowCount,insertId:r.rows?.[0]?.id},[]];
}
module.exports={query,pool};
