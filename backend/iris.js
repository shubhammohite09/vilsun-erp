// IRIS IRP (Core e-invoice APIs) - GSTIN details lookup.
//
// Contract used (the national e-invoice v1.04 contract that IRIS Core exposes under /eivital/v1.04):
//   POST /eivital/v1.04/auth
//        headers: client_id, client_secret, Gstin        body: { "Data": base64( RSA_PKCS1_v1_5_encrypt( base64( JSON ) ) ) }
//        JSON   : { UserName, Password, AppKey (base64 of 32 random bytes), ForceRefreshAccessToken }
//        reply  : { Status: 1, Data: { AuthToken, Sek, TokenExpiry } }  - Sek = AES-256-ECB(AppKey) of the session key
//   POST /eivital/v1.04/Master/gstin/{gstin}   (the IRIS Swagger lists POST; a 405 is retried once as GET)
//        headers: client_id, client_secret, Gstin, user_name, AuthToken
//        reply  : { Status: 1, Data: base64( AES-256-ECB( Sek ) of the JSON ) }
// Items marked UNCONFIRMED could not be read from irp.yaml in the build environment; verify them with
// GET /api/iris/test (admin) after setting the sandbox credentials.
//
// Credentials stay on the server. Nothing here logs passwords, keys, tokens or reply bodies.
const crypto = require('crypto');

const REQUIRED = ['IRIS_BASE_URL', 'IRIS_CLIENT_ID', 'IRIS_CLIENT_SECRET', 'IRIS_GSTIN', 'IRIS_IRP_USERNAME', 'IRIS_IRP_PASSWORD', 'IRIS_PUBLIC_KEY'];
const API = '/eivital/v1.04';
const TIMEOUT_MS = Number(process.env.IRIS_TIMEOUT_MS) || 10000;
const CACHE_MS = 10 * 60 * 1000;

class IrisError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status || 502; }
}

const env = n => String(process.env[n] || '').trim();
const missing = () => REQUIRED.filter(n => !env(n));
function baseUrl() {
  const b = env('IRIS_BASE_URL').replace(/\/+$/, '');
  let u; try { u = new URL(b); } catch (_) { throw new IrisError('CONFIG_MISSING', 'IRIS_BASE_URL is not a valid web address.', 503); }
  if (u.protocol !== 'https:' || u.username || u.password) throw new IrisError('CONFIG_MISSING', 'IRIS_BASE_URL must be an https address without a login in it.', 503);
  return b;
}
function ensureConfigured() {
  const m = missing();
  if (m.length) throw new IrisError('CONFIG_MISSING', 'GST auto-fetch is not set up: missing server settings ' + m.join(', ') + '.', 503);
  return baseUrl();
}

