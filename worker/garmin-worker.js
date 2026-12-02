// Ponte tra Kairos e la Garmin Connect Personal API, da pubblicare come Cloudflare Worker (gratis).
// La chiave Garmin resta qui, come segreto del Worker: non finisce mai nell'app né su GitHub.
//
// Segreti da impostare nel Worker (Settings → Variables and Secrets → tipo "Secret"):
//   GARMIN_API_KEY  la chiave creata su Garmin Connect (Personal API Key)
//   KAIROS_KEY      una parola d'ordine a tua scelta: la scrivi anche in Kairos → Impostazioni → Garmin
//
// Indirizzi offerti a Kairos:
//   GET /health?from=AAAA-MM-GG&to=AAAA-MM-GG      sonno, punteggio sonno, HRV notturna, FC a riposo per giorno
//   GET /activities?from=AAAA-MM-GG&to=AAAA-MM-GG  uscite in bici (riepiloghi)
//
// Documentazione Garmin: https://developer.garmin.com/gc-developer-program/personal/personal-api

const GARMIN = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const MAX_DAYS = 93; // Garmin dà al massimo 31 giorni per chiamata: 3 blocchi per tipo restano sotto il limite di chiamate del Worker gratuito

let cached = { token: null, exp: 0 }; // il token vale 24 ore: lo si riusa finché questa istanza resta viva

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'X-Kairos-Key',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Il token è un JWT: la scadenza è nel campo "exp" del contenuto
function jwtExp(t) {
  try {
    const p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(p + '='.repeat((4 - (p.length % 4)) % 4))).exp * 1000;
  } catch { return Date.now() + 3600e3; }
}

let pending = null; // una sola richiesta di token anche se partono più chiamate insieme
function token(env, force = false) {
  if (!force && cached.token && cached.exp - Date.now() > 3600e3) return Promise.resolve(cached.token);
  return (pending ??= newToken(env).finally(() => { pending = null; }));
}
async function newToken(env) {
  const r = await fetch(GARMIN + TOKEN_PATH, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${env.GARMIN_API_KEY}` } });
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'Chiave Garmin non valida o scaduta' : `Garmin token: errore ${r.status}`);
  const t = (await r.text()).trim();
  cached = { token: t, exp: jwtExp(t) };
  return t;
}

async function garmin(env, path) {
  let r = await fetch(GARMIN + path, { headers: { Authorization: `Bearer ${await token(env)}`, Accept: 'application/json' } });
  if (r.status === 401) r = await fetch(GARMIN + path, { headers: { Authorization: `Bearer ${await token(env, true)}`, Accept: 'application/json' } });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error(`Garmin ${path.split('?')[0]}: errore ${r.status}`);
  return r.json();
}

const iso = d => d.toISOString().slice(0, 10);
const day = s => new Date(s + 'T00:00:00Z');
// Spezza [from, to] in blocchi di al massimo 31 giorni
function chunks(from, to) {
  const out = [];
  for (let a = day(from); a <= day(to); a = new Date(a.getTime() + 31 * 864e5)) {
    const b = new Date(Math.min(a.getTime() + 30 * 864e5, day(to).getTime()));
    out.push([iso(a), iso(b)]);
  }
  return out;
}
function range(url) {
  const to = url.searchParams.get('to') || iso(new Date());
  let from = url.searchParams.get('from') || iso(new Date(Date.now() - 30 * 864e5));
  if (day(to) - day(from) > (MAX_DAYS - 1) * 864e5) from = iso(new Date(day(to).getTime() - (MAX_DAYS - 1) * 864e5));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('Date non valide (AAAA-MM-GG)');
  return { from, to };
}

async function health(env, url) {
  const { from, to } = range(url);
  const byDay = {};
  const at = d => (byDay[d] ??= { date: d, sleepSecs: null, sleepScore: null, hrv: null, restingHR: null });
  await Promise.all(chunks(from, to).map(async ([a, b]) => {
    const [sleep, hrv, sums] = await Promise.all([
      garmin(env, `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`).catch(() => null),
      garmin(env, `/hrv-service/hrv/daily/${a}/${b}`).catch(() => null),
      garmin(env, `/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`).catch(() => null),
    ]);
    for (const s of sleep || []) if (s?.calendarDate) {
      const r = at(s.calendarDate);
      r.sleepSecs = s.sleepTimeSeconds || null;
      r.sleepScore = s.sleepScores?.overall?.value ?? null;
    }
    for (const h of hrv?.hrvSummaries || []) if (h?.calendarDate && h.lastNightAvg) at(h.calendarDate).hrv = h.lastNightAvg;
    for (const d of sums?.data || []) if (d?.calendarDate && d.heartRate?.restingValue) at(d.calendarDate).restingHR = d.heartRate.restingValue;
  }));
  return Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
}

async function activities(env, url) {
  const { from, to } = range(url);
  const out = [];
  for (let start = 0; start < 500; start += 100) {
    const page = await garmin(env, `/activitylist-service/activities/search/activities?startDate=${from}&endDate=${to}&activityType=cycling&start=${start}&limit=100&sortOrder=asc`) || [];
    for (const a of page) out.push({
      id: a.activityId, name: a.activityName, startTimeLocal: a.startTimeLocal, type: a.activityType?.typeKey || null,
      movingDuration: a.movingDuration ?? null, duration: a.duration ?? null, distance: a.distance ?? null, elevationGain: a.elevationGain ?? null,
      avgPower: a.avgPower ?? null, normPower: a.normPower ?? null, averageHR: a.averageHR ?? null,
      trainingStressScore: a.trainingStressScore ?? null, intensityFactor: a.intensityFactor ?? null,
      powerTimeInZone: [1, 2, 3, 4, 5, 6, 7].map(i => a[`powerTimeInZone_${i}`] || 0),
    });
    if (page.length < 100) break;
  }
  return out;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!env.GARMIN_API_KEY || !env.KAIROS_KEY) return json({ error: 'Imposta i segreti GARMIN_API_KEY e KAIROS_KEY nel Worker' }, 500);
    if (req.headers.get('X-Kairos-Key') !== env.KAIROS_KEY) return json({ error: 'Parola d’ordine Kairos errata' }, 401);
    const url = new URL(req.url);
    try {
      if (url.pathname === '/health') return json(await health(env, url));
      if (url.pathname === '/activities') return json(await activities(env, url));
      if (url.pathname === '/' || url.pathname === '/ping') { await token(env); return json({ ok: true }); }
      return json({ error: 'Indirizzo sconosciuto' }, 404);
    } catch (e) {
      return json({ error: e.message }, 502);
    }
  },
};
