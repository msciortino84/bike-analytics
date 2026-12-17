// Calcoli di allenamento: NP, IF, TSS, curva di potenza, zone, PMC (CTL/ATL/TSB).
export const CURVE_DURATIONS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];

// Ricampiona i record a 1 secondo (riempie i buchi brevi con l'ultimo valore).
// Le pause (buchi oltre 5 s, es. auto-pausa al bar) si saltano: non abbassano NP e potenza media.
function perSecond(records, key) {
  const pts = records.filter(r => r.t != null);
  if (pts.length < 2) return [];
  const out = [];
  const t0 = pts[0].t;
  let j = 0;
  const tEnd = pts[pts.length - 1].t;
  for (let t = t0; t <= tEnd; t += 1000) {
    while (j + 1 < pts.length && pts[j + 1].t <= t) j++;
    if (t - pts[j].t > 5000) continue;
    out.push(pts[j][key] ?? 0);
  }
  return out;
}

export function normalizedPower(p) {
  if (p.length < 30) return null;
  let sum = 0, win = 0, acc = 0, n = 0;
  for (let i = 0; i < p.length; i++) {
    win += p[i];
    if (i >= 30) win -= p[i - 30];
    if (i >= 29) { acc += (win / 30) ** 4; n++; }
  }
  return Math.pow(acc / n, 0.25);
}

export function bestEfforts(p) {
  const res = {};
  for (const d of CURVE_DURATIONS) {
    if (p.length < d) continue;
    let s = 0, best = 0;
    for (let i = 0; i < p.length; i++) {
      s += p[i];
      if (i >= d) s -= p[i - d];
      if (i >= d - 1 && s > best) best = s;
    }
    res[d] = Math.round(best / d);
  }
  return res;
}

export const POWER_ZONES = [
  { name: 'Z1 Recupero', max: 0.55 }, { name: 'Z2 Endurance', max: 0.75 },
  { name: 'Z3 Tempo', max: 0.9 }, { name: 'Z4 Soglia', max: 1.05 },
  { name: 'Z5 VO2max', max: 1.2 }, { name: 'Z6 Anaerobico', max: 1.5 },
  { name: 'Z7 Neuromusc.', max: Infinity },
];

export function powerZones(p, ftp) {
  const z = new Array(POWER_ZONES.length).fill(0);
  if (!ftp) return z;
  for (const w of p) {
    if (w <= 0) continue;
    const r = w / ftp;
    z[POWER_ZONES.findIndex(zn => r <= zn.max)]++;
  }
  return z;
}

// Analisi completa di un'attività da FIT.
export function analyzeRecords(records, session, settings) {
  const p = perSecond(records, 'power');
  const hasPower = p.some(x => x > 0);
  const hrs = records.map(r => r.hr).filter(Boolean);
  const avgHr = hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null;
  const movingTime = session?.movingTime ?? p.length;
  const np = hasPower ? normalizedPower(p) : null;
  const avgPower = hasPower ? p.reduce((a, b) => a + b, 0) / p.length : null;
  const ftp = settings.ftp;
  let tss = null, ifactor = null;
  if (np && ftp) {
    ifactor = np / ftp;
    tss = (movingTime * np * ifactor) / (ftp * 3600) * 100;
  } else if (avgHr && settings.lthr) {
    ifactor = avgHr / settings.lthr;
    tss = (movingTime / 3600) * ifactor * ifactor * 100; // hrTSS approssimato
  }
  const lastDist = [...records].reverse().find(r => r.dist != null)?.dist;
  let ascent = session?.ascent;
  if (ascent == null) {
    ascent = 0;
    let prev = null;
    for (const r of records) {
      if (r.alt == null) continue;
      if (prev != null && r.alt > prev) ascent += r.alt - prev;
      prev = r.alt;
    }
  }
  return {
    date: session?.start ?? records.find(r => r.t)?.t ?? Date.now(),
    movingTime, distance: session?.distance ?? lastDist ?? 0, ascent,
    avgPower: avgPower && Math.round(avgPower), np: np && Math.round(np),
    avgHr: avgHr && Math.round(avgHr), tss: tss && Math.round(tss),
    ifactor: ifactor && +ifactor.toFixed(2),
    curve: hasPower ? bestEfforts(p) : {},
    zones: hasPower ? powerZones(p, ftp) : [],
  };
}

