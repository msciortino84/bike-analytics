// Client API intervals.icu (https://intervals.icu/api/v1/docs)
// Autenticazione: accesso OAuth ("Accedi con intervals.icu", token Bearer) oppure
// Basic con utente "API_KEY" e password = la chiave personale.
const BASE = 'https://intervals.icu/api/v1';
const ICU = 'https://intervals.icu';

function iso(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; } // data locale, non UTC

function call(settings, path, opts) {
  return callRaw(settings, `/athlete/${settings.athleteId || '0'}${path}`, opts);
}

async function fetchRaw(settings, path, { method = 'GET', body, keepalive } = {}) {
  const base = settings.proxyUrl ? settings.proxyUrl.replace(/\/$/, '') : BASE;
  const headers = { Authorization: settings.token ? 'Bearer ' + settings.token : 'Basic ' + btoa('API_KEY:' + settings.apiKey) };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body), keepalive: !!keepalive });
  if (res.status === 401 || res.status === 403) {
    const e = new Error(settings.token ? 'Accesso a intervals revocato o scaduto: accedi di nuovo in Impostazioni' : 'Chiave API o ID atleta non validi');
    e.status = res.status; throw e;
  }
  if (res.status === 404) { const e = new Error('intervals.icu: non trovato'); e.status = 404; throw e; }
  if (!res.ok) throw new Error(`intervals.icu: errore ${res.status}`);
  return res;
}
async function callRaw(settings, path, opts) {
  const res = await fetchRaw(settings, path, opts);
  const text = await res.text(); // DELETE può rispondere senza corpo
  return text ? JSON.parse(text) : null;
}

export async function fetchAthlete(settings) {
  const a = await call(settings, '');
  const ride = (a.sportSettings || []).find(s => (s.types || []).includes('Ride')) || {};
  return { id: a.id ? String(a.id) : '', name: a.name, ftp: ride.ftp, lthr: ride.lthr, maxHr: ride.max_hr, weight: a.icu_weight ?? a.weight,
    hrZoneNames: ride.hr_zone_names || null, hrZones: ride.hr_zones || null };
}

export const SPORT = { gym: { icon: '🏋️', name: 'Palestra' }, run: { icon: '🏃', name: 'Corsa' }, walk: { icon: '🚶', name: 'Camminata' } };
export const sportOf = t => (/WeightTraining|Workout|Crossfit|Yoga|Pilates|HighIntensityIntervalTraining|Elliptical|RockClimbing|StairStepper/i.test(t || '') ? 'gym'
  : /Run/i.test(t || '') ? 'run' : /Walk|Hike/i.test(t || '') ? 'walk' : null);

export async function fetchActivities(settings, days = 365) {
  return fetchActivitiesRange(settings, Date.now() - days * 864e5, Date.now() + 864e5);
}
// Uscite tra due date (per lo storico completo si scarica un anno alla volta)
export async function fetchActivitiesRange(settings, from, to) {
  const list = await call(settings, `/activities?oldest=${iso(from)}&newest=${iso(to)}`);
  // Carico giornaliero di TUTTI gli sport (corsa, palestra…), per Fitness/Fatica come intervals
  const dayLoads = {};
  for (const a of list) if (a.icu_training_load) {
    const k = (a.start_date_local || '').slice(0, 10);
    dayLoads[k] = (dayLoads[k] || 0) + a.icu_training_load;
  }
  const rides = list
    .filter(a => /Ride/i.test(a.type || ''))
    .map(a => ({
      id: 'icu-' + a.id,
      source: 'intervals',
      name: a.name || 'Uscita',
      date: new Date(a.start_date_local).getTime(),
      movingTime: a.moving_time || 0,
      distance: a.distance || 0,
      ascent: a.total_elevation_gain || 0,
      avgPower: a.icu_average_watts ?? a.average_watts ?? null,
      np: a.icu_weighted_avg_watts ?? null,
      avgHr: a.average_heartrate ?? null,
      tss: a.icu_training_load ?? null,
      ifactor: a.icu_intensity != null ? +(a.icu_intensity / 100).toFixed(2) : null,
      ftp: a.icu_ftp ?? null,                // la FTP di quel giorno (zone dei blocchi ricostruiti)
      curve: {},
      // Secondi in Z1..Z7 di potenza (la voce "SS" sweet spot di intervals è esclusa: si sovrappone a Z3-Z4)
      zones: ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7'].map(z => (a.icu_zone_times || []).find(t => t.id === z)?.secs || 0),
      hrZones: a.icu_hr_zone_times || [],
      indoor: a.trainer === true || /Virtual/i.test(a.type || ''),
      decoupling: a.decoupling ?? null,      // % di deriva del battito a parità di potenza
      ef: a.icu_efficiency_factor ?? null,   // efficienza: NP / FC media
    }));
  rides.dayLoads = dayLoads;
  // Altri sport (palestra, corsa, camminata): carico e durata, per Piano, Calendario e Storico
  rides.others = list.filter(a => !/Ride/i.test(a.type || '') && sportOf(a.type)).map(a => ({
    id: 'icu-' + a.id, source: 'intervals', sport: sportOf(a.type), type: a.type || '', name: a.name || SPORT[sportOf(a.type)].name,
    date: new Date(a.start_date_local).getTime(), movingTime: a.moving_time || a.elapsed_time || 0, distance: a.distance || 0,
    tss: a.icu_training_load ?? null, avgHr: a.average_heartrate ?? null,
  }));
  return rides;
}

