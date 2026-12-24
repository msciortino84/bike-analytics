// KAIROS Cloud (fase 1): ogni dispositivo collegato a intervals entra da solo nel cloud di KAIROS (un Worker di
// Cloudflare, vedi cloud/). Il cloud registra gli accessi (giorno e ora, dispositivo, versione), le impostazioni di
// KAIROS (obiettivo, scarichi, schede…) e quanto usi le sezioni (pagine aperte, allenamenti confermati e caricati):
// l'amministratore li vede in Impostazioni. Le fasi dopo: valori riassunti giornalieri, amicizie e confronto.
// Chi è l'utente lo conferma intervals.icu: l'app manda una volta il suo accesso a intervals, il cloud chiede di chi è
// e risponde con un codice di sessione suo. Niente password nuove; sul dispositivo resta solo quel codice.

// Indirizzo del Worker: vuoto = cloud non ancora attivo (nessuna chiamata, la scheda in Impostazioni non compare)
export const CLOUD_URL = 'https://kairos-cloud.sciortinomatteo.workers.dev';
const KEY = 'cloud'; // { token, user: { id, name, admin }, at, off } — solo su questo dispositivo
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ok */ } };

export const cloudReady = () => !!CLOUD_URL;
export const cloudOn = () => !!CLOUD_URL && !read().off;
export const cloudUser = () => read().user || null;