// ---- crypto -------------------------------------------------------------------------------------------
function publicKey() {
  let pem = env('IRIS_PUBLIC_KEY').replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/^["']|["']$/g, '');
  if (!/BEGIN/.test(pem)) pem = '-----BEGIN PUBLIC KEY-----\n' + pem.replace(/\s+/g, '').replace(/(.{64})/g, '$1\n') + '\n-----END PUBLIC KEY-----';
  try { return crypto.createPublicKey(pem); }   // also accepts a certificate PEM
  catch (_) { throw new IrisError('CONFIG_MISSING', 'IRIS_PUBLIC_KEY is not a valid public key. Paste the sandbox Core API key exactly as IRIS gave it.', 503); }
}
const rsaEncrypt = buf => crypto.publicEncrypt({ key: publicKey(), padding: crypto.constants.RSA_PKCS1_PADDING }, buf).toString('base64'); // UNCONFIRMED padding: PKCS1 v1.5 as in the national contract
const aesDecrypt = (key, b64) => { const d = crypto.createDecipheriv('aes-256-ecb', key, null); return Buffer.concat([d.update(Buffer.from(b64, 'base64')), d.final()]); };

// ---- http ---------------------------------------------------------------------------------------------
async function call(method, path, headers, body) {
  let r;
  try {
    r = await fetch(baseUrl() + path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new IrisError('UNAVAILABLE', e.name === 'TimeoutError' ? 'IRIS did not answer in time. Please try again.' : 'IRIS service is not reachable right now.', 503);
  }
  let j = null; try { j = await r.json(); } catch (_) {}
  return { http: r.status, json: j };
}
function errorOf(j) {
  const e = j && (j.ErrorDetails || j.errorDetails || j.error);
  const first = Array.isArray(e) ? e[0] : e;
  if (!first) return null;
  return { code: String(first.ErrorCode || first.errorCode || first.code || ''), message: String(first.ErrorMessage || first.errorMessage || first.message || '').slice(0, 160) };
}
const ok = j => j && (j.Status === 1 || j.Status === '1' || j.status === 1 || j.status === '1');
const tokenProblem = (http, e) => http === 401 || http === 403 || (e && (/^(1005|1010)$/.test(e.code) || /token|session|expired/i.test(e.message))); // UNCONFIRMED codes

// ---- session (kept per server instance, renewed 2 minutes before it expires) -----------------------------
let session = null, authing = null;
function parseExpiry(s) { const t = Date.parse(String(s || '').replace(' ', 'T') + '+05:30'); return Number.isFinite(t) ? t : Date.now() + 30 * 60 * 1000; } // IRP times are IST
async function authenticate() {
  ensureConfigured();
  const appKey = crypto.randomBytes(32);
  const inner = JSON.stringify({ UserName: env('IRIS_IRP_USERNAME'), Password: env('IRIS_IRP_PASSWORD'), AppKey: appKey.toString('base64'), ForceRefreshAccessToken: false });
  const Data = rsaEncrypt(Buffer.from(Buffer.from(inner).toString('base64')));
  const { http, json } = await call('POST', API + '/auth', { client_id: env('IRIS_CLIENT_ID'), client_secret: env('IRIS_CLIENT_SECRET'), Gstin: env('IRIS_GSTIN') }, { Data });
  if (!ok(json)) {
    const e = errorOf(json);
    console.error('IRIS auth failed: http', http, 'code', e ? e.code : '-');
    throw new IrisError('AUTH_FAILED', 'IRIS sign-in failed' + (e && e.message ? ': ' + e.message : '') + '. Check the IRIS client id/secret, IRP username/password and the public key.', 502);
  }
  const d = json.Data || json.data || {};
  if (!d.AuthToken || !d.Sek) throw new IrisError('AUTH_FAILED', 'IRIS sign-in reply was incomplete.', 502);
  let sek; try { sek = aesDecrypt(appKey, d.Sek); } catch (_) { throw new IrisError('AUTH_FAILED', 'Could not open the IRIS session key. The public key or app key does not match.', 502); }
  session = { token: d.AuthToken, sek, expires: parseExpiry(d.TokenExpiry) };
  return session;
}
async function getSession(force) {
  if (!force && session && session.expires - Date.now() > 2 * 60 * 1000) return session;
  if (!authing) authing = authenticate().finally(() => { authing = null; });
  return authing;
}

// ---- GSTIN details ------------------------------------------------------------------------------------
const STATUS = { ACT: 'Active', CNL: 'Cancelled', INA: 'Inactive', SUS: 'Suspended' };
const TYPE = { REG: 'Regular', COM: 'Composition', SEZ: 'SEZ', ISD: 'Input service distributor', TDS: 'TDS', TCS: 'TCS', CGV: 'Casual', NRT: 'Non-resident' };
const clean = v => { const s = v == null ? '' : String(v).trim(); return s && s.toLowerCase() !== 'null' ? s : ''; };
function mapDetails(x, gstin) {
  const legal = clean(x.LegalName), trade = clean(x.TradeName);
  const address = [x.AddrBno, x.AddrFlno, x.AddrBnm, x.AddrSt, x.AddrLoc].map(clean).filter(Boolean).join(', ') + (clean(x.AddrPncd) ? ' - ' + clean(x.AddrPncd) : '');
  const st = clean(x.Status), tp = clean(x.TxpType);
  return {
    gstin: clean(x.Gstin) || gstin, name: legal || trade, legal_name: legal, trade_name: trade,
    address: address.replace(/^,\s*/, ''), principal_place: address.replace(/^,\s*/, ''), pincode: clean(x.AddrPncd),
    state_code: clean(x.StateCode) ? String(clean(x.StateCode)).padStart(2, '0') : '',
    status: STATUS[st] || st, status_code: st, blocked: clean(x.BlkStatus) === 'B' ? 'Blocked' : clean(x.BlkStatus) === 'U' ? 'Not blocked' : '',
    taxpayer_type: TYPE[tp] || tp, registration_date: clean(x.DtReg), cancellation_date: clean(x.DtDeReg),
    constitution: '', nature_of_business: '', // not part of the IRIS Core reply: left empty on purpose
    source: 'IRIS IRP'
  };
}
async function fetchDetails(gstin, retry) {
  const s = await getSession(retry);
  const h = { client_id: env('IRIS_CLIENT_ID'), client_secret: env('IRIS_CLIENT_SECRET'), Gstin: env('IRIS_GSTIN'), user_name: env('IRIS_IRP_USERNAME'), AuthToken: s.token };
  const path = API + '/Master/gstin/' + encodeURIComponent(gstin);
  let r = await call('POST', path, h);
  if (r.http === 405) r = await call('GET', path, h);
  const e = errorOf(r.json);
  if (!ok(r.json)) {
    if (!retry && tokenProblem(r.http, e)) { session = null; return fetchDetails(gstin, true); }
    if (r.http >= 500) throw new IrisError('UNAVAILABLE', 'IRIS service is not available right now.', 503);
    if (tokenProblem(r.http, e)) throw new IrisError('AUTH_FAILED', 'IRIS did not accept the session. Please try again.', 502);
    console.error('IRIS gstin failed: http', r.http, 'code', e ? e.code : '-');
    if (e && !/token|credential|auth/i.test(e.message)) throw new IrisError('NOT_FOUND', 'IRIS has no details for this GSTIN' + (e.message ? ' (' + e.message + ')' : '') + '.', 404);
    throw new IrisError('NOT_FOUND', 'IRIS has no details for this GSTIN.', 404);
  }
  let data = r.json.Data || r.json.data, obj;
  try {
    const text = aesDecrypt(s.sek, data).toString('utf8');
    try { obj = JSON.parse(text); } catch (_) { obj = JSON.parse(Buffer.from(text, 'base64').toString('utf8')); }
  } catch (_) {
    if (data && typeof data === 'object') obj = data; else throw new IrisError('BAD_REPLY', 'IRIS reply could not be read.', 502);
  }
  return mapDetails(obj, gstin);
}

const cache = new Map(), inflight = new Map();
async function lookupGstin(gstin) {
  ensureConfigured();
  const hit = cache.get(gstin);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.d;
  if (inflight.has(gstin)) return inflight.get(gstin);
  const p = fetchDetails(gstin).then(d => { cache.set(gstin, { at: Date.now(), d }); return d; }).finally(() => inflight.delete(gstin));
  inflight.set(gstin, p);
  return p;
}
const configured = () => missing().length === 0;
const reset = () => { session = null; cache.clear(); };

module.exports = function registerIrisRoutes(app, { auth, wrap }) {
  // Supplier GSTIN lookup used by the purchase-bill form.
  app.get('/api/gst/:gstin', auth('admin', 'accounts'), wrap(async (req, res) => {
    const gstin = String(req.params.gstin || '').trim().toUpperCase();
    if (!/^\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      return res.status(400).json({ error: 'Enter a valid 15-character GSTIN.' });
    }
    res.json(await lookupGstin(gstin));
  }));
  app.get('/api/iris/config-status', auth('admin'), wrap(async (req, res) => {
    const m = missing();
    let validBaseUrl = false; try { baseUrl(); validBaseUrl = true; } catch (_) {}
    res.json({ provider: 'IRIS IRP', environment: env('IRIS_ENV') || 'sandbox', configured: m.length === 0 && validBaseUrl, baseUrlConfigured: validBaseUrl, missing: m });
  }));
  // Admin check: heartbeat, sign-in and one GSTIN lookup against IRIS. Reports what works; never returns secrets.
  app.get('/api/iris/test', auth('admin'), wrap(async (req, res) => {
    const out = { configured: configured(), missing: missing(), heartbeat: null, auth: null, gstin_lookup: null };
    if (!out.configured) return res.json(out);
    try { const r = await call('GET', API + '/heartbeat/ping', {}); out.heartbeat = r.http >= 200 && r.http < 300 ? 'ok' : 'http ' + r.http; } catch (e) { out.heartbeat = e.code; }
    try { reset(); await getSession(true); out.auth = 'ok'; } catch (e) { out.auth = e.code + ': ' + e.message; return res.json(out); }
    const g = String(req.query.gstin || env('IRIS_GSTIN')).toUpperCase();
    try { const d = await lookupGstin(g); out.gstin_lookup = { status: 'ok', gstin: g, name: d.name, state_code: d.state_code, registration_status: d.status }; } catch (e) { out.gstin_lookup = { status: e.code, message: e.message }; }
    res.json(out);
  }));
};
Object.assign(module.exports, { lookupGstin, configured, missing, IrisError, _reset: reset });
