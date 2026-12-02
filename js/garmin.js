// Dati da Garmin Connect, letti attraverso il proprio Cloudflare Worker (vedi worker/garmin-worker.js e la guida).
// La chiave Garmin sta nel Worker; qui servono solo il suo indirizzo e la parola d'ordine Kairos.
import { startOfDay } from './metrics.js';

const iso = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

async function call(settings, path, days) {
  const base = settings.garminUrl.replace(/\/$/, '');
  const res = await fetch(`${base}${path}?from=${iso(Date.now() - days * 864e5)}&to=${iso(Date.now())}`, { headers: { 'X-Kairos-Key': settings.garminKey || '' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Garmin: ${body.error || 'errore ' + res.status}`);
  return body;
}

// Sonno, punteggio sonno, HRV notturna (rMSSD) e FC a riposo, per giorno
export async function fetchGarminHealth(settings, days = 90) {
  return (await call(settings, '/health', days)).map(h => ({
    date: new Date(h.date + 'T00:00:00').getTime(), hrv: h.hrv, restingHR: h.restingHR, sleepSecs: h.sleepSecs, sleepScore: h.sleepScore,
  }));
}

// Uscite in bici nello stesso formato di quelle di intervals
export async function fetchGarminActivities(settings, days = 90) {
  return (await call(settings, '/activities', days)).map(a => ({
    id: 'gar-' + a.id,
    source: 'garmin',
    name: a.name || 'Uscita',
    date: new Date(String(a.startTimeLocal).replace(' ', 'T')).getTime(),
    movingTime: Math.round(a.movingDuration || a.duration || 0),
    distance: a.distance || 0,
    ascent: a.elevationGain || 0,
    avgPower: a.avgPower ?? null,
    np: a.normPower ?? null,
    avgHr: a.averageHR ?? null,
    tss: a.trainingStressScore != null ? Math.round(a.trainingStressScore) : null,
    ifactor: a.intensityFactor != null ? +a.intensityFactor.toFixed(2) : null,
    curve: {},
    zones: a.powerTimeInZone || [0, 0, 0, 0, 0, 0, 0],
    hrZones: [],
    indoor: /virtual|indoor/i.test(a.type || ''),
    decoupling: null,
    ef: null,
  }));
}

// Benessere: i valori Garmin prendono il posto di quelli di intervals negli stessi giorni (una sola fonte per dato)
export function mergeWellness(icu, gar) {
  const byDay = new Map(icu.map(w => [startOfDay(w.date), { ...w }]));
  for (const g of gar) {
    const k = startOfDay(g.date), w = byDay.get(k) || { date: k, ctl: null, atl: null, ctlLoad: null, atlLoad: null, hrv: null, restingHR: null, weight: null, sleepSecs: null, sleepScore: null, mood: null };
    for (const f of ['hrv', 'restingHR', 'sleepSecs', 'sleepScore']) if (g[f] != null) w[f] = g[f];
    w.garmin = true;
    byDay.set(k, w);
  }
  return [...byDay.values()].sort((a, b) => a.date - b.date);
}

// Uscite Garmin che intervals non ha già (stessa partenza entro 10 minuti = stessa uscita: vince intervals)
export function newGarminRides(icuActs, garActs) {
  const starts = icuActs.map(a => a.date).sort((a, b) => a - b);
  return garActs.filter(g => !starts.some(t => Math.abs(t - g.date) < 10 * 60e3));
}
