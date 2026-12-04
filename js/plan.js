// Pagina "Piano": abitudini ricavate dallo storico (questo file), obiettivo (analysis.js → goalCard)
// e, nei passi successivi, il piano dei prossimi giorni legato all'obiettivo.
const D = 864e5;
const $ = id => document.getElementById(id);
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const mondayOf = t => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return sod(d.getTime()); };
const addDays = (t, n) => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() + n); return sod(d.getTime()); };
const isoD = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const DAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const HARD_IF = 0.85; // come nei consigli: IF da 0,85 in su = seduta intensa
// un'uscita con dentro uno specifico (anche una lunga): seduta intensa, o almeno 15′ in Z4+ o 40′ in Z3
const isQualRide = a => (a.ifactor ?? 0) >= HARD_IF || ((a.zones?.[3] || 0) + (a.zones?.[4] || 0) + (a.zones?.[5] || 0)) >= 900 || (a.zones?.[2] || 0) >= 2400;

// Abitudini dalle uscite delle ultime `weeks` settimane complete (la settimana in corso è esclusa: è a metà).
// Per ogni giorno della settimana (0 = lunedì): quanto spesso si esce, durata e TSS tipici di quel giorno,
// quota indoor, quante volte è stata una seduta intensa. Con meno di 3 settimane di dati: valori prudenti predefiniti.
export function habits(acts, { now = Date.now(), weeks = 12 } = {}) {
  const end = mondayOf(now); // lunedì di questa settimana (escluso)
  const firstAct = acts.length ? Math.min(...acts.map(a => a.date)) : end;
  const start = Math.max(addDays(end, -7 * weeks), mondayOf(firstAct));
  const nWeeks = Math.round((end - start) / (7 * D));
  const inWin = acts.filter(a => a.date >= start && a.date < end);
  if (nWeeks < 3 || inWin.length < 3) return defaultHabits(nWeeks);

  // Uscite raggruppate per giorno di calendario (due uscite lo stesso giorno contano come una giornata)
  const byDay = new Map();
  for (const a of inWin) {
    const k = sod(a.date), g = byDay.get(k) || { secs: 0, tss: 0, indoor: 0, hard: false, qual: false, n: 0 };
    g.secs += a.movingTime || 0; g.tss += a.tss || 0; g.indoor += a.indoor ? 1 : 0; g.n++;
    g.hard ||= (a.ifactor ?? 0) >= HARD_IF;
    g.qual ||= isQualRide(a);
    byDay.set(k, g);
  }
  const days = DAYS.map((name, i) => ({ i, name, n: 0, secs: [], tss: [], indoor: 0, hard: 0, qual: 0 }));
  for (const [k, g] of byDay) {
    const d = days[(new Date(k).getDay() + 6) % 7];
    d.n++; d.secs.push(g.secs); d.tss.push(g.tss); d.indoor += g.indoor / g.n; d.hard += g.hard ? 1 : 0; d.qual += g.qual ? 1 : 0;
  }
  const out = days.map(d => {
    const freq = d.n / nWeeks;
    return {
      i: d.i, name: d.name, freq, rides: d.n,
      secs: d.n ? Math.round(median(d.secs)) : 0, tss: d.n ? Math.round(median(d.tss)) : 0,
      indoor: d.n ? d.indoor / d.n : 0, hardShare: d.n ? d.hard / d.n : 0, qualShare: d.n ? d.qual / d.n : 0,
      kind: freq >= 0.5 ? 'usual' : freq >= 0.25 ? 'sometimes' : 'rare',
    };
  });
  // Giorno della lunga: tra i giorni abituali quello con la durata tipica più alta (se spicca sugli altri)
  const usual = out.filter(d => d.kind === 'usual');
  const longest = usual.reduce((m, d) => (!m || d.secs > m.secs ? d : m), null);
  const others = median(usual.filter(d => d !== longest).map(d => d.secs)) || 0;
  if (longest && longest.secs >= 1.3 * others && longest.secs >= 5400) longest.long = true;

  const wkTss = [], wkHard = [], wkRides = [];
  for (let w = start; w < end; w = addDays(w, 7)) {
    const list = [...byDay].filter(([k]) => k >= w && k < addDays(w, 7)).map(([, g]) => g);
    wkTss.push(list.reduce((s, g) => s + g.tss, 0)); wkHard.push(list.filter(g => g.hard).length); wkRides.push(list.length);
  }
  const last4 = wkTss.slice(-4);
  return {
    enough: true, weeks: nWeeks, days: out,
    ridesPerWeek: +(wkRides.reduce((s, x) => s + x, 0) / nWeeks).toFixed(1),
    hardPerWeek: +(wkHard.reduce((s, x) => s + x, 0) / nWeeks).toFixed(1),
    weeklyTss: Math.round(wkTss.reduce((s, x) => s + x, 0) / nWeeks),
    weeklyTss4: Math.round(last4.reduce((s, x) => s + x, 0) / last4.length),
    weeklySecs: Math.round(out.reduce((s, d) => s + d.secs * d.freq, 0)),
    // il tuo TSS per ora di allenamento (tanto fondo ≈ 40, tanti lavori ≈ 55+)
    tssPerHour: tphOf(inWin),
    // il TSS per ora del tuo fondo (uscite facili, IF sotto 0,75): quanto vale un'ora in più
    z2PerHour: z2Of(inWin, tphOf(inWin)),
  };
}
const z2Of = (list, tph) => {
  const easy = list.filter(a => (a.ifactor ?? 0) > 0 && a.ifactor < 0.75 && (a.movingTime || 0) >= 2700);
  const secs = easy.reduce((s, a) => s + a.movingTime, 0), tss = easy.reduce((s, a) => s + (a.tss || 0), 0);
  return Math.round(Math.min(tph, secs >= 3 * 3600 && tss > 0 ? Math.max(28, Math.min(55, tss / secs * 3600)) : 45));
};
// Quanto TSS reggono le ore: alle ore che fai di solito il tuo TSS orario reale; ogni ora in più è fondo
// (vale il TSS orario del tuo fondo), ogni ora in meno toglie prima il fondo (la media sale, fino a un tetto)
// con il riferimento dell'anno scorso le ore in più valgono il TSS orario che avevi in quei mesi (mai sopra quello di oggi)
// se le ultime 12 settimane sono di pausa (ore sotto il 60% di quelle dell'anno scorso nello stesso periodo),
// il TSS orario e le ore di base vengono dalla stagione scorsa, non dall'inverno
export const tssRate = (h, ly) => {
  let tph = h?.tssPerHour || 45, base = (h?.weeklySecs || 0) / 3600;
  const z2 = Math.min(h?.z2PerHour || 45, tph);
  const season = !!(ly?.tph && ly.hours > 0 && base < ly.hours * 0.6);
  if (season) { tph = Math.round(Math.max(30, Math.min(75, ly.tph))); base = ly.hours; }
  return { tph, z2: Math.round(ly?.tph ? Math.max(z2, Math.min(tph, ly.tph)) : z2), base, season };
};
// L'anno scorso negli stessi 3 mesi prima della data dell'obiettivo: ore e TSS a settimana davvero fatti, TSS orario
// e fitness raggiunta. Serve da confronto e per dare alle ore in più il valore che avevano davvero in quel periodo.
export function lastYearRef(goal, acts, pmc) {
  if (!goal?.date || !acts?.length || !pmc?.length) return null;
  const gd = sod(new Date(goal.date + 'T00:00:00').getTime()), d1 = addDays(gd, -364), d0 = addDays(d1, -91);
  const win = acts.filter(a => a.date >= d0 && a.date < addDays(d1, 1));
  if (win.length < 12) return null;
  const secsIn = (a, b) => win.filter(x => x.date >= a && x.date < b).reduce((t, x) => t + (x.movingTime || 0), 0);
  const secs = secsIn(d0, addDays(d1, 1)), tss = win.reduce((t, x) => t + (x.tss || 0), 0);
  const at = pmc.filter(x => x.date <= addDays(d1, 1) && x.date >= addDays(d1, -3)).pop();
  const pk = pmc.filter(x => x.date >= d0 && x.date <= addDays(d1, 1)).reduce((m, x) => ((x.ctl || 0) > (m?.ctl || 0) ? x : m), null);
  if (!at?.ctl || !pk || secs < 20 * 3600) return null;
  // ore a settimana nelle 6 settimane prima del picco (anche prima della finestra): cosa ha portato lì
  const pd = sod(pk.date), pre = acts.filter(x => x.date >= addDays(pd, -42) && x.date < addDays(pd, 1)).reduce((t, x) => t + (x.movingTime || 0), 0);
  return {
    date: d1, ctl: at.ctl, peak: pk.ctl, peakDate: pd, peakHours: pre / 3600 / 6,
    hours: secs / 3600 / 13, tss: tss / 13, tph: tss / secs * 3600,
    h0: secsIn(d0, addDays(d0, 28)) / 3600 / 4, h1: secsIn(addDays(d1, -27), addDays(d1, 1)) / 3600 / 4,
  };
}
export function weekTss(hours, rate) {
  if (typeof rate === 'number') return hours * rate;
  const { tph, z2, base } = rate;
  if (!(base > 0)) return hours * tph;
  const v = tph * base + (hours - base) * z2;
  return hours >= base ? v : Math.min(v, hours * Math.min(75, tph * 1.35));
}
const tphOf = list => {
  const secs = list.reduce((s, a) => s + (a.movingTime || 0), 0), tss = list.reduce((s, a) => s + (a.tss || 0), 0);
  return secs >= 5 * 3600 && tss > 0 ? Math.round(Math.max(30, Math.min(75, tss / secs * 3600))) : 45;
};

// Chi non ha ancora storico: 3 uscite (martedì, giovedì, domenica lunga), carico basso
function defaultHabits(weeks) {
  const plan = { 1: 3600, 3: 3600, 6: 7200 };
  const days = DAYS.map((name, i) => ({
    i, name, freq: plan[i] ? 1 : 0, rides: 0, secs: plan[i] || 0, tss: plan[i] ? Math.round(plan[i] / 3600 * 50) : 0,
    indoor: 0, hardShare: 0, kind: plan[i] ? 'usual' : 'rare', long: i === 6,
  }));
  return { enough: false, weeks, days, ridesPerWeek: 3, hardPerWeek: 1, weeklyTss: 200, weeklyTss4: 200, weeklySecs: 14400, tssPerHour: 45, z2PerHour: 45 };
}

