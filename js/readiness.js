// Indice di PRONTEZZA (0–100): quanto sei pronto oggi ad allenarti bene.
// Sei pilastri confrontati con la TUA media personale; i pilastri senza dati non contano
// e il loro peso si ridistribuisce. Alcuni segnali molto negativi "tagliano" il punteggio.

import { decEval } from './metrics.js';
const D = 864e5;
const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
// FC a riposo anomala: un valore che salta da solo molto sopra il tuo solito (oltre +12 bpm e oltre 4 volte la tua
// oscillazione, dalla mediana delle 7–60 mattine prima) è quasi sempre una lettura sbagliata (es. calcolata dopo un'uscita).
// Si sposta in rhrOdd (resta nel grafico, segnato) e non conta finché un'altra mattina vicina non resta alta anche lei.
// Il dato salvato non cambia: è solo la copia usata per i calcoli.
export function markRhr(wellness = []) {
  // giorno di calendario locale (non il timestamp diviso per 24 h: con l'ora legale o fusi lontani i giorni scivolano)
  const ok = v => v >= 30 && v <= 90, byDay = new Map(), dk = t => { const x = new Date(t); return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / D; };
  for (const w of wellness) if (ok(w.restingHR)) byDay.set(dk(w.date), w.restingHR);
  const med = a => { const x = [...a].sort((p, q) => p - q), k = x.length >> 1; return x.length % 2 ? x[k] : (x[k - 1] + x[k]) / 2; };
  return wellness.map(w => {
    if (!ok(w.restingHR)) return w;
    const d = dk(w.date), base = [];
    for (let k = 7; k <= 60; k++) if (byDay.has(d - k)) base.push(byDay.get(d - k));
    if (base.length < 10) return w;
    const md = med(base), s = 1.4826 * med(base.map(v => Math.abs(v - md)));
    if (w.restingHR <= md + Math.max(12, 4 * s)) return w;
    const high = v => v != null && v > md + Math.max(4, 2 * s);
    if (high(byDay.get(d - 1)) || high(byDay.get(d + 1))) return w; // confermato da una mattina vicina: vale
    return { ...w, restingHR: null, rhrOdd: w.restingHR };
  });
}
const sd = a => { const m = avg(a); return a.length > 1 ? Math.sqrt(avg(a.map(x => (x - m) ** 2))) : null; };
// interpolazione lineare a tratti: pts = [[x, y], ...] ordinati per x
const lerp = (x, pts) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};

export const PILLARS = [
  { key: 'fresh', name: 'Freschezza', icon: 'batteria', weight: 30, wFeel: 25, color: '#2f6fde' },
  { key: 'body', name: 'Recupero', icon: 'battito', weight: 30, wFeel: 25, color: '#d64545' },
  { key: 'sleep', name: 'Sonno', icon: 'luna', weight: 20, wFeel: 15, color: '#7b3fbf' },
  { key: 'feel', name: 'Sensazione', icon: 'faccia', weight: 0, wFeel: 15, color: '#d4537e', feelOnly: true },
  { key: 'load', name: 'Equilibrio carico', icon: 'barre', weight: 10, wFeel: 10, color: '#d98a00' },
  { key: 'quality', name: 'Qualità', icon: 'bersaglio', weight: 10, wFeel: 10, color: '#1f9d55' },
];
// Pilastri attivi: con la Sensazione (anteprima) i pesi diventano 25/25/15/15/10/10, senza restano 30/30/20/10/10
export const activePillars = feelOn => PILLARS.filter(p => feelOn || !p.feelOnly).map(p => ({ ...p, weight: feelOn ? p.wFeel : p.weight }));
// Sensazione 1 (scarsa) … 5 (ottima) → punteggio del pilastro
export const FEEL = [null, { s: 10, t: 'scarsa', f: '😫' }, { s: 35, t: 'così così', f: '😕' }, { s: 60, t: 'normale', f: '😐' }, { s: 80, t: 'buona', f: '🙂' }, { s: 100, t: 'ottima', f: '😄' }];
// Le stesse faccine in stile KAIROS: solo contorno, col gradiente dell'anello
const FACE = [null,
  'M29 36L40 43L29 50M71 36L60 43L71 50M33 73Q50 56 67 73',
  'M36 38v8M64 38v8M35 70Q50 61 65 70',
  'M36 38v8M64 38v8M35 66H65',
  'M36 38v8M64 38v8M33 60Q50 75 67 60',
  'M30 41Q36 33 42 41M58 41Q64 33 70 41M31 57H69Q69 79 50 79Q31 79 31 57Z'];