// Il dispositivo, in breve: «iPhone · Safari», «Android · Chrome», «Mac · Chrome», «Windows · Edge», «App» se installata
export function cloudDevice(ua = navigator.userAgent, plat = navigator.platform || '', touch = navigator.maxTouchPoints || 0) {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (plat === 'MacIntel' && touch > 1) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Altro';
  const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  let app = false; try { app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { /* ok */ }
  return [os, app ? 'App' : br].filter(Boolean).join(' · ');
}

async function api(path, { method = 'GET', token, icu, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (icu) headers['X-Icu-Auth'] = icu;
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(CLOUD_URL.replace(/\/$/, '') + path, { method, headers, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || `cloud: errore ${r.status}`); e.status = r.status; throw e; }
  return j;
}

// Uso dell'app su questo dispositivo: contatori dall'inizio (pagine aperte, dettagli uscita, allenamenti confermati…)
const USE = 'cloudUse', FIRST = 'cloudFirst';
export function cloudCount(k, n = 1) {
  if (!cloudOn()) return;
  try { const u = JSON.parse(localStorage.getItem(USE)) || { since: Date.now() }; u[k] = (u[k] || 0) + n; localStorage.setItem(USE, JSON.stringify(u)); } catch { /* ok */ }
}
// più contatori insieme (tempo a schermo delle schede): una sola scrittura
export function cloudCountMany(o) {
  if (!cloudOn() || !Object.keys(o).length) return;
  try { const u = JSON.parse(localStorage.getItem(USE)) || { since: Date.now() }; for (const [k, n] of Object.entries(o)) u[k] = (u[k] || 0) + n; localStorage.setItem(USE, JSON.stringify(u)); } catch { /* ok */ }
}
const usage = () => { try { return JSON.parse(localStorage.getItem(USE)) || null; } catch { return null; } };
// impronta delle impostazioni: si mandano solo se cambiate (o una volta al giorno)
const sig = o => { const t = JSON.stringify(o ?? null); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); };

// All'apertura (e quando torni sull'app dopo un po'): registra l'accesso, le impostazioni se cambiate e l'uso;
// la prima volta entra con l'accesso a intervals. prefs: funzione che dà le impostazioni di KAIROS
export async function cloudHello({ icuAuth, athleteId, version, prefs = null, first = null, force = false, again = false }) {
  if (!cloudOn() || !icuAuth) return null;
  let st = read();
  if (!force && st.token && st.at && Date.now() - st.at < 30 * 60e3 && st.user && 'since' in st.user && localStorage.getItem(FIRST)) return st.user; // già registrato da poco (e con «utente dal»)
  const device = cloudDevice();
  if (st.token) {
    let p = null, ps = null;
    try { p = prefs?.() ?? null; ps = sig(p); } catch { /* le impostazioni non bloccano l'accesso */ }
    const send = p && (ps !== st.ps || Date.now() - (st.pat || 0) > 864e5);
    try {
      // da quando usi KAIROS: la data più lontana trovata su questo dispositivo, mandata una volta sola
      let fs = null; if (!localStorage.getItem(FIRST)) try { fs = first?.() || null; } catch { /* ok */ }
      const r = await api('/v1/hello', { method: 'POST', token: st.token, icu: icuAuth, body: { device, version, ...(send ? { prefs: p } : {}), ...(fs ? { first: fs } : {}), usage: usage() } });
      try { localStorage.setItem(FIRST, '1'); } catch { /* ok */ }
      save({ ...st, user: r.user, at: Date.now(), ...(send ? { ps, pat: Date.now() } : {}) }); return r.user;
    }
    catch (e) { if (e.status !== 401 || again) throw e; st = {}; } // sessione scaduta o tolta: si rientra
  }
  const r = await api('/v1/login', { method: 'POST', icu: icuAuth, body: { athleteId, device, version } });
  save({ token: r.token, user: r.user, at: 0 });
  return cloudHello({ icuAuth, athleteId, version, prefs, first, again: true }); // subito anche impostazioni e uso
}
// Esci da intervals su questo dispositivo: anche il cloud dimentica questo dispositivo
export async function cloudForget() {
  const st = read();
  if (st.token) api('/v1/logout', { method: 'POST', token: st.token }).catch(() => {});
  save(st.off ? { off: true } : {});
  try { localStorage.removeItem('friendsCache'); localStorage.removeItem('frPush'); localStorage.removeItem(FIRST); } catch { /* ok */ }
}
// Interruttore: spento, il dispositivo esce dal cloud e non registra più nulla
export async function cloudSetOff(off) {
  if (off) { await cloudForget(); save({ off: true }); } else save({});
}
// Cancella tutto di sé dal cloud (utente, accessi, sessioni di tutti i dispositivi)
export async function cloudDeleteMe() {
  const st = read();
  if (st.token) await api('/v1/me', { method: 'DELETE', token: st.token });
  save({ off: true });
  try { localStorage.removeItem('friendsCache'); localStorage.removeItem('frPush'); localStorage.removeItem(FIRST); } catch { /* ok */ }
}
export const cloudAdminUsers = () => api('/v1/admin/users', { token: read().token }).then(r => r.users || []);
export const cloudAdminUser = id => api(`/v1/admin/user?id=${encodeURIComponent(id)}`, { token: read().token });
// KAIROS Cloud per ogni utente: i miei dispositivi, segnala un problema
export const cloudDevices = () => api('/v1/me/devices', { token: read().token }).then(r => ({ devices: r.devices || [], access: r.access || [] }));
export const cloudDeviceRemove = id => api('/v1/me/devices/remove', { method: 'POST', token: read().token, body: { id } });
export const cloudReport = (text, version, img, priv = false) => api('/v1/report', { method: 'POST', token: read().token, body: { text, version, device: cloudDevice(), ...(img ? { img } : {}), ...(priv ? { priv: true } : {}) } });
// le segnalazioni degli altri (sola lettura) e la scelta «Solo per Matteo» su una delle mie
export const cloudAllReports = () => api('/v1/reports/all', { token: read().token }).then(r => r.reports || []);
export const cloudReportPriv = (id, priv) => api('/v1/me/report/priv', { method: 'POST', token: read().token, body: { id, priv } });
// id della segnalazione, oppure «m» + id del messaggio per l'immagine allegata a un messaggio
export const cloudReportImg = id => api('/v1/report/img?' + (String(id)[0] === 'm' ? 'm=' + encodeURIComponent(String(id).slice(1)) : 'id=' + encodeURIComponent(id)), { token: read().token }).then(r => r.img);
export const cloudReportMsg = (id, text, img = '') => api('/v1/me/report/msg', { method: 'POST', token: read().token, body: img ? { id, text, img } : { id, text } });
export const cloudReportDone = (id, done) => api('/v1/me/report/done', { method: 'POST', token: read().token, body: { id, done } });
// l'elenco porta anche quante segnalazioni si possono mandare ancora oggi (left) e il massimo (max)
export const cloudMyReports = () => api('/v1/me/reports', { token: read().token }).then(r => Object.assign(r.reports || [], { left: r.left, max: r.max }));
export const cloudReportArch = (id, arch) => api('/v1/me/report/archive', { method: 'POST', token: read().token, body: { id, arch } });
export const cloudAdminReports = () => api('/v1/admin/reports', { token: read().token }).then(r => r.reports || []);
export const cloudAgentKey = () => api('/v1/admin/agentkey', { token: read().token }).then(r => !!r.on);
export const cloudAgentKeySet = o => api('/v1/admin/agentkey', { method: 'POST', token: read().token, body: o }).then(r => !!r.on);
export const cloudAdminReport = (id, o) => api('/v1/admin/report', { method: 'POST', token: read().token, body: { id, ...o } });
export const cloudAdminAccess = user => api(`/v1/admin/access?limit=30${user ? `&user=${encodeURIComponent(user)}` : ''}`, { token: read().token }).then(r => r.access || []);

// Come stai (Readiness, HRV, FC a riposo, sonno) visibile all'amministratore: solo se dici sì ('1'); null = non ancora chiesto
export const cloudHealth = () => { try { return localStorage.getItem('cloudHealth'); } catch { return null; } };
export const setCloudHealth = yes => { try { localStorage.setItem('cloudHealth', yes ? '1' : '0'); } catch { /* ok */ } save({ ...read(), ds: null }); };
// Valori del giorno e stato della sincronizzazione: si mandano dopo ogni aggiornamento, solo se cambiati
export async function cloudDaily({ days, diag }) {
  const st = read();
  if (!cloudOn() || !st.token) return;
  const health = cloudHealth() === '1';
  const ds = sig({ days, diag, health });
  if (ds === st.ds) return;
  await api('/v1/days', { method: 'POST', token: st.token, body: { days, diag, health } });
  save({ ...read(), ds });
}

// ---------- Amici ----------
// Il mio codice amico, gli amici con i loro valori riassunti e le richieste: l'ultima risposta resta sul dispositivo,
// così la pagina e la scheda in Dashboard si disegnano subito (poi si aggiornano)
const FR = 'friendsCache';
export const friendsCached = () => { try { return JSON.parse(localStorage.getItem(FR)) || null; } catch { return null; } };
export async function cloudFriends() {
  const st = read();
  if (!cloudOn() || !st.token) return null;
  const r = await api('/v1/friends', { token: st.token });
  const c = { at: Date.now(), code: r.code, friends: r.friends || [], findable: !!r.findable, nick: r.nick || '' };
  try { localStorage.setItem(FR, JSON.stringify(c)); } catch { /* ok */ }
  return c;
}
export const cloudFriendAdd = code => api('/v1/friends/add', { method: 'POST', token: read().token, body: { code } });
export const cloudFriendAccept = id => api('/v1/friends/accept', { method: 'POST', token: read().token, body: { id } });
export const cloudFriendAddId = id => api('/v1/friends/add', { method: 'POST', token: read().token, body: { id } });
// Cerca per nome tra chi usa KAIROS e si fa trovare; «Fammi trovare» (sì / no)
export const cloudPeopleList = (off = 0) => api(`/v1/people/list?off=${off}`, { token: read().token }).then(r => ({ people: r.people || [], more: !!r.more }));
export const cloudPeople = q => api(`/v1/people?q=${encodeURIComponent(q)}`, { token: read().token }).then(r => r.people || []);
// il nome per amici e utenti KAIROS (vuoto: quello di intervals.icu)
// avvisi già visti, condivisi tra i dispositivi dell'account
export const cloudSeen = () => api('/v1/me/seen', { token: read().token });
export const cloudSeenAdd = (o) => api('/v1/me/seen', { method: 'POST', token: read().token, body: o });
export async function cloudNick(nick) {
  const r = await api('/v1/me/nick', { method: 'POST', token: read().token, body: { nick } });
  const c = friendsCached(); if (c) try { localStorage.setItem(FR, JSON.stringify({ ...c, nick: r.nick })); } catch { /* ok */ }
  return r.nick;
}
export async function cloudFindable(on) {
  await api('/v1/findable', { method: 'POST', token: read().token, body: { on: !!on } });
  const c = friendsCached(); if (c) try { localStorage.setItem(FR, JSON.stringify({ ...c, findable: !!on })); } catch { /* ok */ }
}
export const cloudFriendRemove = id => api('/v1/friends/remove', { method: 'POST', token: read().token, body: { id } });
// Cosa vedono gli amici (pagina Condivisione): settimana, fitness e forma, potenza, gara (predefinito sì);
// come stai (Readiness, HRV, FC a riposo) e peso per i W/kg (predefinito no)
const SHARE_DEF = { week: true, tot: true, fit: true, pw: true, goal: true, health: true, kg: true, rides: true, rname: true };
export const frShare = () => { try { return { ...SHARE_DEF, ...JSON.parse(localStorage.getItem('frShare')) }; } catch { return { ...SHARE_DEF }; } };
export const setFrShare = o => { try { localStorage.setItem('frShare', JSON.stringify({ ...frShare(), ...o })); } catch { /* ok */ } save({ ...read(), ss: null }); };
// I miei valori riassunti per gli amici: si mandano solo se cambiati (o una volta al giorno)
export async function cloudStats(data) {
  const st = read();
  if (!cloudOn() || !st.token || !data) return;
  const ss = sig(data);
  if (ss === st.ss && Date.now() - (st.sat || 0) < 864e5) return;
  await api('/v1/stats', { method: 'POST', token: st.token, body: { data } });
  save({ ...read(), ss, sat: Date.now() });
}

// ---------- Notifiche push di questo dispositivo (richieste di amicizia) ----------
// 'frPush' = l'indirizzo che il browser ha dato a questo dispositivo (solo qui, non va sugli altri dispositivi)
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushOn = () => { try { return !!localStorage.getItem('frPush') && Notification.permission === 'granted'; } catch { return false; } };
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('app non installata del tutto: riapri KAIROS')), 8000))]);
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf || []))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = t => { const s = t.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)); };
async function pushSend(sub) {
  await api('/v1/push/sub', { method: 'POST', token: read().token, body: { sub: sub.toJSON(), device: cloudDevice() } });
  try { localStorage.setItem('frPush', sub.endpoint); localStorage.setItem('frPushS', read().token.slice(-8)); } catch { /* ok */ }
}
async function pushSub(reg) {
  const { key } = await api('/v1/push/key', { token: read().token });
  let sub = await reg.pushManager.getSubscription();
  if (sub && b64(sub.options?.applicationServerKey) !== key) { await sub.unsubscribe().catch(() => {}); sub = null; } // chiave del cloud cambiata
  return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
}
// Accende: il permesso va chiesto subito, dentro il tocco (iPhone lo vuole così)
export async function cloudPushOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'notifiche bloccate: riattivale nelle impostazioni del telefono o del browser' : 'permesso non dato');
  await pushSend(await pushSub(await swReady()));
}
export async function cloudPushOff() {
  try { localStorage.removeItem('frPush'); } catch { /* ok */ }
  const sub = await (await swReady()).pushManager.getSubscription();
  if (!sub) return;
  await api('/v1/push/unsub', { method: 'POST', token: read().token, body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
export const cloudPushTest = () => api('/v1/push/test', { method: 'POST', token: read().token });
// All'apertura: se il browser ha cambiato indirizzo (succede) lo si manda di nuovo; permesso tolto → spento
export async function cloudPushCheck() {
  let saved = null; try { saved = localStorage.getItem('frPush'); } catch { /* ok */ }
  if (!saved || !pushSupported() || !read().token) return;
  if (Notification.permission !== 'granted') { try { localStorage.removeItem('frPush'); } catch { /* ok */ } return; }
  const reg = await swReady(), had = await reg.pushManager.getSubscription(), sub = await pushSub(reg);
  // si rimanda anche quando il dispositivo è rientrato nel cloud (sessione nuova): così si sa a quale dispositivo arrivano
  let ses = null; try { ses = localStorage.getItem('frPushS'); } catch { /* ok */ }
  if (!had || sub.endpoint !== saved || ses !== read().token.slice(-8)) await pushSend(sub);
}

// Dati che arrivano da altri (amici, utenti per l'amministratore): solo numeri finiti, testi senza < > " (non possono
// diventare codice nella pagina), sì/no e strutture fino a 8 livelli. Lo fa anche il cloud: qui è una seconda difesa.
export function safeData(v, depth = 0) {
  if (v == null || typeof v === 'boolean') return v ?? null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.replace(/[<>"]/g, '');
  if (depth > 8 || typeof v !== 'object') return null;
  if (Array.isArray(v)) return v.map(x => safeData(x, depth + 1));
  const o = {};
  for (const [k, x] of Object.entries(v)) if (!/^(__proto__|constructor|prototype)$/.test(k)) o[safeData(k)] = safeData(x, depth + 1);
  return o;
}