const fmtH = s => { const h = Math.floor(s / 3600), mm = Math.round((s % 3600) / 60); return mm ? `${h}h${String(mm).padStart(2, '0')}` : `${h} ore`; };
const fmtDur = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}′`; };

export function renderHabits(el, h) {
  const label = { usual: 'di solito', sometimes: 'a volte', rare: 'raramente' };
  const rows = h.days.map(d => `<div class="hab-row ${d.kind}">
      <span class="hab-day">${d.name.slice(0, 3)}</span>
      <span class="hab-bar" title="${Math.round(d.freq * 100)}% delle settimane"><i style="width:${Math.round(Math.min(1, d.freq) * 100)}%"></i></span>
      <span class="hab-txt">${d.kind === 'rare' ? '<small>raramente</small>'
        : `<b>${fmtDur(d.secs)}</b> · ${d.tss} TSS <small>${label[d.kind]}${d.long ? ' · lunga' : ''}${d.indoor >= 0.6 ? ' · rulli' : ''}${d.hardShare >= 0.5 ? ' · spesso intensa' : ''}</small>`}</span>
    </div>`).join('');
  el.innerHTML = `${h.enough ? '' : `<p class="ana-note">Poche uscite negli ultimi mesi${h.weeks ? ` (${h.weeks} settimane)` : ''}: per ora uso valori di partenza prudenti. Si aggiornano da soli man mano che esci.</p>`}
    <div class="ana-nums">
      <div><b>${h.ridesPerWeek}</b><span>uscite a settimana</span></div>
      <div><b>${fmtDur(h.weeklySecs)}</b><span>ore a settimana</span></div>
      <div><b>${h.weeklyTss4}</b><span>TSS a settimana (ultime 4)</span></div>
      <div><b>${h.hardPerWeek}</b><span>sedute intense a settimana</span></div>
    </div>
    <div class="hab-list">${rows}</div>
    <p class="hint">Ricavate dalle uscite ${h.enough ? `delle ultime ${h.weeks} settimane` : ''}: durata e TSS tipici di ogni giorno. Il piano metterà gli allenamenti nei giorni in cui esci di solito, con questi tempi.</p>`;
}

// =====================================================================================
// Piano dei prossimi 7 giorni, legato all'obiettivo
// =====================================================================================
const A42 = Math.exp(-1 / 42), A7 = Math.exp(-1 / 7);
export const DL = 0.55; // settimana di scarico del ciclo 3+1: 55% del carico
export const CYCLE = [0.9, 1, 1.1, DL], CYCLE_AVG = CYCLE.reduce((a, b) => a + b, 0) / 4; // 3 settimane crescenti + scarico
const round5 = x => Math.round(x / 5) * 5;
const m = min => min * 60;

// Obiettivo (fitness voluta a una data) → carico giornaliero medio da tenere, fase e scarico.
// Stesse formule del Pianificatore obiettivo: CTL si avvicina al carico medio con costante 42 giorni.
export function goalTarget(goal, C0, now = Date.now()) {
  if (!goal?.date || !(goal.ctl > 0)) return null;
  const today = sod(now), date = sod(new Date(goal.date + 'T00:00:00').getTime());
  const days = Math.round((date - today) / D);
  if (!(days >= 0)) return null; // il giorno dell'obiettivo conta ancora
  // Scarico: 7 giorni se c'è tempo (almeno 3 settimane), altrimenti 4; nell'ultima settimana si è sempre in scarico
  const taper = days >= 21 ? 7 : days >= 10 ? 4 : Math.min(days, 7), n = days - taper;
  // si punta un po' più in alto: nello scarico (carico al 60%) la fitness cala, e all'obiettivo deve tornare giusta
  // la fitness voluta è il picco, a fine costruzione (prima dello scarico): nello scarico cala di qualche punto
  const Tp = goal.ctl;
  // in meno di una settimana di costruzione la fitness non si alza: si mantiene
  const L = n >= 7 ? (Tp - C0 * A42 ** n) / (1 - A42 ** n) : n > 0 ? C0 : C0 * 0.6;
  const phase = days <= 7 ? 'taper' : days > 56 ? 'base' : days > 21 ? 'build' : 'specific';
  return { ...goal, date, days, taper, taperFrom: addDays(date, -taper), L, phase };
}
// Rampa sostenibile massima: +8 di fitness a settimana → carico settimanale massimo
export const SAFE_RAMP = 8;
export const safeWeekly = C0 => (C0 + SAFE_RAMP / (1 - A42 ** 7)) * 7;
// Ore a settimana → carico medio che ci sta. Con il ciclo 3+1 la settimana più carica (110%) deve stare nelle ore,
// quindi la media sul ciclo è più bassa del massimo.
export function hoursLoad(hours, tph, cycle = true) {
  // le ore sono la tua settimana tipo: nel ciclo 3+1 le settimane di carico fanno 90–100–110% e lo scarico il 55%
  const cap = weekTss(hours, tph);
  return { cap, avg: cycle ? cap * CYCLE_AVG : cap };
}
// Ore disponibili in un certo giorno: "adesso" fino a 3 mesi prima dell'obiettivo, poi salgono gradualmente
// fino alle ore finali, raggiunte un mese prima (e tenute fino all'obiettivo)
export const HOURS_RAMP = 91, HOURS_FULL = 28;
export function hoursAt(goal, t, fallback = 0) {
  const h0 = goal?.hours > 0 ? goal.hours : fallback, h1 = goal?.hoursEnd > 0 ? goal.hoursEnd : h0;
  if (!goal?.date || h1 === h0) return h0;
  const gd = sod(new Date(goal.date + 'T00:00:00').getTime()), from = addDays(gd, -HOURS_RAMP), to = addDays(gd, -HOURS_FULL);
  const f = Math.max(0, Math.min(1, (sod(t) - from) / (to - from)));
  return h0 + (h1 - h0) * f;
}
// Simulazione verso l'obiettivo giorno per giorno: carico settimanale = il più basso tra il livello `k`,
// quello che le ore di quel periodo permettono e la rampa massima (+`ramp` di fitness a settimana); nello scarico il 60%.
function simGoal(gt, C0, { hoursOf, tph, ramp = SAFE_RAMP, k = Infinity, now = Date.now() }) {
  const today = sod(now), cyc = gt.days > 35, out = [];
  let c = C0, lim = Infinity, wl = 0;
  for (let i = 1; i <= gt.days; i++) {
    if ((i - 1) % 7 === 0) lim = ramp === Infinity ? Infinity : (c + ramp / (1 - A42 ** 7)) * 7;
    const t = addDays(today, i), cap = hoursOf ? hoursLoad(hoursOf(t), tph, cyc).avg : Infinity;
    const inT = i > gt.days - gt.taper;
    if (!inT) wl = Math.min(k, cap, lim);
    c += ((inT ? wl * 0.6 : wl) / 7 - c) * (1 - A42);
    out.push(c);
  }
  // reach = il picco (prima dello scarico), end = il giorno dell'obiettivo
  return { reach: out.length ? Math.max(...out) : C0, end: out.length ? out[out.length - 1] : C0, arr: out };
}
// Il livello più basso che porta all'obiettivo (così non si carica più del necessario)
function levelFor(gt, C0, opt, ctl) {
  if (simGoal(gt, C0, opt).reach < ctl) return Infinity;
  let lo = 0, hi = 3000;
  for (let n = 0; n < 30; n++) { const mid = (lo + hi) / 2; if (simGoal(gt, C0, { ...opt, k: mid }).reach >= ctl) hi = mid; else lo = mid; }
  return hi;
}
// Carico settimanale per una settimana del piano, con le ore che crescono: lo stesso calcolo della scheda Obiettivo
export function goalWeekly(goal, C0, { tph, now = Date.now(), fallback = 0 }) {
  const gt = goalTarget(goal, C0, now);
  if (!gt) return null;
  const opt = { hoursOf: t => hoursAt(goal, t, fallback), tph, now };
  const k = levelFor(gt, C0, opt, goal.ctl);
  return Math.min(k, hoursLoad(hoursAt(goal, now, fallback), tph, gt.days > 35).avg);
}
// Fattibilità dell'obiettivo con le ore che hai (anche crescenti): 'ok' (rampa fino a +5 a settimana),
// 'risk' (+5–8), 'impossible' (oltre +8, o le ore non bastano). Più la data più vicina sostenibile
// e la fitness proposta (dove arrivi alla data con rampa fino a +5 e dentro le ore).
export const EASY_RAMP = 5;
export function goalCheck(goal, C0, { tph, now = Date.now(), fallback = 0 }) {
  const gt = goalTarget(goal, C0, now);
  if (!gt) return null;
  const hoursOf = t => hoursAt(goal, t, fallback);
  const base = { hoursOf, tph, now };
  const safe = simGoal(gt, C0, base), easy = simGoal(gt, C0, { ...base, ramp: EASY_RAMP });
  const k = levelFor(gt, C0, base, goal.ctl);
  const prof = simGoal(gt, C0, { ...base, k });
  const cyc = gt.days > 35, hours = hoursOf(now), hoursEnd = hoursOf(addDays(gt.date, -1));
  const weekly = Math.min(k, hoursLoad(hours, tph, cyc).avg, safeWeekly(C0));
  const ramp = prof.arr.length >= 7 ? prof.arr[6] - C0 : 0; // quanto sale la fitness nella prima settimana (poi meno)
  const ok = r => r >= goal.ctl - 0.5;
  let verdict = 'ok', reason = null;
  if (gt.days <= 7) verdict = 'taper';
  else if (goal.ctl <= C0 + 1) verdict = 'hold';
  else if (ok(easy.reach)) verdict = 'ok';
  else if (ok(safe.reach)) verdict = 'risk';
  else { verdict = 'impossible'; reason = ok(simGoal(gt, C0, { ...base, ramp: Infinity }).reach) ? 'ramp' : 'hours'; }
  // data più vicina in cui ci arrivi con rampa ≤ +5, con le ore del tuo calendario (dopo la data: le ore finali)
  let earliest = null;
  if (goal.ctl > C0 + 1) for (let d = 14; d <= 400; d++) {
    const g2 = goalTarget({ ...goal, date: isoD(addDays(sod(now), d)) }, C0, now);
    if (g2 && ok(simGoal(g2, C0, { ...base, ramp: EASY_RAMP }).reach)) { earliest = g2.date; break; }
  }
  // ore finali che servirebbero per arrivarci alla data (le ore di adesso restano quelle)
  let hoursNeeded = null;
  for (let h1 = Math.ceil(hoursEnd * 2) / 2; h1 <= 25; h1 += 0.5) {
    const g3 = { ...goal, hoursEnd: h1, hours: goal.hours > 0 ? goal.hours : fallback };
    if (ok(simGoal(gt, C0, { ...base, hoursOf: t => hoursAt(g3, t, fallback) }).reach)) { hoursNeeded = h1; break; }
  }
  return { ...gt, ramp, weekly, reach: safe.reach, end: safe.end, suggest: Math.floor(easy.reach), proj: prof.arr, verdict, reason, earliest, hoursNeeded, hours, hoursEnd, tph };
}
// Fitness prevista giorno per giorno verso l'obiettivo: carico settimanale `weekly` (già entro i limiti) fino allo
// scarico, poi il 60%. Usata sia dalla scheda Obiettivo sia dal piano, così i numeri coincidono.
export function goalProjection(g, C0, weekly, from = 0) {
  const out = []; let c = C0;
  for (let i = from + 1; i <= g.days; i++) {
    const inT = i > g.days - g.taper;
    c += ((inT ? weekly * 0.6 : weekly) / 7 - c) * (1 - A42);
    out.push(c);
  }
  return out;
}
// Giorni di calendario tra due date (robusto al cambio dell'ora legale)
const daysBetween = (a, b) => Math.round((a - b) / D);

// Come arrivarci: tipo di evento (quali lavori) e strada scelta (più fondo / equilibrato / più intensità)
export const GOAL_TYPES = { '': 'Generico', granfondo: 'Granfondo / lunga distanza', breve: 'Gara breve e intensa', salita: 'Salita / cronometro' };
export const GOAL_STYLES = { balanced: 'Equilibrato', volume: 'Più fondo (ho tempo)', intensity: 'Più intensità (poco tempo)' };
const TYPE_QUALITY = {
  granfondo: { base: ['tempo', 'sweetspot'], build: ['sweetspot', 'threshold'], specific: ['tempo', 'sweetspot'] },
  breve: { base: ['sweetspot', 'tempo'], build: ['vo2', 'threshold'], specific: ['vo2', 'threshold'] },
  salita: { base: ['tempo', 'sweetspot'], build: ['threshold', 'sweetspot'], specific: ['threshold', 'vo2'] },
};
const LIST = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}` : a[0];
const NUM = ['nessuna seduta', 'una seduta', 'due sedute', 'tre sedute'];
// Descrizione della settimana con quello che il piano ha messo davvero
function phaseText(P, plan) {
  const q = plan.filter(d => d.state === 'free' && isQuality(d.kind)), s = plan.filter(d => d.kind === 'strength').length;
  const fixedHard = plan.filter(d => d.state === 'fixed' && d.hard).length;
  const names = [...new Set(q.map(d => KIND_NAME[d.kind].toLowerCase()))].concat(fixedHard ? [`${fixedHard === 1 ? 'una' : fixedHard} già in calendario`] : []);
  return `${NUM[Math.min(3, q.length + fixedHard)]} di qualità${names.length ? ` (${LIST(names)})` : ''}${P.style === 'volume' ? ', più fondo' : P.style === 'intensity' ? ', uscite più corte' : ''}${P.longMul > 1 ? ', lunga più lunga' : ''}${s ? `, ${s === 1 ? 'un corpo libero' : `${s} corpo libero`}` : ''}`;
}
// Fase + scelte dell'obiettivo → lavori di qualità, quante sedute, peso della lunga, sedute a corpo libero
export function phasePlan(phaseKey, goal = null) {
  const P = PHASES[phaseKey], type = goal?.type || '', style = goal?.style || 'balanced';
  const quality = TYPE_QUALITY[type]?.[phaseKey] || P.quality;
  let n = P.n;
  if (phaseKey !== 'taper') n = style === 'intensity' ? 3 : 2; // sempre 2 specifici a settimana (3 con poco tempo)
  const longMul = phaseKey === 'taper' ? 1 : (type === 'granfondo' && ['build', 'specific'].includes(phaseKey) ? 1.15 : 1) * (style === 'volume' ? 1.1 : 1);
  const endMul = style === 'intensity' ? 0.85 : 1; // poco tempo: uscite di fondo più corte
  const strength = { base: 2, keep: 2, build: 1, specific: 1, taper: 0 }[phaseKey];
  const names = [...new Set(quality.slice(0, Math.max(n, 1)))].map(k => KIND_NAME[k].toLowerCase());
  const text = `${NUM[n]} di qualità (${LIST(names)})${style === 'volume' ? ', più fondo' : style === 'intensity' ? ', uscite più corte' : ''}${longMul > 1 ? ', lunga più lunga' : ''}${strength ? `, ${strength === 1 ? 'un corpo libero' : `${strength} corpo libero`}` : ''}`;
  return { ...P, quality, n, longMul, endMul, strength, text, type, style };
}

export const PHASES = {
  base: { name: 'Base', text: 'due sedute di qualità moderate (tempo e sweet spot)', quality: ['tempo', 'sweetspot'], n: 2 },
  build: { name: 'Costruzione', text: 'due sedute di qualità: soglia e VO2max', quality: ['threshold', 'vo2'], n: 2 },
  specific: { name: 'Specifica', text: 'lavori vicini all’impegno dell’evento', quality: ['threshold', 'sweetspot'], n: 2 },
  taper: { name: 'Scarico', text: 'meno volume, brevi richiami di intensità', quality: ['vo2'], n: 1 },
  keep: { name: 'Crescita graduale', text: 'nessun obiettivo: si mantiene la fitness e la si fa salire piano', quality: ['sweetspot', 'vo2'], n: 2 },
};

// ---------- Allenamenti: blocchi in % FTP, testo per intervals, nome breve con i watt ----------
const ZONE = p => (p < 56 ? 'Z1' : p < 76 ? 'Z2' : p < 91 ? 'Z3' : p < 106 ? 'Z4' : p < 121 ? 'Z5' : 'Z6');
const SETS = { // durata serie, % FTP, recupero, serie min/max
  tempo: { name: 'Tempo', work: 15, pct: 83, rec: 5, min: 2, max: 4 },
  sweetspot: { name: 'Sweet spot', work: 12, pct: 90, rec: 5, min: 2, max: 4 },
  threshold: { name: 'Soglia', work: 10, pct: 98, rec: 5, min: 2, max: 4 },
  vo2: { name: 'VO2max', work: 4, pct: 115, rec: 4, min: 4, max: 6 },
};
// Limiti realistici di ogni lavoro: durata della singola serie, numero di serie, tempo totale in zona, % FTP
export const LIMITS = {
  tempo: { work: [10, 40], sets: [1, 4], total: 90, pct: [76, 90] },
  sweetspot: { work: [8, 30], sets: [1, 5], total: 75, pct: [84, 95] },
  threshold: { work: [5, 20], sets: [1, 5], total: 60, pct: [91, 105] },
  vo2: { work: [2, 6], sets: [3, 8], total: 30, pct: [105, 125] },
  endurance: { mins: [30, 240] }, long: { mins: [90, 360] }, recovery: { mins: [30, 75] }, strength: { mins: [20, 45] },
};
// Un allenamento è sostenibile? (limiti del lavoro + TSS del giorno non oltre ~3,5 volte la fitness, minimo 150)
export function withinLimits(edit, wo, ctl = 0) {
  const L = LIMITS[edit.kind];
  const dayCap = Math.max(150, 3.5 * ctl) * (edit.kind === 'long' ? 1.3 : 1);
  if (wo.tss > dayCap) return `oltre ${Math.round(dayCap)} TSS in un giorno`;
  if (!L) return null;
  const p = { ...(wo.params || {}), ...['sets', 'work', 'pct'].reduce((o, k) => (edit[k] != null ? { ...o, [k]: edit[k] } : o), {}) }; // valori chiesti, non quelli già corretti
  if (L.work) {
    if (p.work < L.work[0] || p.work > L.work[1]) return `serie da ${L.work[0]}–${L.work[1]}′`;
    if (p.sets < L.sets[0] || p.sets > L.sets[1]) return `al massimo ${L.sets[1]} serie`;
    if (p.sets * p.work > L.total) return `al massimo ${L.total}′ totali in zona`;
    if (p.pct < L.pct[0] || p.pct > L.pct[1]) return `potenza tra ${L.pct[0]} e ${L.pct[1]}% FTP`;
  } else if ((edit.secs ?? wo.secs) / 60 > L.mins[1]) return `al massimo ${fmtDur(L.mins[1] * 60)}`;
  return null;
}
export const KIND_NAME = { rest: 'Riposo', recovery: 'Recupero', endurance: 'Fondo', long: 'Lunga', openers: 'Attivazione', strength: 'Corpo libero', tempo: 'Tempo', sweetspot: 'Sweet spot', threshold: 'Soglia', vo2: 'VO2max' };
export const isQuality = k => ['tempo', 'sweetspot', 'threshold', 'vo2'].includes(k);

