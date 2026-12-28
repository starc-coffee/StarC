// StarC win wheel (wingame1). Wheel order must match index.html.
const SLICES = ['D','C','D','M500','D','C','D','L','D','M1000'];
const LIMIT = 300, DAYS = 14, PER_IP_DAY = 10;
const day = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(t);
function phoneOf(v) {
  let p = String(v || '').slice(0, 30).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  p = p.replace(/^(00963|963)/, '0');
  if (/^9\d{8}$/.test(p)) p = '0' + p;
  return /^09\d{8}$/.test(p) ? p : null;
}
function random(n) {
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b); while (b[0] >= 256 - (256 % n));
  return b[0] % n;
}
const init = db => db.prepare(`CREATE TABLE IF NOT EXISTS win_plays (phone TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL,
  slot INTEGER, prize TEXT, expires TEXT, day TEXT, ip TEXT, used_at TEXT, used_by TEXT)`).run();

export async function winSpin(env, request, req) {
  await init(env.DB);
  const phone = phoneOf(req.phone);
  if (!phone) return { ok: false, error: 'phone' };
  if (await env.DB.prepare('SELECT 1 FROM win_plays WHERE phone = ?').bind(phone).first()) return { ok: false, error: 'played' };
  const ip = request.headers.get('CF-Connecting-IP') || 'x', today = day(Date.now());
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM win_plays WHERE ip = ? AND day = ?').bind(ip, today).first();
  if (n.n >= PER_IP_DAY) return { ok: false, error: 'busy' };
  const slot = random(SLICES.length), prize = SLICES[slot];
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const code = 'W' + Array.from({ length: 6 }, () => abc[random(abc.length)]).join('');
  const expires = day(Date.now() + DAYS * 864e5);
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO win_plays (phone, code, slot, prize, expires, day, ip)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM win_plays) < ?`)
    .bind(phone, code, slot, prize, expires, today, ip, LIMIT).run();
  if (!r.meta.changes) return { ok: false, error: 'ended' };
  return { ok: true, slot, prize, code: prize === 'L' ? '' : code, expires, phone };
}

export async function winStaff(env, action, req, role) {
  await init(env.DB);
  const q = String(req.q || '').trim().toUpperCase().slice(0, 30);
  const find = () => env.DB.prepare('SELECT phone, code, prize, expires, used_at FROM win_plays WHERE code = ? OR phone = ?')
    .bind(q, phoneOf(q) || '').first();
  let row = await find();
  if (!row) return { ok: false, error: 'not found' };
  if (action === 'win_pay') {
    const r = await env.DB.prepare(`UPDATE win_plays SET used_at = ?, used_by = ?
      WHERE code = ? AND used_at IS NULL AND prize <> 'L' AND expires >= ?`)
      .bind(new Date().toISOString(), role, row.code, day(Date.now())).run();
    if (!r.meta.changes) return { ok: false, error: 'cannot' };
    row = await find();
  }
  return { ok: true, row, expired: row.expires < day(Date.now()) };
}