export async function fetchEvents(settings, daysBack = 70, daysAhead = 380) { // un anno avanti: le gare in calendario entrano nella previsione dell'anno
  const list = await call(settings, `/events?oldest=${iso(Date.now() - daysBack * 864e5)}&newest=${iso(Date.now() + daysAhead * 864e5)}`);
  return list.map(mapEvent);
}
const mapEvent = e => ({
    id: e.id,
    date: new Date(e.start_date_local).getTime(),
    name: e.name || e.category,
    category: e.category,
    type: e.type || null,
    load: e.icu_training_load ?? null,
    duration: e.moving_time ?? null,
    description: e.description || '',
    // Struttura del workout già interpretata da intervals (passi, ripetute, % FTP)
    steps: e.workout_doc?.steps || null,
});

// Fitness/fatica giornaliere calcolate da intervals (tutti gli sport).
export async function fetchWellness(settings, days = 180) {
  const list = await call(settings, `/wellness?oldest=${iso(Date.now() - days * 864e5)}&newest=${iso(Date.now())}`);
  return list
    .map(w => ({
      date: new Date(w.id + 'T00:00:00').getTime(), ctl: w.ctl ?? null, atl: w.atl ?? null, ctlLoad: w.ctlLoad ?? null, atlLoad: w.atlLoad ?? null,
      hrv: w.hrv ?? null, restingHR: w.restingHR ?? null, weight: w.weight ?? null,
      sleepSecs: w.sleepSecs ?? null, sleepScore: w.sleepScore ?? null, sleepQuality: w.sleepQuality ?? null, mood: w.mood ?? null,
    }));
}

// Stream secondo per secondo di una singola attività.
export async function fetchStreams(settings, activityId) {
  const id = String(activityId).replace(/^icu-/, '');
  const list = await callRaw(settings, `/activity/${id}/streams?types=time,watts,heartrate,altitude,distance,cadence,latlng`);
  const get = t => list.find(s => s.type === t)?.data || [];
  const ll = list.find(s => s.type === 'latlng');
  return { time: get('time'), power: get('watts'), hr: get('heartrate'), alt: get('altitude'), dist: get('distance'), cad: get('cadence'),
    lat: ll?.data || [], lng: ll?.data2 || [], v: 2 };
}

// Solo tempo e watt di un'uscita (pochi dati): per ricostruire i blocchi alla sincronizzazione
export async function fetchWatts(settings, activityId) {
  const id = String(activityId).replace(/^icu-/, '');
  const list = await callRaw(settings, `/activity/${id}/streams?types=time,watts`);
  const get = t => list.find(s => s.type === t)?.data || [];
  return { time: get('time'), power: get('watts') };
}

// Crea un allenamento pianificato nel calendario di intervals.
// Scrive HRV / FC a riposo / sonno di un giorno nel benessere di intervals (aggiorna solo i campi inviati)
export async function putWellness(settings, date, rec) {
  return call(settings, `/wellness/${date}`, { method: 'PUT', body: rec });
}

