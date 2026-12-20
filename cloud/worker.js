// KAIROS Cloud – fase 1: accesso con l'account intervals.icu, registro degli accessi, impostazioni e uso dell'app
// di ogni account (obiettivo, Piano, schede), stato della sincronizzazione, valori del giorno (sonno, HRV, FC a riposo e
// Readiness solo con il consenso dell'atleta), pagina admin.
// Un solo file, senza dipendenze: si incolla così com'è in un Worker di Cloudflare con un database D1 collegato
// come «DB». Le tabelle si creano da sole alla prima richiesta.
//
// Variabili del Worker (Impostazioni → Variabili):
//   ADMIN_IDS  ID atleta intervals degli amministratori, separati da virgola (es. i12345)
//   ORIGINS    indirizzi da cui può chiamare l'app, separati da virgola (predefinito: GitHub Pages di KAIROS)
//
// Chi è l'utente lo dice intervals.icu: l'app manda una volta il suo accesso a intervals (lo stesso che usa per
// sincronizzarsi), il Worker chiede a intervals di chi è e lo dimentica subito. Da lì in poi vale un codice di sessione
// del cloud (nel database se ne tiene solo l'impronta SHA-256). Nessuna password nuova, nessuna chiave salvata.

const ICU = 'https://intervals.icu/api/v1';
const DAY = 864e5;
const SESSION_DAYS = 180; // una sessione non usata per 6 mesi scade
const ACCESS_GAP = 30 * 60e3; // aperture ravvicinate dallo stesso dispositivo contano come un accesso solo
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, created INTEGER NOT NULL, last_seen INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, device TEXT, created INTEGER NOT NULL, last_seen INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS access (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, session TEXT, at INTEGER NOT NULL, device TEXT, version TEXT, country TEXT, kind TEXT)`,
  `CREATE INDEX IF NOT EXISTS access_user ON access(user_id, at)`,
  // impostazioni di KAIROS dell'account (obiettivo, scarichi, schede…): l'ultima versione inviata
  `CREATE TABLE IF NOT EXISTS profile (user_id TEXT PRIMARY KEY, updated INTEGER NOT NULL, prefs TEXT)`,
  // uso dell'app per dispositivo (pagine aperte, allenamenti confermati e caricati…): contatori dall'inizio
  `CREATE TABLE IF NOT EXISTS usage (session TEXT PRIMARY KEY, user_id TEXT NOT NULL, device TEXT, since INTEGER, updated INTEGER NOT NULL, data TEXT)`,
  `CREATE INDEX IF NOT EXISTS usage_user ON usage(user_id)`,
  // stato della sincronizzazione: ultima riuscita, ultimo errore, quanti giorni hanno HRV/FC/sonno (non i valori)
  `CREATE TABLE IF NOT EXISTS diag (user_id TEXT PRIMARY KEY, updated INTEGER NOT NULL, data TEXT)`,
  // valori del giorno: fitness e fatica sempre; Readiness, HRV, FC a riposo e sonno solo con il consenso dell'atleta
  `CREATE TABLE IF NOT EXISTS days (user_id TEXT NOT NULL, day TEXT NOT NULL, ctl REAL, atl REAL, ready INTEGER, hrv REAL, rhr REAL, sleep REAL, PRIMARY KEY (user_id, day))`,
];
const num = v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null);
const MAX_JSON = 32e3; // impostazioni e contatori: al massimo 32 kB
let ready = false;

const clip = (v, n) => (v == null ? null : String(v).slice(0, n));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const newToken = () => { const b = crypto.getRandomValues(new Uint8Array(32)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const isAdmin = (env, id) => String(env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean).includes(id);

function cors(req, env) {
  const allowed = String(env.ORIGINS || 'https://msciortino84.github.io').split(',').map(s => s.trim());
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(o) ? o : allowed[0],
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Icu-Auth',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (data, status, h) => new Response(JSON.stringify(data), { status, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function body(req) { try { return await req.json(); } catch { return {}; } }

// Sessione dal codice «Bearer …»: l'utente, o null
async function session(req, env) {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+(\S{20,})$/);
  if (!m) return null;
  const hash = await sha(m[1]);
  const s = await env.DB.prepare('SELECT s.hash, s.user_id, s.last_seen, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?').bind(hash).first();
  if (!s) return null;
  if (Date.now() - s.last_seen > SESSION_DAYS * DAY) { await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(hash).run(); return null; }
  return { hash, id: s.user_id, name: s.name };
}

// Un accesso: nuovo se dall'ultimo dello stesso dispositivo è passata mezz'ora, altrimenti si aggiorna quello
async function logAccess(env, user, sess, { device, version, country, kind }) {
  const now = Date.now();
  const last = await env.DB.prepare('SELECT id, at FROM access WHERE session = ? ORDER BY at DESC LIMIT 1').bind(sess).first();
  const stmts = [
    env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(now, user),
    env.DB.prepare('UPDATE sessions SET last_seen = ?, device = COALESCE(?, device) WHERE hash = ?').bind(now, device, sess),
  ];
  if (last && now - last.at < ACCESS_GAP && kind !== 'login') stmts.push(env.DB.prepare('UPDATE access SET at = ?, version = COALESCE(?, version) WHERE id = ?').bind(now, version, last.id));
  else stmts.push(env.DB.prepare('INSERT INTO access (user_id, session, at, device, version, country, kind) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(user, sess, now, device, version, country, kind));
  await env.DB.batch(stmts);
}

// Chi è secondo intervals.icu (con l'accesso che l'app usa già)
async function icuWho(auth, athleteId) {
  if (!/^(Bearer|Basic) \S+$/.test(auth || '')) return null;
  const id = /^i?\d+$/.test(String(athleteId || '')) ? String(athleteId) : '0';
  const r = await fetch(`${ICU}/athlete/${id}`, { headers: { Authorization: auth, Accept: 'application/json' } });
  if (!r.ok) return null;
  const a = await r.json().catch(() => null);
  return a?.id ? { id: String(a.id), name: clip(a.name || a.firstname || '', 80) } : null;
}

const routes = {
  // Accesso: { athleteId, device, version } + intestazione X-Icu-Auth → { token, user }
  'POST /v1/login': async (req, env) => {
    const b = await body(req);
    const who = await icuWho(req.headers.get('X-Icu-Auth'), b.athleteId);
    if (!who) return [401, { error: 'intervals non conferma chi sei' }];
    const now = Date.now(), token = newToken(), hash = await sha(token), device = clip(b.device, 60);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (id, name, created, last_seen) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, last_seen = excluded.last_seen').bind(who.id, who.name, now, now),
      env.DB.prepare('INSERT INTO sessions (hash, user_id, device, created, last_seen) VALUES (?, ?, ?, ?, ?)').bind(hash, who.id, device, now, now),
    ]);
    await logAccess(env, who.id, hash, { device, version: clip(b.version, 20), country: clip(req.cf?.country, 4), kind: 'login' });
    return [200, { token, user: { id: who.id, name: who.name, admin: isAdmin(env, who.id) } }];
  },
  // Apertura dell'app: { device, version, prefs?, usage? } → { user }
  'POST /v1/hello': async (req, env, s) => {
    const b = await body(req), now = Date.now(), device = clip(b.device, 60);
    await logAccess(env, s.id, s.hash, { device, version: clip(b.version, 20), country: clip(req.cf?.country, 4), kind: 'open' });
    const st = [];
    const pj = b.prefs && typeof b.prefs === 'object' ? JSON.stringify(b.prefs) : null;
    if (pj && pj.length <= MAX_JSON) st.push(env.DB.prepare('INSERT INTO profile (user_id, updated, prefs) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET updated = excluded.updated, prefs = excluded.prefs').bind(s.id, now, pj));
    const uj = b.usage && typeof b.usage === 'object' ? JSON.stringify(b.usage) : null;
    if (uj && uj.length <= MAX_JSON) st.push(env.DB.prepare('INSERT INTO usage (session, user_id, device, since, updated, data) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(session) DO UPDATE SET device = excluded.device, since = excluded.since, updated = excluded.updated, data = excluded.data')
      .bind(s.hash, s.id, device, +b.usage.since || null, now, uj));
    if (st.length) await env.DB.batch(st);
    return [200, { user: { id: s.id, name: s.name, admin: isAdmin(env, s.id) } }];
  },
  // Valori del giorno e stato della sincronizzazione: { days: [{ day, ctl, atl, ready, hrv, rhr, sleep }], health, diag }
  // health falso: Readiness, HRV, FC a riposo e sonno non si salvano e quelli già salvati si cancellano
  'POST /v1/days': async (req, env, s) => {
    const b = await body(req), now = Date.now(), health = b.health === true, st = [];
    const dj = b.diag && typeof b.diag === 'object' ? JSON.stringify(b.diag) : null;
    if (dj && dj.length <= MAX_JSON) st.push(env.DB.prepare('INSERT INTO diag (user_id, updated, data) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET updated = excluded.updated, data = excluded.data').bind(s.id, now, dj));
    for (const d of (Array.isArray(b.days) ? b.days : []).slice(-60)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d?.day || '')) continue;
      const h = health ? [d.ready == null ? null : Math.round(d.ready), num(d.hrv), num(d.rhr), num(d.sleep)] : [null, null, null, null];
      st.push(env.DB.prepare('INSERT INTO days (user_id, day, ctl, atl, ready, hrv, rhr, sleep) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET ctl = excluded.ctl, atl = excluded.atl, ready = excluded.ready, hrv = excluded.hrv, rhr = excluded.rhr, sleep = excluded.sleep')
        .bind(s.id, d.day, num(d.ctl), num(d.atl), ...h));
    }
    if (!health) st.push(env.DB.prepare('UPDATE days SET ready = NULL, hrv = NULL, rhr = NULL, sleep = NULL WHERE user_id = ?').bind(s.id));
    st.push(env.DB.prepare('DELETE FROM days WHERE user_id = ? AND day < ?').bind(s.id, new Date(now - 400 * DAY).toISOString().slice(0, 10)));
    await env.DB.batch(st);
    return [200, { ok: true }];
  },
  'POST /v1/logout': async (req, env, s) => {
    await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(s.hash).run();
    return [200, { ok: true }];
  },
  // Cancella tutto di sé: utente, sessioni, accessi
  'DELETE /v1/me': async (req, env, s) => {
    await env.DB.batch(['access', 'sessions', 'usage', 'profile', 'diag', 'days'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(s.id))
      .concat(env.DB.prepare('DELETE FROM users WHERE id = ?').bind(s.id)));
    return [200, { ok: true }];
  },
  // Admin: tutti gli utenti con ultimo accesso, accessi negli ultimi 30 giorni, dispositivi e versione
  'GET /v1/admin/users': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    const since = Date.now() - 30 * DAY;
    const { results } = await env.DB.prepare(`SELECT u.id, u.name, u.created, u.last_seen,
        (SELECT COUNT(*) FROM access a WHERE a.user_id = u.id AND a.at >= ?) AS n30,
        (SELECT COUNT(*) FROM sessions x WHERE x.user_id = u.id) AS devices,
        (SELECT version FROM access a WHERE a.user_id = u.id ORDER BY at DESC LIMIT 1) AS version,
        (SELECT device FROM access a WHERE a.user_id = u.id ORDER BY at DESC LIMIT 1) AS device,
        (SELECT data FROM diag d WHERE d.user_id = u.id) AS diag,
        (SELECT ready FROM days y WHERE y.user_id = u.id AND y.ready IS NOT NULL ORDER BY day DESC LIMIT 1) AS ready
      FROM users u ORDER BY u.last_seen DESC`).bind(since).all();
    const parse = t => { try { return JSON.parse(t); } catch { return null; } };
    return [200, { users: results.map(u => ({ ...u, diag: parse(u.diag) })) }];
  },
  // Admin: un utente nel dettaglio: impostazioni di KAIROS, uso per dispositivo, ultimi accessi
  'GET /v1/admin/user': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    const id = new URL(req.url).searchParams.get('id');
    const user = await env.DB.prepare('SELECT id, name, created, last_seen FROM users WHERE id = ?').bind(id).first();
    if (!user) return [404, { error: 'utente non trovato' }];
    const p = await env.DB.prepare('SELECT updated, prefs FROM profile WHERE user_id = ?').bind(id).first();
    const u = (await env.DB.prepare('SELECT device, since, updated, data FROM usage WHERE user_id = ? ORDER BY updated DESC').bind(id).all()).results;
    const a = (await env.DB.prepare('SELECT at, device, version, country, kind FROM access WHERE user_id = ? ORDER BY at DESC LIMIT 20').bind(id).all()).results;
    const dg = await env.DB.prepare('SELECT updated, data FROM diag WHERE user_id = ?').bind(id).first();
    const days = (await env.DB.prepare('SELECT day, ctl, atl, ready, hrv, rhr, sleep FROM days WHERE user_id = ? ORDER BY day DESC LIMIT 42').bind(id).all()).results.reverse();
    const parse = t => { try { return JSON.parse(t); } catch { return null; } };
    return [200, { user, prefs: p ? { updated: p.updated, data: parse(p.prefs) } : null, usage: u.map(x => ({ device: x.device, since: x.since, updated: x.updated, data: parse(x.data) })), access: a,
      diag: dg ? { updated: dg.updated, data: parse(dg.data) } : null, days }];
  },
  // Admin: gli ultimi accessi di un utente (o di tutti)
  'GET /v1/admin/access': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    const q = new URL(req.url).searchParams, user = q.get('user'), lim = Math.max(1, Math.min(200, +q.get('limit') || 50));
    const st = user
      ? env.DB.prepare('SELECT a.at, a.device, a.version, a.country, a.kind, u.name, a.user_id FROM access a JOIN users u ON u.id = a.user_id WHERE a.user_id = ? ORDER BY a.at DESC LIMIT ?').bind(user, lim)
      : env.DB.prepare('SELECT a.at, a.device, a.version, a.country, a.kind, u.name, a.user_id FROM access a JOIN users u ON u.id = a.user_id ORDER BY a.at DESC LIMIT ?').bind(lim);
    return [200, { access: (await st.all()).results }];
  },
};
const PUBLIC = new Set(['POST /v1/login']);

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const key = `${req.method} ${new URL(req.url).pathname.replace(/\/+$/, '')}`;
    const fn = routes[key];
    if (!fn) return json({ error: 'non trovato' }, 404, h);
    if (!env.DB) return json({ error: 'database D1 non collegato (nome DB)' }, 500, h);
    try {
      if (!ready) { await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))); ready = true; }
      let s = null;
      if (!PUBLIC.has(key)) { s = await session(req, env); if (!s) return json({ error: 'sessione non valida' }, 401, h); }
      const [status, data] = await fn(req, env, s);
      return json(data, status, h);
    } catch (e) {
      return json({ error: 'errore del server' }, 500, h);
    }
  },
};