let faceN = 0;
export function feelIco(l) {
  const id = `fc${++faceN}`;
  return `<svg class="feel-ico" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="10" y1="90" x2="90" y2="10"><stop offset="0" stop-color="#1f9d55"/><stop offset=".25" stop-color="#2f6fde"/><stop offset=".5" stop-color="#7b3fbf"/><stop offset=".75" stop-color="#d64545"/><stop offset="1" stop-color="#d98a00"/></linearGradient></defs><g fill="none" stroke="url(#${id})" stroke-linecap="round" stroke-linejoin="round"><circle cx="50" cy="50" r="41" stroke-width="8"/><path d="${FACE[l]}" stroke-width="7"/></g></svg>`;
}

export const LEVELS = [
  { min: 80, name: 'Pronto', color: '#1f9d55', advice: 'giornata adatta alla qualità' },
  { min: 60, name: 'Buono', color: '#2f6fde', advice: 'allenamento normale' },
  { min: 40, name: 'Attenzione', color: '#d98a00', advice: 'solo lavoro facile' },
  { min: 0, name: 'Recupera', color: '#d64545', advice: 'riposo o Z1' },
];
export const levelOf = s => LEVELS.find(l => s >= l.min);
// TSS che puoi fare oggi: giornata piena ≈ 3,5 × fitness, usata in base alla Readiness.
// easy = sotto 60 (o al rientro da un fermo) solo lavoro facile: quei TSS vanno fatti in Z1–Z2.
export function todayTss(score, layoff, ctl) {
  const full = Math.max(60, 3.5 * (ctl || 0)), f = layoff ? 0.6 : score >= 75 ? 1 : score >= 60 ? 0.8 : score >= 40 ? 0.6 : 0.35;
  return { tss: Math.round(full * f / 5) * 5, full: Math.round(full), f, easy: !!layoff || score < 60 };
}

/**
 * pmc: giorni { date, load, ctl, atl } (date = inizio giornata), fino a oggi
 * wellness: { date, hrv, restingHR, sleepSecs }
 * activities: uscite { date, tss, ifactor, movingTime, zones, indoor, decoupling }
 * day: inizio giornata da valutare (default oggi)
 */