export async function createWorkout(settings, { date, name, description, type = 'Ride', secs, load }) {
  const d = new Date(date);
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T00:00:00`;
  return call(settings, '/events', { method: 'POST', body: { category: 'WORKOUT', type, start_date_local: local, name, description, ...(secs ? { moving_time: secs } : {}), ...(load ? { icu_training_load: load } : {}) } });
}

// Sposta un evento del calendario a un altro giorno (stesso evento: arriva aggiornato anche a Garmin)
export async function moveEventDate(settings, id, startLocal) {
  const e = await call(settings, `/events/${encodeURIComponent(id)}`, { method: 'PUT', body: { start_date_local: startLocal } });
  return e?.id != null ? mapEvent(e) : null;
}

// Gara aggiunta dalla scheda Obiettivo: evento "Gara A/B/C" nel calendario di intervals
export async function createRace(settings, { date, name, cat, secs }) {
  const e = await call(settings, '/events', { method: 'POST', body: { category: cat, type: 'Ride', start_date_local: `${date}T00:00:00`, name, ...(secs ? { moving_time: secs } : {}) } });
  return e?.id != null ? mapEvent(e) : null;
}

// Modifica i passi di un allenamento già in calendario (stesso evento: arriva aggiornato anche a MyWhoosh/Garmin).
// Durata e carico li ricalcola intervals dai passi; risponde con l'evento aggiornato.
export async function updateWorkout(settings, id, { description, name }) {
  const e = await call(settings, `/events/${encodeURIComponent(id)}`, { method: 'PUT', body: { description, ...(name ? { name } : {}) } });
  return e?.id != null ? mapEvent(e) : null;
}

// Elimina un evento (allenamento, gara, nota) dal calendario intervals.icu
export async function deleteEvent(settings, id) {
  return call(settings, `/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchPowerCurve(settings, curve = '90d') {
  try {
    const r = await call(settings, `/power-curves?type=Ride&curves=${curve}`);
    const c = (r.list || r)[0];
    if (!c) return {};
    const out = {};
    c.secs.forEach((s, i) => { out[s] = c.values[i]; });
    // da quale uscita viene ogni migliore sforzo (per mostrare le date dei due sforzi della stima CP)
    if (Array.isArray(c.activity_id)) { out._act = {}; c.secs.forEach((s, i) => { if (c.activity_id[i]) out._act[s] = String(c.activity_id[i]); }); }
    return out;
  } catch { return {}; }
}

// File FIT: l'allenamento di un evento del calendario (workout strutturato) o un'uscita fatta (file FIT completo)
export const eventFit = async (settings, id) => (await fetchRaw(settings, `/athlete/${settings.athleteId || '0'}/events/${id}/download.fit`)).blob();
// uscita: il FIT di intervals.icu; se non c'è, il file originale (spesso compresso in gzip: lo si scompatta)
export async function activityFit(settings, id) {
  id = String(id).replace(/^icu-/, ''); // dentro KAIROS le uscite hanno il prefisso icu-
  try { return await (await fetchRaw(settings, `/activity/${id}/fit-file`)).blob(); }
  catch (e) {
    let b;
    try { b = await (await fetchRaw(settings, `/activity/${id}/file`)).blob(); } catch { throw e; }
    const head = new Uint8Array(await b.slice(0, 2).arrayBuffer());
    if (head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== 'undefined') return new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
    return b;
  }
}

// ---------- Accesso con intervals.icu (OAuth, client pubblico con PKCE: nessun segreto nell'app) ----------
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function oauthUrl({ clientId, redirect, scope }) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope, state,
    code_challenge: challenge, code_challenge_method: 'S256' });
  return { url: `${ICU}/oauth/authorize?${q}`, verifier, state };
}
// Scambia il codice ricevuto al ritorno da intervals con il token (entro 2 minuti)
export async function oauthToken({ clientId, code, verifier }) {
  const res = await fetch(`${ICU}/api/oauth/token`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, code, code_verifier: verifier }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error('Accesso a intervals non riuscito' + (j.error ? `: ${j.error}` : ''));
  return { token: j.access_token, scope: j.scope || '', athleteId: j.athlete?.id ? String(j.athlete.id) : '', name: j.athlete?.name || '' };
}

// ---------- Elementi personalizzati (dove KAIROS tiene le personalizzazioni, privati) ----------
export const listCustomItems = settings => call(settings, '/custom-item');
export const getCustomItem = (settings, id) => call(settings, `/custom-item/${id}`);
export const createCustomItem = (settings, item) => call(settings, '/custom-item', { method: 'POST', body: item });
export const deleteCustomItem = (settings, id) => call(settings, `/custom-item/${id}`, { method: 'DELETE' });
export const putCustomItem = (settings, id, item, keepalive) => call(settings, `/custom-item/${id}`, { method: 'PUT', body: item, keepalive });
