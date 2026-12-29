// StarC win wheel (wingame1). Wheel order must match index.html.
const SLICES = ['P100000','D','P5000','C','P20000','P1000','P50000','P10000'];
// Tickets per round of 300 players (total must equal LIMIT).
const QUOTA = { P100000: 1, P50000: 1, P20000: 1, P10000: 2, P5000: 3, P1000: 10, C: 71, D: 211 };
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
const init = db => db.prepare(`CREATE TABLE IF NOT EXISTS win_players (phone TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL,
  slot INTEGER, prize TEXT, expires TEXT, day TEXT, ip TEXT, used_at TEXT, used_by TEXT)`).run();

export async function winSpin(env, request, req) {
  await init(env.DB);
  if (req.peek) {                                    // counter on the wheel page
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM win_players').first();
    return { ok: true, left: Math.max(0, LIMIT - c.n) };
  }
  const phone = phoneOf(req.phone);
  if (!phone) return { ok: false, error: 'phone' };
  if (await env.DB.prepare('SELECT 1 FROM win_players WHERE phone = ?').bind(phone).first()) return { ok: false, error: 'played' };
  const ip = request.headers.get('CF-Connecting-IP') || 'x', today = day(Date.now());
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM win_players WHERE ip = ? AND day = ?').bind(ip, today).first();
  if (n.n >= PER_IP_DAY) return { ok: false, error: 'busy' };
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const code = 'W' + Array.from({ length: 6 }, () => abc[random(abc.length)]).join('');
  const expires = day(Date.now() + DAYS * 864e5);
  // Draw one of the tickets that are left. Retry if another player drew at the same moment.
  for (let attempt = 0; attempt < 10; attempt++) {
    const used = (await env.DB.prepare('SELECT prize, COUNT(*) AS n FROM win_players GROUP BY prize').all()).results;
    const total = used.reduce((s, x) => s + x.n, 0);
    if (total >= LIMIT) return { ok: false, error: 'ended' };
    const given = Object.fromEntries(used.map(x => [x.prize, x.n]));
    const left = Object.keys(QUOTA).flatMap(k => Array(Math.max(0, QUOTA[k] - (given[k] || 0))).fill(k));
    const a = new Uint32Array(1); crypto.getRandomValues(a);
    const prize = left[a[0] % left.length], slot = SLICES.indexOf(prize);
    const r = await env.DB.prepare(`INSERT OR IGNORE INTO win_players (phone, code, slot, prize, expires, day, ip)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM win_players) = ?`)
      .bind(phone, code, slot, prize, expires, today, ip, total).run();
    if (r.meta.changes) return { ok: true, slot, prize, code, expires, phone };
    if (await env.DB.prepare('SELECT 1 FROM win_players WHERE phone = ?').bind(phone).first()) return { ok: false, error: 'played' };
  }
  return { ok: false, error: 'retry' };
}

export async function winStaff(env, action, req, role) {
  await init(env.DB);
  if (action === 'win_list') {                       // all players: manager only
    if (role !== 'manager') return { ok: false, error: 'manager only' };
    return { ok: true, rows: (await env.DB.prepare('SELECT day, phone, prize, code, expires, used_at FROM win_players ORDER BY rowid').all()).results };
  }
  const q = String(req.q || '').trim().toUpperCase().slice(0, 30);
  const find = () => env.DB.prepare('SELECT phone, code, prize, expires, used_at FROM win_players WHERE code = ? OR phone = ?')
    .bind(q, phoneOf(q) || '').first();
  let row = await find();
  if (!row) return { ok: false, error: 'not found' };
  if (action === 'win_pay') {
    const r = await env.DB.prepare(`UPDATE win_players SET used_at = ?, used_by = ?
      WHERE code = ? AND used_at IS NULL AND expires >= ?`)
      .bind(new Date().toISOString(), role, row.code, day(Date.now())).run();
    if (!r.meta.changes) return { ok: false, error: 'cannot' };
    row = await find();
  }
  return { ok: true, row, expired: row.expires < day(Date.now()) };
}
