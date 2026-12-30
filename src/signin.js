// StarC staff sign-in: actions att_*  (employees use name + PIN; manager actions need a manager token)
let ready = false;
const MAX_ACC = 200, SHIFT = 18 * 3600000;
async function init(db) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS att_people (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, salt TEXT, pin TEXT, device TEXT, fails INTEGER DEFAULT 0, locked INTEGER DEFAULT 0, active INTEGER DEFAULT 1)'),
    db.prepare('CREATE TABLE IF NOT EXISTS att_log (id INTEGER PRIMARY KEY AUTOINCREMENT, person INTEGER, start_t INTEGER, end_t INTEGER, start_d INTEGER, end_d INTEGER)')
  ]);
  ready = true;
}
async function hash(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
}
function metres(a, b, c, d) {
  const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(h)));
}
const validPos = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a) <= 90 && Math.abs(b) <= 180;

export async function attendance(env, req, action, role, meta) {
  const db = env.DB; await init(db);
  const name = String(req.name || '').trim().slice(0, 40), pin = String(req.pin || '').slice(0, 20);

  if (action === 'att_start' || action === 'att_end') {
    const p = await db.prepare('SELECT * FROM att_people WHERE name = ? COLLATE NOCASE AND active = 1').bind(name).first();
    const now = Date.now();
    if (!p) return { ok: false, error: 'wrong' };
    if (p.locked > now) return { ok: false, error: 'locked' };
    if (await hash(p.salt + pin) !== p.pin) {
      const n = p.fails + 1;
      await db.prepare('UPDATE att_people SET fails = ?, locked = ? WHERE id = ?').bind(n >= 5 ? 0 : n, n >= 5 ? now + 900000 : 0, p.id).run();
      return { ok: false, error: 'wrong' };
    }
    const device = String(req.device || '').slice(0, 64);
    if (!device || (p.device && p.device !== device)) return { ok: false, error: 'device' };
    if (!meta.att_lat) return { ok: false, error: 'nocafe' };
    if (!validPos(req.lat, req.lng) || !(req.acc >= 0 && req.acc <= MAX_ACC)) return { ok: false, error: 'weak' };
    const dist = metres(Number(meta.att_lat), Number(meta.att_lng), req.lat, req.lng);
    if (dist > Number(meta.att_radius)) return { ok: false, error: 'far', dist };
    await db.prepare('UPDATE att_people SET fails = 0, device = ? WHERE id = ?').bind(device, p.id).run();
    const open = await db.prepare('SELECT id, start_t FROM att_log WHERE person = ? AND end_t IS NULL AND start_t > ? ORDER BY id DESC').bind(p.id, now - SHIFT).first();
    if (action === 'att_start') {
      if (open) return { ok: false, error: 'already', t: open.start_t };
      await db.prepare('INSERT INTO att_log (person, start_t, start_d) VALUES (?, ?, ?)').bind(p.id, now, dist).run();
    } else {
      if (!open) return { ok: false, error: 'nostart' };
      await db.prepare('UPDATE att_log SET end_t = ?, end_d = ? WHERE id = ?').bind(now, dist, open.id).run();
    }
    return { ok: true, t: now };
  }

  if (role !== 'manager') return { ok: false, error: role ? 'manager only' : 'auth' };
  if (action === 'att_add') {                       // new employee, or new PIN for an existing name
    if (!name || !/^\d{4,8}$/.test(pin)) return { ok: false, error: 'Name and a PIN of 4-8 digits are needed' };
    const salt = crypto.randomUUID();
    await db.prepare('INSERT INTO att_people (name, salt, pin) VALUES (?1, ?2, ?3) ON CONFLICT(name) DO UPDATE SET salt = ?2, pin = ?3, fails = 0, locked = 0, active = 1')
      .bind(name, salt, await hash(salt + pin)).run();
  } else if (action === 'att_reset') {
    await db.prepare('UPDATE att_people SET device = NULL WHERE id = ?').bind(Number(req.id)).run();
  } else if (action === 'att_remove') {
    await db.prepare('UPDATE att_people SET active = 0, device = NULL WHERE id = ?').bind(Number(req.id)).run();
  } else if (action === 'att_cafe') {
    const radius = Math.round(Number(req.radius));
    if (!validPos(req.lat, req.lng) || !(radius >= 10 && radius <= 1000)) return { ok: false, error: 'Check the location and distance (10-1000 m)' };
    for (const [k, v] of [['att_lat', req.lat], ['att_lng', req.lng], ['att_radius', radius]])
      await db.prepare('INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2').bind(k, String(v)).run();
    return { ok: true };
  } else if (action !== 'att_report') return { ok: false, error: 'unknown action' };
  const people = (await db.prepare('SELECT id, name, device IS NOT NULL AS linked FROM att_people WHERE active = 1 ORDER BY name').all()).results;
  const log = (await db.prepare('SELECT l.*, p.name FROM att_log l JOIN att_people p ON p.id = l.person WHERE start_t >= ? AND start_t < ? ORDER BY start_t DESC')
    .bind(Number(req.from) || 0, Number(req.to) || 9e15).all()).results;
  return { ok: true, people, log, cafe: { lat: meta.att_lat || '', lng: meta.att_lng || '', radius: meta.att_radius || 60 } };
}