// Performance Management Chart: CTL (42 gg), ATL (7 gg), TSB = CTL - ATL dello stesso giorno.
export function pmc(activities, days = 180) {
  const byDay = new Map();
  for (const a of activities) {
    const k = dayKey(a.date);
    byDay.set(k, (byDay.get(k) || 0) + (a.tss || 0));
  }
  const first = activities.length ? Math.min(...activities.map(a => a.date)) : Date.now();
  const start = startOfDay(first);
  const today = startOfDay(Date.now());
  let ctl = 0, atl = 0;
  const out = [];
  // Un giorno alla volta sul calendario (non +24 h): col cambio dell'ora legale i giorni restano a mezzanotte
  for (let d = new Date(start), t = start; t <= today; d.setDate(d.getDate() + 1), t = d.getTime()) {
    const load = byDay.get(dayKey(t)) || 0;
    ctl += (load - ctl) / 42;
    atl += (load - atl) / 7;
    out.push({ date: t, load, ctl, atl, tsb: ctl - atl }); // forma dello stesso giorno, come i dati di intervals
  }
  return out.slice(-days);
}

export function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function dayKey(t) { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }

// ---------- Disaccoppiamento: valutabile solo su uscite regolari ----------
// VI = NP / potenza media ≤ 1,08 (pochi saliscendi e rilanci) e, se c'è la cadenza,
// meno del 10% del tempo pedalato a pedali fermi. Altrimenti la deriva del battito non è affidabile.
export const DEC_VI = 1.08, DEC_COAST = 10;
export function coastPct(s) {
  if (!s?.cad?.length || !s.time?.length) return null;
  let coast = 0, pedal = 0;
  for (let i = 1; i < s.time.length; i++) {
    const dt = s.time[i] - s.time[i - 1];
    if (dt > 5) continue;
    if (s.cad[i]) pedal += dt; else coast += dt;
  }
  return pedal + coast ? coast / (pedal + coast) * 100 : null;
}
// ---------- FC a potenza di riferimento ----------
// Riassunto di un'uscita, salvato con l'uscita: per ogni fascia di 5 W i secondi "stabili", con la somma della FC
// (media di 30″) e della temperatura. Stabile = dopo i primi 10′ e prima degli ultimi 5′, pedalando (cadenza media
// dei 30″ ≥ 70, se c'è), potenza regolare (variazione nei 30″ ≤ 20% della media), battito valido. La fascia di
// watt si sceglie dopo, dalla FTP, così cambiando FTP non serve riscaricare nulla.
export const HRP_V = 1;
export function hrPowerBins(s) {
  const T = s?.time, P = s?.power, H = s?.hr, C = s?.cad, M = s?.temp;
  const none = { v: HRP_V, none: true };
  if (!T?.length || !P?.some(w => w > 0) || !H?.some(h => h > 0)) return none;
  const N = Math.min(T[T.length - 1] + 1, 86400);
  if (N < 1500) return none;
  const nan = () => new Float64Array(N).fill(NaN);
  const p = nan(), h = nan(), c = nan(), m = nan();
  const hasC = !!C?.some(x => x > 0), hasM = !!M?.some(x => x != null);
  for (let i = 0; i < T.length; i++) {
    const k = T[i]; if (!(k >= 0 && k < N)) continue;
    if (P[i] != null) p[k] = P[i];
    if (H[i] > 0) h[k] = H[i];
    if (hasC && C[i] != null) c[k] = C[i];
    if (hasM && M[i] != null) m[k] = M[i];
  }
  // buchi del battito fino a 3″: si uniscono con una retta
  for (let a = -1, k = 0; k < N; k++) if (!isNaN(h[k])) {
    if (a >= 0 && k - a > 1 && k - a <= 4) for (let j = a + 1; j < k; j++) h[j] = h[a] + (h[k] - h[a]) * (j - a) / (k - a);
    a = k;
  }
  // medie mobili centrate di 30″ sui valori presenti (almeno 24 su 30)
  const roll = (x, sq = false) => {
    const cs = new Float64Array(N + 1), cn = new Float64Array(N + 1);
    for (let k = 0; k < N; k++) { const ok = !isNaN(x[k]); cs[k + 1] = cs[k] + (ok ? (sq ? x[k] * x[k] : x[k]) : 0); cn[k + 1] = cn[k] + ok; }
    const out = nan();
    for (let k = 0; k < N; k++) { const lo = Math.max(0, k - 15), hi = Math.min(N, k + 15), n = cn[hi] - cn[lo]; if (n >= 24) out[k] = (cs[hi] - cs[lo]) / n; }
    return out;
  };
  const p30 = roll(p), p2 = roll(p, true), h30 = roll(h), c30 = hasC ? roll(c) : null;
  const bins = new Map();
  for (let k = 600; k <= N - 301; k++) {
    if (!(p[k] > 0) || !(h[k] >= 60 && h[k] <= 220) || isNaN(h30[k]) || !(p30[k] > 0)) continue;
    if (hasC && !(c30[k] >= 70)) continue;
    if (Math.sqrt(Math.max(p2[k] - p30[k] * p30[k], 0)) / p30[k] > 0.2) continue;
    const w = Math.round(p30[k] / 5) * 5, b = bins.get(w) || [w, 0, 0, 0, 0];
    b[1]++; b[2] += h30[k];
    if (!isNaN(m[k])) { b[3] += m[k]; b[4]++; }
    bins.set(w, b);
  }
  if (!bins.size) return none;
  const r1 = x => Math.round(x * 10) / 10;
  return { v: HRP_V, b: [...bins.values()].sort((x, y) => x[0] - y[0]).map(([w, n, hs, ts, tn]) => (tn ? [w, n, r1(hs), r1(ts), tn] : [w, n, r1(hs)])) };
}
// FC media nei secondi stabili tra lo e hi watt (almeno 5′), con potenza e temperatura di quei secondi
export function hrAtPower(hrp, lo, hi, min = 300) {
  if (!hrp?.b) return null;
  let n = 0, hs = 0, ws = 0, ts = 0, tn = 0;
  for (const [w, k, h, t, m] of hrp.b) if (w >= lo && w <= hi) { n += k; hs += h; ws += w * k; if (m) { ts += t; tn += m; } }
  return n >= min ? { hr: hs / n, p: ws / n, temp: tn >= n / 2 ? ts / tn : null, n } : null;
}
export function decEval(a) {
  if (a.decoupling == null) return null;
  const vi = a.np && a.avgPower ? a.np / a.avgPower : null;
  const cp = coastPct(a.streams);
  const why = [];
  if (vi != null && vi > DEC_VI) why.push(`VI ${vi.toFixed(2).replace('.', ',')}`);
  if (cp != null && cp >= DEC_COAST) why.push(`${Math.round(cp)}% a pedali fermi`);
  return { ok: !why.length, why: why.join(' · '), vi, coast: cp };
}

// Peso del giorno t (per i W/kg di uno sforzo): l'ultimo registrato su intervals entro quel giorno (bilancia o a mano);
// senza nessun peso registrato prima, il peso attuale (fallback). Ritorna { kg, day: true se registrato } o null.
export function weightAt(wellness, t, fallback) {
  let best = null;
  for (const w of wellness || []) if (w.weight > 0 && w.date <= t && (!best || w.date > best.date)) best = w;
  return best ? { kg: best.weight, day: true } : fallback > 0 ? { kg: fallback, day: false } : null;
}
