// IndiaMART Gmail lead intake. Gmail access is read-only; tokens are encrypted at rest.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

module.exports = function registerIndiaMart(app, { db, auth, wrap }) {
  const q = async (sql, values = []) => (await db.pool.query(sql, values)).rows;
  const one = async (sql, values = []) => (await q(sql, values))[0];
  const text = (v, n = 500) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n) || null;
  const configured = () => ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','INDIAMART_TOKEN_ENCRYPTION_KEY'].every(k => !!process.env[k]);
  const key = () => crypto.createHash('sha256').update(process.env.INDIAMART_TOKEN_ENCRYPTION_KEY || '').digest();
  const encrypt = value => {
    const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
  };
  const decrypt = value => {
    const [iv, tag, data] = String(value).split('.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  };
  const callbackUrl = () => process.env.GOOGLE_REDIRECT_URI;
  const fail = (message, status = 400) => { const e = new Error(message); e.status = status; throw e; };
  const safeRedirect = (ok, error) => '/indiamart?' + (ok ? 'connected=1' : 'connected=0&error=' + encodeURIComponent(error || 'Google authorization failed'));

  app.get('/api/indiamart-status', auth('admin','accounts'), wrap(async (req, res) => {
    const row = await one("SELECT gmail_email, updated_at FROM indiamart_integrations WHERE integration_key='primary'");
    res.json({ configured: configured(), connected: !!row, email: row?.gmail_email || null, connected_at: row?.updated_at || null,
      missing: ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','INDIAMART_TOKEN_ENCRYPTION_KEY'].filter(k => !process.env[k]) });
  }));

  app.post('/api/indiamart-connect', auth('admin'), wrap(async (req, res) => {
    if (!configured()) fail('IndiaMART integration setup is incomplete. Add the four Google OAuth and encryption environment variables in Vercel.');
    const state = jwt.sign({ purpose: 'indiamart-gmail', uid: req.user.id }, process.env.JWT_SECRET, { expiresIn: '10m' });
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: callbackUrl(), response_type: 'code',
      access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
      scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email'
    });
    res.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString() });
  }));

  // Google redirects here after consent. The signed, short-lived state protects this public callback.
  app.get('/api/indiamart-oauth-callback', wrap(async (req, res) => {
    try {
      if (req.query.error) throw new Error('Google authorization was cancelled or denied.');
      const state = jwt.verify(String(req.query.state || ''), process.env.JWT_SECRET);
      if (state.purpose !== 'indiamart-gmail') throw new Error('Invalid authorization state.');
      if (!req.query.code || !configured()) throw new Error('Missing authorization code or integration configuration.');
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: callbackUrl(), grant_type: 'authorization_code' })
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok || !tokens.refresh_token) throw new Error('Google did not return a refresh token. Reconnect and approve access again.');
      const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: 'Bearer ' + tokens.access_token } });
      const profile = await profileResponse.json();
      if (!profileResponse.ok || !profile.email) throw new Error('Could not verify the connected Google account.');
      await db.pool.query(`INSERT INTO indiamart_integrations(integration_key,gmail_email,refresh_token_enc,connected_by)
        VALUES('primary',$1,$2,$3) ON CONFLICT(integration_key) DO UPDATE SET gmail_email=EXCLUDED.gmail_email,
        refresh_token_enc=EXCLUDED.refresh_token_enc,connected_by=EXCLUDED.connected_by,updated_at=NOW()`,
        [String(profile.email).toLowerCase(), encrypt(tokens.refresh_token), state.uid]);
      res.redirect(safeRedirect(true));
    } catch (e) {
      console.error('IndiaMART OAuth callback:', e.message);
      res.redirect(safeRedirect(false, e.message || 'Google authorization failed.'));
    }
  }));

  const decodeBody = data => {
    if (!data) return '';
    let s = Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return s;
  };
  const collectParts = (part, out) => {
    if (part?.body?.data) out.push({ mime: part.mimeType || '', value: decodeBody(part.body.data) });
    (part?.parts || []).forEach(p => collectParts(p, out));
  };
  const header = (headers, name) => (headers || []).find(h => String(h.name).toLowerCase() === name.toLowerCase())?.value || '';
  const plainText = html => String(html || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/[ \t]+/g, ' ').replace(/\n\s*/g, '\n').trim();
  const field = (body, labels) => {
    for (const label of labels) {
      const re = new RegExp('(?:^|\\n)\\s*' + label + '\\s*[:：-]\\s*([^\\n]{2,180})', 'i');
      const m = body.match(re); if (m) return text(m[1], 180);
    }
    return null;
  };
  const parseEnquiry = (message, sender) => {
    const parts = []; collectParts(message.payload, parts);
    const preferred = parts.find(p => p.mime === 'text/plain') || parts.find(p => p.mime === 'text/html') || parts[0];
    const body = plainText(preferred?.value || message.snippet || '');
    const subject = header(message.payload?.headers, 'subject');
    const subj = subject.match(/Enquiry for (.+?) from (.+?) via IndiaMART/i);
    const email = field(body, ['Email(?: ID)?','E-mail','Buyer Email']) || (body.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0] || null;
    const phone = field(body, ['Mobile(?: Number)?','Phone(?: Number)?','Contact Number','Buyer Phone']) || (body.match(/(?:\+91[ -]?)?[6-9]\d{9}/) || [])[0] || null;
    const buyer = field(body, ['Buyer Name','Name','Contact Person']) || subj?.[2] || null;
    const company = field(body, ['Company Name','Company','Business Name','Organization']) || null;
    const product = field(body, ['Product Name','Product','Requirement','Enquiry for']) || subj?.[1] || null;
    const quantity = field(body, ['Quantity','Qty','Required Quantity']) || null;
    const location = field(body, ['Location','City','Buyer Location','Address']) || null;
    if (!subj && !/indiamart/i.test(sender)) return null;
    if (!buyer && !company && !phone && !email && !product) return null;
    return { source_message_id: message.id, subject: text(subject, 300), buyer_name: text(buyer, 150),
      company: text(company, 180), phone: text(phone, 40), email: text(email, 180)?.toLowerCase(),
      product: text(product, 250), quantity: text(quantity, 100), location: text(location, 180),
      email_snippet: text(body, 1800), enquiry_date: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : new Date().toISOString() };
  };

  app.post('/api/indiamart-sync', auth('admin','accounts'), wrap(async (req, res) => {
    const integration = await one("SELECT gmail_email,refresh_token_enc FROM indiamart_integrations WHERE integration_key='primary'");
    if (!integration) fail('Connect the IndiaMART Gmail account first.');
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
        refresh_token: decrypt(integration.refresh_token_enc), grant_type: 'refresh_token' })
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.access_token) fail('Google access expired or revoked. Reconnect the Gmail account.', 401);
    const authHeader = { Authorization: 'Bearer ' + token.access_token };
    let pageToken, scanned = 0, imported = 0;
    for (let page = 0; page < 4; page++) {
      const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
      url.searchParams.set('q', 'from:indiamart.com newer_than:365d'); url.searchParams.set('maxResults', '100');
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const listResponse = await fetch(url, { headers: authHeader }), list = await listResponse.json();
      if (!listResponse.ok) fail('Gmail could not list messages. Check Gmail API access and reconnect if needed.', 502);
      for (const item of list.messages || []) {
        const messageResponse = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(item.id) + '?format=full', { headers: authHeader });
        if (!messageResponse.ok) continue;
        const message = await messageResponse.json(), sender = header(message.payload?.headers, 'from');
        if (!/indiamart\.com/i.test(sender) || !/(enquir|requirement|buyer)/i.test(header(message.payload?.headers, 'subject') + ' ' + (message.snippet || ''))) continue;
        scanned++;
        const lead = parseEnquiry(message, sender); if (!lead) continue;
        const result = await db.pool.query(`INSERT INTO indiamart_leads(source_message_id,enquiry_date,buyer_name,company,phone,email,product,quantity,location,subject,email_snippet)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(source_message_id) DO NOTHING RETURNING id`,
          [lead.source_message_id,lead.enquiry_date,lead.buyer_name,lead.company,lead.phone,lead.email,lead.product,lead.quantity,lead.location,lead.subject,lead.email_snippet]);
        if (result.rowCount) imported++;
      }
      pageToken = list.nextPageToken; if (!pageToken) break;
    }
    res.json({ ok: true, scanned, imported, email: integration.gmail_email, msg: imported + ' new IndiaMART lead(s) imported. ' + (scanned - imported) + ' existing or skipped message(s).' });
  }));

  app.get('/api/indiamart-leads', auth('admin','accounts'), wrap(async (req, res) => {
    const status = ['new','contacted','quoted','converted','closed'].includes(req.query.status) ? req.query.status : null;
    const rows = await q(`SELECT id,source_message_id,enquiry_date,buyer_name,company,phone,email,product,quantity,location,subject,status,follow_up_date,notes,created_at
      FROM indiamart_leads WHERE ($1::text IS NULL OR status=$1) ORDER BY enquiry_date DESC,id DESC LIMIT 300`, [status]);
    res.json(rows);
  }));
  app.put('/api/indiamart-lead-update', auth('admin','accounts'), wrap(async (req, res) => {
    const b = req.body || {}, status = ['new','contacted','quoted','converted','closed'].includes(b.status) ? b.status : null;
    if (!status) fail('Choose a valid lead status.');
    const follow = b.follow_up_date || null;
    if (follow && !/^\d{4}-\d{2}-\d{2}$/.test(follow)) fail('Enter a valid follow-up date.');
    const result = await db.pool.query(`UPDATE indiamart_leads SET status=$1,follow_up_date=$2,notes=$3,updated_at=NOW()
      WHERE id=$4 RETURNING id`, [status,follow,text(b.notes,2000),+req.query.id || 0]);
    if (!result.rowCount) fail('Lead not found.',404);
    res.json({ ok: true, msg: 'IndiaMART lead updated.' });
  }));
};