export function computeReadiness({ pmc, wellness, activities, day, feel, goal }) {
  const PL = activePillars(!!feel); // feel = { "AAAA-MM-GG": 1..5 } se la Sensazione è attiva
  const idx = day == null ? pmc.length - 1 : pmc.findIndex(d => d.date === day);
  if (idx < 7) return null;
  const t = pmc[idx].date;
  const until = t + D; // dati disponibili fino alla fine di quel giorno
  const acts = activities.filter(a => a.date < until);
  const well = wellness.filter(w => w.date <= t).sort((a, b) => a.date - b.date);
  const res = {};
  const notes = {};
  const caps = [];

  // ---------- 🔋 Freschezza: forma (TSB) e rapporto fatica/fitness ----------
  // Stessa forma mostrata nei riquadri della dashboard (valori di intervals del giorno)
  const cur = pmc[idx];
  const tsb = cur.ctl - cur.atl;
  const acwr = cur.ctl > 0 ? cur.atl / cur.ctl : 1;
  let fresh = lerp(tsb, [[-40, 5], [-30, 20], [-20, 40], [-10, 65], [0, 85], [10, 100], [25, 95], [40, 75]]);
  const young = idx < 41; // meno di 6 settimane di storico: fitness ancora da "riempire", ACWR e crescita non affidabili
  if (!young) { if (acwr > 1.5) fresh -= 20; else if (acwr > 1.3) fresh -= 8; }
  // Indoor: a parità di TSS il cuore lavora di più (caldo, nessuna pausa)
  const indoorHard = acts.filter(a => a.indoor && a.date >= t - D && (a.tss || 0) >= 60).length; // ieri e oggi = 48 ore
  if (indoorHard) fresh -= 4 * indoorHard;
  res.fresh = clamp(fresh);
  notes.fresh = `Forma ${Math.round(tsb)} · ACWR ${acwr.toFixed(2)}${indoorHard ? ` · ${indoorHard} indoor intens${indoorHard > 1 ? 'i' : 'o'} in 48 h` : ''}`;
  if (tsb < -35) caps.push({ cap: 40, why: `forma molto negativa (${Math.round(tsb)})` });
  // Fermo: riposato non vuol dire pronto. Dopo 5 giorni senza allenamenti la freschezza cala, dopo 7 niente "Pronto".
  // Eccezione: lo scarico verso un obiettivo vicino (forma alta voluta).
  let daysOff = 0;
  for (let i = idx; i >= 0 && !(pmc[i].load > 0); i--) daysOff++;
  if (daysOff === idx + 1) daysOff = 0; // nessun dato prima: non è un fermo
  const goalDays = goal?.date ? Math.round((new Date(goal.date + 'T00:00:00').getTime() - t) / D) : null;
  const tapering = goalDays != null && goalDays >= 0 && goalDays <= 10;
  const ctlDrop = (pmc[Math.max(0, idx - 7)].ctl || 0) - (cur.ctl || 0);
  const layoff = !tapering && daysOff >= 5 ? { days: daysOff, ctlDrop } : null;
  if (layoff) {
    fresh -= Math.min(40, (daysOff - 4) * 6);
    if (!young && ctlDrop >= 4) fresh -= 10;
    if (daysOff >= 7) caps.push({ cap: daysOff >= 14 ? 60 : 70, why: `${daysOff} giorni senza allenamenti` });
  }
  res.fresh = clamp(fresh);
  if (layoff) notes.fresh += ` · fermo da ${daysOff} gg`;
  if (!young && acwr > 1.8) caps.push({ cap: 45, why: `carico recente quasi doppio della fitness (ACWR ${acwr.toFixed(2)})` });

  // ---------- ❤️ Recupero fisiologico: HRV e FC a riposo rispetto alla tua media ----------
  const last = well.filter(w => w.date >= t - D);
  const todayW = last[last.length - 1] || null;
  // Valori plausibili: la FC "a riposo" sopra 90 bpm non è una misura a riposo (dati vecchi senza orologio di notte)
  const ok = (k, v) => v > 0 && (k !== 'restingHR' || (v >= 30 && v <= 90));
  const base = (k, days) => well.filter(w => w.date >= t - days * D && ok(k, w[k])).map(w => w[k]);
  const parts = [], bodyNotes = [];
  let hrvLow = false;
  // HRV: l'Apple Watch misura l'SDNN, che oscilla molto da una notte all'altra. Come negli studi
  // (Plews et al.) si usa la MEDIA MOBILE DI 7 GIORNI del logaritmo, confrontata con la tua media
  // di 60 giorni: dentro ±0,5 deviazioni standard sei nella tua norma. La notte singola pesa poco.
  const hb = well.filter(w => w.date >= t - 60 * D && ok('hrv', w.hrv)).map(w => Math.log(w.hrv));
  const h7 = well.filter(w => w.date > t - 7 * D && ok('hrv', w.hrv)).map(w => Math.log(w.hrv));
  if (hb.length >= 7 && h7.length >= 3) {
    const mB = avg(hb), sB = sd(hb) || 0.1, m7 = avg(h7);
    const z = (m7 - mB) / sB;
    hrvLow = z < -0.5; // sotto la tua norma: «Pronto» invita a non esagerare
    let sc = clamp(70 + z * 20); // nella fascia normale (±0,5) → 60–80
    const dev = Math.exp(m7 - mB) - 1;
    bodyNotes.push(`HRV 7 gg ${Math.round(Math.exp(m7))} (${dev >= 0 ? '+' : ''}${Math.round(dev * 100)}%${Math.abs(z) <= 0.5 ? ', nella norma' : z < 0 ? ', sotto la norma' : ', sopra la norma'})`);
    // Notte singola molto sotto la propria media di 7 giorni: solo un piccolo segnale
    if (todayW && ok('hrv', todayW.hrv) && Math.log(todayW.hrv) < m7 - sB) { sc -= 5; bodyNotes.push(`stanotte HRV bassa (${Math.round(todayW.hrv)})`); }
    parts.push(clamp(sc));
    // Taglio solo se il calo è confermato dalla media dei 7 giorni
    if (z < -1.5) caps.push({ cap: 45, why: `HRV media 7 gg ${Math.round(-dev * 100)}% sotto la tua norma` });
  }
  // FC a riposo: anche qui media di 7 giorni contro la media di 60
  const rb = base('restingHR', 60);
  const r7 = well.filter(w => w.date > t - 7 * D && ok('restingHR', w.restingHR)).map(w => w.restingHR);
  if (rb.length >= 7 && r7.length >= 3) {
    const d = avg(r7) - avg(rb);
    parts.push(clamp(80 - d * 8));
    bodyNotes.push(`FC riposo 7 gg ${Math.round(avg(r7))} (${d >= 0 ? '+' : ''}${d.toFixed(1)})`);
  }
  res.body = parts.length ? avg(parts) : null;
  // Con poche misure non c'è ancora una tua media con cui confrontarle: si dice quante ne servono ancora
  if (!parts.length) {
    const nH = hb.length, nR = rb.length, n7 = Math.max(h7.length, r7.length), n = Math.max(nH, nR);
    if (n > 0) bodyNotes.push(n < 7
      ? `${n} ${n === 1 ? 'giorno' : 'giorni'} su 7 per avere la tua media`
      : `ultimi 7 giorni: ${n7} ${n7 === 1 ? 'misura' : 'misure'} su 3`);
  }
  notes.body = bodyNotes.join(' · ') || 'Nessun dato di HRV o FC a riposo recente';

  // ---------- 😴 Sonno: stanotte e media delle ultime 3 notti ----------
  const sl = h => clamp((h - 4) / (7.5 - 4) * 100);
  const sleeps = well.filter(w => w.date > t - 3 * D && w.sleepSecs > 0);
  // punteggio del sonno (es. Sleep Score di Salute su iPhone, arriva su intervals come «sleepScore», 0–100): se c'è vale metà
  const sc = todayW?.sleepScore > 0 ? Math.min(100, todayW.sleepScore) : null;
  if (todayW?.sleepSecs) {
    const h = todayW.sleepSecs / 3600, h3 = avg(sleeps.map(w => w.sleepSecs / 3600)) || h, hrs = 0.6 * sl(h) + 0.4 * sl(h3);
    res.sleep = sc != null ? 0.5 * hrs + 0.5 * sc : hrs;
    notes.sleep = `Stanotte ${h.toFixed(1)} h · media 3 notti ${h3.toFixed(1)} h${sc != null ? ` · punteggio ${Math.round(sc)}` : ''}`;
    if (h < 5) caps.push({ cap: 50, why: `solo ${h.toFixed(1)} h di sonno` });
  } else if (sc != null) { res.sleep = sc; notes.sleep = `Punteggio del sonno ${Math.round(sc)}`; }
  else { res.sleep = null; notes.sleep = 'Nessun dato di sonno per stanotte'; }

  // ---------- 📊 Equilibrio del carico ----------
  const loads = n => pmc.slice(Math.max(0, idx - n + 1), idx + 1).map(d => d.load || 0);
  let load = 100; const loadNotes = [];
  const ramp = pmc[idx].ctl - pmc[Math.max(0, idx - 7)].ctl;
  if (young) { /* storico breve: la crescita della fitness non è significativa */ } else if (ramp > 8) { load -= 35; loadNotes.push(`fitness +${ramp.toFixed(1)} in 7 gg`); } else if (ramp > 5) { load -= 15; loadNotes.push(`fitness +${ramp.toFixed(1)} in 7 gg`); }
  const l7 = loads(7), m7 = avg(l7), s7 = sd(l7);
  const mono = s7 ? m7 / s7 : m7 > 0 ? 3 : 0; // carichi tutti uguali = monotonia massima
  if (mono > 2) { load -= 20; loadNotes.push(`monotonia ${mono.toFixed(1)}`); } else if (mono > 1.5) load -= 8;
  let streak = 0;
  for (let i = idx; i >= 0 && (pmc[i].load || 0) > 0; i--) streak++;
  if (streak >= 6) { load -= 20; loadNotes.push(`${streak} giorni senza riposo`); } else if (streak >= 4) load -= 5;
  const wk = l7.reduce((s, x) => s + x, 0);
  const prev4 = [1, 2, 3, 4].filter(k => idx - 7 * (k + 1) + 1 >= 0).map(k => loads(7 * (k + 1)).slice(0, 7).reduce((s, x) => s + x, 0));
  const a4 = avg(prev4);
  if (a4 && wk > a4 * 1.5) { load -= 15; loadNotes.push(`settimana +${Math.round((wk / a4 - 1) * 100)}%`); }
  res.load = clamp(load);
  notes.load = loadNotes.join(' · ') || 'Carico sostenibile';

  // ---------- 🎯 Qualità dell'allenamento ----------
  const recent = acts.filter(a => a.date >= t - 28 * D);
  if (recent.length >= 3) {
    let q = 100; const qn = [];
    const z = [0, 0, 0, 0, 0, 0, 0];
    recent.forEach(a => (a.zones || []).forEach((s, i) => (z[i] += s)));
    const zt = z.reduce((s, x) => s + x, 0);
    if (zt) {
      const mid = (z[2] + z[3]) / zt;
      q -= Math.max(0, mid - 0.25) * 150; // troppo tempo in "zona grigia"
      qn.push(`${Math.round(mid * 100)}% in Z3–Z4`);
    }
    const ind = recent.filter(a => a.indoor).length / recent.length;
    if (recent.length >= 4 && (ind > 0.9 || ind < 0.1)) q -= 10;
    qn.push(`${Math.round(ind * 100)}% indoor`);
    // Disaccoppiamento delle uscite di fondo (costanti, oltre 1 ora): sotto il 5% = buona resistenza
    const steady = recent.filter(a => a.decoupling != null && (a.movingTime || 0) >= 3600 && (a.ifactor ?? 1) < 0.8 && decEval(a)?.ok);
    const dec = avg(steady.map(a => Math.abs(a.decoupling)));
    if (dec != null) { if (dec > 8) q -= 20; else if (dec > 5) q -= 10; qn.push(`disaccoppiamento ${dec.toFixed(1)}%`); }
    const hard = acts.filter(a => a.date >= t - 7 * D && (a.ifactor ?? 0) >= 0.85).length;
    if (hard === 0) q -= 10; else if (hard >= 3) q -= 15;
    res.quality = clamp(q);
    notes.quality = qn.join(' · ');
  } else { res.quality = null; notes.quality = 'Poche uscite recenti'; }

  // ---------- 🙂 Sensazione: come ti senti oggi, da 1 (scarsa) a 5 (ottima) ----------
  if (feel) {
    const d0 = new Date(t), k = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
    const lv = feel[k];
    if (lv >= 1 && lv <= 5) {
      res.feel = FEEL[lv].s;
      notes.feel = `Oggi ${FEEL[lv].t} ${FEEL[lv].f}`;
      // Se ti senti male nessun numero buono deve convincerti a spingere
      if (lv === 1) caps.push({ cap: 39, why: 'ti senti scarso oggi' }); // 39 = livello Recupera
      else if (lv === 2) caps.push({ cap: 60, why: 'oggi ti senti così così' });
    } else { res.feel = null; notes.feel = 'Non hai ancora indicato come ti senti oggi'; }
  }

  // ---------- Punteggio finale ----------
  const avail = PL.filter(p => res[p.key] != null);
  const wsum = avail.reduce((s, p) => s + p.weight, 0);
  let score = avail.reduce((s, p) => s + res[p.key] * p.weight, 0) / wsum;
  const raw = score;
  const cap = caps.length ? Math.min(...caps.map(c => c.cap)) : 100;
  score = Math.round(Math.min(score, cap));

  const pillars = PL.map(p => ({ ...p, score: res[p.key] == null ? null : Math.round(res[p.key]), note: notes[p.key] }));
  const weakest = pillars.filter(p => p.score != null).sort((a, b) => a.score - b.score)[0];
  const lvl = levelOf(score);
  let sentence = `${lvl.name}: ${lvl.min === 80 && hrvLow ? 'qualità senza esagerare, HRV bassa' : lvl.advice}.`;
  if (layoff) sentence = `${lvl.name}: riposato ma fuori allenamento da ${layoff.days} giorni${layoff.ctlDrop >= 2 ? ` (fitness −${Math.round(layoff.ctlDrop)} in una settimana)` : ''}. Riparti con 1–2 uscite di fondo prima dei lavori intensi.`;
  else if (cap < raw) sentence += ` Limitato da ${caps.find(c => c.cap === cap).why}.`;
  else if (weakest && weakest.score < 60) sentence += ` Punto debole: ${weakest.name.toLowerCase()} (${weakest.note}).`;
  // le stesse cose a pezzi, per mostrarle con le parole chiave in evidenza
  const msg = { name: lvl.name, advice: lvl.min === 80 && hrvLow ? 'qualità senza esagerare, HRV bassa' : lvl.advice, extra: null };
  if (layoff) { msg.advice = 'riposato ma fuori allenamento'; msg.extra = { icon: 'pausa', label: 'Fermo da', key: `${layoff.days} giorni`, text: `${layoff.ctlDrop >= 2 ? `fitness −${Math.round(layoff.ctlDrop)} in una settimana · ` : ''}riparti con 1–2 uscite di fondo prima dei lavori intensi` }; }
  else if (cap < raw) msg.extra = { icon: 'avviso', label: 'Limitato da', key: caps.find(c => c.cap === cap).why, text: '' };
  else if (weakest && weakest.score < 60) msg.extra = { icon: weakest.icon, label: 'Punto debole', key: weakest.name, text: weakest.note.replace(/^./, c => c.toLowerCase()) };

  // Contributo di ogni pilastro al punteggio (pesi ridistribuiti): la somma fa il punteggio prima dei limiti
  const contrib = Object.fromEntries(PL.map(p => [p.key, res[p.key] == null ? 0 : res[p.key] * p.weight / wsum]));
  return { date: t, score, raw: Math.round(raw), level: lvl, pillars, caps, coverage: avail.length, sentence, msg, contrib, layoff };
}

// Andamento degli ultimi `days` giorni
export function readinessHistory(args, days = 30) {
  const out = [];
  for (let i = Math.max(7, args.pmc.length - days); i < args.pmc.length; i++) {
    const r = computeReadiness({ ...args, day: args.pmc[i].date });
    if (r) out.push({ date: r.date, score: r.score, contrib: r.contrib, level: r.level, pl: r.pillars.map(p => p.score), full: r });
  }
  return out;
}
