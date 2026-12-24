// KAIROS Cloud: accesso con l'account intervals.icu, registro degli accessi, impostazioni e uso dell'app
// di ogni account (obiettivo, Piano, schede), stato della sincronizzazione, valori del giorno (sonno, HRV, FC a riposo e
// Readiness solo con il consenso dell'atleta), pagina admin. Amici: codice amico, richieste, valori riassunti da confrontare.
// Notifiche push (Web Push) per le richieste di amicizia: le chiavi le crea il Worker da solo e le tiene nel database.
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
  // da quando usa KAIROS, stimato da ogni dispositivo (impostazioni e sensazioni più vecchie): si tiene la data più lontana
  `CREATE TABLE IF NOT EXISTS firstuse (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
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
  // Amici: un codice per utente (lo si passa a chi si vuole come amico), le amicizie (a chiede, b accetta),
  // i tentativi di codice sbagliati (limite contro chi prova a indovinare) e i valori riassunti che vedono gli amici
  `CREATE TABLE IF NOT EXISTS codes (user_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)`,
  `CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (a, b))`,
  `CREATE INDEX IF NOT EXISTS friends_b ON friends(b)`,
  `CREATE TABLE IF NOT EXISTS tries (user_id TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stats (user_id TEXT PRIMARY KEY, updated INTEGER NOT NULL, data TEXT)`,
  // notifiche push: un indirizzo per dispositivo (quello che dà il browser) e le chiavi per cifrare il messaggio
  `CREATE TABLE IF NOT EXISTS push (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, device TEXT, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS push_user ON push (user_id)`,
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  // «Fammi trovare per nome» è acceso per tutti: qui solo chi l'ha spento. (seek: vecchia tabella di chi l'aveva acceso, non più usata)
  `CREATE TABLE IF NOT EXISTS hide (user_id TEXT PRIMARY KEY, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seek (user_id TEXT PRIMARY KEY, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seeks (user_id TEXT NOT NULL, at INTEGER NOT NULL)`,
  // a quale sessione (dispositivo) appartiene un'iscrizione alle notifiche: togliendo il dispositivo smette di ricevere
  `CREATE TABLE IF NOT EXISTS pushs (endpoint TEXT PRIMARY KEY, hash TEXT NOT NULL)`,
  // richieste di amicizia mandate nelle ultime 24 ore (limite contro le notifiche a raffica)
  `CREATE TABLE IF NOT EXISTS fr_sent (a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS pushs_hash ON pushs (hash)`,
  // Segnala un problema: il testo dell'utente, dispositivo e versione; l'amministratore lo segna risolto e può rispondere
  `CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, created INTEGER NOT NULL, text TEXT NOT NULL, device TEXT, version TEXT, done INTEGER NOT NULL DEFAULT 0, reply TEXT, replied INTEGER)`,
  `CREATE INDEX IF NOT EXISTS reports_user ON reports (user_id, created)`,
  // un'immagine per segnalazione (JPEG rimpicciolito dal telefono); si cancella 30 giorni dopo che è risolta
  // conversazione di una segnalazione: i messaggi dopo il testo iniziale (admin = 1 se li scrive l'amministratore)
  `CREATE TABLE IF NOT EXISTS report_msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, report_id INTEGER NOT NULL, admin INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, text TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS report_msgs_rep ON report_msgs (report_id, at)`,
  // segnalazioni risolte che l'utente ha archiviato (le toglie dal suo elenco; l'amministratore le vede sempre)
  `CREATE TABLE IF NOT EXISTS report_arch (report_id INTEGER PRIMARY KEY)`,
  `CREATE TABLE IF NOT EXISTS report_img (report_id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, data TEXT NOT NULL, done_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS msg_img (msg_id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL, user_id TEXT NOT NULL, data TEXT NOT NULL, done_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS msg_img_rep ON msg_img (report_id)`,
  // segnalazioni «Solo per Matteo»: le altre le leggono tutti gli utenti (testo, immagini e risposte)
  `CREATE TABLE IF NOT EXISTS report_priv (report_id INTEGER PRIMARY KEY)`,
  // nome scelto dall'utente per amici e utenti KAIROS (vuoto: quello di intervals.icu)
  `CREATE TABLE IF NOT EXISTS nick (user_id TEXT PRIMARY KEY, name TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seen (user_id TEXT PRIMARY KEY, rep TEXT NOT NULL DEFAULT '{}', fr TEXT NOT NULL DEFAULT '[]', updated INTEGER NOT NULL)`,
];
const NK = a => `(SELECT name FROM nick WHERE user_id = ${a}.id)`; // il nickname di un utente, in una query su users
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // senza 0/O, 1/I/L: si leggono e si dettano senza errori
const MAX_STATS = 16e3; // valori riassunti per gli amici: al massimo 16 kB (con la storia di fitness e mesi)
const MAX_FRIENDS = 50;
const MAX_SEEKS = 40; // ricerche per nome ogni 10 minuti
const MAX_REPORTS = 15; // segnalazioni al giorno per utente
const MAX_IMG = 900e3; // immagine della segnalazione: al massimo circa 650 kB
const IMG_KEEP = 30 * 864e5; // risolta da 30 giorni: l'immagine si cancella
const adminIds = env => String(env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE_ABC[b % CODE_ABC.length]).join('');
const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
// Il codice amico dell'utente (si crea la prima volta)
async function myCode(env, id) {
  const r = await env.DB.prepare('SELECT code FROM codes WHERE user_id = ?').bind(id).first();
  if (r) return r.code;
  for (let i = 0; i < 5; i++) {
    const c = newCode();
    try { await env.DB.prepare('INSERT INTO codes (user_id, code) VALUES (?, ?)').bind(id, c).run(); return c; } catch { /* già usato: un altro */ }
  }
  throw new Error('codice');
}
const num = v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null);
const MAX_JSON = 32e3; // impostazioni e contatori: al massimo 32 kB
let ready = false;

const clip = (v, n) => (v == null ? null : String(v).slice(0, n));
// Nome che corrisponde alla ricerca: senza accenti e maiuscole, anche tutto attaccato o iniziale+cognome («GMorana» → Giuseppe Morana)
const nmNorm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function nameMatch(name, q) {
  const w = nmNorm(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean), qw = nmNorm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), qc = qw.join('');
  if (!qc || !w.length) return false;
  if (qw.every(x => w.some(y => y.startsWith(x)))) return true;
  const c = [w.join(''), [...w].reverse().join('')];
  w.forEach((a, i) => w.forEach((b, j) => { if (i !== j) c.push(a[0] + b); }));
  return c.some(x => x.includes(qc));
}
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
// immagine allegata (segnalazione o messaggio): data URL JPEG/PNG/WebP, non troppo grande → [img] oppure [null, errore]
const imgOf = v => { if (v == null || v === '') return [null];
  if (typeof v !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return [null, [400, { error: 'immagine non valida' }]];
  return v.length > MAX_IMG ? [null, [413, { error: 'immagine troppo grande' }]] : [v]; };

// Messaggi delle segnalazioni elencate: [{ admin, at, text, mid?, img? }] in ordine (mid e img se il messaggio ha un'immagine). Le risposte salvate prima della conversazione
// (solo reports.reply) diventano il primo messaggio dell'amministratore. last: chi ha scritto per ultimo ('user' | 'admin').
async function withMsgs(env, list) {
  if (!list.length) return list;
  const ids = list.map(r => r.id), { results } = await env.DB.prepare(`SELECT m.id, m.report_id, m.admin, m.at, m.text, EXISTS(SELECT 1 FROM msg_img i WHERE i.msg_id = m.id) AS img FROM report_msgs m WHERE m.report_id IN (${ids.map(() => '?').join(',')}) ORDER BY m.at, m.id`).bind(...ids).all();
  return list.map(r => {
    let msgs = results.filter(m => m.report_id === r.id).map(({ id, admin, at, text, img }) => (img ? { admin: !!admin, at, text, mid: id, img: 1 } : { admin: !!admin, at, text }));
    if (!msgs.length && r.reply) msgs = [{ admin: true, at: r.replied, text: r.reply }];
    return { ...r, msgs, last: msgs.length ? (msgs[msgs.length - 1].admin ? 'admin' : 'user') : 'user' };
  });
}

// Accesso di Claude alle segnalazioni: una chiave dedicata nell'intestazione X-Agent-Key, salvata solo come impronta
// (meta 'agent_key'). Vale SOLO per leggere le segnalazioni e le loro immagini, segnarle risolte e rispondere.
const AGENT_ROUTES = new Set(['GET /v1/admin/reports', 'GET /v1/report/img', 'POST /v1/admin/report']);
async function agentSession(req, env) {
  const k = req.headers.get('X-Agent-Key') || '';
  if (k.length < 40) return null;
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'agent_key'").first();
  return r && r.v === await sha(k) ? { id: 'agent', name: 'Claude', agent: true } : null;
}
const canAdmin = (env, s) => !!s.agent || isAdmin(env, s.id);

// Sessione dal codice «Bearer …»: l'utente, o null
async function session(req, env) {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+(\S{20,})$/);
  if (!m) return null;
  const hash = await sha(m[1]);
  const s = await env.DB.prepare(`SELECT s.hash, s.user_id, s.last_seen, u.name, ${NK('u')} AS nk FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?`).bind(hash).first();
  if (!s) return null;
  if (Date.now() - s.last_seen > SESSION_DAYS * DAY) { await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(hash).run(); return null; }
  return { hash, id: s.user_id, name: s.name, nick: s.nk || '' };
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

// Dati liberi (statistiche per gli amici, impostazioni, uso, diagnosi): si tengono solo numeri finiti, testi senza < > "
// (così non possono diventare codice nella pagina di chi li guarda), sì/no e strutture fino a 8 livelli; niente __proto__ & co.
function safe(v, depth = 0) {
  if (v == null || typeof v === 'boolean') return v ?? null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.replace(/[<>"]/g, '').slice(0, 500);
  if (depth > 8 || typeof v !== 'object') return null;
  if (Array.isArray(v)) return v.slice(0, 500).map(x => safe(x, depth + 1));
  const o = {};
  for (const [k, x] of Object.entries(v).slice(0, 200)) if (!/^(__proto__|constructor|prototype)$/.test(k)) o[safe(k)] = safe(x, depth + 1);
  return o;
}

// Chi è secondo intervals.icu (con l'accesso che l'app usa già)
// Sempre /athlete/0 = il proprietario della chiave o del token: chi allena o segue un atleta su intervals può leggerlo,
// ma non deve poter entrare nel cloud al suo posto. Se l'app indica un atleta diverso dal proprietario, l'accesso è rifiutato.
async function icuWho(auth, athleteId) {
  if (!/^(Bearer|Basic) \S+$/.test(auth || '')) return null;
  const r = await fetch(`${ICU}/athlete/0`, { headers: { Authorization: auth, Accept: 'application/json' } });
  if (!r.ok) return null;
  const a = await r.json().catch(() => null);
  if (!a?.id) return null;
  const want = String(athleteId || '').replace(/^i/, ''), got = String(a.id).replace(/^i/, '');
  if (want && want !== '0' && want !== got) return null;
  return { id: String(a.id), name: clip(a.name || a.firstname || '', 80) };
}

// ---------- Notifiche push (Web Push: RFC 8291 per cifrare il messaggio, RFC 8292 per firmarlo) ----------
const MAX_PUSH = 10; // dispositivi per utente
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.apple.com', 'push.services.mozilla.com', 'notify.windows.com'];
const PUSH_SUB = 'https://msciortino84.github.io/bike-analytics/';
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = t => { const s = String(t || '').replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)); };
const okEndpoint = ep => { try { const u = new URL(ep); return u.protocol === 'https:' && PUSH_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h)); } catch { return false; } };
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };
const te = t => new TextEncoder().encode(t);
// chiavi VAPID del Worker: si creano alla prima richiesta e restano nel database (la privata non esce mai dal Worker)
let vapidKeys = null;
async function vapid(env) {
  if (vapidKeys) return vapidKeys;
  let r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'vapid'").first();
  if (!r) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const v = JSON.stringify({ jwk: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) });
    await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('vapid', ?) ON CONFLICT(k) DO NOTHING").bind(v).run();
    r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'vapid'").first();
  }
  const { jwk, pub } = JSON.parse(r.v);
  vapidKeys = { pub, key: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  return vapidKeys;
}
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
  await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
// il messaggio cifrato per quel dispositivo (aes128gcm, un solo blocco)
async function encrypt(sub, text) {
  const ua = unb64u(sub.p256dh), auth = unb64u(sub.auth);
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, kp.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(te('WebPush: info\0'), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, te('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, ct);
}
async function vapidAuth(env, endpoint) {
  const { pub, key } = await vapid(env);
  const head = b64u(te(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(te(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_SUB })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${pub}`;
}
// manda { title, body, tag, url } a tutti i dispositivi dell'utente; quelli che il browser ha tolto si cancellano.
// Priorità alta: Apple e Google la consegnano subito anche col telefono in standby (sono poche, solo per gli amici)
const pushSvc = ep => { const h = new URL(ep).hostname; return /apple/.test(h) ? 'Apple' : /google/.test(h) ? 'Google' : /mozilla/.test(h) ? 'Firefox' : /windows/.test(h) ? 'Windows' : h; };
async function pushTo(env, userId, msg) {
  const { results } = await env.DB.prepare('SELECT endpoint, p256dh, auth, device FROM push WHERE user_id = ?').bind(userId).all();
  let sent = 0;
  // per ogni dispositivo: chi lo consegna (Apple, Google…) e cosa ha risposto, per capire perché una notifica non arriva
  const out = await Promise.all(results.map(async sub => {
    const one = { svc: pushSvc(sub.endpoint), device: sub.device || null, status: 0, reason: '' };
    try {
      const r = await fetch(sub.endpoint, { method: 'POST', body: await encrypt(sub, JSON.stringify(msg)),
        headers: { Authorization: await vapidAuth(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' } });
      one.status = r.status;
      if (!r.ok) one.reason = clip((await r.text().catch(() => '')).replace(/\s+/g, ' '), 160);
      if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM push WHERE endpoint = ?').bind(sub.endpoint).run();
      else if (r.ok) sent++;
    } catch (e) { one.reason = clip(e.message, 160); }
    return one;
  }));
  return { sent, devices: results.length, results: out };
}
// la notifica parte dopo la risposta all'app (non la fa aspettare)
const later = (ctx, p) => (ctx?.waitUntil ? ctx.waitUntil(p.catch(() => {})) : p.catch(() => {}));
const nameOf = s => s.nick || s.name || 'Un ciclista';

// Gli atleti che segui o alleni su intervals.icu (con l'accesso dell'app, usato solo per questa richiesta e non salvato)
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
    // al massimo 20 sessioni per persona: le più vecchie si chiudono (con le loro notifiche)
    const old = (await env.DB.prepare('SELECT hash FROM sessions WHERE user_id = ? ORDER BY last_seen DESC LIMIT -1 OFFSET 20').bind(who.id).all()).results.map(x => x.hash);
    if (old.length) await env.DB.batch(old.flatMap(h => [env.DB.prepare('DELETE FROM push WHERE endpoint IN (SELECT endpoint FROM pushs WHERE hash = ?)').bind(h),
      env.DB.prepare('DELETE FROM pushs WHERE hash = ?').bind(h), env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(h)]));
    await logAccess(env, who.id, hash, { device, version: clip(b.version, 20), country: clip(req.cf?.country, 4), kind: 'login' });
    return [200, { token, user: { id: who.id, name: who.name, admin: isAdmin(env, who.id) } }];
  },
  // Apertura dell'app: { device, version, prefs?, usage? } → { user }
  'POST /v1/hello': async (req, env, s) => {
    const b = await body(req), now = Date.now(), device = clip(b.device, 60);
    await logAccess(env, s.id, s.hash, { device, version: clip(b.version, 20), country: clip(req.cf?.country, 4), kind: 'open' });
    const st = [];
    // il nome mostrato agli amici segue quello del profilo intervals.icu (se cambia, si aggiorna all'apertura seguente)
    const icu = req.headers.get('X-Icu-Auth');
    if (icu) try {
      const who = await icuWho(icu, s.id);
      if (who && who.id === s.id && who.name && who.name !== s.name) { st.push(env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(who.name, s.id)); s.name = who.name; }
    } catch { /* intervals non risponde: resta il nome di prima */ }
    const pj = b.prefs && typeof b.prefs === 'object' ? JSON.stringify(safe(b.prefs)) : null;
    if (pj && pj.length <= MAX_JSON) st.push(env.DB.prepare('INSERT INTO profile (user_id, updated, prefs) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET updated = excluded.updated, prefs = excluded.prefs').bind(s.id, now, pj));
    const uj = b.usage && typeof b.usage === 'object' ? JSON.stringify(safe(b.usage)) : null;
    if (uj && uj.length <= MAX_JSON) st.push(env.DB.prepare('INSERT INTO usage (session, user_id, device, since, updated, data) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(session) DO UPDATE SET device = excluded.device, since = excluded.since, updated = excluded.updated, data = excluded.data')
      .bind(s.hash, s.id, device, +b.usage.since || null, now, uj));
    const first = Number(b.first); // KAIROS esiste da dicembre 2026: date prima o nel futuro si ignorano
    if (first >= Date.UTC(2026, 10, 1) && first <= now) st.push(env.DB.prepare('INSERT INTO firstuse (user_id, at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET at = MIN(at, excluded.at)').bind(s.id, first));
    if (st.length) await env.DB.batch(st);
    // da quando usa KAIROS e quante volte l'ha aperta (per «Il mio cloud»)
    const me = await env.DB.prepare('SELECT MIN(u.created, COALESCE((SELECT at FROM firstuse WHERE user_id = u.id), u.created)) AS since, (SELECT COUNT(*) FROM access WHERE user_id = u.id) AS n FROM users u WHERE u.id = ?').bind(s.id).first();
    return [200, { user: { id: s.id, name: s.name, nick: s.nick || '', admin: isAdmin(env, s.id), since: me?.since || null, n: me?.n || 0 } }];
  },
  // Valori del giorno e stato della sincronizzazione: { days: [{ day, ctl, atl, ready, hrv, rhr, sleep }], health, diag }
  // health falso: Readiness, HRV, FC a riposo e sonno non si salvano e quelli già salvati si cancellano
  'POST /v1/days': async (req, env, s) => {
    const b = await body(req), now = Date.now(), health = b.health === true, st = [];
    const dj = b.diag && typeof b.diag === 'object' ? JSON.stringify(safe(b.diag)) : null;
    if (dj && dj.length <= MAX_JSON) st.push(env.DB.prepare('INSERT INTO diag (user_id, updated, data) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET updated = excluded.updated, data = excluded.data').bind(s.id, now, dj));
    for (const d of (Array.isArray(b.days) ? b.days : []).slice(-60)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d?.day || '') || Math.abs(Date.parse(d.day) - now) > 400 * DAY) continue; // niente date nel futuro o troppo vecchie
      if (Date.parse(d.day) > now + 2 * DAY) continue;
      const h = health ? [d.ready == null ? null : Math.round(d.ready), num(d.hrv), num(d.rhr), num(d.sleep)] : [null, null, null, null];
      st.push(env.DB.prepare('INSERT INTO days (user_id, day, ctl, atl, ready, hrv, rhr, sleep) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET ctl = excluded.ctl, atl = excluded.atl, ready = excluded.ready, hrv = excluded.hrv, rhr = excluded.rhr, sleep = excluded.sleep')
        .bind(s.id, d.day, num(d.ctl), num(d.atl), ...h));
    }
    if (!health) st.push(env.DB.prepare('UPDATE days SET ready = NULL, hrv = NULL, rhr = NULL, sleep = NULL WHERE user_id = ?').bind(s.id));
    st.push(env.DB.prepare('DELETE FROM days WHERE user_id = ? AND day < ?').bind(s.id, new Date(now - 400 * DAY).toISOString().slice(0, 10)));
    await env.DB.batch(st);
    return [200, { ok: true }];
  },
  // Amici: il mio codice, gli amici (con i loro valori riassunti) e le richieste in arrivo e in uscita
  'GET /v1/friends': async (req, env, s) => {
    const code = await myCode(env, s.id);
    const { results } = await env.DB.prepare(`SELECT f.a, f.b, f.status, f.created, u.id, u.name, ${NK('u')} AS nk, st.updated, st.data FROM friends f
        JOIN users u ON u.id = CASE WHEN f.a = ? THEN f.b ELSE f.a END
        LEFT JOIN stats st ON st.user_id = u.id AND f.status = 'ok'
      WHERE f.a = ? OR f.b = ?`).bind(s.id, s.id, s.id).all();
    const parse = t => { try { return safe(JSON.parse(t)); } catch { return null; } };
    const friends = results.map(r => ({ id: r.id, name: r.nk || r.name, ...(r.nk ? { nk: 1 } : {}), state: r.status === 'ok' ? 'ok' : r.a === s.id ? 'out' : 'in', since: r.created,
      ...(r.status === 'ok' && r.data ? { stats: { updated: r.updated, data: parse(r.data) } } : {}) }));
    const hid = await env.DB.prepare('SELECT 1 AS y FROM hide WHERE user_id = ?').bind(s.id).first();
    return [200, { code: code.slice(0, 3) + '-' + code.slice(3), friends, findable: !hid, nick: s.nick || '' }];
  },
  // Il nome per amici e utenti KAIROS: { nick } (2–20 caratteri; vuoto = quello di intervals.icu). Mai uguale al nome di un altro.
  'POST /v1/me/nick': async (req, env, s) => {
    const n = String((await body(req)).nick ?? '').replace(/[\p{C}<>"]/gu, '').replace(/\s+/g, ' ').trim();
    if (!n) { await env.DB.prepare('DELETE FROM nick WHERE user_id = ?').bind(s.id).run(); return [200, { nick: '' }]; }
    if ([...n].length < 2 || [...n].length > 20) return [400, { error: 'da 2 a 20 caratteri' }];
    const taken = await env.DB.prepare('SELECT 1 AS y FROM users u WHERE u.id != ? AND (lower(u.name) = lower(?) OR lower(COALESCE((SELECT name FROM nick WHERE user_id = u.id), \'\')) = lower(?))').bind(s.id, n, n).first();
    if (taken) return [409, { error: 'questo nome lo usa già un altro utente' }];
    await env.DB.prepare('INSERT INTO nick (user_id, name) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET name = excluded.name').bind(s.id, n).run();
    return [200, { nick: n }];
  },
  // Avvisi già visti (risposte alle segnalazioni, uscite nuove degli amici): uguali su tutti i dispositivi dell'account
  'GET /v1/me/seen': async (req, env, s) => {
    const r = await env.DB.prepare('SELECT rep, fr FROM seen WHERE user_id = ?').bind(s.id).first();
    return [200, { rep: r ? JSON.parse(r.rep) : {}, fr: r ? JSON.parse(r.fr) : [] }];
  },
  // si aggiungono solo cose viste: per ogni segnalazione l'ora più recente, per le uscite le chiavi degli ultimi 20 giorni
  'POST /v1/me/seen': async (req, env, s) => {
    const b = await body(req), r = await env.DB.prepare('SELECT rep, fr FROM seen WHERE user_id = ?').bind(s.id).first();
    const rp = r ? JSON.parse(r.rep) : {}, d0 = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    for (const [k, v] of Object.entries(b.rep && typeof b.rep === 'object' ? b.rep : {}).slice(0, 200)) if (/^\d{1,9}$/.test(k) && Number.isFinite(v) && v > (rp[k] || 0)) rp[k] = Math.round(v);
    const ok = k => typeof k === 'string' && k.length <= 80 && /^[^|]+\|(\d{4}-\d{2}-\d{2})\|[^|]*$/.test(k) && k.split('|')[1] >= d0;
    const fr = [...new Set([...(r ? JSON.parse(r.fr) : []), ...(Array.isArray(b.fr) ? b.fr.slice(0, 500) : [])])].filter(ok).slice(-600);
    const ids = Object.keys(rp).sort((a, c) => rp[c] - rp[a]).slice(0, 200), rep2 = Object.fromEntries(ids.map(k => [k, rp[k]]));
    await env.DB.prepare('INSERT INTO seen (user_id, rep, fr, updated) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET rep = excluded.rep, fr = excluded.fr, updated = excluded.updated')
      .bind(s.id, JSON.stringify(rep2), JSON.stringify(fr), Date.now()).run();
    return [200, { rep: rep2, fr }];
  },
  // Fammi trovare per nome (sì / no)
  'POST /v1/findable': async (req, env, s) => {
    const b = await body(req);
    await env.DB.prepare(b.on ? 'DELETE FROM hide WHERE user_id = ? AND ? > 0' : 'INSERT INTO hide (user_id, created) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING').bind(s.id, Date.now()).run();
    return [200, { findable: !!b.on }];
  },
  // Cerca per nome tra chi si fa trovare: ?q= almeno 3 lettere → al massimo 10 persone, con lo stato dell'amicizia
  'GET /v1/people': async (req, env, s) => {
    const q = String(new URL(req.url).searchParams.get('q') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (q.replace(/[^\p{L}\p{N}]/gu, '').length < 3) return [400, { error: 'scrivi almeno 3 lettere' }];
    const now = Date.now();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM seeks WHERE user_id = ? AND at > ?').bind(s.id, now - 600e3).first();
    if (n.n >= MAX_SEEKS) return [429, { error: 'troppe ricerche: riprova tra qualche minuto' }];
    await env.DB.batch([env.DB.prepare('INSERT INTO seeks (user_id, at) VALUES (?, ?)').bind(s.id, now), env.DB.prepare('DELETE FROM seeks WHERE at < ?').bind(now - 600e3)]);
    // candidati larghi in SQL (ogni parola, tutto attaccato, senza la prima lettera per «iniziale+cognome»), poi filtro preciso qui
    const qa = nmNorm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), qc = qa.join('');
    const pats = [...new Set([qc, qc.slice(0, 3), qc.length > 3 ? qc.slice(1) : '', ...qa].filter(x => x.length >= 2))].slice(0, 5);
    if (!pats.length) return [200, { people: [] }];
    const esc = x => '%' + x.replace(/[\\%_]/g, c => '\\' + c) + '%';
    const { results: rows } = await env.DB.prepare(`SELECT u.id, u.name, ${NK('u')} AS nk, f.a, f.status FROM users u
        LEFT JOIN friends f ON (f.a = ? AND f.b = u.id) OR (f.b = ? AND f.a = u.id)
      WHERE u.id != ? AND u.id NOT IN (SELECT user_id FROM hide) AND (${pats.map(() => `u.name LIKE ? ESCAPE '\\' OR ${NK('u')} LIKE ? ESCAPE '\\'`).join(' OR ')}) ORDER BY u.name LIMIT 300`).bind(s.id, s.id, s.id, ...pats.flatMap(x => [esc(x), esc(x)])).all();
    const results = rows.filter(r => nameMatch(r.name, q) || (r.nk && nameMatch(r.nk, q))).slice(0, 10);
    return [200, { people: results.map(r => ({ id: r.id, name: r.nk || r.name, ...(r.nk ? { nk: 1 } : {}), state: !r.status ? null : r.status === 'ok' ? 'ok' : r.a === s.id ? 'out' : 'in' })) }];
  },
  // Elenco (dopo «Invita»): chi si fa trovare, 10 alla volta (?off=0, 10, 20…), prima chi ha usato KAIROS più di
  // recente; senza me, i miei amici e chi ha già una richiesta con me. Solo id e nome, mai quando era attivo.
  'GET /v1/people/list': async (req, env, s) => {
    const off = Math.max(0, Math.min(200, Math.floor(+new URL(req.url).searchParams.get('off') || 0)));
    const now = Date.now();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM seeks WHERE user_id = ? AND at > ?').bind(s.id, now - 600e3).first();
    if (n.n >= MAX_SEEKS) return [429, { error: 'troppe ricerche: riprova tra qualche minuto' }];
    await env.DB.batch([env.DB.prepare('INSERT INTO seeks (user_id, at) VALUES (?, ?)').bind(s.id, now), env.DB.prepare('DELETE FROM seeks WHERE at < ?').bind(now - 600e3)]);
    const { results: rows } = await env.DB.prepare(`SELECT u.id, u.name, ${NK('u')} AS nk FROM users u
      WHERE u.id != ? AND u.id NOT IN (SELECT user_id FROM hide) AND COALESCE(u.name, '') != ''
        AND NOT EXISTS (SELECT 1 FROM friends f WHERE (f.a = ? AND f.b = u.id) OR (f.b = ? AND f.a = u.id))
      ORDER BY COALESCE(u.last_seen, u.created) DESC, u.id LIMIT 11 OFFSET ?`).bind(s.id, s.id, s.id, off).all();
    return [200, { people: rows.slice(0, 10).map(r => ({ id: r.id, name: r.nk || r.name, ...(r.nk ? { nk: 1 } : {}), state: null })), more: rows.length > 10 && off + 10 <= 200 }];
  },
  // Richiesta di amicizia col codice dell'altro: { code }. Se l'altro aveva già chiesto a me, diventiamo amici subito.
  'POST /v1/friends/add': async (req, env, s, ctx) => {
    const b = await body(req), now = Date.now(), code = cleanCode(b.code);
    // dall'elenco «Cerca per nome»: { id } di chi si fa trovare
    const t = b.id != null ? await (async () => {
      const id = String(b.id);
      const u = await env.DB.prepare('SELECT u.id AS user_id, (SELECT 1 FROM hide h WHERE h.user_id = u.id) AS hid FROM users u WHERE u.id = ?').bind(id).first();
      if (!u) return null;
      return u.hid ? null : u; // chi ha spento «Fammi trovare» si aggiunge solo col codice
    })() : await (async () => {
      const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM tries WHERE user_id = ? AND at > ?').bind(s.id, now - 3600e3).first();
      if (n.n >= 10) return 'limit';
      return code ? env.DB.prepare('SELECT user_id FROM codes WHERE code = ?').bind(code).first() : null;
    })();
    if (t === 'limit') return [429, { error: 'troppi codici sbagliati: riprova tra un\'ora' }];
    if (!t && b.id != null) return [404, { error: 'persona non trovata' }];
    if (!t) {
      await env.DB.batch([env.DB.prepare('INSERT INTO tries (user_id, at) VALUES (?, ?)').bind(s.id, now), env.DB.prepare('DELETE FROM tries WHERE at < ?').bind(now - DAY)]);
      return [404, { error: 'codice non trovato' }];
    }
    const o = t.user_id;
    if (o === s.id) return [400, { error: 'è il tuo codice' }];
    const rel = await env.DB.prepare('SELECT a, b, status FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').bind(s.id, o, o, s.id).first();
    const who = await env.DB.prepare(`SELECT u.id, COALESCE(${NK('u')}, u.name) AS name FROM users u WHERE u.id = ?`).bind(o).first();
    if (rel?.status === 'ok') return [200, { state: 'ok', friend: who }];
    if (rel && rel.a === o) {
      await env.DB.prepare("UPDATE friends SET status = 'ok' WHERE a = ? AND b = ?").bind(o, s.id).run();
      await later(ctx, pushTo(env, o, { title: 'KAIROS · Amici', body: `${nameOf(s)} ha accettato: ora vi confrontate`, tag: 'fr-ok', url: './?apri=amici' }));
      return [200, { state: 'ok', friend: who }];
    }
    if (rel) return [200, { state: 'out', friend: who }];
    // contro le notifiche a raffica (aggiungi, togli, riaggiungi): al massimo 20 richieste nuove al giorno,
    // e alla stessa persona una notifica al giorno
    const sent = await env.DB.prepare('SELECT COUNT(*) AS n, SUM(b = ?) AS same FROM fr_sent WHERE a = ? AND at > ?').bind(o, s.id, now - DAY).first();
    if (sent.n >= 20) return [429, { error: 'troppe richieste oggi: riprova domani' }];
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM friends WHERE a = ? OR b = ?').bind(s.id, s.id).first();
    if (c.n >= MAX_FRIENDS) return [400, { error: `al massimo ${MAX_FRIENDS} amici` }];
    await env.DB.batch([env.DB.prepare("INSERT INTO friends (a, b, status, created) VALUES (?, ?, 'pending', ?)").bind(s.id, o, now),
      env.DB.prepare('INSERT INTO fr_sent (a, b, at) VALUES (?, ?, ?)').bind(s.id, o, now), env.DB.prepare('DELETE FROM fr_sent WHERE at < ?').bind(now - DAY)]);
    if (!sent.same) await later(ctx, pushTo(env, o, { title: 'KAIROS · Amici', body: `${nameOf(s)} vuole essere tuo amico`, tag: 'fr-in', url: './?apri=amici' }));
    return [200, { state: 'out', friend: who }];
  },
  // Accetta una richiesta arrivata: { id } di chi l'ha mandata
  'POST /v1/friends/accept': async (req, env, s, ctx) => {
    const b = await body(req), o = String(b.id || '');
    const r = await env.DB.prepare("SELECT a FROM friends WHERE a = ? AND b = ? AND status = 'pending'").bind(o, s.id).first();
    if (!r) return [404, { error: 'richiesta non trovata' }];
    await env.DB.prepare("UPDATE friends SET status = 'ok' WHERE a = ? AND b = ?").bind(o, s.id).run();
    await later(ctx, pushTo(env, o, { title: 'KAIROS · Amici', body: `${nameOf(s)} ha accettato la tua richiesta`, tag: 'fr-ok', url: './?apri=amici' }));
    return [200, { ok: true }];
  },
  // Togli un amico, rifiuta una richiesta o annulla la tua: { id }
  'POST /v1/friends/remove': async (req, env, s) => {
    const b = await body(req), o = String(b.id || '');
    await env.DB.prepare('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').bind(s.id, o, o, s.id).run();
    return [200, { ok: true }];
  },
  // I miei valori riassunti per gli amici (settimana, fitness, gara, potenza migliore; Readiness, HRV, FC e peso solo se li condivido)
  'POST /v1/stats': async (req, env, s) => {
    const b = await body(req);
    const dj = b.data && typeof b.data === 'object' ? JSON.stringify(safe(b.data)) : null;
    if (!dj || dj.length > MAX_STATS) return [400, { error: 'dati non validi' }];
    await env.DB.prepare('INSERT INTO stats (user_id, updated, data) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET updated = excluded.updated, data = excluded.data').bind(s.id, Date.now(), dj).run();
    return [200, { ok: true }];
  },
  // Notifiche: la chiave pubblica che il browser vuole per iscriversi
  'GET /v1/push/key': async (req, env) => [200, { key: (await vapid(env)).pub }],
  // Iscrive questo dispositivo: { sub: { endpoint, keys: { p256dh, auth } }, device }
  'POST /v1/push/sub': async (req, env, s) => {
    const b = await body(req), ep = String(b.sub?.endpoint || ''), k = b.sub?.keys || {};
    let ok = ep.length < 1000 && okEndpoint(ep);
    try { ok = ok && unb64u(k.p256dh).length === 65 && unb64u(k.auth).length === 16; } catch { ok = false; }
    if (!ok) return [400, { error: 'iscrizione non valida' }];
    const now = Date.now();
    await env.DB.prepare('INSERT INTO push (endpoint, user_id, p256dh, auth, device, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device')
      .bind(ep, s.id, String(k.p256dh), String(k.auth), clip(b.device, 60), now).run();
    await env.DB.prepare('INSERT INTO pushs (endpoint, hash) VALUES (?, ?) ON CONFLICT(endpoint) DO UPDATE SET hash = excluded.hash').bind(ep, s.hash).run();
    await env.DB.prepare('DELETE FROM push WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM push WHERE user_id = ? ORDER BY created DESC LIMIT ?)').bind(s.id, s.id, MAX_PUSH).run();
    await env.DB.prepare('DELETE FROM pushs WHERE endpoint NOT IN (SELECT endpoint FROM push)').run(); // collegamenti rimasti senza iscrizione
    return [200, { ok: true }];
  },
  // Toglie questo dispositivo: { endpoint }
  'POST /v1/push/unsub': async (req, env, s) => {
    const b = await body(req);
    await env.DB.prepare('DELETE FROM push WHERE endpoint = ? AND user_id = ?').bind(String(b.endpoint || ''), s.id).run();
    return [200, { ok: true }];
  },
  // Notifica di prova ai miei dispositivi
  'POST /v1/push/test': async (req, env, s) => [200, await pushTo(env, s.id, { title: 'KAIROS', body: 'Le notifiche funzionano 👍', tag: 'test', url: './?apri=amici' })],
  'POST /v1/logout': async (req, env, s) => {
    await dropSession(env, s.hash); // anche le notifiche di questo dispositivo
    return [200, { ok: true }];
  },
  // Cancella tutto di sé: utente, sessioni, accessi, amicizie e valori per gli amici
  'DELETE /v1/me': async (req, env, s) => {
    await env.DB.batch([env.DB.prepare('DELETE FROM pushs WHERE hash IN (SELECT hash FROM sessions WHERE user_id = ?)').bind(s.id),
      env.DB.prepare('DELETE FROM report_msgs WHERE report_id IN (SELECT id FROM reports WHERE user_id = ?)').bind(s.id),
      env.DB.prepare('DELETE FROM report_arch WHERE report_id IN (SELECT id FROM reports WHERE user_id = ?)').bind(s.id),
      env.DB.prepare('DELETE FROM report_priv WHERE report_id IN (SELECT id FROM reports WHERE user_id = ?)').bind(s.id)].concat(['access', 'sessions', 'usage', 'profile', 'diag', 'days', 'codes', 'tries', 'stats', 'push', 'seek', 'seeks', 'hide', 'reports', 'report_img', 'msg_img', 'firstuse', 'nick', 'seen'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(s.id)))
      .concat(env.DB.prepare('DELETE FROM friends WHERE a = ? OR b = ?').bind(s.id, s.id), env.DB.prepare('DELETE FROM fr_sent WHERE a = ? OR b = ?').bind(s.id, s.id), env.DB.prepare('DELETE FROM users WHERE id = ?').bind(s.id)));
    return [200, { ok: true }];
  },
  // Admin: tutti gli utenti con ultimo accesso, accessi negli ultimi 30 giorni, dispositivi e versione
  'GET /v1/admin/users': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    const since = Date.now() - 30 * DAY;
    const { results } = await env.DB.prepare(`SELECT u.id, u.name, ${NK('u')} AS nick, u.created, u.last_seen,
        (SELECT COUNT(*) FROM access a WHERE a.user_id = u.id AND a.at >= ?) AS n30,
        (SELECT COUNT(*) FROM sessions x WHERE x.user_id = u.id) AS devices,
        (SELECT version FROM access a WHERE a.user_id = u.id ORDER BY at DESC LIMIT 1) AS version,
        (SELECT device FROM access a WHERE a.user_id = u.id ORDER BY at DESC LIMIT 1) AS device,
        (SELECT data FROM diag d WHERE d.user_id = u.id) AS diag,
        (SELECT ready FROM days y WHERE y.user_id = u.id AND y.ready IS NOT NULL ORDER BY day DESC LIMIT 1) AS ready,
        (SELECT COUNT(*) FROM friends f WHERE (f.a = u.id OR f.b = u.id) AND f.status = 'ok') AS friends
      FROM users u ORDER BY u.last_seen DESC`).bind(since).all();
    const parse = t => { try { return safe(JSON.parse(t)); } catch { return null; } };
    return [200, { users: results.map(u => ({ ...u, diag: parse(u.diag) })) }];
  },
  // Admin: un utente nel dettaglio: impostazioni di KAIROS, uso per dispositivo, ultimi accessi
  'GET /v1/admin/user': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    return userDetail(env, new URL(req.url).searchParams.get('id'));
  },
  // I miei dispositivi (una sessione ciascuno): ultimo uso, se ricevono notifiche, quale è questo
  'GET /v1/me/devices': async (req, env, s) => {
    const { results } = await env.DB.prepare(`SELECT x.hash, x.device, x.created, x.last_seen, (SELECT COUNT(*) FROM pushs p JOIN push q ON q.endpoint = p.endpoint WHERE p.hash = x.hash) AS push,
        (SELECT version FROM access a WHERE a.session = x.hash ORDER BY at DESC LIMIT 1) AS version
      FROM sessions x WHERE x.user_id = ? ORDER BY x.last_seen DESC`).bind(s.id).all();
    // i miei ultimi 5 accessi (quando, da quale dispositivo, versione e paese)
    const acc = (await env.DB.prepare('SELECT at, device, version, country, kind, session FROM access WHERE user_id = ? ORDER BY at DESC LIMIT 5').bind(s.id).all()).results;
    return [200, { devices: results.map(r => ({ id: r.hash.slice(0, 16), device: r.device, created: r.created, last_seen: r.last_seen, push: !!r.push, version: r.version, me: r.hash === s.hash })),
      access: acc.map(a => ({ at: a.at, device: a.device, version: a.version, country: a.country, login: a.kind === 'login', me: a.session === s.hash })) }];
  },
  // Toglie un mio dispositivo: { id } (le prime cifre della sessione). Smette di ricevere notifiche; se lo riapri si ricollega da solo
  'POST /v1/me/devices/remove': async (req, env, s) => {
    const id = String((await body(req)).id || '');
    if (!/^[0-9a-f]{16}$/.test(id)) return [400, { error: 'dispositivo non valido' }];
    const r = await env.DB.prepare('SELECT hash FROM sessions WHERE user_id = ? AND substr(hash, 1, 16) = ?').bind(s.id, id).first();
    if (!r) return [404, { error: 'dispositivo non trovato' }];
    if (r.hash === s.hash) return [400, { error: 'è questo dispositivo: per uscire usa «Scollega» in Il mio cloud' }];
    await dropSession(env, r.hash);
    return [200, { ok: true }];
  },
  // Segnala un problema: { text, device, version }
  'POST /v1/report': async (req, env, s, ctx) => {
    const b = await body(req), text = String(b.text || '').trim().slice(0, 1000), now = Date.now();
    if (text.length < 3) return [400, { error: 'scrivi cosa succede' }];
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created > ?').bind(s.id, now - DAY).first();
    if (n.n >= MAX_REPORTS) return [429, { error: `al massimo ${MAX_REPORTS} segnalazioni al giorno: puoi rispondere sotto una delle tue, o riprova domani` }];
    const [img, bad] = imgOf(b.img); if (bad) return bad;
    const ins = await env.DB.prepare('INSERT INTO reports (user_id, created, text, device, version) VALUES (?, ?, ?, ?, ?)').bind(s.id, now, text, clip(b.device, 60), clip(b.version, 20)).run();
    if (img) await env.DB.prepare('INSERT INTO report_img (report_id, user_id, data) VALUES (?, ?, ?)').bind(ins.meta.last_row_id, s.id, img).run();
    if (b.priv) await env.DB.prepare('INSERT OR IGNORE INTO report_priv (report_id) VALUES (?)').bind(ins.meta.last_row_id).run();
    later(ctx, env.DB.batch(['report_img', 'msg_img'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE done_at < ?`).bind(now - IMG_KEEP))));
    for (const a of adminIds(env)) if (a !== s.id) later(ctx, pushTo(env, a, { title: 'KAIROS · Segnalazione', body: `${nameOf(s)}: ${text.slice(0, 90)}`, tag: 'report', url: './?apri=segnalazioni' }));
    return [200, { ok: true }];
  },
  // L'utente scrive nella sua segnalazione (anche prima della risposta): { id, text, img? } → torna aperta e l'amministratore riceve la notifica
  'POST /v1/me/report/msg': async (req, env, s, ctx) => {
    const b = await body(req), id = Math.trunc(+b.id), text = String(b.text || '').trim().slice(0, 1000), now = Date.now();
    const [img, bad] = imgOf(b.img); if (bad) return bad;
    if (text.length < 1 && !img) return [400, { error: 'scrivi il messaggio' }];
    const r = await env.DB.prepare('SELECT user_id, reply, replied, (SELECT COUNT(*) FROM report_msgs WHERE report_id = reports.id) AS n FROM reports WHERE id = ?').bind(id).first();
    if (!r || r.user_id !== s.id) return [404, { error: 'segnalazione non trovata' }];
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM report_msgs m JOIN reports r ON r.id = m.report_id WHERE r.user_id = ? AND m.admin = 0 AND m.at > ?').bind(s.id, now - DAY).first();
    if (n.n >= 30) return [429, { error: 'troppi messaggi oggi: riprova domani' }];
    if (img) { const k = await env.DB.prepare('SELECT COUNT(*) AS n FROM msg_img i JOIN report_msgs m ON m.id = i.msg_id WHERE i.user_id = ? AND m.at > ?').bind(s.id, now - DAY).first();
      if (k.n >= 10) return [429, { error: 'troppe immagini oggi: riprova domani' }]; }
    if (!r.n && r.reply) await env.DB.prepare('INSERT INTO report_msgs (report_id, admin, at, text) VALUES (?, 1, ?, ?)').bind(id, r.replied || now - 1, r.reply).run();
    const ins = await env.DB.prepare('INSERT INTO report_msgs (report_id, admin, at, text) VALUES (?, 0, ?, ?)').bind(id, now, text).run();
    const st = [env.DB.prepare('UPDATE reports SET done = 0 WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM report_arch WHERE report_id = ?').bind(id)]
      .concat(['report_img', 'msg_img'].map(t => env.DB.prepare(`UPDATE ${t} SET done_at = NULL WHERE report_id = ?`).bind(id)));
    if (img) st.push(env.DB.prepare('INSERT INTO msg_img (msg_id, report_id, user_id, data) VALUES (?, ?, ?, ?)').bind(ins.meta.last_row_id, id, s.id, img));
    await env.DB.batch(st);
    for (const a of adminIds(env)) if (a !== s.id) later(ctx, pushTo(env, a, { title: 'KAIROS · Segnalazione', body: `${nameOf(s)}: ${(text || '📷 immagine').slice(0, 90)}`, tag: 'report', url: './?apri=segnalazioni' }));
    return [200, { ok: true }];
  },
  // L'utente segna la sua segnalazione come risolta (o la riapre): { id, done }
  'POST /v1/me/report/done': async (req, env, s) => {
    const b = await body(req), id = Math.trunc(+b.id), done = b.done ? 1 : 0;
    const r = await env.DB.prepare('SELECT user_id FROM reports WHERE id = ?').bind(id).first();
    if (!r || r.user_id !== s.id) return [404, { error: 'segnalazione non trovata' }];
    await env.DB.batch([env.DB.prepare('UPDATE reports SET done = ? WHERE id = ?').bind(done, id),
      env.DB.prepare('UPDATE report_img SET done_at = ? WHERE report_id = ?').bind(done ? Date.now() : null, id),
      env.DB.prepare('UPDATE msg_img SET done_at = ? WHERE report_id = ?').bind(done ? Date.now() : null, id)]
      .concat(done ? [] : [env.DB.prepare('DELETE FROM report_arch WHERE report_id = ?').bind(id)]));
    return [200, { ok: true }];
  },
  // L'utente archivia (o ripesca) una sua segnalazione risolta: { id, arch }
  'POST /v1/me/report/archive': async (req, env, s) => {
    const b = await body(req), id = Math.trunc(+b.id);
    const r = await env.DB.prepare('SELECT user_id, done FROM reports WHERE id = ?').bind(id).first();
    if (!r || r.user_id !== s.id) return [404, { error: 'segnalazione non trovata' }];
    if (b.arch && !r.done) return [400, { error: 'si archiviano solo le segnalazioni risolte' }];
    await env.DB.prepare(b.arch ? 'INSERT OR IGNORE INTO report_arch (report_id) VALUES (?)' : 'DELETE FROM report_arch WHERE report_id = ?').bind(id).run();
    return [200, { ok: true }];
  },
  // L'utente rende privata («Solo per Matteo») o pubblica una sua segnalazione: { id, priv }
  'POST /v1/me/report/priv': async (req, env, s) => {
    const b = await body(req), id = Math.trunc(+b.id);
    const r = await env.DB.prepare('SELECT user_id FROM reports WHERE id = ?').bind(id).first();
    if (!r || r.user_id !== s.id) return [404, { error: 'segnalazione non trovata' }];
    await env.DB.prepare(b.priv ? 'INSERT OR IGNORE INTO report_priv (report_id) VALUES (?)' : 'DELETE FROM report_priv WHERE report_id = ?').bind(id).run();
    return [200, { ok: true }];
  },
  // Le segnalazioni degli altri utenti, in sola lettura (non quelle «Solo per Matteo»): prima le aperte
  'GET /v1/reports/all': async (req, env, s) => {
    const { results } = await env.DB.prepare(`SELECT r.id, COALESCE(${NK('u')}, u.name) AS name, ${NK('u')} IS NOT NULL AS nk, r.created, r.text, r.done, r.reply, r.replied, EXISTS(SELECT 1 FROM report_img i WHERE i.report_id = r.id) AS img FROM reports r LEFT JOIN users u ON u.id = r.user_id
      WHERE r.user_id != ? AND NOT EXISTS(SELECT 1 FROM report_priv p WHERE p.report_id = r.id) ORDER BY r.done, r.created DESC LIMIT 100`).bind(s.id).all();
    return [200, { reports: await withMsgs(env, results) }];
  },
  // Le mie segnalazioni, con la risposta dell'amministratore
  'GET /v1/me/reports': async (req, env, s) => {
    const { results } = await env.DB.prepare('SELECT id, created, text, done, reply, replied, EXISTS(SELECT 1 FROM report_img i WHERE i.report_id = reports.id) AS img, EXISTS(SELECT 1 FROM report_arch a WHERE a.report_id = reports.id) AS arch, EXISTS(SELECT 1 FROM report_priv p WHERE p.report_id = reports.id) AS priv FROM reports WHERE user_id = ? ORDER BY created DESC LIMIT 40').bind(s.id).all();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created > ?').bind(s.id, Date.now() - DAY).first();
    return [200, { reports: await withMsgs(env, results), left: Math.max(0, MAX_REPORTS - n.n), max: MAX_REPORTS }];
  },
  // Admin: tutte le segnalazioni (prima quelle aperte)
  'GET /v1/admin/reports': async (req, env, s) => {
    if (!canAdmin(env, s)) return [403, { error: 'solo amministratori' }];
    const { results } = await env.DB.prepare(`SELECT r.id, r.user_id, u.name, r.created, r.text, r.device, r.version, r.done, r.reply, r.replied, EXISTS(SELECT 1 FROM report_img i WHERE i.report_id = r.id) AS img, EXISTS(SELECT 1 FROM report_priv p WHERE p.report_id = r.id) AS priv FROM reports r LEFT JOIN users u ON u.id = r.user_id
      ORDER BY r.done, r.created DESC LIMIT 100`).all();
    return [200, { reports: await withMsgs(env, results) }];
  },
  // L'immagine di una segnalazione (?id=) o di un suo messaggio (?m=): chi l'ha inviata, l'amministratore e, se non è «Solo per Matteo», tutti
  'GET /v1/report/img': async (req, env, s) => {
    const q = new URL(req.url).searchParams, m = q.get('m'), id = Math.trunc(+(m ?? q.get('id')));
    const r = await env.DB.prepare(`SELECT user_id, data, EXISTS(SELECT 1 FROM report_priv p WHERE p.report_id = t.report_id) AS priv FROM ${m != null ? 'msg_img t WHERE msg_id = ?' : 'report_img t WHERE report_id = ?'}`).bind(id).first();
    if (!r || (r.user_id !== s.id && !canAdmin(env, s) && r.priv)) return [404, { error: 'immagine non trovata' }];
    return [200, { img: r.data }];
  },
  // Admin: { id, done?, reply? } — segna risolta / riapre, risponde (all'utente arriva una notifica)
  // Admin: accesso di Claude alle segnalazioni. GET → { on }; POST { key } lo attiva (si salva l'impronta), { off: true } lo revoca
  'GET /v1/admin/agentkey': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    return [200, { on: !!(await env.DB.prepare("SELECT 1 AS x FROM meta WHERE k = 'agent_key'").first()) }];
  },
  'POST /v1/admin/agentkey': async (req, env, s) => {
    if (!isAdmin(env, s.id)) return [403, { error: 'solo amministratori' }];
    const b = await body(req);
    if (b.off) { await env.DB.prepare("DELETE FROM meta WHERE k = 'agent_key'").run(); return [200, { on: false }]; }
    const k = String(b.key || '');
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(k)) return [400, { error: 'chiave non valida' }];
    await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('agent_key', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(await sha(k)).run();
    return [200, { on: true }];
  },
  'POST /v1/admin/report': async (req, env, s, ctx) => {
    if (!canAdmin(env, s)) return [403, { error: 'solo amministratori' }];
    const b = await body(req), id = Math.trunc(+b.id);
    const r = await env.DB.prepare('SELECT user_id FROM reports WHERE id = ?').bind(id).first();
    if (!r) return [404, { error: 'segnalazione non trovata' }];
    const reply = b.reply == null ? null : String(b.reply).trim().slice(0, 1000);
    if (b.done != null) await env.DB.batch([env.DB.prepare('UPDATE reports SET done = ? WHERE id = ?').bind(b.done ? 1 : 0, id),
      env.DB.prepare('UPDATE report_img SET done_at = ? WHERE report_id = ?').bind(b.done ? Date.now() : null, id),
      env.DB.prepare('UPDATE msg_img SET done_at = ? WHERE report_id = ?').bind(b.done ? Date.now() : null, id)]);
    // { id, reply, edit: true }: corregge il testo dell'ultima risposta dell'amministratore (se è ancora l'ultimo messaggio), senza notifica
    if (b.edit && reply) {
      const last = await env.DB.prepare('SELECT id, admin FROM report_msgs WHERE report_id = ? ORDER BY at DESC, id DESC LIMIT 1').bind(id).first();
      if (!last || !last.admin) return [409, { error: 'l\'ultimo messaggio non è una tua risposta' }];
      await env.DB.batch([env.DB.prepare('UPDATE report_msgs SET text = ? WHERE id = ?').bind(reply, last.id), env.DB.prepare('UPDATE reports SET reply = ? WHERE id = ?').bind(reply, id)]);
      return [200, { ok: true, edited: true }];
    }
    if (reply != null) {
      // il campo reply resta l'ultima risposta (per le versioni dell'app senza conversazione); il messaggio va nella conversazione.
      // Prima del primo messaggio nuovo, una risposta vecchia salvata solo in reply entra nella conversazione, così non si perde.
      const old = await env.DB.prepare('SELECT reply, replied, (SELECT COUNT(*) FROM report_msgs WHERE report_id = reports.id) AS n FROM reports WHERE id = ?').bind(id).first();
      const st = [env.DB.prepare('UPDATE reports SET reply = ?, replied = ? WHERE id = ?').bind(reply || null, reply ? Date.now() : null, id)];
      if (reply && old && !old.n && old.reply) st.push(env.DB.prepare('INSERT INTO report_msgs (report_id, admin, at, text) VALUES (?, 1, ?, ?)').bind(id, old.replied || Date.now() - 1, old.reply));
      if (reply) st.push(env.DB.prepare('INSERT INTO report_msgs (report_id, admin, at, text) VALUES (?, 1, ?, ?)').bind(id, Date.now(), reply));
      await env.DB.batch(st);
      if (reply) later(ctx, pushTo(env, r.user_id, { title: 'KAIROS · Risposta', body: reply.slice(0, 120), tag: 'reply', url: './?apri=segnala' }));
    }
    return [200, { ok: true }];
  },
};
async function userDetail(env, id) {
  {
    const user = await env.DB.prepare('SELECT id, name, created, last_seen, (SELECT at FROM firstuse WHERE user_id = users.id) AS first FROM users WHERE id = ?').bind(id).first();
    if (!user) return [404, { error: 'utente non trovato' }];
    const p = await env.DB.prepare('SELECT updated, prefs FROM profile WHERE user_id = ?').bind(id).first();
    const u = (await env.DB.prepare('SELECT device, since, updated, data FROM usage WHERE user_id = ? ORDER BY updated DESC').bind(id).all()).results;
    const a = (await env.DB.prepare('SELECT at, device, version, country, kind FROM access WHERE user_id = ? ORDER BY at DESC LIMIT 20').bind(id).all()).results;
    const dg = await env.DB.prepare('SELECT updated, data FROM diag WHERE user_id = ?').bind(id).first();
    const days = (await env.DB.prepare('SELECT day, ctl, atl, ready, hrv, rhr, sleep FROM days WHERE user_id = ? ORDER BY day DESC LIMIT 42').bind(id).all()).results.reverse();
    const parse = t => { try { return safe(JSON.parse(t)); } catch { return null; } };
    return [200, { user, prefs: p ? { updated: p.updated, data: parse(p.prefs) } : null, usage: u.map(x => ({ device: x.device, since: x.since, updated: x.updated, data: parse(x.data) })), access: a,
      diag: dg ? { updated: dg.updated, data: parse(dg.data) } : null, days }];
  }
}
// Toglie una sessione con le sue notifiche
async function dropSession(env, hash) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM push WHERE endpoint IN (SELECT endpoint FROM pushs WHERE hash = ?)').bind(hash),
    env.DB.prepare('DELETE FROM pushs WHERE hash = ?').bind(hash),
    env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(hash),
  ]);
}
const routes2 = {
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
Object.assign(routes, routes2);
const PUBLIC = new Set(['POST /v1/login']);

export default {
  async fetch(req, env, ctx) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const key = `${req.method} ${new URL(req.url).pathname.replace(/\/+$/, '')}`;
    const fn = routes[key];
    if (!fn) return json({ error: 'non trovato' }, 404, h);
    if (!env.DB) return json({ error: 'database D1 non collegato (nome DB)' }, 500, h);
    try {
      if (!ready) { await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))); ready = true; }
      let s = null;
      if (!PUBLIC.has(key)) { s = await session(req, env); if (!s && AGENT_ROUTES.has(key)) s = await agentSession(req, env); if (!s) return json({ error: 'sessione non valida' }, 401, h); }
      const [status, data] = await fn(req, env, s, ctx);
      return json(data, status, h);
    } catch (e) {
      return json({ error: 'errore del server' }, 500, h);
    }
  },
};