const dur = s => { const mm = Math.floor(s / 60), ss = s % 60; return mm && ss ? `${mm}m${ss}s` : mm ? `${mm}m` : `${ss}s`; };
const step = b => `- ${dur(b.secs)} ${b.from !== b.to ? `ramp ${b.from}-${b.to}%` : `${b.from}%`}${b.rpm ? ` ${b.rpm}` : ''}`;
const same = (a, b) => a && b && a.secs === b.secs && a.from === b.from && a.to === b.to && a.rpm === b.rpm;
function stepsText(B) {
  const out = [];
  for (let i = 0; i < B.length;) {
    let k = 1;
    while (same(B[i], B[i + 2 * k]) && same(B[i + 1], B[i + 2 * k + 1])) k++;
    if (k >= 2) { out.push('', `${k}x`, step(B[i]), step(B[i + 1]), ''); i += 2 * k; }
    else { out.push(step(B[i])); i++; }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().split('\n');
}

// ---------- Mesocicli: un tema per ogni ciclo 3+1, dal generale allo specifico ----------
// [tipo, variante] dei due specifici; il terzo (con "più intensità") è un tempo
const THEMES = {
  base1: { name: 'forza resistente', s: [['tempo', 'torque'], ['sweetspot', 'forza']] },
  base2: { name: 'sweet spot lungo', s: [['sweetspot', 'steady'], ['threshold', 'overunder']] },
  base3: { name: 'tempo e soglia', s: [['threshold', 'steady'], ['tempo', 'surges']] },
  buildA: { name: 'soglia e VO2max', s: [['threshold', 'steady'], ['vo2', 'steady']] },
  buildB: { name: 'over/under e 30/15', s: [['threshold', 'overunder'], ['vo2', '3015']] },
  buildC: { name: 'metabolico e piramidi', s: [['sweetspot', 'metabolic'], ['vo2', 'pyramid']] },
  specGranfondo: { name: 'ritmo da granfondo', s: [['sweetspot', 'steady'], ['tempo', 'surges']] },
  specBreve: { name: 'intensità da gara breve', s: [['vo2', '3015'], ['threshold', 'overunder']] },
  specSalita: { name: 'soglia in salita', s: [['threshold', 'torque'], ['vo2', 'steady']] },
  spec: { name: 'specifico', s: [['threshold', 'steady'], ['sweetspot', 'surges']] },
};
export function mesoTheme(phase, type, mi) {
  if (phase === 'base') return ['base1', 'base2', 'base3'][mi % 3];
  if (phase === 'build') return ['buildA', 'buildB', 'buildC'][mi % 3];
  if (phase === 'specific') return { granfondo: 'specGranfondo', breve: 'specBreve', salita: 'specSalita' }[type] || 'spec';
  if (phase === 'keep') return ['base1', 'base2', 'base3', 'buildA', 'buildB', 'buildC'][mi % 6];
  return null;
}
// Progressione dentro il ciclo: settimana 1, 2, 3 (p = 0, 1, 2) → blocchi più lunghi
// r = quante volte il tema è già tornato: ogni giro un po' di più
export function progression(kind, variant, p = 1, type = '', r = 0) {
  const i = Math.max(0, Math.min(2, p ?? 1)), up = Math.min(2, r);
  if (variant === '3015') return { series: [2, 3, 3][i], reps: [10, 11, 13][i] };
  if (variant === 'metabolic') return { ext: [15, 20, 25][i], series: [1, 2, 2][i] };
  if (variant === 'overunder') return [{ sets: 3, work: 9 }, { sets: 3, work: 12 }, { sets: 2, work: 15 }][i];
  if (variant === 'forza') return { sets: [2, 2, 3][i], work: [10, 12, 15][i] };
  if (variant === 'pyramid') return kind === 'vo2' ? { sets: 5, work: [3, 4, 5][i] } : { sets: 3, work: { tempo: [15, 18, 20], sweetspot: [12, 15, 18], threshold: [8, 10, 12] }[kind][i] };
  if (kind === 'tempo' || kind === 'sweetspot') return { sets: 3, work: Math.min(20, [12, 15, 18][i] + 2 * up) };
  if (kind === 'threshold') return [{ sets: 5, work: 5 + up }, { sets: 3, work: 10 + 2 * up }, { sets: 2, work: Math.min(20, (type === 'granfondo' || type === 'salita' ? 20 : 15) + 2 * up) }][i];
  if (kind === 'vo2') return [{ sets: 5, work: 3 }, { sets: 5, work: 4 }, { sets: 4, work: 5 }][i];
  return {};
}

// secs = durata voluta; opts.sets / opts.pct per le modifiche (passo 3)
export function makeWorkout(kind, secs, ftp, opts = {}) {
  const W = p => (ftp ? `${round5(p * ftp / 100)} W` : `${p}% FTP`);
  const B = [], desc = [];
  const add = (min, from, to = from, rpm) => B.push({ secs: Math.round(m(min)), from, to, ...(rpm ? { rpm } : {}) });
  let short = '', params = {};
  if (kind === 'rest') return { kind, name: 'Riposo', short: 'riposo o 20–30′ di camminata', blocks: [], description: '', secs: 0, tss: 0 };
  if (kind === 'strength') return strengthWorkout(secs);
  if (kind === 'recovery') {
    const t = Math.min(60, Math.max(30, Math.round(secs / 60 / 5) * 5));
    add(t, opts.pct || 52); desc.push(`- ${t}m ${opts.pct || 52}% 90rpm`);
    short = `${t}′ Z1 sotto ${W(55)}`;
  } else if (kind === 'endurance' || kind === 'long') {
    const pct = opts.pct || (kind === 'long' ? 70 : 68);
    const t = Math.max(40, Math.min(LIMITS[kind].mins[1], Math.round(secs / 60 / 5) * 5));
    const main = t - 15;
    // varianti a rotazione: costante, allunghi, agilità, forza (torque); la lunga anche con finale in tempo
    const vs = kind === 'long' ? (t >= 150 ? ['steady', 'tempoEnd'] : ['steady']) : main >= 40 ? ['steady', 'sprints', 'steady', 'cadence'] : ['steady'];
    const v = vs[(opts.v || 0) % vs.length];
    add(10, 50, 65); desc.push('Riscaldamento', '- 10m ramp 50-65% 90rpm', '');
    if (v === 'sprints') { // 6 allunghi da 10″ ogni 5′ nella parte centrale
      const pre = Math.max(5, Math.round((main - 30) / 2 / 5) * 5), post = main - 30 - pre;
      add(pre, pct); desc.push('Fondo', `- ${pre}m ${pct}%`, '', 'Allunghi 6x', '- 10s 150% 100-110rpm', '- 4m50s 65%', '');
      for (let i = 0; i < 6; i++) { B.push({ secs: 10, from: 150, to: 150, rpm: '100-110rpm' }); B.push({ secs: 290, from: 65, to: 65 }); }
      if (post > 0) { add(post, pct); desc.push(`- ${post}m ${pct}%`, ''); }
      short = `${fmtDur(m(t))} Z2 con 6 allunghi da 10″`;
    } else if (v === 'cadence') { // agilità: blocchi a cadenza alta
      const pre = Math.max(5, main - 32);
      add(pre, pct); desc.push('Fondo', `- ${pre}m ${pct}%`, '', 'Agilità 4x', `- 5m ${pct}% 105-110rpm`, `- 3m ${pct}% 85rpm`, '');
      for (let i = 0; i < 4; i++) { add(5, pct, pct, '105-110rpm'); add(3, pct, pct, '85rpm'); }
      short = `${fmtDur(m(t))} Z2 con 4×5′ agili (105–110 rpm)`;
    } else if (v === 'torque') { // forza: 8 spinte massimali da 10″ a cadenza bassa, recupero facile
      const pre = Math.max(5, main - 16);
      add(pre, pct); desc.push('Fondo', `- ${pre}m ${pct}%`, '', 'Forza massimale 8x', '- 10s 160% 40-60rpm', '- 1m50s 55% 90rpm', '');
      for (let i = 0; i < 8; i++) { B.push({ secs: 10, from: 160, to: 160, rpm: '40-60rpm' }); B.push({ secs: 110, from: 55, to: 55 }); }
      short = `${fmtDur(m(t))} Z2 con 8 spinte di forza da 10″ (40–60 rpm)`;
    } else if (v === 'tempoEnd') { // lunga con finale in tempo: 2×15′ nell'ultima parte
      const pre = main - 40;
      add(pre, pct); desc.push('Fondo', `- ${pre}m ${pct}%`, '', 'Finale in tempo 2x', '- 15m 82%', '- 5m 60%', '');
      for (let i = 0; i < 2; i++) { add(15, 82); add(5, 60); }
      short = `${fmtDur(m(t))} Z2 con finale 2×15′ a ${W(82)}`;
    } else {
      add(main, pct); desc.push('Fondo', `- ${main}m ${pct}%`, '');
      short = `${fmtDur(m(t))} Z2 a ${W(pct)}`;
    }
    add(5, 50); desc.push('Defaticamento', '- 5m 50%');
    params = { pct, v: opts.v || 0 };
  } else if (kind === 'openers') {
    add(20, 60); for (let i = 0; i < 3; i++) { add(1, 110); add(3, 55); } add(13, 55);
    desc.push('- 20m 60%', '', '3x', '- 1m 110%', '- 3m 55%', '', '- 13m 55%');
    short = `45′ facili con 3×1′ a ${W(110)}`;
  } else if (opts.recall) { // richiamo leggero (settimana di scarico): 50′ facili con 2×5′ a ritmo
    const pct = kind === 'tempo' ? 83 : 88;
    add(15, 50, 70); for (let i = 0; i < 2; i++) { add(5, pct); add(3, 55); } add(14, 65); add(5, 50);
    short = `richiamo: 50′ facili con 2×5′ a ${W(pct)}`; params = { sets: 2, work: 5, pct, rec: 3, recall: true };
  } else {
    const s = SETS[kind], pct = Math.max(LIMITS[kind].pct[0], Math.min(LIMITS[kind].pct[1], opts.pct || s.pct)), total = Math.max(m(45), Math.min(m(240), secs));
    const room = total / 60 - 25; // 15′ riscaldamento + 10′ defaticamento
    // anche le modifiche salvate restano dentro i limiti realistici del lavoro
    const L = LIMITS[kind], cl = (x, [a, b]) => Math.max(a, Math.min(b, x));
    let work = cl(opts.work || s.work, L.work);
    let n = cl(opts.sets || Math.max(s.min, Math.min(s.max, Math.floor((room + s.rec) / (s.work + s.rec)))), L.sets);
    n = Math.max(L.sets[0], Math.min(n, Math.floor(L.total / work)));
    // sui rulli la seduta deve stare nel tempo: prima una serie in meno, poi blocchi più corti
    if (opts.fit) {
      n = Math.max(L.sets[0], Math.min(n, 2), Math.min(n, Math.floor((room + s.rec) / (work + s.rec))));
      if (n * (work + s.rec) - s.rec > room + 2) work = Math.max(L.work[0], Math.floor((room + s.rec) / n - s.rec));
    }
    // varianti a rotazione (stesse serie, durata e potenza media: cambia come si spinge)
    const VAR = { tempo: ['steady', 'torque', 'surges'], sweetspot: ['steady', 'forza', 'metabolic', 'pyramid', 'surges'], threshold: ['steady', 'overunder', 'metabolic', 'pyramid'], vo2: ['steady', '3015', 'pyramid'] };
    let v0 = opts.variant || VAR[kind][(opts.v || 0) % VAR[kind].length];
    if (v0 === 'metabolic' && room < 32 + (opts.ext || 15)) v0 = 'steady'; // serve almeno un'ora e mezza abbondante
    const v = v0;
    // riscaldamento con 2 allunghi
    add(9, 50, 75); for (let i = 0; i < 2; i++) { add(0.5, 105, 105, '100-110rpm'); add(2.5, 60); }
    desc.push('Riscaldamento', '- 9m ramp 50-75% 90rpm', '', 'Allunghi 2x', '- 30s 105% 100-110rpm', '- 2m30s 60%', '');
    let used = 25, label = '';
    const P = x => Math.round(x);
    if (v === 'metabolic') { // estensione sweet spot + over/under
      const ext = kind === 'threshold' ? 92 : pct, lo = kind === 'threshold' ? 92 : Math.min(pct, 90), hi = kind === 'threshold' ? 110 : 108;
      const ex = opts.ext || 20, series = Math.max(1, Math.min(opts.series || 2, Math.floor((room - ex - 10) / 17)));
      add(ex, ext, ext, '90rpm'); add(10, 55);
      for (let i = 0; i < series; i++) { for (let r = 0; r < 4; r++) { add(2.5, lo, lo, '85-95rpm'); add(0.5, hi, hi); } add(5, 55); }
      used += ex + 10 + series * 17;
      short = `metabolico: ${ex}′ a ${W(ext)} + ${series}×4 over/under (2′30″ a ${W(lo)} / 30″ a ${W(hi)})`; label = 'metabolico';
    } else if (v === 'forza') { // forza: spinte massimali da 10″ a bassa cadenza, poi sweet spot a 45–55 rpm
      for (let r = 0; r < 8; r++) { B.push({ secs: 10, from: 160, to: 160, rpm: '30-60rpm' }); B.push({ secs: 110, from: 55, to: 55, rpm: '90rpm' }); }
      add(5, 60);
      const n2 = Math.max(1, Math.min(n, Math.floor((room - 21 + s.rec) / (work + s.rec))));
      for (let i = 0; i < n2; i++) { add(work, pct, pct, '45-55rpm'); add(s.rec, 55); }
      used += 21 + n2 * (work + s.rec);
      short = `forza: 8×10″ massimali + ${n2}×${work}′ a ${W(pct)} a 45–55 rpm`; label = 'forza';
    } else if (v === '3015') { // VO2max a micro-intervalli: serie di 30″ forte / 15″ facile
      const series = Math.max(1, Math.min(opts.series || cl(Math.round(n / 2), [2, 3]), opts.fit ? Math.floor(room / ((opts.reps || 11) * 0.75 + 3)) : 9)), reps = opts.reps || Math.round(work * 2 * 60 / 45), on = Math.min(130, pct + 5);
      for (let i = 0; i < series; i++) {
        for (let r = 0; r < reps; r++) { B.push({ secs: 30, from: on, to: on, rpm: '95-105rpm' }); B.push({ secs: 15, from: 50, to: 50 }); }
        add(3, 55);
        desc.push(`Serie ${i + 1}: ${reps}x`, `- 30s ${on}% 95-105rpm`, '- 15s 50%', '', '- 3m 55%', '');
      }
      used += series * (reps * 0.75 + 3);
      short = `${series} serie di ${reps}×30″/15″ a ${W(on)}`; label = '30/15';
    } else if (v === 'pyramid') { // durate a piramide, stesso tempo totale in zona
      const mid = (n - 1) / 2, step = kind === 'vo2' ? 1 : work >= 10 ? 4 : 2;
      let lens = Array.from({ length: n }, (_, i) => Math.max(kind === 'vo2' ? 2 : 4, work + step * (Math.round(mid - Math.abs(i - mid)) - Math.round(mid / 2))));
      for (const [i, len] of lens.entries()) { add(len, pct); add(s.rec, 55); desc.push(`Serie ${i + 1}`, `- ${len}m ${pct}%`, `- ${s.rec}m 55%`, ''); }
      used += lens.reduce((x, y) => x + y, 0) + n * s.rec;
      short = `piramide ${lens.join('-')}′ ${ZONE(pct)} a ${W(pct)}`; label = 'piramide';
    } else {
      desc.push(`Serie ${n}x`);
      for (let i = 0; i < n; i++) {
        if (v === 'overunder') { // blocchi da 3′: 2′ sotto soglia, 1′ sopra
          const k3 = Math.max(1, Math.round(work / 3)), lo = P(pct - 6), hi = P(pct + 10);
          for (let j = 0; j < k3; j++) { add(2, lo); add(1, hi); }
          if (i === 0) desc.splice(desc.length - 1, 1, `Serie ${n}x (ogni serie ${k3}x 2m+1m)`, `- 2m ${lo}%`, `- 1m ${hi}%`);
        } else if (v === 'surges') { // rilanci da 15″ ogni 4′ dentro la serie
          const k4 = Math.max(1, Math.floor(work / 4));
          for (let j = 0; j < k4; j++) { add(3.75, pct); B.push({ secs: 15, from: 130, to: 130 }); }
          if (work - k4 * 4 > 0) add(work - k4 * 4, pct);
          if (i === 0) desc.push(`- ${work}m ${pct}% con un rilancio di 15s a 130% ogni 4m`);
        } else {
          add(work, pct, pct, v === 'torque' ? '50-60rpm' : undefined);
        }
        add(s.rec, 55);
        if (i === 0) desc.push(`- ${s.rec}m 55% 90rpm`, '');
      }
      used += n * (work + s.rec);
      if (v === 'overunder') { short = `over/under ${n}×${Math.max(1, Math.round(work / 3)) * 3}′ (2′ a ${W(P(pct - 6))} / 1′ a ${W(P(pct + 10))})`; label = 'over/under'; }
      else if (v === 'surges') { short = `${n}×${work}′ ${ZONE(pct)} a ${W(pct)} con rilanci`; label = 'rilanci'; }
      else if (v === 'torque') { short = `${n}×${work}′ ${ZONE(pct)} a ${W(pct)} a cadenza bassa (50–60 rpm)`; label = 'forza'; }
      else short = `${n}×${work}′ ${ZONE(pct)} a ${W(pct)}`;
    }
    const fill = Math.max(0, Math.round((total / 60 - used) / 5) * 5);
    if (fill) { add(fill, 65); desc.push(`- ${fill}m 65%`, ''); }
    add(10, 50);
    desc.push('Defaticamento', '- 10m 50%');
    params = { sets: n, work, pct, rec: s.rec, v: opts.v || 0, label, variant: v, ...['series', 'reps', 'ext'].reduce((o, k) => (opts[k] ? { ...o, [k]: opts[k] } : o), {}) };
  }
  // testo per intervals generato dai blocchi: le coppie che si ripetono diventano "Nx"
  if (B.length) { desc.length = 0; desc.push(...stepsText(B)); }
  const T = B.reduce((x, b) => x + b.secs, 0);
  const np4 = B.reduce((x, b) => x + b.secs * ((b.from + b.to) / 200) ** 4, 0) / (T || 1);
  const IF = np4 ** 0.25;
  return { kind, params, name: KIND_NAME[kind], short, blocks: B, description: desc.join('\n'), secs: T, tss: Math.round(T / 3600 * IF * IF * 100), IF: +IF.toFixed(2) };
}

// Corpo libero al posto della bici: circuito a casa, senza attrezzi (20, 30 o 45′)
// [esercizio, ripetizioni per serie] (i tempi sono a serie)
const CIRCUIT = [['Squat', '12'], ['Affondi alternati', '10 per gamba'], ['Push-up (anche sulle ginocchia)', '10'], ['Plank', '40″'],
  ['Ponte glutei', '15'], ['Plank laterale', '30″ per lato'], ['Superman', '12'], ['Mountain climber', '30″']];
function strengthWorkout(secs) {
  const mins = [20, 30, 45].reduce((a, b) => (Math.abs(b - secs / 60) < Math.abs(a - secs / 60) ? b : a));
  const sets = { 20: 2, 30: 3, 45: 3 }[mins], rec = mins === 45 ? '1′' : '45″';
  const ex = CIRCUIT.slice(0, mins === 45 ? 8 : 6).map(([n, r]) => ({ name: n, reps: `${sets}×${r}` }));
  // le righe con "•" restano testo per intervals (non diventano passi da ciclismo)
  const desc = ['Corpo libero, senza attrezzi', '', 'Riscaldamento 5′: mobilità di anche e spalle, saltelli leggeri', '',
    ...ex.map(e => `• ${e.name}: ${e.reps}`), '', `Recupero ${rec} tra le serie, 30″ per cambiare esercizio`, '', 'Allungamento finale 3–5′'];
  return { kind: 'strength', params: {}, name: KIND_NAME.strength, short: `${mins}′ · ${ex.length} esercizi, ${sets} serie`,
    blocks: [], description: desc.join('\n'), secs: m(mins), tss: Math.round(mins * 0.7), IF: 0.6, exercises: ex, sets, rec };
}

// Che tipo di allenamento è un evento già in calendario: dal nome dato dal piano ("Soglia · …"), dal tipo
// (forza), dalla durata (lunga) o dall'intensità prevista. Stesse soglie dell'allenamento consigliato.
function fixedKind(e, name, IF, hrs) {
  const byName = Object.entries(KIND_NAME).find(([, v]) => name.startsWith(v + ' ·'))?.[0];
  if (byName) return byName;
  if (/WeightTraining|Workout/i.test(e.type || '')) return 'strength';
  // specifici riconosciuti dal nome (es. "Soglia 3x10", "Salita simulata 2x20", "SS 3x15", "VO2 5x4")
  if (/vo2|\bz5\b|30\s*\/\s*15|40\s*\/\s*20|anaerob/i.test(name)) return 'vo2';
  if (/soglia|threshold|\bftp\b|\bz4\b|over\s*-?\s*\/?\s*under|salita simulata|cronoscalata/i.test(name)) return 'threshold';
  if (/sweet\s*-?\s*spot|\bss\b|metabolic/i.test(name)) return 'sweetspot';
  if (/\btempo\b|\bz3\b|forza|torque|medio/i.test(name)) return 'tempo';
  if (/RACE/.test(e.category || '')) return 'hard';
  if (hrs >= 2.5) return 'long';
  if (IF >= HARD_IF || (e.load || 0) >= 90) return 'hard';
  return 'easy';
}

// ---------- Il piano ----------
// ctx: { habits, pmc, events, acts, goal, ready, ftp, now }
// edits: modifiche dell'utente per giorno ({ 'AAAA-MM-GG': { skip, add, kind, secs, sets, work, pct, ok, sent } })
export function buildPlan({ habits: h, pmc = [], events = [], acts = [], goal = null, ready = null, ftp = null, now = Date.now(), edits = {}, noAlt = false, weekStart = null, others = [] } = {}) {
  const args = arguments[0];
  const today = sod(now);
  // settimana scelta (scorrendo avanti/indietro): forma e fitness di partenza = quelle del giorno prima del lunedì
  const last = (weekStart != null && [...pmc].reverse().find(x => x.date < weekStart)) || pmc[pmc.length - 1] || { ctl: 0, atl: 0 };
  const C0 = last.ctl || 0, A0 = last.atl || 0;
  const g = goalTarget(goal, C0, now);
  // in pausa (ore sotto il 60% dello stesso periodo dell'anno scorso): il weekend si costruisce su come esci in stagione,
  // con le 12 settimane prima della stessa data dell'anno scorso (durate, lunga, specifico dentro); il tetto di TSS
  // giornaliero (3,5 × fitness) le accorcia finché la fitness è bassa
  const ly0 = goal?.date ? lastYearRef(goal, acts, pmc) : null;
  const hs0 = ly0 && h.enough && (h.weeklySecs || 0) / 3600 < ly0.hours * 0.6 ? habits(acts, { now: addDays(ly0.date, 1) }) : null;
  const hs = hs0?.enough ? hs0 : null;
  const phaseKey = g ? g.phase : 'keep';
  const P = phasePlan(phaseKey, g);
  const notes = [];
  // Ciclo 3+1: verso un obiettivo lontano, ogni quarta settimana (contando all'indietro dallo scarico) è di recupero
  // settimane intere da lunedì a domenica: la settimana prima dello scarico è di recupero, poi una ogni 4
  // il ciclo parte dalla settimana in cui hai fissato l'obiettivo (goal.start): carico 1, 2, 3 crescenti, poi scarico
  const gStart = goal?.start ? mondayOf(new Date(goal.start + 'T12:00:00').getTime()) : null;
  const cyclePos = d => {
    if (!(g && g.days > 35 && d.date < g.taperFrom)) return null;
    if (gStart != null) { const w = Math.round(daysBetween(mondayOf(d.date), gStart) / 7); return ((w % 4) + 4) % 4; }
    const w = Math.round(daysBetween(mondayOf(g.taperFrom), mondayOf(d.date)) / 7); return w <= 0 ? null : (4 - (w % 4)) % 4 === 0 ? 3 : 3 - (w % 4); // senza data di inizio: all'indietro dallo scarico finale
  };
  const deload = d => cyclePos(d) === 3;
  // La settimana del piano: quella in corso (lunedì–domenica); di domenica si guarda già la prossima
  const wkStart = weekStart ?? (new Date(today).getDay() === 0 ? addDays(today, 1) : mondayOf(today));
  const userDays = Array.isArray(goal?.days) && goal.days.length ? goal.days : null; // giorni scelti nell'obiettivo (0 = lunedì)
  const wantStrength = goal?.strength !== false;
  // rulli o fuori: come l'hai dichiarato nell'obiettivo, altrimenti come esci di solito quel giorno
  const modes = goal?.mode || {};
  const indoor = d => (modes[d.wd] ?? (d.habit.rides > 0 ? (d.habit.indoor >= 0.5 ? 'in' : 'out') : (d.wd >= 5 ? 'out' : 'in'))) === 'in';

  let cycFac = null; // fattore del ciclo 3+1 per questa settimana (null = niente ciclo)
  // Carico della settimana: dall'obiettivo, entro limiti di sicurezza (rampa fitness max +8 a settimana)
  const safeMax = safeWeekly(C0);
  let target;
  if (g) {
    // con le ore scelte (anche crescenti verso l'obiettivo) il carico segue le ore di questo periodo
    target = (goal.hours > 0 && goalWeekly(goal, C0, { tph: tssRate(h, lastYearRef(goal, acts, pmc)), now })) || g.L * 7;
    // con il ciclo 3+1 le tre settimane di carico compensano quella di recupero (al 70%)
    if (g.days > 35 && g.phase !== 'taper') {
      // settimane di carico crescenti (90%, 100%, 110%) e scarico: in media sul ciclo = carico dell'obiettivo
      const fac = [0, 1, 2, 3, 4, 5, 6].map(i => cyclePos({ date: addDays(wkStart, i) })).map(p => (p == null ? 1 : CYCLE[p]) / CYCLE_AVG);
      cycFac = fac.reduce((a, b) => a + b, 0) / 7;
      target *= cycFac;
    }
    if (target > safeMax) { notes.push({ level: 'warn', text: `L'obiettivo chiederebbe ${Math.round(target)} TSS a settimana: troppo. Il piano si ferma a ${Math.round(safeMax)} (rampa sostenibile).` }); target = safeMax; }
    if (target < C0 * 7 * 0.95 && g.phase !== 'taper') target = C0 * 7 * 0.95; // già sopra l'obiettivo: si mantiene
  } else {
    target = Math.min(Math.max(C0 * 7, h.weeklyTss4) * 1.08, (C0 + 5 / (1 - A42 ** 7)) * 7);
  }
  target = Math.max(target, 120);

  // I 7 giorni: fatto oggi, allenamenti già in calendario (fissi), giorni liberi
  const plan = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(wkStart, i), wd = (new Date(date).getDay() + 6) % 7;
    // fatto: uscite in bici e altri sport (palestra, corsa, camminata) dello stesso giorno
    const done = acts.filter(a => sod(a.date) === date).concat(others.filter(a => sod(a.date) === date));
    const fixed = events.filter(e => sod(e.date) === date && (e.category === 'WORKOUT' || /RACE/.test(e.category || '')));
    const day = { date, wd, habit: hs && wd >= 5 && hs.days[wd].rides > 0 ? hs.days[wd] : h.days[wd] };
    if (done.length) Object.assign(day, { state: 'done', gym: done.some(a => a.sport === 'gym'), name: done.map(a => `${a.sport ? { gym: '🏋️ ', run: '🏃 ', walk: '🚶 ' }[a.sport] : ''}${a.name}`).join(' + '), tss: done.reduce((s, a) => s + (a.tss || 0), 0), secs: done.reduce((s, a) => s + (a.movingTime || 0), 0), hard: done.some(a => (a.ifactor ?? 0) >= HARD_IF) });
    else if (date < today) Object.assign(day, { state: 'past', name: 'Nessuna uscita', tss: 0, secs: 0 });
    else if (fixed.length) {
      const e = fixed[0], hrs = (e.duration || 0) / 3600, IF = e.load && hrs ? Math.sqrt(e.load / hrs / 100) : 0;
      const name = String(e.name || '').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '');
      const fk = fixedKind(e, name, IF, hrs);
      Object.assign(day, { state: 'fixed', event: e, fk, name, tss: e.load || 0, secs: e.duration || 0, hard: /RACE/.test(e.category || '') || isQuality(fk) || fk === 'hard' });
    } else if (g && date === g.date) Object.assign(day, { state: 'goal', name: g.name || 'Obiettivo', tss: 0, secs: 0, hard: true });
    else { day.state = 'free'; day.edit = edits[dayKey(date)] || null; }
    plan.push(day);
  }
  const locked = plan.filter(d => d.state !== 'free').reduce((s, d) => s + (d.tss || 0), 0);
  // Dopo l'obiettivo (fino a 3 giorni): niente qualità né lunga, il giorno dopo recupero
  const gDate = goal?.date ? sod(new Date(goal.date + 'T00:00:00').getTime()) : null;
  const afterGoal = d => gDate != null && daysBetween(d.date, gDate) >= 1 && daysBetween(d.date, gDate) <= 3;
  // Ieri un'uscita dura o lunga: oggi conta come giorno attaccato a un lavoro duro
  const yHard = acts.some(a => sod(a.date) === addDays(today, -1) && ((a.ifactor ?? 0) >= HARD_IF || (a.movingTime || 0) >= 9000));

  // Giorni in cui allenarsi: quelli abituali; se non bastano per il carico, anche quelli "a volte"
  const free = plan.filter(d => d.state === 'free');
  let use = free.filter(d => d.habit.kind === 'usual');
  const habitTss = list => list.reduce((s, d) => s + Math.max(d.habit.tss, 40), 0);
  if (userDays) use = free.filter(d => userDays.includes(d.wd)); // giorni scelti da te: solo quelli
  else {
    if (habitTss(use) < 0.85 * (target - locked)) use = free.filter(d => d.habit.kind !== 'rare');
    if (!use.length && target - locked > 0) use = free.slice(0, 3);
  }
  // Modifiche dell'utente: "non posso" toglie il giorno (il piano si ridistribuisce), "esco" lo aggiunge, un tipo scelto resta
  use = use.filter(d => !d.edit?.skip && d.edit?.kind !== 'rest');
  for (const d of free) if (!d.edit?.skip && (d.edit?.add || (d.edit?.kind && d.edit.kind !== 'rest')) && !use.includes(d)) use.push(d);
  for (const d of use) if (d.edit?.kind) d.kind = d.edit.kind;
  for (const d of free) if (d.edit?.skip) d.why = 'non disponibile';

  // Scarico: dentro il periodo finale si riduce il volume; negli ultimi 3 giorni prima dell'obiettivo niente lunga né qualità
  const inTaper = d => g && d.date < g.date && (g.taper ? d.date >= g.taperFrom : daysBetween(g.date, d.date) <= 3);
  const nearGoal = d => (g && d.date < g.date && daysBetween(g.date, d.date) <= 3) || afterGoal(d);
  // Obiettivo dentro la settimana: il giorno prima attivazione, il giorno dopo recupero
  if (gDate != null && gDate >= addDays(today, -1) && gDate < addDays(today, 7)) for (const d of free) {
    const k = daysBetween(gDate, d.date);
    if (d.edit?.skip || (d.edit?.kind && d.edit.kind !== 'openers')) continue; // "non posso" o una scelta tua restano
    if (k === 1 && g) { d.kind = 'openers'; if (!use.includes(d)) use.push(d); }
    else if (k === -1 && use.includes(d)) d.kind = 'recovery';
  }
  use.sort((a, b) => a.date - b.date);
  // Weekend all'aperto, lunga, 2 specifici (mai attaccati tra loro né alla lunga), 1 recupero, poi fondo
  const inDeload = plan.filter(deload).length >= 4;
  if (inDeload) notes.push({ level: 'good', text: 'Settimana di scarico del ciclo 3+1: volume al 55%, solo richiami leggeri (al massimo 2 serie) e un solo giro nel weekend, così la fitness costruita si assorbe.' });
  const raceWeek = d => (g && d.date < g.date && daysBetween(g.date, d.date) <= 6) || afterGoal(d); // settimana dell'obiettivo: niente lunga
  // Giri all'aperto del weekend: durata dalle tue uscite (tempo in movimento), il piano non li accorcia
  const isOut = d => d.wd >= 5 && !indoor(d) && d.habit.rides > 0 && d.habit.secs >= m(120);
  // Sabato e domenica entrambi da pianificare: la domenica la lunga; il sabato uno specifico se il venerdì è di pausa
  const satD = use.find(d => d.wd === 5 && !d.kind), sunD = use.find(d => d.wd === 6 && !d.kind);
  const friD = plan.find(d => d.wd === 4);
  const weekendPair = !!(satD && sunD && !inTaper(sunD) && !raceWeek(sunD));
  // la lunga è il giorno del weekend in cui esci più a lungo (senza dati: la domenica)
  const wkData = weekendPair && (satD.habit.rides > 0 || sunD.habit.rides > 0);
  const wkLong = weekendPair ? (wkData && satD.habit.secs > sunD.habit.secs * 1.15 ? satD : sunD) : null;
  const wkOther = weekendPair ? (wkLong === satD ? sunD : satD) : null;
  const qOk = d => !inDeload && !nearGoal(d) && !(d.date === today && ready && (ready.score < 60 || ready.layoff));
  // lo specifico su strada del weekend: dentro la lunga se di solito lo fai lì; altrimenti il sabato (venerdì di pausa)
  // prima della domenica lunga, o la domenica se di solito ci fai lavori
  const QS = 0.4;
  let qD = null;
  if (weekendPair && qOk(wkLong) && wkLong.habit.qualShare >= QS && !indoor(wkLong) && wkLong.habit.secs >= m(120)) qD = wkLong;
  else if (weekendPair && wkOther === satD && qOk(satD) && friD && friD.state === 'free' && !use.includes(friD)) qD = satD;
  else if (weekendPair && wkOther === sunD && qOk(sunD) && sunD.habit.qualShare >= QS) qD = sunD;
  const satQ = !!qD, qLong = satQ && qD === wkLong;
  const outs = use.filter(d => !d.kind && isOut(d) && !inTaper(d) && !raceWeek(d) && !(satQ && d === qD));
  outs.forEach(d => { d.outFixed = true; });
  const longTaken = use.some(d => d.kind === 'long') || plan.some(d => d.state === 'fixed' && d.fk === 'long');
  let longDay = null;
  if (!longTaken) {
    const ok = d => !d.kind && !inTaper(d) && !raceWeek(d);
    if (weekendPair) longDay = qLong ? null : wkLong; // con lo specifico dentro, la lunga è quella giornata
    else if (outs.length) longDay = [...outs].sort((a, b) => b.habit.secs - a.habit.secs)[0];
    // con 3 giorni tutti sui rulli niente lunga: 2 specifici e un recupero
    else if (h.days.some(x => x.long) && !(use.length <= 3 && use.every(indoor)))
      longDay = use.find(d => d.habit.long && ok(d)) || use.filter(d => ok(d) && d.habit.secs >= m(75)).sort((a, b) => b.habit.secs - a.habit.secs)[0]
        || (userDays && use.filter(d => ok(d) && d.wd >= 5).pop()) || null;
  }
  if (longDay) longDay.kind = 'long';
  // Scarico: un solo giro nel weekend
  if (inDeload) for (const d of outs) if (d !== longDay) { use.splice(use.indexOf(d), 1); d.outFixed = false; Object.assign(d, makeWorkout('rest', 0, ftp), { why: 'scarico: un solo giro nel weekend' }); }
  for (const d of outs) if (!d.kind) d.kind = 'endurance';
  const hardDates = () => plan.filter(d => d.hard || isQuality(d.kind) || d.kind === 'long' || d.fk === 'long' || d.state === 'goal').map(d => d.date).concat(yHard ? [addDays(today, -1)] : []);
  // Qualità già decise (in calendario o scelte da te) contano nel numero della settimana
  let nQ = P.n - plan.filter(d => (d.state === 'fixed' && d.hard) || (d.state === 'free' && isQuality(d.kind))).length;
  const chosen = new Set(use.filter(d => isQuality(d.kind)).map(d => d.kind));
  const lowToday = ready && (ready.score < 60 || ready.layoff); // anche al rientro da un fermo: oggi niente qualità
  const cand = use.filter(d => !d.kind && !(d.date === today && lowToday) && !nearGoal(d));
  // la combinazione migliore: in settimana (lun–ven), distanziati (meglio con un giorno in mezzo), lontani da lunga e lavori duri
  const hd = hardDates();
  const scoreSet = set => {
    let sc = 0;
    for (const d of set) sc += (d.wd <= 4 ? 3 : 0) + d.habit.hardShare + (indoor(d) ? 1 : 0) - (hd.some(t => Math.abs(daysBetween(t, d.date)) <= 1) ? 6 : 0);
    const ds = set.map(d => d.date).sort((x, y) => x - y);
    for (let i = 1; i < ds.length; i++) { const gap = daysBetween(ds[i], ds[i - 1]); sc += gap <= 1 ? -8 : 2; }
    return sc;
  };
  const combos = (arr, k, from = 0, cur = [], out = []) => { if (cur.length === k) out.push(cur.slice()); else for (let i = from; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop(); } return out; };
  // Settimane 2 e 3 del ciclo con lo specifico del sabato: un terzo specifico, breve e leggero (tempo o sweet spot,
  // al massimo 1 ora) sul giorno feriale più vicino al weekend; in settimana 1 e nello scarico restano 2
  const wkPos = cyclePos({ date: wkStart });
  const extra3 = satQ && !inDeload && (wkPos === 1 || wkPos === 2) && P.n === 2 && nQ === 2 && !lowToday;
  if (extra3) nQ = 3;
  const k = Math.max(0, Math.min(nQ, cand.length));
  const best = k ? combos(cand, k).filter(set => !satQ || !cand.includes(qD) || set.includes(qD)).reduce((bst, set) => { const sc = scoreSet(set); return !bst || sc > bst.sc ? { set, sc } : bst; }, null).set : [];
  // Tema del mesociclo (cambia a ogni ciclo 3+1) e progressione della settimana; in scarico solo richiami leggeri
  const pos = cyclePos({ date: wkStart });
  // indice del mesociclo dentro la fase (così ogni fase parte dal suo primo tema) e quante volte il tema è già tornato
  let mi = 0, wk = 0; // wk = settimane già passate in questa fase
  if (gStart != null) {
    for (let t = addDays(wkStart, -7); t >= gStart && goalTarget(goal, C0, t)?.phase === phaseKey; t = addDays(t, -7)) wk++;
    // un pezzo di ciclo iniziato nella fase precedente conta solo se qui aveva almeno 2 settimane di carico
    const off = pos != null ? wk - pos : wk;
    mi = off <= 0 ? 0 : Math.floor(off / 4) + (off % 4 >= 3 ? 1 : 0);
  } else if (phaseKey === 'keep') mi = Math.floor(Math.round(wkStart / (7 * D)) / 4);
  const posQ = pos ?? (phaseKey === 'specific' ? 2 : 1); // fuori dal ciclo (ultime settimane): specifica al massimo
  const themeKey = phaseKey === 'taper' ? null : mesoTheme(phaseKey, P.type, mi);
  const rounds = Math.floor(mi / ({ base: 3, build: 3, keep: 6 }[phaseKey] || 99));
  const sessions = themeKey ? [...THEMES[themeKey].s, ['tempo', 'steady']] : P.quality.map(k => [k, 'steady']);
  let si = Math.max(0, P.n - nQ); // le qualità già decise occupano i primi posti
  const lightDay = extra3 && best.length === 3 ? best.filter(d => d.wd <= 4).sort((a, b) => b.date - a.date)[0] : null;
  if (lightDay) {
    const kind = wkPos === 1 ? 'tempo' : 'sweetspot';
    Object.assign(lightDay, { kind, light: true, why: 'terzo specifico, breve: settimana di carico', q: { variant: 'steady', ...progression(kind, 'steady', 0, P.type) } });
    chosen.add(kind);
  }
  for (const d of best.filter(x => x !== lightDay).sort((a, b) => a.date - b.date)) {
    if (inDeload) { d.kind = ['sweetspot', 'tempo'][si++ % 2]; d.recall = true; d.why = 'richiamo leggero (scarico)'; continue; }
    const [kind, variant] = sessions[si++ % sessions.length];
    d.kind = kind; chosen.add(kind);
    d.q = { variant, ...progression(kind, variant, posQ, P.type, rounds) };
  }
  // Specifico su strada (sabato o altri giorni fuori): niente lavori frazionati, solo blocchi lunghi che si fanno
  // su una salita anche in gruppo (soglia lunga, sweet spot, Z3, forza). Quelli articolati vanno sui rulli.
  const roadOk = d => d.kind !== 'vo2' && ['steady', 'torque', 'forza'].includes(d.q?.variant || 'steady');
  for (const d of best) {
    if (d.recall || d.light || !isQuality(d.kind) || indoor(d)) continue;
    if (!roadOk(d)) {
      const sw = best.find(x => x !== d && !x.recall && !x.light && indoor(x) && isQuality(x.kind) && roadOk(x));
      if (sw) { [d.kind, sw.kind] = [sw.kind, d.kind]; [d.q, sw.q] = [sw.q, d.q]; }
      else {
        // nessuno da scambiare: il lavoro più frazionato (VO2max) va sui rulli, su strada la versione a blocchi lunghi
        const x = best.find(y => y !== d && !y.recall && !y.light && indoor(y) && isQuality(y.kind) && y.kind !== 'vo2');
        if (x && d.kind === 'vo2') { [d.kind, x.kind] = [x.kind, d.kind]; [d.q, x.q] = [x.q, d.q]; } const kind = d.kind === 'vo2' ? 'threshold' : d.kind; d.kind = kind; d.q = { variant: 'steady', ...progression(kind, 'steady', posQ, P.type, rounds) }; }
    }
    // blocchi lunghi che crescono nelle 3 settimane del ciclo
    const ROAD = { threshold: [[3, 10], [2, 15], [2, 20]], sweetspot: [[3, 12], [2, 20], [3, 20]], tempo: [[2, 20], [3, 20], [2, 30]] };
    if ((d.q?.variant || 'steady') === 'steady' && ROAD[d.kind]) { const [sets, work] = ROAD[d.kind][Math.max(0, Math.min(2, posQ))]; d.q = { ...d.q, variant: 'steady', sets, work }; }
    d.roadQ = true; d.why = 'su strada: blocchi lunghi, da fare su una salita anche in gruppo';
  }
  // Un recupero: meglio tra due specifici, altrimenti il giorno dopo un lavoro duro o la lunga
  const restUse = use.filter(d => !d.kind);
  if (restUse.length && !(g && g.phase === 'taper')) {
    const qd = use.filter(d => isQuality(d.kind) || d.kind === 'long' || d.fk === 'long').map(d => d.date).concat(plan.filter(d => d.state === 'fixed' && d.hard).map(d => d.date));
    const sc = d => (qd.some(t => daysBetween(d.date, t) >= 1 && daysBetween(d.date, t) <= 2) && qd.some(t => daysBetween(t, d.date) >= 1 && daysBetween(t, d.date) <= 2) ? 5 : 0)
      + (qd.some(t => daysBetween(d.date, t) === 1) ? 3 : 0) + (indoor(d) ? 1 : 0);
    const r = restUse.reduce((bst, d) => (!bst || sc(d) > sc(bst) ? d : bst), null);
    r.kind = 'recovery'; r.why = 'recupero tra i lavori';
  }
  for (const d of use) if (!d.kind) d.kind = 'endurance';
  // Corpo libero alternato alla bici: nei giorni di riposo, mai il giorno prima di qualità o lunga,
  // mai attaccati tra loro, lontano dall'obiettivo; resta sempre almeno un giorno di riposo vero
  const restDays = free.filter(d => !d.kind && !d.edit);
  const strengthDone = plan.filter(d => (d.state === 'free' && d.edit?.kind === 'strength') || (d.state === 'fixed' && d.fk === 'strength') || (d.state === 'done' && d.gym)).length;
  let nS = !wantStrength ? 0 : Math.min(P.strength - (inDeload ? 1 : 0) - strengthDone, restDays.length - 1);
  const isKey = d => d && (isQuality(d.kind) || d.kind === 'long' || d.kind === 'openers' || d.hard || d.state === 'goal');
  const strCand = restDays.filter(d => !(gDate != null && daysBetween(d.date, gDate) <= 1 && daysBetween(gDate, d.date) <= 7) && !(d.date === today && ready && ready.score < 40))
    .map(d => { const i = plan.indexOf(d); return { d, score: (isKey(plan[i + 1]) ? 10 : 0) + (isKey(plan[i - 1]) ? -2 : 0) + (plan[i - 1]?.kind === 'strength' || plan[i + 1]?.kind === 'strength' ? 5 : 0) }; })
    .sort((a, b) => a.score - b.score || a.d.date - b.d.date);
  for (const { d } of strCand) {
    if (nS <= 0) break;
    const i = plan.indexOf(d);
    if (isKey(plan[i + 1]) || plan[i - 1]?.kind === 'strength' || plan[i + 1]?.kind === 'strength') continue;
    d.kind = 'strength'; d.why = 'forza e stabilità, alternata alla bici'; use.push(d); nS--;
  }
  use.sort((a, b) => a.date - b.date);
  if (lowToday && plan.some(x => x.date === today)) {
    const d = plan.find(x => x.date === today);
    if (d.state === 'free' && !d.edit?.kind && d.kind === 'strength' && ready.score < 25) { d.kind = 'rest'; d.why = `Readiness ${ready.score}: oggi riposo`; }
    else if (d.state === 'free' && !d.edit?.kind && d.kind && d.kind !== 'rest' && d.kind !== 'strength') { d.kind = ready.score < 25 ? 'rest' : ready.score < 40 ? 'recovery' : d.kind === 'openers' ? d.kind : 'endurance'; d.lowCap = true; d.why = ready.layoff && ready.score >= 60 ? `rientro dopo ${ready.layoff.days} giorni di fermo: prima fondo` : `Readiness ${ready.score}: oggi leggero`; }
  }

  // Durate: si parte dalle abitudini di ogni giorno e si scala per avvicinarsi al carico della settimana (±30%)
  // Un giorno con durata/serie/potenza scelte dall'utente resta com'è (niente scala)
  // variante dell'allenamento: cambia di giorno in giorno e di settimana in settimana (non sempre la stessa)
  const vOf = d => Math.round(d.date / (7 * D)) + d.wd;
  const sized = d => d.edit && ['secs', 'sets', 'work', 'pct'].some(k => d.edit[k] != null);
  const heavyWk = !inDeload && (pos === 2 || phaseKey === 'specific');
  const build = (d, f = 1, withEdits = true) => {
    if (!d.kind || d.kind === 'rest') return Object.assign(d, makeWorkout('rest', 0, ftp));
    // la lunga spostata su un altro giorno tiene la durata della lunga abituale
    const habitSecs = d.kind === 'long' ? Math.max(d.habit.secs, ...h.days.filter(x => x.long).map(x => x.secs)) : d.habit.secs;
    if (d.kind === 'strength') return Object.assign(d, makeWorkout('strength', withEdits && d.edit?.secs ? d.edit.secs : m(P.strength >= 2 ? 30 : 20), ftp));
    const mul = d.kind === 'long' ? P.longMul * P.endMul : d.kind === 'endurance' ? P.endMul : 1;
    const base = Math.max(m(45), habitSecs || m(60)) * mul * (inTaper(d) ? 0.6 : deload(d) ? DL : 1);
    if (d.outFixed && !(withEdits && sized(d))) { // giro all'aperto: la durata che fai di solito (in scarico al massimo 2h)
      const t = Math.round(Math.min(deload(d) ? m(120) : m(360), d.habit.secs) / m(5)) * m(5);
      return Object.assign(d, makeWorkout(d.kind, t, ftp, { v: 0 }), { why: deload(d) ? 'scarico: giro più corto' : 'giro all’aperto: durata dalle tue uscite' });
    }
    if (d.recall && !(withEdits && sized(d))) return Object.assign(d, makeWorkout(d.kind, m(50), ftp, { recall: true }));
    const scale = ['openers', 'recovery'].includes(d.kind) ? 1 : isQuality(d.kind) ? Math.min(f, 1.15) : f;
    let secs = d.kind === 'openers' ? m(45) : Math.min(m(300), Math.round(base * scale / m(5)) * m(5));
    if (d.kind === 'long') secs = Math.min(secs, Math.round((Math.max(habitSecs, m(90)) + m(60)) / m(5)) * m(5)); // la lunga cresce al massimo di un'ora rispetto al solito
    if (d.lowCap) secs = Math.min(secs, m(60)); // Readiness bassa: fondo breve
    // sui rulli un'ora basta; fino a 1h30 nelle settimane impegnative (terza di carico, fase Specifica) e per la lunga
    if (indoor(d) && !(withEdits && sized(d))) secs = Math.min(secs, d.kind === 'recovery' ? m(45) : d.light ? m(60) : d.kind === 'long' || heavyWk ? m(90) : m(60));
    else if (d.light && !(withEdits && sized(d))) secs = Math.min(secs, m(75));
    // sabato: il tuo giro lungo abituale con lo specifico dentro; negli altri giorni uno specifico non oltre 2h30
    const satLong = satQ && d === qD && isQuality(d.kind) && !indoor(d) && d.habit.secs >= m(120) && !(withEdits && sized(d));
    if (satLong) { secs = Math.round(Math.min(m(300), d.habit.secs) / m(5)) * m(5); d.why = `${qLong ? 'la tua lunga' : 'giro lungo abituale'} con lo specifico dentro${d.roadQ ? ': blocchi lunghi, cerca una salita' : ''}`; }
    else if (isQuality(d.kind)) secs = Math.min(secs, m(150));
    if (withEdits && sized(d)) { secs = d.edit.secs ?? secs; return Object.assign(d, makeWorkout(d.kind, secs, ftp, { v: vOf(d), ...(d.q || {}), ...d.edit })); }
    // lunga: in Specifica (e nella terza settimana di Costruzione) con il finale in tempo
    const lv = d.kind === 'long' ? ((phaseKey === 'specific' && P.type !== 'breve') || (phaseKey === 'build' && pos === 2) ? 1 : 0) : vOf(d);
    const q = isQuality(d.kind) ? { ...(d.q || { variant: 'steady', ...progression(d.kind, 'steady', posQ, P.type) }), fit: indoor(d) } : {};
    let wo = makeWorkout(d.kind, secs, ftp, { v: lv, ...q });
    // Readiness non piena (sotto 70): oggi il lavoro di qualità ha una serie in meno
    if (d.date === today && ready && ready.score < 70 && isQuality(d.kind) && wo.params.sets > 1) {
      wo = makeWorkout(d.kind, secs, ftp, { v: lv, ...q, sets: wo.params.sets - 1, ...(q.series > 1 ? { series: q.series - 1 } : {}) });
      d.why = `Readiness ${ready.score}: una serie in meno`;
    }
    // mai oltre il TSS massimo di un giorno (lo stesso limite di "+ Poco")
    const cap = Math.max(150, 3.5 * C0) * (d.kind === 'long' || satLong ? 1.3 : 1);
    if (wo.tss > cap) wo = makeWorkout(d.kind, Math.round(secs * cap / wo.tss / m(5)) * m(5), ftp, { v: lv, ...q });
    return Object.assign(d, wo);
  };
  // La scala si calcola sulla proposta senza modifiche: ridurre un giorno non fa crescere gli altri
  use.forEach(d => build(d, 1, false));
  const sumFree = () => plan.filter(d => d.state === 'free').reduce((s, d) => s + (d.tss || 0), 0);
  // ore a settimana di questo periodo (scelte nell'obiettivo): sono la settimana tipo, la più carica del ciclo arriva al 110%
  const hoursBase = goal?.hours > 0 ? Math.round(hoursAt(goal, wkStart) * 2) / 2 * 3600 : null;
  const hoursCap = hoursBase && cycFac != null && pos != null && pos < 3 ? Math.round(hoursBase * Math.max(1, CYCLE[pos]) / 1800) * 1800 : hoursBase;
  // i giri all'aperto non si scalano: i giorni indoor si dimensionano su quello che resta
  const outTss = use.filter(d => d.outFixed).reduce((s, d) => s + (d.tss || 0), 0);
  const scal = use.filter(d => !d.outFixed && !d.recall && d.kind !== 'recovery' && !(satQ && d === qD && isQuality(d.kind))).reduce((s, d) => s + (d.tss || 0), 0);
  // Ciclo 3+1 con i tuoi giorni: se l'obiettivo chiede più di quanto riesci a fare, la terza settimana va al massimo
  // possibile e le prime due crescono fino lì (90% → 100% → 110%), invece di essere tutte uguali
  let wantGoal = null;
  // scarico: anche rispetto a quello che fai davvero (55–60% delle ultime 4 settimane)
  if (inDeload && h.weeklyTss4) target = Math.max(120, Math.min(target, 0.6 * h.weeklyTss4));
  // ore a settimana: il carico medio che ci sta col tuo TSS orario (la settimana più carica del ciclo sta nelle ore)
  const hoursAvg = hoursBase && g ? hoursLoad(hoursBase / 3600, tssRate(h, lastYearRef(goal, acts, pmc)), cycFac != null).avg : Infinity;
  let byHours = false;
  if (cycFac != null && !inDeload) {
    const sMax = locked + (sumFree() - scal) + scal * (hoursCap ? 1.6 : 1.3);
    const level = Math.min(target / cycFac, sMax * CYCLE_AVG / CYCLE[2], hoursAvg);
    byHours = level === hoursAvg;
    if (level * cycFac < target * 0.97) { wantGoal = target; target = Math.max(120, level * cycFac); }
  } else if (!inDeload && target > hoursAvg * 1.03) { wantGoal = target; byHours = true; target = Math.max(120, hoursAvg); }
  const want = Math.max(0, target - locked);
  const f = scal > 0 ? Math.max(0.7, Math.min(hoursCap ? 1.6 : 1.3, (want - outTss - (sumFree() - outTss - scal)) / scal)) : 1;
  if (outTss) notes.push({ level: '', text: `Giri all’aperto del weekend stimati dalle tue uscite: circa <b>${Math.round(outTss)} TSS</b>. I giorni indoor sono dimensionati sul resto.` });
  use.forEach(d => build(d, f));
  // Se le tue abitudini non bastano per l'obiettivo: si aggiunge un giorno (al massimo due) tra quelli di riposo,
  // prima quelli in cui a volte esci; resta sempre almeno un giorno di riposo vero
  const added = [];
  if (!userDays && !inDeload && !(g && g.days <= 7) && !(gDate != null && daysBetween(today, gDate) >= 0 && daysBetween(today, gDate) <= 3)) {
    const pure = () => free.filter(d => (!d.kind || d.kind === 'rest') && !d.edit);
    const cands = pure().filter(d => !nearGoal(d) && !(g && d.date > g.date && d.date - g.date <= D) && !(d.date === today && lowToday))
      .sort((a, b) => (isKey(plan[plan.indexOf(a) + 1]) ? 1 : 0) - (isKey(plan[plan.indexOf(b) + 1]) ? 1 : 0) || b.habit.freq - a.habit.freq || b.habit.secs - a.habit.secs);
    for (const d of cands) {
      if (sumFree() >= 0.9 * want || added.length >= 2 || pure().length < 2 || (hoursCap && plan.reduce((t, x) => t + (x.secs || 0), 0) + m(60) > hoursCap)) break;
      d.kind = 'endurance'; d.why = 'aggiunta per arrivare al carico dell’obiettivo'; use.push(d); build(d, f); added.push(d);
    }
  }
  plan.filter(d => d.state === 'free' && !d.kind).forEach(d => Object.assign(d, makeWorkout('rest', 0, ftp)));
  // Ore a settimana: se si sfora, si accorcia prima il fondo, poi la lunga e i giri fuori, poi il recupero, poi la parte facile degli specifici
  if (hoursCap) {
    const wkSecs = () => plan.reduce((t, x) => t + (x.secs || 0), 0);
    const order = ['endurance', 'long', 'recovery', 'tempo', 'sweetspot', 'threshold', 'vo2'];
    const mins = { endurance: m(45), long: m(75), recovery: m(30) };
    const list = plan.filter(d => d.state === 'free' && order.includes(d.kind) && !sized(d))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.outFixed ? 1 : 0) - (b.outFixed ? 1 : 0) || b.secs - a.secs);
    for (const d of list) {
      const over = wkSecs() - hoursCap;
      if (over <= 0) break;
      const tgt = Math.max(mins[d.kind] ?? m(45), Math.round((d.secs - over) / m(5)) * m(5));
      if (tgt >= d.secs) continue;
      const wo = makeWorkout(d.kind, tgt, ftp, isQuality(d.kind) ? { ...(d.q || {}), ...(d.recall ? { recall: true } : {}) } : { v: d.params?.v || 0 });
      if (wo.secs < d.secs) Object.assign(d, wo, { why: `accorciato per stare nelle ${fmtH(hoursCap)} a settimana` });
    }
    if (wkSecs() > hoursCap + m(10)) notes.push({ level: 'warn', text: `Con ${fmtH(hoursCap)} a settimana non ci sta tutto: la settimana resta di ${fmtH(wkSecs())}. Togli un giorno nell’obiettivo o aumenta le ore.` });
    else if (wkSecs() < hoursCap * 0.8 && plan.reduce((t, x) => t + (x.tss || 0), 0) < target * 0.9) notes.push({ level: '', text: `Usi ${fmtH(wkSecs())} delle ${fmtH(hoursCap)} disponibili: i giorni scelti limitano la durata. Aggiungi un giorno nell’obiettivo per sfruttarle.` });
  }
  // Weekend con le durate di stagione mentre sei in pausa: se la settimana supera il carico dovuto, si accorciano
  // (prima il giro facile, poi quello con lo specifico) verso le durate che fai adesso, così si cresce un po' alla volta
  if (hs && !inDeload) {
    const tot = () => plan.reduce((s, d) => s + (d.tss || 0), 0);
    const wk = plan.filter(d => d.state === 'free' && d.wd >= 5 && d.habit === hs.days[d.wd] && (d.outFixed || (satQ && d === qD && isQuality(d.kind))) && !sized(d))
      .sort((a, b) => (isQuality(a.kind) ? 1 : 0) - (isQuality(b.kind) ? 1 : 0));
    for (const d of wk) {
      const over = tot() - target * 1.05;
      if (over <= 0) break;
      const min = Math.max(m(75), Math.min(d.secs, h.days[d.wd].secs || 0));
      const secs = Math.max(min, Math.round(d.secs * Math.max(0, d.tss - over) / d.tss / m(5)) * m(5));
      if (secs > d.secs - m(10)) continue;
      const wo = makeWorkout(d.kind, secs, ftp, isQuality(d.kind) ? { ...(d.q || {}), fit: false } : { v: 0 });
      Object.assign(d, wo, { why: `${d.why ? d.why + ' · ' : ''}verso le ${fmtH(d.habit.secs)} che fai in stagione, un po' alla volta` });
    }
  }
  // Scarico: il totale non supera il tetto; prima si accorcia il giro del weekend (fino a 1h15), poi le altre uscite facili
  if (inDeload) {
    const tot = () => plan.reduce((s, d) => s + (d.tss || 0), 0);
    const easy = plan.filter(d => d.state === 'free' && !sized(d) && ['long', 'endurance'].includes(d.kind)).sort((a, b) => (b.outFixed ? 1 : 0) - (a.outFixed ? 1 : 0) || b.secs - a.secs);
    for (const d of easy) {
      const over = tot() - target;
      if (over <= 0) break;
      const min = d.outFixed || d.kind === 'long' ? m(75) : m(45);
      const secs = Math.max(min, Math.round(d.secs * Math.max(0, d.tss - over) / d.tss / m(5)) * m(5));
      if (secs < d.secs) Object.assign(d, makeWorkout(d.kind, secs, ftp, { v: 0 }), { why: 'scarico: accorciato per restare leggero' });
    }
    if (locked > target) notes.push({ level: 'warn', text: `Per lo scarico servirebbero circa <b>${Math.round(target)} TSS</b>, ma gli allenamenti già fatti o in calendario ne fanno ${Math.round(locked)}: valuta di eliminarne uno (tocca 📌 e poi Elimina).` });
  }

  // Forma prevista giorno per giorno; qualità con troppa fatica addosso → fondo
  // si riparte da ieri, così oggi conta una volta sola (fatto o previsto)
  const y = [...pmc].reverse().find(x => x.date < wkStart) || { ctl: C0, atl: A0 };
  const simulate = () => {
    let c = y.ctl || 0, a = y.atl || 0;
    for (const d of plan) {
      const load = d.tss || 0;
      d.formBefore = c - a;
      c += (load - c) * (1 - A42); a += (load - a) * (1 - A7);
      d.ctl = c; d.tsb = c - a;
    }
  };
  simulate();
  for (const d of plan) if (d.state === 'free' && isQuality(d.kind) && !d.edit?.kind && !sized(d) && d.formBefore < -30) {
    d.why = `forma prevista ${Math.round(d.formBefore)}: troppa fatica per un lavoro intenso`;
    d.kind = 'endurance'; build(d); simulate();
  }

  const total = plan.reduce((s, d) => s + (d.tss || 0), 0);
  const end = plan[plan.length - 1];
  const WDN = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
  if (added.length) notes.push({ level: '', text: `Con i tuoi giorni abituali non arrivavi al carico dell’obiettivo: ho aggiunto un’uscita di fondo ${LIST(added.map(d => WDN[d.wd]))}. Se non puoi, tocca <b>Non posso</b>.` });
  if (wantGoal && byHours) notes.push({ level: 'warn', text: `Per l’obiettivo servirebbero circa ${Math.round(wantGoal)} TSS in questa settimana, ma con ${fmtH(hoursCap)} a settimana ne stanno circa ${Math.round(target)}. Nella scheda Obiettivo trovi la fitness raggiungibile con le tue ore, oppure aumentale.` });
  else if (wantGoal) notes.push({ level: 'warn', text: `Per l’obiettivo servirebbero circa ${Math.round(wantGoal)} TSS in questa settimana: con i tuoi giorni il massimo è intorno a ${Math.round(target / cycFac * CYCLE[2] / CYCLE_AVG)}, e il ciclo 3+1 cresce fino lì. Per avvicinarti aggiungi un giorno nell’obiettivo o abbassa la fitness voluta.` });
  if (total < target * 0.9 && !(g && g.days <= 7) && !inDeload) {
    // un'altra strada darebbe più carico con gli stessi giorni? si prova e, se conviene, si propone
    let alt = null;
    if (g && !noAlt && g.phase !== 'taper') for (const style of Object.keys(GOAL_STYLES)) {
      if (style === P.style) continue;
      const t = buildPlan({ ...args, goal: { ...goal, style }, noAlt: true }).total;
      if (t > total * 1.05 && (!alt || t > alt.t)) alt = { style, t };
    }
    notes.push({ level: 'warn', text: `Con i tuoi tempi arrivi a ${Math.round(total)} TSS su ${Math.round(target)}.${alt
      ? ` Con la strada <b>${GOAL_STYLES[alt.style]}</b> arriveresti a circa ${Math.round(alt.t)}. <button class="pl-style" data-style="${alt.style}">Passa a ${GOAL_STYLES[alt.style].split(' (')[0]}</button>`
      : userDays ? ' Per restare nel piano aggiungi un giorno nell’obiettivo, allunga qualche uscita o abbassa la fitness voluta.' : ' Per restare nel piano allunga qualche uscita o abbassa la fitness voluta.'}` });
  }
  if (g) {
    const eve = plan.find(d => d.date === addDays(g.date, -1)); // obiettivo dentro la settimana: fitness della vigilia
    // dopo questa settimana: il carico dell'obiettivo, ma mai oltre la rampa sostenibile, e lo scarico finale
    const proj = g.days > 7 ? goalProjection(g, end.ctl, Math.min(g.L * 7, safeWeekly(end.ctl)), 6) : [];
    const atGoal = proj.length ? Math.max(...proj) : (eve?.ctl ?? end.ctl); // il picco prima dello scarico
    notes.push({ level: Math.round(atGoal) >= g.ctl - 1 ? 'good' : '', text: `Tenendo questo ritmo arrivi ${g.name ? `a ${esc(g.name)} ` : ''}con fitness circa <b>${Math.round(atGoal)}</b> al picco (obiettivo ${g.ctl}).` });
  }
  return { days: plan, wkStart, deload: inDeload, ready: ready ? { score: ready.score, layoff: !!ready.layoff } : null, target: Math.round(target), total: Math.round(total), phase: phaseKey, themeName: themeKey ? THEMES[themeKey].name : null, phaseInfo: { name: inDeload ? `${P.name} · scarico` : cyclePos({ date: wkStart }) != null ? `${P.name} · settimana ${cyclePos({ date: wkStart }) + 1} di 3` : P.name, text: inDeload ? 'settimana di scarico del ciclo 3+1' : `${themeKey ? `tema del mese: ${THEMES[themeKey].name} · ` : ''}${phaseText(P, plan)}` }, goal: g, ctl0: C0, ctlEnd: end.ctl, tsbEnd: end.tsb, notes };
}
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Modifiche proposte per un giorno: "troppo" o "poco" ----------
// Ogni opzione è una modifica completa (tipo, durata, serie, potenza) con l'anteprima del risultato.
export function adjustOptions(d, dir, ftp, ctl = 0) {
  const W = p => (ftp ? `${round5(p * ftp / 100)} W` : `${p}%`);
  const out = [];
  const opt = (label, edit) => {
    if (d.params?.v != null && edit.v == null) edit = { ...edit, v: d.params.v }; // la variante resta
    if (d.params?.variant && edit.kind === d.kind && !edit.variant) edit = { ...['variant', 'series', 'reps', 'ext'].reduce((o, k) => (d.params[k] != null ? { ...o, [k]: d.params[k] } : o), {}), ...edit };
    const wo = makeWorkout(edit.kind, edit.secs ?? d.secs, ftp, edit);
    // aumentare oltre i limiti sostenibili non è possibile: l'opzione non compare
    const limit = edit.kind === 'rest' ? null : withinLimits(edit, wo, ctl);
    if (limit && dir !== 'less') { out.blocked = (out.blocked || []).concat(`${label}: ${limit}`); return; }
    if (dir === 'less' && edit.kind !== 'rest') {
      if (['sets', 'work', 'pct'].some(k => edit[k] != null && wo.params?.[k] != null && wo.params[k] !== edit[k])) return; // già al minimo
      if (edit.kind === d.kind && wo.secs === d.secs && wo.tss === d.tss) return; // non cambierebbe niente
    }
    out.push({ label, edit, preview: edit.kind === 'rest' ? 'riposo' : `${wo.short} · ${fmtDur(wo.secs)} · ${wo.tss} TSS` });
  };
  const k = d.kind, p = d.params || {};
  if (dir === 'add') { // giorno di riposo: "esco"
    const secs = Math.max(m(45), d.habit?.secs || m(60));
    opt('Fondo', { add: true, kind: 'endurance', secs });
    opt('Recupero', { add: true, kind: 'recovery', secs: m(45) });
    opt('Corpo libero', { add: true, kind: 'strength', secs: m(30) });
    return out;
  }
  const noBike = () => opt('Corpo libero al posto della bici', { kind: 'strength', secs: m(30) });
  if (k === 'strength') {
    const min = Math.round(d.secs / 60);
    if (dir === 'less') { if (min > 20) opt(min > 30 ? '30′' : '20′', { kind: k, secs: m(min > 30 ? 30 : 20) }); opt('Riposo', { kind: 'rest' }); }
    else { if (min < 45) opt(min < 30 ? '30′' : '45′', { kind: k, secs: m(min < 30 ? 30 : 45) }); opt('In bici: fondo', { kind: 'endurance', secs: Math.max(m(45), d.habit?.secs || m(60)) }); }
    return out;
  }
  if (isQuality(k)) {
    const s = SETS[k], step = p.work >= 10 ? 3 : 1, base = { kind: k, sets: p.sets, work: p.work, pct: p.pct, secs: d.secs };
    if (dir === 'less') {
      opt(`Potenza −5% (${W(Math.round(p.pct * 0.95))})`, { ...base, pct: Math.round(p.pct * 0.95) });
      if (p.sets > 1) opt(`${p.sets - 1} serie`, { ...base, sets: p.sets - 1, secs: Math.max(m(45), d.secs - m(p.work + p.rec)) });
      if (p.work - step >= 2) opt(`Serie da ${p.work - step}′`, { ...base, work: p.work - step, secs: Math.max(m(45), d.secs - m(step * p.sets)) });
      opt('Fondo al posto della qualità', { kind: 'endurance', secs: d.secs });
      noBike();
    } else {
      opt(`Potenza +5% (${W(Math.round(p.pct * 1.05))})`, { ...base, pct: Math.round(p.pct * 1.05) });
      opt(`${p.sets + 1} serie`, { ...base, sets: p.sets + 1, secs: d.secs + m(p.work + p.rec) });
      opt(`Serie da ${p.work + step}′`, { ...base, work: p.work + step, secs: d.secs + m(step * p.sets) });
    }
  } else if (k === 'endurance' || k === 'long' || k === 'recovery') {
    const min = Math.round(d.secs / 60);
    if (dir === 'less') {
      if (min - 15 >= 30) opt('15′ in meno', { kind: k, secs: d.secs - m(15) });
      if (min - 30 >= 30) opt('30′ in meno', { kind: k, secs: d.secs - m(30) });
      if (k !== 'recovery') opt('Recupero al posto del fondo', { kind: 'recovery', secs: m(45) });
      noBike();
      opt('Riposo', { kind: 'rest' });
    } else {
      opt('15′ in più', { kind: k === 'recovery' ? 'endurance' : k, secs: d.secs + m(15) });
      opt('30′ in più', { kind: k === 'recovery' ? 'endurance' : k, secs: d.secs + m(30) });
      if (k === 'endurance') opt('Con un lavoro sweet spot', { kind: 'sweetspot', secs: Math.max(d.secs, m(60)) });
    }
  } else if (k === 'openers' && dir === 'less') { noBike(); opt('Riposo', { kind: 'rest' }); }
  return out;
}

// ---------- Scheda "Prossimi 7 giorni" ----------
const WD = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
export function renderPlan(el, plan, { svg = () => '', ftp = null, onEdit = null, onUpload = null, onGoal = null, onDeleteEvent = null, onWeek = null, offset = 0 } = {}) {
  const P = plan.phaseInfo || PHASES[plan.phase];
  const today = sod(Date.now());
  const dayLbl = d => d.date === today ? 'Oggi' : d.date === addDays(today, 1) ? 'Domani' : `${WD[d.wd]} ${new Date(d.date).getDate()}`;
  const open = el._open || {}; // pannello di opzioni aperto: { key, dir }
  // etichetta breve sempre visibile (il perché completo si legge toccando il giorno)
  const tag = d => d.recall ? ' · <span class="pl-tag">richiamo</span>' : d.lowCap || /^Readiness/.test(d.why || '') ? ' · <span class="pl-tag warn">Readiness</span>' : /aggiunta/.test(d.why || '') ? ' · <span class="pl-tag">aggiunta</span>' : '';
  const rows = plan.days.map(d => {
    const key = dayKey(d.date), ed = d.edit, sel = el._sel === key;
    let body, acts = '', okBtn = '';
    if (d.state === 'past') body = `<div class="pl-n muted">Nessuna uscita</div>`;
    else if (d.state === 'done') body = `<div class="pl-n">✓ ${esc(d.name)}</div><div class="pl-s">fatto · ${fmtDur(d.secs)} · ${Math.round(d.tss)} TSS</div>`;
    else if (d.state === 'fixed') {
      body = `<div class="pl-n">📌 ${esc(d.name)}</div><div class="pl-s">già in calendario${d.secs ? ` · ${fmtDur(d.secs)}` : ''}${d.tss ? ` · ${d.tss} TSS` : ''}</div>`;
      // eliminandolo il giorno si libera e la settimana si ricalcola
      // Elimina compare solo toccando la giornata (che si evidenzia)
      if (onDeleteEvent && d.event?.id != null && el._sel === key) okBtn = `<button class="pl-rm" data-delev="${key}" title="Elimina dal calendario" aria-label="Elimina dal calendario"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>Elimina</button>`;
    }
    else if (d.state === 'goal') body = `<div class="pl-n">🏁 ${esc(d.name)}</div><div class="pl-s">obiettivo</div>`;
    else if (d.kind === 'rest') {
      body = `<div class="pl-n muted">Riposo${ed?.skip ? ' · non puoi' : ''}</div>`;
      if (onEdit && sel) acts = ed ? `<button data-undo="${key}">↺ annulla</button>` : `<button data-dir="add" data-k="${key}">+ Aggiungi</button>`;
    } else {
      body = `<div class="pl-n"><span class="pl-k k-${d.kind}">${KIND_NAME[d.kind]}</span> ${esc(d.short)}${ed?.sent ? ' <span class="pl-sent">inviato</span>' : ''}</div>
        ${d.kind === 'strength' ? `<ul class="pl-ex">${d.exercises.map(e => `<li>${esc(e.name)} <b>${esc(e.reps)}</b></li>`).join('')}<li class="pl-rec">Recupero ${d.rec} tra le serie</li></ul>` : svg(d.blocks)}<div class="pl-s">${fmtDur(d.secs)} · ${d.tss} TSS${tag(d)}${ed?.ok ? ' · <b class="pl-tag ok">✓ ok</b>' : ''}${ed?.mod && !ed.sent ? ' · <em>modificato</em>' : ''}</div>${sel && d.why ? `<div class="pl-why">${esc(d.why)}</div>` : ''}`;
      if (onEdit && !ed?.sent && sel) {
        acts = `<button data-dir="less" data-k="${key}">− Troppo</button><button data-dir="more" data-k="${key}">+ Poco</button><button data-skip="${key}">✕ Non posso</button>${ed?.mod ? `<button data-undo="${key}" title="Torna alla proposta" aria-label="Torna alla proposta">↺</button>` : ''}`;
        okBtn = `<button class="pl-okbtn${ed?.ok ? ' on' : ''}" data-ok="${key}" aria-pressed="${!!ed?.ok}" title="${ed?.ok ? 'Confermato: tocca per togliere' : 'Va bene così'}">${ed?.ok ? '✓ OK' : 'OK'}</button>`;
      }
    }
    // Oggi: un allenamento già deciso (in calendario o confermato) che non va d'accordo con la Readiness di oggi
    let warn = '';
    const rd = plan.ready;
    const heavy = d.state === 'fixed' ? (d.hard || d.fk === 'long') : d.state === 'free' && ed && (isQuality(d.kind) || d.kind === 'long');
    if (d.date === today && rd && heavy && (rd.score < 70 || rd.layoff)) {
      const strong = rd.score < 60 || rd.layoff;
      const txt = strong ? `La tua Readiness di oggi (${rd.score}${rd.layoff ? ', rientro da un fermo' : ''}) non si sposa bene con questo allenamento: ti propongo di rigenerare il giorno con un lavoro più leggero.`
        : `Readiness ${rd.score}: non sei al massimo. Puoi rigenerare il giorno con una serie in meno.`;
      const btn = d.state === 'fixed' ? (onDeleteEvent && d.event?.id != null ? `<button class="pl-regen" data-regen-ev="${key}">↻ Rigenera oggi</button>` : '')
        : `<button class="pl-regen" data-undo="${key}">↻ Rigenera oggi</button>`;
      warn = `<div class="ana-note ${strong ? 'warn' : ''} pl-warn">${txt}${d.state === 'fixed' && btn ? ' L’allenamento viene tolto dal calendario e il piano ne propone uno adatto.' : ''} ${btn}</div>`;
    }
    let panel = '';
    if (open.key === key) {
      const list = adjustOptions(d, open.dir, ftp, plan.ctl0);
      const why = list.blocked?.length ? `<small class="pl-limit">Già al limite sostenibile per questo lavoro${list.length ? ' su alcune voci' : ''} (${esc(list.blocked.map(x => x.split(': ')[1]).filter((x, i, a) => a.indexOf(x) === i).join(', '))}).</small>` : '';
      panel = `<div class="pl-opts">${list.map((o, i) => `<button data-opt="${i}"><b>${o.label}</b><small>${esc(o.preview)}</small></button>`).join('')}${list.length || why ? why : '<small>Nessuna modifica possibile.</small>'}<button class="pl-cancel" data-close>Chiudi</button></div>`;
      el._opts = list;
    }
    // pulsanti e opzioni sotto, a tutta larghezza della riga (anche sui telefoni piccoli stanno in una riga)
    // tocco sulla giornata: si evidenzia e compaiono i comandi (come nel calendario)
    const selectable = (d.state === 'fixed' && onDeleteEvent && d.event?.id != null) || (d.state === 'free' && onEdit && !(d.edit?.sent));
    return `<div class="pl-day ${d.state}${d.date < today ? ' past-day' : ''} ${d.kind || ''}${ed?.ok ? ' ok' : ''}${selectable ? ' selectable' : ''}${selectable && sel ? ' sel' : ''}"${selectable ? ` data-day="${key}"` : ''}><div class="pl-d">${dayLbl(d)}</div><div class="pl-b">${body}</div>${okBtn ? `<div class="pl-okc">${okBtn}</div>` : ''}${acts ? `<div class="pl-acts">${acts}</div>` : ''}${warn}${panel}</div>`;
  }).join('');
  const pct = plan.target ? Math.round(plan.total / plan.target * 100) : 0;
  const toSend = plan.days.filter(d => d.state === 'free' && d.kind && d.kind !== 'rest' && !d.edit?.sent);
  const urgent = pct > 115 ? `<div class="ana-note bad">Settimana del ${pct - 100}% sopra il carico giusto: rischio di sovraccarico. Tocca un giorno e riducilo con <b>Troppo</b>.</div>` : '';
  const notes = plan.notes.filter(n => n.text);
  const hasWarn = notes.some(n => n.level === 'warn');
  // date corte su una riga: "17–23 mag" o "28 dic – 3 gen"
  const d0 = new Date(plan.wkStart), d1 = new Date(addDays(plan.wkStart, 6)), mo = d => d.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '');
  const dates = d0.getMonth() === d1.getMonth() ? `${d0.getDate()}–${d1.getDate()} ${mo(d1)}` : `${d0.getDate()} ${mo(d0)} – ${d1.getDate()} ${mo(d1)}`;
  const wkTag = offset < 0 ? '<span class="pl-wtag">passata</span>' : offset > 0 ? '<span class="pl-wtag">provvisoria</span>' : '';
  // totale TSS e "?" sulla riga del titolo della scheda: la riga in grassetto ha tutto lo spazio
  const totHtml = `<span class="pl-tot ${pct > 115 ? 'high' : pct >= 90 || plan.deload ? 'ok' : 'low'}"><b>${plan.total}${hasWarn ? '<i class="pl-dot" title="C’è una nota sulla settimana"></i>' : ''}</b><span>/ ${plan.target} TSS</span></span><a class="pl-help" href="guida.html#piano" target="_blank" rel="noopener" title="Come funziona il Piano" aria-label="Come funziona il Piano">?</a>`;
  const tot = el.parentElement?.querySelector('#planTot');
  if (tot) tot.innerHTML = totHtml;
  const nw = t => `<span class="nw">${t}</span>`;
  el.innerHTML = `<div class="pl-head">
      <div><b>${P.name}${plan.themeName && !plan.deload ? ` · ${plan.themeName}` : ''}</b><span>${nw(`Fitness ${Math.round(plan.ctl0)} → ${Math.round(plan.ctlEnd)}`)} · ${nw(`forma ${plan.tsbEnd >= 0 ? '+' : ''}${Math.round(plan.tsbEnd)}`)}${plan.goal ? ` · ${nw(`${plan.goal.days} gg all'obiettivo`)}` : ''}</span></div>
      ${tot ? '' : totHtml}
    </div>
    ${urgent}
    ${onWeek ? `<div class="pl-nav"><button data-wk="-1" aria-label="Settimana precedente">‹</button><div class="pl-nav-mid"><b>${dates}</b>${wkTag}</div><button data-wk="1" aria-label="Settimana successiva">›</button><button data-wk="0" class="pl-today"${offset ? '' : ' disabled'}>Oggi</button></div>` : ''}
    <div class="pl-list">${rows}</div>
    ${notes.length ? `<div class="pl-notes${el._notes ? ' open' : ''}"><button class="pl-notes-btn" data-notes>ⓘ ${notes.length === 1 ? '1 nota' : `${notes.length} note`} sulla settimana${hasWarn ? ' <i class="pl-dot"></i>' : ''} <span>${el._notes ? '▴' : '▾'}</span></button>${el._notes ? `<div class="pl-notes-body"><p class="hint">${esc(P.text)}</p>${notes.map(n => `<div class="ana-note ${n.level}">${n.text}</div>`).join('')}</div>` : ''}</div>` : ''}
    ${onUpload && toSend.length ? `<button class="primary pl-send" data-send>Carica su intervals (${toSend.length})</button>` : ''}`;
  el.onclick = e => {
    const redraw = () => onEdit?.(null, undefined);
    const b = e.target.closest('button');
    if (!b) { // tocco su una giornata: la seleziona (o deseleziona) e mostra i comandi
      const row = e.target.closest('.pl-day[data-day]');
      if (row) { el._sel = el._sel === row.dataset.day ? null : row.dataset.day; if (el._open?.key !== el._sel) el._open = {}; redraw(); }
      return;
    }
    if (b.dataset.notes != null) { el._notes = !el._notes; redraw(); return; }
    if (b.dataset.dir) { el._open = open.key === b.dataset.k && open.dir === b.dataset.dir ? {} : { key: b.dataset.k, dir: b.dataset.dir }; redraw(); }
    else if (b.dataset.opt != null) { const o = el._opts[+b.dataset.opt]; const k = open.key; el._open = {}; onEdit(k, { ...o.edit, mod: true }); }
    else if (b.dataset.close != null) { el._open = {}; redraw(); }
    else if (b.dataset.ok) {
      el._open = {};
      const k = b.dataset.ok, cur = plan.days.find(d => dayKey(d.date) === k)?.edit || {};
      if (cur.ok) { const { ok, ...rest } = cur; onEdit(k, rest.mod ? rest : null); } // togli la conferma (le modifiche restano)
      else onEdit(k, { ...cur, ...freeze(plan, k), ok: true });
    }
    else if (b.dataset.skip) { el._open = {}; onEdit(b.dataset.skip, { skip: true }); }
    else if (b.dataset.undo) { el._open = {}; onEdit(b.dataset.undo, null); }
    else if (b.dataset.wk != null) { el._open = {}; el._sel = null; onWeek?.(+b.dataset.wk); }
    else if (b.dataset.send != null) onUpload(toSend);
    else if (b.dataset.style) onGoal?.({ style: b.dataset.style });
    else if (b.dataset.regenEv) { const d = plan.days.find(x => dayKey(x.date) === b.dataset.regenEv); if (d?.event) onDeleteEvent(d.event); }
    else if (b.dataset.delev) { el._open = {}; const d = plan.days.find(x => dayKey(x.date) === b.dataset.delev); if (d?.event) onDeleteEvent(d.event); }
  };
}
// "Va bene": il giorno resta com'è anche se domani il piano si ricalcola
function freeze(plan, key) {
  const d = plan.days.find(x => dayKey(x.date) === key);
  return d ? { kind: d.kind, secs: d.secs, ...d.params } : {};
}
