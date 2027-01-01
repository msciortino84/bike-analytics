// Pagina "Piano": abitudini ricavate dallo storico (questo file), obiettivo (analysis.js → goalCard)
// e, nei passi successivi, il piano dei prossimi giorni legato all'obiettivo.
import { stats as wkStats, blocksIF } from './wkedit.js';
import { todayTss } from './readiness.js';
import { guidedEditor, draftGet, draftSet, draftDrop } from './wkguide.js';
import { ico } from './icons.js';
import { exHowHtml } from './exhow.js';
import { timerBtn } from './extimer.js';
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
  const pick = lim => list.filter(a => (a.ifactor ?? 0) > 0 && a.ifactor < lim && (a.movingTime || 0) >= 2700);
  let easy = pick(0.75);
  if (easy.reduce((s, a) => s + a.movingTime, 0) < 3 * 3600) easy = pick(0.8); // poche uscite facili: anche le moderate
  const secs = easy.reduce((s, a) => s + a.movingTime, 0), tss = easy.reduce((s, a) => s + (a.tss || 0), 0);
  return Math.round(Math.min(tph, secs >= 3 * 3600 && tss > 0 ? Math.max(28, Math.min(55, tss / secs * 3600)) : 45));
};
// Quanto TSS reggono le ore, con le sedute del Piano: 2 specifici da circa un'ora e il resto fondo, alla tua intensità
// di fondo (quella delle tue uscite facili, con riscaldamento e defaticamento). Così la scheda Obiettivo conta le ore
// come le riempie il calendario. In pausa (ultime 12 settimane con molte meno ore dello stesso periodo dell'anno
// scorso) ore di base e intensità del fondo vanno verso quelle della stagione scorsa, in proporzione.
export const tssRate = (h, ly) => {
  let base = (h?.weeklySecs || 0) / 3600, z2h = h?.z2PerHour || 45;
  const w = ly?.tph ? offWeight(base, ly) : 0;
  if (w > 0) { base = w * ly.hours + (1 - w) * base; z2h = w * (ly.z2 || z2h) + (1 - w) * z2h; }
  const pct = Math.max(60, Math.min(75, Math.round(100 * Math.sqrt(z2h / 100))));
  const z2 = makeWorkout('endurance', m(120), null, { pct }).tss / 2;
  const q = (makeWorkout('sweetspot', m(60), null).tss + makeWorkout('threshold', m(60), null).tss) / 2;
  const b = Math.max(base, 3), rm = roadMult(h); // fattore strada: TSS all'ora in più con le uscite fuori
  return { tph: Math.round((2 * q + (b - 2) * z2) / b * rm), z2: Math.round(z2 * rm), base: b, season: w >= 0.5, pct, road: rm };
};
// Quanto sei "in pausa" rispetto alla stagione scorsa: 1 con le ore sotto il 40% di quelle dell'anno scorso nello
// stesso periodo, 0 dal 90% in su, in mezzo in proporzione
export const offWeight = (hours, ly) => (ly?.hours > 0 ? Math.max(0, Math.min(1, (0.9 * ly.hours - hours) / (0.5 * ly.hours))) : 0);
// Ore a settimana "automatiche" (quando non le scegli): quelle che fai di solito; in pausa, verso la stagione scorsa.
// Con un obiettivo sono le ore delle settimane di carico: con le settimane di scarico la media resta quella di adesso.
export function autoHours(h, ly, cycle = false) {
  const hc = (h?.weeklySecs || 0) / 3600 || 4, w = offWeight(hc, ly);
  const v = (w * (ly?.hours || 0) + (1 - w) * hc) / (cycle === true ? CYCLE_AVG : cycle || 1); // cycle: true (3+1) o la media del ciclo
  return Math.max(2, cycle ? v : Math.round(v * 2) / 2);
}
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
    hours: secs / 3600 / 13, tss: tss / 13, tph: tss / secs * 3600, z2: z2Of(win, tphOf(win)),
    h0: secsIn(d0, addDays(d0, 28)) / 3600 / 4, h1: secsIn(addDays(d1, -27), addDays(d1, 1)) / 3600 / 4,
  };
}
// Il weekend in pausa: come esci nel weekend in stagione (le 12 settimane prima della stessa data dell'anno scorso),
// in proporzione a quanto sei in pausa (offWeight): nessun salto quando riprendi. Gli altri giorni restano i tuoi.
function blendDay(c, s, w) {
  if (!s || !(s.rides > 0) || !(w > 0)) return c;
  const wc = (1 - w) * (c.freq || 0), ws = w * (s.freq || 0), tot = wc + ws;
  const mix = k => (tot > 0 ? (wc * (c[k] || 0) + ws * (s[k] || 0)) / tot : s[k] || 0);
  const freq = (1 - w) * (c.freq || 0) + w * (s.freq || 0);
  return { ...c, freq, rides: (c.rides || 0) + (s.rides || 0), secs: Math.round(mix('secs')), tss: Math.round(mix('tss')),
    indoor: mix('indoor'), hardShare: mix('hardShare'), qualShare: mix('qualShare'),
    kind: freq >= 0.5 ? 'usual' : freq >= 0.25 ? 'sometimes' : 'rare', long: w >= 0.5 ? !!s.long : !!c.long, season: w };
}
export function planHabits(h, acts, ly) {
  const offW = ly && h?.enough ? offWeight((h.weeklySecs || 0) / 3600, ly) : 0;
  const hs0 = offW > 0 ? habits(acts, { now: addDays(ly.date, 1) }) : null;
  const hs = hs0?.enough ? hs0 : null;
  return { offW, hs, days: (h?.days || []).map((d, i) => (i >= 5 && hs ? blendDay(d, hs.days[i], offW) : d)) };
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
// Workout scritto a mano (✎ Scrivi): vale il testo, nel formato di intervals.icu
export const written = text => { const st = wkStats(text); return { description: text, blocks: st.blocks, secs: st.secs, tss: st.tss, short: `scritto da te · ${fmtDurW(st.secs)}`, written: true }; };
const fmtDurW = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}′`; };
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
// ---------- Stagione verso l'obiettivo: blocchi di carico e scarico, fasi, carico settimanale ----------
// Settimana di scarico dentro la stagione e scarico finale: 60% delle settimane di carico appena fatte
export const DL = 0.6, TAPER = 0.6;
// ciclo 3+1 di riferimento (per convertire le ore della settimana tipo in carico medio)
export const CYCLE = [0.9, 1, 1.1, DL], CYCLE_AVG = CYCLE.reduce((a, b) => a + b, 0) / 4;
// Mesociclo: '3+1' (blocchi a mese, come sempre), '2+1' (blocchi di 3 settimane), 'auto' (dallo storico dell'atleta:
// lo calcola l'app con autoCycle e lo imposta con setAutoCycle). Media del ciclo per le ore delle settimane di carico.
const CYCLE21_AVG = (0.95 + 1.05 + DL) / 3;
let AUTO_CYCLE = { cycle: '3+1', why: '' };
export function setAutoCycle(a) { AUTO_CYCLE = a?.cycle ? a : { cycle: '3+1', why: '' }; }
export const autoCycleInfo = () => AUTO_CYCLE;
export const cycleOf = goal => (goal?.cycle === '2+1' ? '2+1' : goal?.cycle === 'auto' ? AUTO_CYCLE.cycle : '3+1');
// Cambio di mesociclo a stagione iniziata (scelto da te o dall'automatico): vale da questa settimana. Si annota il ciclo
// che valeva fino a qui; più cambi nella stessa settimana contano come uno solo (e tornando al ciclo di prima si annulla).
export function noteCycleChange(oldGoal, newGoal, now = Date.now()) {
  const thisMon = isoD(mondayOf(now)), hist = (Array.isArray(oldGoal?.cycleHist) ? oldGoal.cycleHist : []).filter(h => h.until < thisMon);
  if (!oldGoal?.start || thisMon <= oldGoal.start) return [];
  const wasThisWeek = (oldGoal.cycleHist || []).find(h => h.until === thisMon);
  const before = wasThisWeek ? wasThisWeek.cycle : cycleOf(oldGoal);
  return before !== cycleOf(newGoal) ? [...hist, { until: thisMon, cycle: before }] : hist;
}
export const cycleAvgOf = goal => (cycleOf(goal) === '2+1' ? CYCLE21_AVG : CYCLE_AVG);
// carico delle settimane di un blocco rispetto al livello (settimana al 100%) e progressione dei lavori (0–2),
// per blocchi di 1, 2, 3 o 4 settimane di carico
const BLOCK_F = { 1: [1], 2: [0.95, 1.05], 3: [0.9, 1, 1.1], 4: [0.9, 0.97, 1.03, 1.1] };
const BLOCK_Q = { 1: [2], 2: [1, 2], 3: [0, 1, 2], 4: [0, 1, 2, 2] };
const round5 = x => Math.round(x / 5) * 5;
const m = min => min * 60;
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// Scarico finale allineato alle settimane (lunedì–domenica): con l'obiettivo da venerdì a domenica è la settimana
// dell'obiettivo; da lunedì a giovedì comincia il lunedì della settimana prima (7–10 giorni)
const taperFromOf = gd => { const gw = mondayOf(gd); return (new Date(gd).getDay() + 6) % 7 >= 4 ? gw : addDays(gw, -7); };
// Blocchi a mese: la settimana che contiene l'1 apre il mese (conta il mese della domenica). Mesi da 4 settimane
// 3+1, da 5 settimane 4+1: lo scarico è sempre l'ultima settimana del mese. Un inizio a metà mese di 1–2 settimane si
// unisce al mese dopo; l'ultimo mese porta allo scarico finale senza scarico (se resta 1 settimana si unisce al mese
// prima). Mai più di 4 settimane di carico di fila.
const splitRun = c => (c <= 5 ? [Math.max(1, c - 1)] : c === 6 ? [2, 2] : [3, ...splitRun(c - 4)]); // settimane → blocchi che finiscono con lo scarico
const finalRun = c => (c <= 4 ? [c] : c === 5 ? [2, 2] : [...splitRun(c - 3), 3]); // ultimo tratto: finisce nello scarico finale
function monthLens(gStart, N) {
  if (N <= 0) return [];
  const sizes = [];
  for (let i = 0, key = null; i < N; i++) {
    const k = new Date(addDays(gStart, 7 * i + 6)).getMonth();
    if (k === key) sizes[sizes.length - 1]++; else { sizes.push(1); key = k; }
  }
  if (sizes.length >= 2 && sizes[0] <= 2) sizes.splice(0, 2, sizes[0] + sizes[1]);
  if (sizes.length >= 2 && sizes[sizes.length - 1] === 1) sizes.splice(-2, 2, sizes[sizes.length - 2] + 1);
  const fin = sizes.pop();
  return [...sizes.flatMap(splitRun), ...finalRun(fin)];
}
// La stagione: dalla settimana in cui hai fissato l'obiettivo, blocchi a mese di carico e scarico, poi lo scarico finale e
// una settimana di transizione dopo l'obiettivo. Le fasi seguono i blocchi: l'ultimo è Specifica, prima la
// Costruzione (circa il 40% dei blocchi, da 1 a 3), il resto Base.
// Scarichi anticipati dall'atleta (lunedì delle settimane, 'AAAA-MM-GG'): la settimana diventa di scarico e il
// mesociclo riparte dalla settimana dopo. Li imposta l'app (sincronizzati come le altre personalizzazioni).
let DELOADS = [];
export function setDeloads(list) { DELOADS = (Array.isArray(list) ? list : []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)); }
// Settimane di carico decise da te al posto di uno scarico previsto: lo scarico passa alla settimana dopo
let NODL = [];
export function setNoDeloads(list) { NODL = (Array.isArray(list) ? list : []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)); }
const monK = k => mondayOf(new Date(k + 'T12:00:00').getTime());
const noDlT = () => [...new Set(NODL.map(monK))];
// scarichi decisi da te: anticipati o aggiunti, più quelli spostati da una settimana fatta di carico
function forcedList() {
  const nd = noDlT();
  return [...new Set([...DELOADS.map(monK), ...nd.map(t => addDays(t, 7))])].filter(t => !nd.includes(t)).sort((a, b) => a - b);
}
export const forcedDeload = ws => forcedList().includes(ws);
// uno scarico previsto fatto di carico: continua il blocco (una settimana in più, al massimo 4 di fila nei fattori)
function applyNoDl(weeks) {
  const nd = noDlT();
  if (!nd.length) return;
  weeks.forEach((w, i) => {
    if (!nd.includes(w.ws) || w.type !== 'deload' || w.post) return;
    const p = weeks[i - 1], pl = p?.type === 'load', j = pl ? Math.min(3, p.j + 1) : 0, L = Math.max(j + 1, pl ? p.L : 1);
    const { forced, ...rest } = w;
    weeks[i] = { ...rest, type: 'load', userLoad: true, j, L, factor: BLOCK_F[L][j], posQ: BLOCK_Q[L][j] };
  });
}
// 2+1: blocchi di 2 settimane di carico e 1 di scarico; l'ultimo tratto (verso lo scarico finale) ha 2 o 3 settimane
// di carico. Se le settimane non tornano, il primo blocco ha 3 settimane di carico (mai più di 4 di fila).
function lens21(N) {
  if (N <= 0) return [];
  if (N <= 3) return [N];
  if (N % 3 === 2) return [...Array((N - 2) / 3).fill(2), 2];
  if (N % 3 === 0) return [...Array((N - 3) / 3).fill(2), 3];
  return N === 4 ? [4] : [3, ...Array((N - 7) / 3).fill(2), 3];
}
// settimane da start a taperFrom: carico (j di L) e scarico alla fine di ogni blocco tranne l'ultimo.
// carry: settimane di carico già fatte nel blocco in corso (cambio di mesociclo a metà blocco): il primo blocco le conta
function runWeeks(start, taperFrom, cyc = '3+1', carry = 0) {
  const N = Math.max(0, Math.round((taperFrom - start) / (7 * D)));
  if (carry > 0 && N > 0) { // si finisce il blocco in corso con il nuovo ciclo (o si scarica subito), poi si riparte
    const L = cyc === '2+1' ? 2 : 3, out = [];
    for (let j = carry; j < L; j++) out.push({ type: 'load', j, L });
    if (N - out.length <= 1) { // vicino allo scarico finale: carico fino a lì, senza scarico in mezzo
      const Lt = Math.min(4, carry + N);
      return Array.from({ length: N }, (_, i) => ({ type: 'load', j: Math.min(carry + i, Lt - 1), L: Lt }));
    }
    out.push({ type: 'deload', j: Math.max(L, carry), L: Math.max(L, carry) });
    return [...out, ...runWeeks(addDays(start, 7 * out.length), taperFrom, cyc)];
  }
  const lens = cyc === '2+1' ? lens21(N) : monthLens(start, N), out = [];
  lens.forEach((L, b) => { for (let j = 0; j < L; j++) out.push({ type: 'load', j, L }); if (b < lens.length - 1) out.push({ type: 'deload', j: L, L }); });
  return out;
}
export function season(goal, now = Date.now()) {
  if (!goal?.date) return null;
  const gd = sod(new Date(goal.date + 'T00:00:00').getTime());
  const taperFrom = taperFromOf(gd), wk = mondayOf(now);
  const gStart = Math.min(goal.start ? mondayOf(new Date(goal.start + 'T12:00:00').getTime()) : wk, taperFrom);
  const N = Math.max(0, Math.round((taperFrom - gStart) / (7 * D)));
  const mon = k => mondayOf(new Date(k + 'T12:00:00').getTime());
  // mesociclo: quello scelto; se l'hai cambiato a stagione iniziata, prima di ogni cambio vale quello di allora
  // (cycleHist: [{ until: lunedì del cambio, cycle: il ciclo fino a lì }])
  const cycNow = cycleOf(goal);
  const hist = (Array.isArray(goal.cycleHist) ? goal.cycleHist : []).map(h => ({ t: mon(h.until), cycle: h.cycle === '2+1' ? '2+1' : '3+1' }))
    .filter(h => h.t > gStart).sort((a, b) => a.t - b.t);
  let cyc = hist.length ? hist[0].cycle : cycNow;
  // scarichi anticipati: fino a lì i blocchi come erano, poi lo scarico, poi i blocchi ripartono dalla settimana dopo
  const events = forcedList().filter(t => t >= gStart && t < taperFrom).map(t => ({ t, dl: true }));
  hist.forEach((h, i) => { if (h.t < taperFrom) events.push({ t: h.t, cyc: hist[i + 1]?.cycle ?? cycNow }); });
  events.sort((a, b) => a.t - b.t || (a.cyc ? -1 : 1));
  const seq = [];
  let s0 = gStart, carry = 0;
  const trail = () => { let r = 0; for (let i = seq.length - 1; i >= 0 && seq[i].type === 'load'; i--) r++; return r; };
  for (const ev of events) {
    if (ev.t < s0) continue;
    const k = Math.round((ev.t - s0) / (7 * D));
    seq.push(...runWeeks(s0, taperFrom, cyc, carry).slice(0, k));
    if (ev.dl) { const run = trail(); seq.push({ type: 'deload', j: run, L: Math.max(1, run), forced: true }); s0 = addDays(ev.t, 7); carry = 0; }
    else { carry = trail(); s0 = ev.t; cyc = ev.cyc; }
  }
  seq.push(...runWeeks(s0, taperFrom, cyc, carry));
  const lens = [];
  seq.forEach((e, i) => { if (e.type === 'load') { if (i === 0 || seq[i - 1].type !== 'load') lens.push(0); lens[lens.length - 1]++; } });
  const last = lens.length - 1;
  let nBuild = last >= 1 ? Math.max(1, Math.min(3, Math.round(0.4 * last))) : 0;
  if (cycNow === '2+1' && last >= 1) { // Costruzione: circa le stesse settimane che avrebbe con il 3+1, a blocchi interi
    const l31 = monthLens(gStart, N), last31 = l31.length - 1, nb31 = last31 >= 1 ? Math.max(1, Math.min(3, Math.round(0.4 * last31))) : 0;
    const wB = l31.slice(last31 - nb31, last31).reduce((x, L) => x + L + 1, 0);
    let acc = 0; nBuild = 0;
    for (let b = last - 1; b >= 0 && acc < wB - 1; b--) { acc += lens[b] + 1; nBuild++; }
    nBuild = Math.max(1, Math.min(last, nBuild));
  }
  const weeks = [], mis = {};
  let ws = gStart, b = -1, phase = 'base', mi = 0;
  seq.forEach((e, i) => {
    if (e.type === 'load' && (i === 0 || seq[i - 1].type !== 'load')) {
      b++; phase = b === last ? 'specific' : b >= last - nBuild ? 'build' : 'base'; mi = mis[phase] = (mis[phase] ?? -1) + 1;
    }
    if (e.type === 'load') weeks.push({ ws, type: 'load', phase, block: b, j: e.j, L: e.L, mi, factor: BLOCK_F[e.L][e.j], posQ: BLOCK_Q[e.L][e.j] });
    else weeks.push({ ws, type: 'deload', phase, block: Math.max(0, b), j: e.j, L: e.L, mi, factor: DL, posQ: null, ...(e.forced ? { forced: true } : {}) });
    ws = addDays(ws, 7);
  });
  for (let t = taperFrom; t <= gd; t = addDays(t, 7)) weeks.push({ ws: t, type: 'taper', phase: 'taper', L: lens[last] || 1, factor: TAPER });
  weeks.push({ ws: addDays(mondayOf(gd), 7), type: 'transition', phase: 'transition', factor: 0.5 });
  applyNoDl(weeks);
  const byWs = new Map(weeks.map(w => [w.ws, w]));
  return { gd, taperFrom, gStart, N, lens, weeks, cycle: cycNow, at: t => byWs.get(mondayOf(t)) || null };
}

// Blocco di carico in corso (per «Tipo di lavoro»): dal lunedì della prima settimana di carico del blocco fino a oggi,
// scarico compreso se ci sei dentro. Con meno di 7 giorni fatti vale il blocco prima, intero (carico + scarico).
// Senza stagione o fuori dai blocchi (scarico finale, transizione): null
export function blockWindow(goal, now = Date.now()) {
  const s = yearMode(goal) ? seasonYear(goal, now) : season(goal, now);
  const W = s?.weeks || [], wk = mondayOf(now);
  const i = W.findIndex(w => w.ws === wk);
  if (i < 0 || !['load', 'deload'].includes(W[i].type)) return null;
  const startOf = k => { let a = k; if (W[a].type === 'deload') a--; while (a > 0 && W[a - 1].type === 'load') a--; return a; }; // prima settimana di carico
  const desc = (a, e) => { const nl = W.slice(a, e + 1).filter(w => w.type === 'load').length, dl = W[e]?.type === 'deload';
    return { nLoad: Math.max(nl, 1), cyc: `${Math.max(W[a].L || nl, nl, 1)}+1`, deload: dl }; };
  let a = startOf(i);
  if (a < 0 || W[a].type !== 'load') return null;
  if (now - W[a].ws >= 7 * D) { const d = desc(a, i); return { from: W[a].ws, to: addDays(wk, 7), cyc: d.cyc, week: W[i].type === 'deload' ? 'scarico' : `${i - a + 1}ª settimana di carico` }; }
  // blocco appena iniziato: quello prima, dal primo carico fino alla fine del suo scarico
  const e = a - 1;
  if (e < 0 || W[e].type !== 'deload') return null;
  const a2 = startOf(e);
  if (a2 < 0 || W[a2].type !== 'load') return null;
  return { from: W[a2].ws, to: addDays(W[e].ws, 7), cyc: desc(a2, e).cyc, week: 'blocco precedente', prev: true };
}

// ---------- Anno a periodi ----------
// Alternativa alla stagione «dalla gara»: una tabella con una riga per mese (periodo, lavoro principale, intensità in %
// della FTP, volume in % delle ore abituali), salvata nell'obiettivo (goal.year, per mese di calendario: 0 = gennaio)
// e scelta con goal.season = 'year'. Dentro ogni periodo i blocchi del mesociclo, ognuno chiuso dallo scarico; in
// Transizione niente scarichi programmati.
export const YEAR_P = { base: 'Base', build: 'Build', race: 'Racing', tr: 'Transizione' };
export const YEAR_W = { forza: 'Forza', soglia: 'Soglia', vo2: 'Fuori soglia', gare: 'Gare', mant: 'Mantenimento', free: 'A sensazione' };
export const YEAR_BASE = [
  { p: 'base', w: 'forza', pct: 90, vol: 100 }, { p: 'build', w: 'soglia', pct: 100, vol: 105 }, { p: 'build', w: 'soglia', pct: 105, vol: 110 },
  { p: 'build', w: 'vo2', pct: 115, vol: 110 }, { p: 'race', w: 'gare', pct: null, vol: 100 }, { p: 'race', w: 'gare', pct: null, vol: 100 },
  { p: 'race', w: 'gare', pct: null, vol: 95 }, { p: 'race', w: 'mant', pct: 105, vol: 105 }, { p: 'tr', w: 'free', pct: null, vol: 75 },
  { p: 'tr', w: 'free', pct: null, vol: 60 }, { p: 'base', w: 'forza', pct: 70, vol: 80 }, { p: 'base', w: 'forza', pct: 80, vol: 90 },
];
// limiti delle celle: intensità per lavoro, volume 30–150%
export const YEAR_PCT = { forza: [60, 100], soglia: [91, 105], vo2: [105, 125], mant: [91, 110], gare: [91, 105] };
export const yearMode = goal => goal?.season === 'year';
// Gara obiettivo dentro l'anno (facoltativa, goal.yGoal = { name, date }): conta da 6 giorni dopo fino a 400 giorni prima
export function yearGoal(goal, now = Date.now()) {
  const y = goal?.yGoal;
  if (!yearMode(goal) || !y?.date || !/^\d{4}-\d{2}-\d{2}$/.test(y.date)) return null;
  const gd = sod(new Date(y.date + 'T00:00:00').getTime()), d = Math.round((gd - sod(now)) / D);
  return d >= -6 && d <= 400 ? { name: y.name || '', gd, taperFrom: taperFromOf(gd), post: addDays(mondayOf(gd), 7) } : null;
}
export const yearRows = goal => Array.from({ length: 12 }, (_, i) => {
  const r = { ...YEAR_BASE[i], ...(Array.isArray(goal?.year) && goal.year[i] ? goal.year[i] : {}) };
  if (!YEAR_P[r.p]) r.p = YEAR_BASE[i].p;
  if (!YEAR_W[r.w]) r.w = YEAR_BASE[i].w;
  const L = YEAR_PCT[r.w];
  r.pct = !L || (r.pct == null && r.w === 'gare') ? null : Math.max(L[0], Math.min(L[1], Math.round(+r.pct || L[0])));
  r.vol = Math.max(30, Math.min(150, Math.round(+r.vol || 100)));
  return r;
});
const monthOfWeek = ws => new Date(addDays(ws, 6)).getMonth(); // la settimana conta nel mese della sua domenica
// N settimane di un periodo: blocchi del mesociclo, ognuno con il suo scarico. 3+1 a mese come nella stagione
// (4+1 nei mesi da 5 settimane); 2+1 a blocchi di 3 settimane, le settimane in più allungano i primi blocchi.
function yearRun(start, N, cyc) {
  if (N <= 0) return [];
  if (N === 1) return [{ type: 'load', j: 0, L: 1 }];
  let lens;
  if (cyc === '2+1') {
    const k = Math.floor(N / 3); let r = N % 3;
    lens = k ? Array(k).fill(2) : [N - 1];
    for (let i = 0; k && r > 0; i = (i + 1) % lens.length) { if (lens[i] < 4) { lens[i]++; r--; } }
  } else {
    const sizes = [];
    for (let i = 0, key = null; i < N; i++) { const k = monthOfWeek(addDays(start, 7 * i)); if (k === key) sizes[sizes.length - 1]++; else { sizes.push(1); key = k; } }
    if (sizes.length >= 2 && sizes[0] <= 2) sizes.splice(0, 2, sizes[0] + sizes[1]);
    if (sizes.length >= 2 && sizes[sizes.length - 1] <= 2) sizes.splice(-2, 2, sizes[sizes.length - 2] + sizes[sizes.length - 1]);
    lens = sizes.flatMap(splitRun);
  }
  const out = [];
  lens.forEach(L => { for (let j = 0; j < L; j++) out.push({ type: 'load', j, L }); out.push({ type: 'deload', j: L, L }); });
  return out;
}
export function seasonYear(goal, now = Date.now()) {
  const rows = yearRows(goal), cyc = cycleOf(goal), wk = mondayOf(now);
  const per = ws => rows[monthOfWeek(ws)].p;
  // si parte dall'inizio del periodo in corso 6 mesi fa: i blocchi non cambiano col passare dei giorni
  let s0 = addDays(wk, -26 * 7);
  for (let i = 0; i < 60 && per(addDays(s0, -7)) === per(s0); i++) s0 = addDays(s0, -7);
  const end = addDays(wk, 60 * 7), runs = [];
  for (let t = s0; t < end; t = addDays(t, 7)) { const p = per(t); if (runs.length && runs[runs.length - 1].p === p) runs[runs.length - 1].n++; else runs.push({ p, t, n: 1 }); }
  const forcedT = forcedList();
  // gara obiettivo: scarico finale (7–10 giorni prima, come nella stagione dalla gara), la settimana della gara, poi una
  // settimana di recupero; dopo, i blocchi ripartono
  const yg = yearGoal(goal, now), special = new Map();
  if (yg) { for (let t = yg.taperFrom; t <= yg.gd; t = addDays(t, 7)) special.set(t, 'taper'); special.set(yg.post, 'post'); }
  const stops = [...new Set([...forcedT, ...special.keys()])].sort((a, b) => a - b);
  const weeks = [], mis = {};
  let block = -1;
  for (const r of runs) {
    const rEnd = addDays(r.t, 7 * r.n);
    if (r.p === 'tr') {
      for (let i = 0; i < r.n; i++) { const ws = addDays(r.t, 7 * i), row = rows[monthOfWeek(ws)];
        weeks.push(special.get(ws) === 'taper' ? { ws, type: 'taper', phase: 'taper', j: 0, L: 3, factor: TAPER, posQ: null, row }
          : special.get(ws) === 'post' ? { ws, type: 'deload', post: true, phase: 'yfree', j: 0, L: 1, factor: DL, posQ: null, row }
          : forcedT.includes(ws) ? { ws, type: 'deload', forced: true, phase: 'yfree', j: 0, L: 1, factor: DL, posQ: null, row } : { ws, type: 'free', phase: row.w === 'free' ? 'yfree' : 'ytr', factor: 1, posQ: 1, j: 0, L: 1, row }); }
      continue;
    }
    // scarichi anticipati: fino a lì i blocchi come erano, poi lo scarico, poi i blocchi ripartono
    const seq = []; let s = r.t;
    const trail = () => { let n = 0; for (let i = seq.length - 1; i >= 0 && seq[i].type === 'load'; i--) n++; return n; };
    for (const f of stops.filter(t => t >= r.t && t < rEnd)) {
      if (f < s) continue;
      const k = Math.round((f - s) / (7 * D)), sp = special.get(f);
      seq.push(...yearRun(s, Math.round((rEnd - s) / (7 * D)), cyc).slice(0, k));
      const run = trail();
      if (sp === 'taper') { // lo scarico prima dello scarico finale diventa carico: niente due settimane leggere di fila
        if (seq.length && seq[seq.length - 1].type === 'deload' && !seq[seq.length - 1].forced) { const L = Math.min(4, seq[seq.length - 1].L + 1); seq[seq.length - 1] = { type: 'load', j: L - 1, L }; }
        seq.push({ type: 'taper', j: 0, L: Math.max(1, Math.min(4, trail() || 3)) });
      } else seq.push({ type: 'deload', j: run, L: Math.max(1, run), ...(sp === 'post' ? { post: true } : { forced: true }) });
      s = addDays(f, 7);
    }
    seq.push(...yearRun(s, Math.round((rEnd - s) / (7 * D)), cyc));
    // ogni blocco prende la riga del mese che sta a metà del blocco (il cambio di intensità cade sul blocco più vicino)
    let i = 0;
    while (i < seq.length) {
      let e = i; while (e < seq.length && seq[e].type === 'load') e++;
      while (e < seq.length && seq[e].type === 'taper') e++;
      if (e < seq.length && seq[e].type === 'deload') e++;
      if (e === i) e = i + 1; // scarico anticipato senza carico prima
      const ws0 = addDays(r.t, 7 * i), mid = addDays(ws0, 7 * Math.floor((e - i - 1) / 2)), rm = monthOfWeek(mid), row = rows[rm];
      const phase = row.w === 'free' ? 'yfree' : 'y' + r.p, rot = yearRot(rows, rm, mid);
      block++; const mi = mis[phase] = (mis[phase] ?? -1) + 1;
      for (let k = i; k < e; k++) {
        const x = seq[k], ws = addDays(r.t, 7 * k);
        if (x.type === 'load') weeks.push({ ws, type: 'load', phase, block, j: x.j, L: x.L, mi, rot, factor: BLOCK_F[x.L][x.j], posQ: BLOCK_Q[x.L][x.j], row });
        else if (x.type === 'taper') weeks.push({ ws, type: 'taper', phase: 'taper', block, j: 0, L: x.L, mi, rot, factor: TAPER, posQ: null, row });
        else weeks.push({ ws, type: 'deload', phase, block, j: x.j, L: x.L, mi, rot, factor: DL, posQ: null, row, ...(x.forced ? { forced: true } : {}), ...(x.post ? { post: true } : {}) });
      }
      i = e;
    }
  }
  applyNoDl(weeks);
  const byWs = new Map(weeks.map(w => [w.ws, w]));
  return { year: true, rows, weeks, cycle: cyc, goal: yg, taperFrom: yg?.taperFrom ?? null, gd: yg?.gd ?? null, at: t => byWs.get(mondayOf(t)) || null };
}
// Fitness prevista sull'anno (scheda Obiettivo): settimana per settimana con le stesse regole del Piano (volume del mese
// in ore, blocchi al 90–110%, scarico al 60%, transizione facile, scarico finale prima della gara), dentro la rampa e la
// crescita graduale. Parte da questo lunedì: i giorni già passati con il carico vero.
// Le gare in calendario contano come nel Piano: con la gara la settimana arriva almeno al carico della gara più circa
// metà di quello previsto (le altre uscite si accorciano), e con una gara A il previsto scende di un terzo.
export function yearProjection(goal, { pmc = [], rate, hours, capH = Infinity, weeks = 52, now = Date.now(), events = [] }) {
  const S = seasonYear(goal, now), today = sod(now), ws0 = mondayOf(now);
  const st = weekState(pmc, ws0), act = new Map((pmc || []).map(x => [sod(x.date), x.load || 0]));
  let c = st.c, hist = st.recent.slice(), block = [], prev = [];
  const out = [], wk = [], races = [];
  const raceEv = (events || []).filter(e => /RACE/.test(e.category || '') && sod(e.date) >= today && sod(e.date) !== S.goal?.gd);
  const loadOf = e => e.load > 0 ? e.load : e.duration > 0 ? Math.round(e.duration / 3600 * 70) : 120;
  for (let k = 0; k < weeks; k++) {
    const ws = addDays(ws0, 7 * k), w = S.at(ws);
    if (!w) break;
    const h = Math.min(hours * w.row.vol / 100, capH);
    let T;
    if (w.type === 'load') { if (w.j === 0) block = []; T = Math.min(weekTss(h, rate) * w.factor, rampCap(c, SAFE_RAMP), relCap(hist, c)); block.push(T); }
    else if (w.type === 'deload') { T = DL * (block.length ? mean(block) : mean(hist.slice(-(w.L || 3))) || 7 * c); if (block.length) prev = block; block = []; }
    else if (w.type === 'taper') T = TAPER * (block.length ? mean(block) : prev.length ? mean(prev) : mean(hist) || 7 * c);
    else T = Math.min(h * (rate.z2 || 45), relCap(hist, c));
    const rw = raceEv.filter(e => sod(e.date) >= ws && sod(e.date) < addDays(ws, 7));
    if (rw.length) {
      if (w.type === 'load' && rw.some(e => /RACE_A/.test(e.category || ''))) { T *= 0.7; if (block.length) block[block.length - 1] = T; }
      T = Math.max(T, rw.reduce((x, e) => x + loadOf(e), 0) + 0.55 * T);
      for (const e of rw) races.push({ t: sod(e.date), name: e.name || 'Gara', a: /RACE_A/.test(e.category || '') });
    }
    let done = 0, left = 0;
    for (let i = 0; i < 7; i++) { const t = addDays(ws, i); if (t < today) done += act.get(t) || 0; else left++; }
    const per = left ? Math.max(0, T - done) / left : 0;
    for (let i = 0; i < 7; i++) { const t = addDays(ws, i); c += ((t < today ? act.get(t) || 0 : per) - c) * (1 - A42); if (t >= today) out.push({ t, c, p: w.type === 'taper' ? 'taper' : w.row.p }); }
    wk.push({ ws, type: w.type, T, p: w.row.p });
    hist = [...hist.slice(1), T];
  }
  return { out, weeks: wk, goal: S.goal, races };
}
const gDateOf = S => S?.goal?.gd ?? null;
// I due specifici della settimana dal lavoro del mese: [tipo, variante, { % FTP, in salita }]
// Specifici dell'anno a rotazione: dentro un mese la stessa struttura (cresce nelle settimane del blocco); nei mesi di
// fila con lo stesso lavoro ogni mese una struttura diversa, quella usata meno di recente, e il primo mese parte dalla
// classica. In ogni coppia un lavoro continuo e uno frazionato. wk.rot = quanti mesi prima, di fila, con lo stesso lavoro
export const YEAR_ROT = {
  forza: [['torque', 'steady'], ['sfr', 'surges'], ['progressive', 'forza']],
  soglia: [['steady', 'overunder'], ['descending', 'crisscross'], ['torque', 'pyramid']],
  vo2: [['steady', '3015'], ['long8', '4020'], ['pyramid', '3030']],
  mant: [['steady', 'steady'], ['overunder', '3015'], ['descending', '4020']],
  gare: [['steady', 'steady'], ['crisscross', '3030'], ['overunder', '3015']],
};
function yearSessions(r, wk) {
  const p = r.pct, R = YEAR_ROT[r.w], [a, b] = R ? R[(wk?.rot || 0) % R.length] : [];
  if (r.w === 'forza') {
    const q = p || 80, k = q <= 90 ? 'tempo' : q <= 95 ? 'sweetspot' : 'threshold';
    const k2 = q < 80 ? ['tempo', 80] : q < 88 ? ['sweetspot', 88] : ['sweetspot', Math.min(93, q)];
    return [[k, a, a === 'torque' ? { pct: q, climb: (wk.j ?? wk.mi ?? 0) % 2 === 1 } : { pct: q }], [k2[0], b, { pct: k2[1] }]];
  }
  if (r.w === 'soglia') return [['threshold', a, { pct: p || 100 }], ['threshold', b, { pct: p || 100 }]];
  // 4×8′: un po' sotto il 5×4′ (105–108%), più tempo in zona
  if (r.w === 'vo2') return [['vo2', a, { pct: a === 'long8' ? Math.max(105, Math.min(108, (p || 115) - 7)) : p || 115 }], ['vo2', b, { pct: p || 115 }]];
  if (r.w === 'mant') return [['threshold', a, { pct: Math.min(105, p || 105) }], ['vo2', b, { pct: Math.max(110, Math.min(120, (p || 105) + 10)) }]];
  if (r.w === 'gare') return [['threshold', a, { pct: p ? Math.min(105, p) : 100 }], ['vo2', b, { pct: 115 }]];
  return null;
}
// Da quanti mesi, di fila, la tabella ha lo stesso lavoro del mese m (0 = il primo); tutto l'anno uguale: il mese stesso
const yearRot = (rows, m, ws) => {
  let k = 0;
  while (k < 11 && rows[(m + 11 - k) % 12].w === rows[m].w) k++;
  if (k < 11) return k;
  const d = new Date(addDays(ws, 6));
  return d.getFullYear() * 12 + d.getMonth();
};

// Mesociclo automatico, dallo storico dell'atleta. Per ogni scarico fatto davvero negli ultimi 6 mesi (settimana con
// almeno il 30% di carico in meno della media delle 2 prima, che deve essere di almeno 150 TSS) guarda se a fine
// settimana l'atleta è tornato ai suoi valori «da riposato», cioè le sue settimane migliori dei 6 mesi prima:
//   FC a riposo: media di ven–dom non oltre 3 bpm sopra il 10% più basso delle sue medie di 7 giorni;
//   HRV: media (geometrica) di mer–dom non sotto il 10% più alto delle sue medie di 7 giorni, meno 0,75 deviazioni;
//   sensazioni di ven–dom non «così così» o peggio in media.
// Basta un segnale non rientrato e lo scarico conta come «non recuperato». Contano gli ultimi 4 scarichi con i dati.
// 2+1 se: 2 o più scarichi anticipati negli ultimi 90 giorni; oppure 2 dei 4 scarichi dopo almeno 3 settimane di carico
// non recuperati; oppure 2 dei 4 non recuperati già dopo 2 settimane. Altrimenti 3+1. Gli scarichi dopo 2 settimane
// recuperati non riportano al 3+1 finché restano quelli falliti dopo 3 settimane (niente altalena); usciti quelli dai
// 6 mesi, si riprova il 3+1. Limite: chi non è mai stato riposato in 6 mesi non ha un riferimento (restano gli scarichi
// anticipati dai segnali di fatica).
export function autoCycle({ pmc = [], deloads = [], wellness = [], feel = {}, now = Date.now() } = {}) {
  const today = sod(now), wk0 = mondayOf(today);
  const recentForced = (deloads || []).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && mondayOf(new Date(k + 'T12:00:00').getTime()) > addDays(wk0, -91)).length;
  if (recentForced >= 2) return { cycle: '2+1', why: `negli ultimi 3 mesi hai anticipato lo scarico ${recentForced} volte` };
  const byDay = new Map((pmc || []).map(x => [sod(x.date), x]));
  const wDay = new Map(); for (const w of wellness || []) wDay.set(sod(w.date), w);
  const vals = (from, to, f) => { const out = []; for (let t = from; t <= to; t = addDays(t, 1)) { const v = f(wDay.get(t), t); if (v != null) out.push(v); } return out; };
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const rhr = w => (w?.restingHR >= 30 && w.restingHR <= 90 ? w.restingHR : null);
  const lnv = w => (w?.hrv > 0 ? Math.log(w.hrv) : null);
  const fv = (w, t) => feel?.[isoD(t)] || null;
  const weeks = [];
  for (let k = 26 + 6; k >= 1; k--) {
    const ws = addDays(wk0, -7 * k);
    let load = 0; for (let i = 0; i < 7; i++) load += byDay.get(addDays(ws, i))?.load || 0;
    weeks.push({ ws, load });
  }
  // esito di uno scarico: true recuperato, false no, null senza dati
  const recovered = (ws) => {
    // riferimento «da riposato»: le tue settimane migliori dei 6 mesi prima (10% più basso delle medie di 7 giorni di
    // FC a riposo, 10% più alto per l'HRV)
    const r0 = addDays(ws, -182), r1 = addDays(ws, -1), out = [];
    const roll = f => { const m = []; for (let t = r0; t <= addDays(r1, -6); t = addDays(t, 1)) { const v = vals(t, addDays(t, 6), f); if (v.length >= 4) m.push(avg(v)); } return m.sort((a, b) => a - b); };
    const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
    const rR = roll(rhr), rE = vals(addDays(ws, 4), addDays(ws, 6), rhr);
    if (rR.length >= 30 && rE.length >= 2) out.push(avg(rE) <= q(rR, 0.1) + 3 ? null : 'FC a riposo');
    const lR = roll(lnv), lAll = vals(r0, r1, lnv), lE = vals(addDays(ws, 2), addDays(ws, 6), lnv);
    if (lR.length >= 30 && lE.length >= 3) { const m = avg(lAll), sd = Math.sqrt(avg(lAll.map(x => (x - m) ** 2))) || 0.1; out.push(avg(lE) >= q(lR, 0.9) - 0.75 * sd ? null : 'HRV'); }
    const fE = vals(addDays(ws, 4), addDays(ws, 6), fv);
    if (fE.length >= 2) out.push(avg(fE) > 2 ? null : 'sensazioni');
    if (!out.length) return null;
    const bad = out.filter(Boolean);
    return bad.length ? { ok: false, bad } : { ok: true };
  };
  const res = [];
  for (let i = 6; i < weeks.length; i++) {
    if (i < weeks.length - 26) continue;
    const ref = (weeks[i - 1].load + weeks[i - 2].load) / 2, w = weeks[i];
    if (ref < 150 || w.load > 0.7 * ref) continue;
    let n = 0; for (let j = i - 1; j >= 0 && weeks[j].load >= 0.75 * ref && n < 6; j--) n++;
    if (n < 2) continue;
    res.push({ n, r: recovered(w.ws) });
  }
  const ev3 = res.filter(x => x.n >= 3 && x.r).slice(-4), bad3 = ev3.filter(x => !x.r.ok);
  const bad2 = res.filter(x => x.n === 2 && x.r).slice(-4).filter(x => !x.r.ok);
  const which = list => { const c = {}; for (const x of list) for (const k of x.r.bad) c[k] = (c[k] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a]).join(' e ').replace(/ e (?=.* e )/g, ', '); };
  const verb = w => (/ e |sensazioni/.test(w) ? 'sono tornate' : 'è tornata');
  if (bad3.length >= 2 && bad3.length * 2 >= ev3.length) { const w = which(bad3);
    return { cycle: '2+1', why: `in ${bad3.length} dei tuoi ultimi ${ev3.length} scarichi dopo 3 settimane di carico ${w} non ${verb(w)} ai tuoi valori: recuperi meglio con blocchi più corti` }; }
  if (bad2.length >= 2) { const w = which(bad2);
    return { cycle: '2+1', why: `anche dopo sole 2 settimane di carico, in ${bad2.length} scarichi ${w} non ${verb(w)} ai tuoi valori: recuperi meglio con blocchi più corti` }; }
  if (ev3.length >= 2) return { cycle: '3+1', why: `nella settimana di scarico i tuoi valori (FC a riposo, HRV, sensazioni) sono rientrati in ${ev3.length - bad3.length} scarichi su ${ev3.length}: recuperi bene in una settimana` };
  if (res.length && !res.some(x => x.r)) return { cycle: '3+1', why: 'per scegliere servono FC a riposo, HRV o sensazioni del mattino nelle settimane di scarico: si parte dal 3+1' };
  return { cycle: '3+1', why: res.length ? 'pochi scarichi con i dati di recupero negli ultimi 6 mesi: si parte dal 3+1' : 'nessuno scarico negli ultimi 6 mesi: si parte dal 3+1' };
}

// ---------- Scarico anticipato dai segnali ----------
// Quattro segnali, sempre rispetto ai valori abituali dell'atleta: FC a riposo (media di 3 mattine contro le 7–60
// mattine prima, soglie dalla sua variabilità), Forma (TSB) sotto −30, sensazioni del mattino, HRV (media 7 notti) sotto
// la sua fascia normale. Ognuno è un segnale o un segnale grave. Un segnale solo: una nota da tenere d'occhio. Due segnali
// diversi: scarico consigliato; due gravi, o FC alta con sensazioni scarse: scarico da fare. La Forma da −20 a −30 è la
// zona di lavoro di un carico: non conta.
// Chi non ha FC a riposo, HRV o sensazioni conta solo i segnali che ha.
// un giorno con ancora un'uscita da fare (anche l'obiettivo); riposo, «non posso» e palestra no
const toDo = d => d.state !== 'done' && (d.state === 'fixed' || d.state === 'goal' || (d.state === 'free' && !!d.kind && d.kind !== 'rest' && d.kind !== 'strength'));

export function deloadSignals({ pmc = [], wellness = [], feel = {}, now = Date.now() } = {}) {
  const today = sod(now), list = [];
  const byDay = new Map(); for (const w of wellness || []) byDay.set(sod(w.date), w);
  const vals = (from, to, f) => { const out = []; for (let t = addDays(today, -to); t <= addDays(today, -from); t = addDays(t, 1)) { const v = f(byDay.get(t)); if (v != null) out.push(v); } return out; };
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  // FC a riposo
  const rhr = w => (w?.restingHR >= 30 && w.restingHR <= 90 ? w.restingHR : null);
  const rBase = vals(7, 60, rhr), r3 = vals(0, 2, rhr);
  if (rBase.length >= 10 && r3.length >= 2) {
    // quanto oscilla di solito la tua FC a riposo (deviazione robusta): chi ha una FC più ballerina ha soglie più larghe
    const base = avg(rBase), m3 = avg(r3), d = m3 - base, med = a => { const x = [...a].sort((p, q) => p - q), k = x.length >> 1; return x.length % 2 ? x[k] : (x[k - 1] + x[k]) / 2; };
    const md = med(rBase), sd = 1.4826 * med(rBase.map(v => Math.abs(v - md)));
    if (d > Math.max(4, 2 * sd)) list.push({ key: 'rhr', grave: true, persist: r3.length >= 3 && r3.every(v => v > base + Math.max(4, 2 * sd)), text: `FC a riposo ${Math.round(m3)} bpm (media di 3 mattine), +${Math.round(d)} sul tuo solito (${Math.round(base)})${r3.length >= 3 && r3.every(v => v > base + Math.max(4, 2 * sd)) ? ': da più giorni, può essere l’inizio di un malanno' : ''}` });
    else if (d >= Math.max(2, sd)) list.push({ key: 'rhr', grave: false, text: `FC a riposo ${Math.round(m3)} bpm (media di 3 mattine), +${Math.round(d)} sul tuo solito (${Math.round(base)})` });
  }
  // Forma (TSB) del mattino
  const pt = [...(pmc || [])].reverse().find(x => x.date <= today);
  const tsb = pt ? (pt.tsb ?? (pt.ctl - pt.atl)) : null;
  if (tsb != null && tsb < -30) list.push({ key: 'tsb', grave: true, text: `Forma ${Math.round(tsb)}: fatica molto accumulata (sotto −30)` });
  // Sensazioni: le ultime 3 mattine indicate (negli ultimi 4 giorni)
  const fl = []; for (let i = 0; i <= 3 && fl.length < 3; i++) { const v = feel?.[isoD(addDays(today, -i))]; if (v) fl.push(v); }
  if (fl.length >= 2 && fl.filter(v => v <= 1).length >= 2) list.push({ key: 'feel', grave: true, text: 'Sensazioni «scarsa» in 2 delle ultime 3 mattine' });
  else if (fl.length === 3 && fl.every(v => v <= 2)) list.push({ key: 'feel', grave: false, text: 'Sensazioni «così così» o peggio nelle ultime 3 mattine' });
  // HRV: giorni di fila con la media di 7 notti sotto la fascia normale (come nel grafico del benessere: media e
  // deviazione dei logaritmi delle 60 notti prima, fascia ±0,5 deviazioni). La notte singola oscilla troppo.
  const lnv = w => (w?.hrv > 0 ? Math.log(w.hrv) : null);
  const ln = vals(1, 60, lnv);
  if (ln.length >= 14) {
    const m = avg(ln), sd = Math.sqrt(avg(ln.map(x => (x - m) ** 2))) || 0.1, low = Math.exp(m - 0.5 * sd);
    const m7 = i => { const v = vals(i, i + 6, lnv); return v.length >= 3 ? Math.exp(avg(v)) : null; };
    let n = 0, i = byDay.get(today)?.hrv > 0 ? 0 : 1;
    for (; i <= 14; i++) { const v = m7(i); if (v == null || v >= low) break; n++; }
    if (n >= 3) list.push({ key: 'hrv', grave: true, text: `HRV (media 7 giorni) sotto la tua fascia normale da ${n} giorni (sotto ${Math.round(low)} ms)` });
    else if (n === 2) list.push({ key: 'hrv', grave: false, text: `HRV (media 7 giorni) sotto la tua fascia normale da 2 giorni (sotto ${Math.round(low)} ms)` });
  }
  const graves = list.filter(x => x.grave).length;
  const must = graves >= 2 || (list.some(x => x.key === 'rhr') && list.some(x => x.key === 'feel' && x.grave));
  // la FC a riposo alta da 3 mattine di fila basta da sola: sono già tre conferme (può essere l'inizio di un malanno)
  const level = must ? 'must' : list.length >= 2 || list.some(x => x.persist) ? 'advice' : list.length ? 'note' : null;
  return { level, list };
}

// ---------- Feste (giorni singoli) ----------
const FESTE = [['01-01', 'Capodanno'], ['01-06', 'Epifania'], ['04-25', '25 aprile'], ['05-01', '1° maggio'], ['06-02', '2 giugno'],
  ['08-15', 'Ferragosto'], ['11-01', 'Ognissanti'], ['12-08', 'Immacolata'], ['12-25', 'Natale'], ['12-26', 'Santo Stefano']];
function easterOf(y) { // calendario gregoriano (algoritmo anonimo): [mese, giorno]
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m2 = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m2 + 114) / 31), da = ((h + l - 7 * m2 + 114) % 31) + 1;
  return [mo, da];
}
export function holidaysOf(y) {
  const [mo, da] = easterOf(y), at = (mm, dd) => sod(new Date(y, mm - 1, dd, 12).getTime());
  return [...FESTE.map(([md, name]) => ({ date: at(+md.slice(0, 2), +md.slice(3)), name })),
    { date: at(mo, da), name: 'Pasqua' }, { date: addDays(at(mo, da), 1), name: 'Pasquetta' }];
}
// Feste in cui di solito non esci: dagli anni passati in cui quel giorno della settimana ti allenavi (un'uscita lo
// stesso giorno una settimana prima o dopo); con meno di 2 anni di dati Natale, Santo Stefano, Capodanno e Pasqua
const SKIP_DEF = new Set(['Natale', 'Santo Stefano', 'Capodanno', 'Pasqua']);
export function holidayHabits(acts) {
  const today = sod(Date.now()), y0 = new Date(today).getFullYear();
  const byDay = new Set((acts || []).filter(a => !a.planned).map(a => sod(a.date)));
  const stat = {};
  for (let y = y0 - 5; y <= y0; y++) for (const f of holidaysOf(y)) {
    if (f.date >= today || !(byDay.has(addDays(f.date, -7)) || byDay.has(addDays(f.date, 7)))) continue;
    const x = stat[f.name] ||= { n: 0, rode: 0 }; x.n++; if (byDay.has(f.date)) x.rode++;
  }
  const skipName = name => { const x = stat[name]; return x && x.n >= 2 ? x.rode / x.n < 0.5 : SKIP_DEF.has(name); };
  const cache = new Map();
  const yearOf = y => { if (!cache.has(y)) cache.set(y, new Map(holidaysOf(y).filter(f => skipName(f.name)).map(f => [f.date, f.name]))); return cache.get(y); };
  return { stat, skip: t => yearOf(new Date(t).getFullYear()).get(sod(t)) || null };
}
// Obiettivo (fitness voluta a una data): giorni che mancano, scarico finale, fase di adesso
export function goalTarget(goal, C0, now = Date.now()) {
  if (!goal?.date || !(goal.ctl > 0)) return null;
  const today = sod(now), date = sod(new Date(goal.date + 'T00:00:00').getTime());
  const days = Math.round((date - today) / D);
  if (!(days >= 0)) return null; // il giorno dell'obiettivo conta ancora
  const S = season(goal, now), taperFrom = Math.max(S.taperFrom, today), taper = Math.max(0, Math.round((date - taperFrom) / D));
  const w = S.at(today);
  const phase = !w || w.type === 'taper' || days <= 0 ? 'taper' : w.phase;
  // carico costante che porterebbe alla fitness voluta a fine costruzione (riferimento)
  const n = Math.max(0, days - taper), L = n >= 7 ? (goal.ctl - C0 * A42 ** n) / (1 - A42 ** n) : C0;
  return { ...goal, date, days, taper, taperFrom, L, phase };
}
// Rampa: al massimo +8 di fitness a settimana (+5 per stare tranquilli)
export const SAFE_RAMP = 8, EASY_RAMP = 5;
export const safeWeekly = C0 => (C0 + SAFE_RAMP / (1 - A42 ** 7)) * 7;
const rampCap = (c, R) => (R === Infinity ? Infinity : (c + R / (1 - A42 ** 7)) * 7);
// Crescita graduale: una settimana non supera del 15% la più carica delle 4 prima (né scende sotto il mantenimento)
export const relCap = (recent, c) => Math.max(1.15 * Math.max(0, ...recent), 7.7 * c, 150);
// Ore a settimana → carico medio che ci sta (le ore sono la settimana tipo; con il ciclo 3+1 la media è più bassa)
export function hoursLoad(hours, tph, cycle = true) {
  const cap = weekTss(hours, tph);
  return { cap, avg: cycle ? cap * (cycle === true ? CYCLE_AVG : cycle) : cap }; // cycle: true (3+1) o la media del ciclo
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
// Lunga: fino a 4h30 per una granfondo, 3h30 per la salita, 2h30 per una gara breve, 3h altrimenti,
// o fino a poco più della tua uscita più lunga abituale; mai oltre 6h
const TYPE_LONG = { granfondo: 270, salita: 210, breve: 150 };
export const longCapOf = (type, habitLong = 0) => Math.min(m(360), Math.max(m(TYPE_LONG[type] ?? 180), habitLong * 1.1, m(90)));
// Ore che i giorni possono contenere in una settimana tipo: rulli 1h15 di media (1h, 1h30 nelle settimane
// impegnative), fuori in settimana fino a 2h30, nel weekend la lunga fino al suo tetto e l'altro giro fino a 3h;
// senza giorni scelti il piano può aggiungere fino a 2 uscite da 1h
function dayMins(h, goal) {
  const userDays = Array.isArray(goal?.days) && goal.days.length ? goal.days : null;
  const days = userDays || h.days.filter(d => d.kind === 'usual').map(d => d.i);
  const isIn = i => (goal?.mode?.[i] ?? (h.days[i].rides > 0 ? (h.days[i].indoor >= 0.5 ? 'in' : 'out') : (i >= 5 ? 'out' : 'in'))) === 'in';
  const longCap = longCapOf(goal?.type || '', Math.max(0, ...h.days.map(d => d.secs || 0))) / 60;
  const mins = Array(7).fill(0); let longDone = false;
  for (const i of [...days].sort((a, b) => b - a)) mins[i] = isIn(i) ? 75 : i < 5 ? 150 : longDone ? 180 : (longDone = true, longCap);
  return { mins, slack: userDays ? 0 : 120 };
}
export function daysHours(h, goal) {
  if (!h?.days) return Infinity;
  const { mins, slack } = dayMins(h, goal);
  return (mins.reduce((a, b) => a + b, 0) + slack) / 60;
}
// Ore perse in una settimana per le feste in cui di solito non esci (quelle che cadono nei tuoi giorni)
function lostHoursFn(h, goal, hol) {
  if (!h?.days || !hol) return () => 0;
  const { mins } = dayMins(h, goal);
  return ws => { let x = 0; for (let i = 0; i < 7; i++) { const t = addDays(ws, i); if (hol.skip(t)) x += mins[(new Date(t).getDay() + 6) % 7]; } return x / 60; };
}
// Riferimento dell'obiettivo: come uscivi quando l'hai fissato (le 12 settimane prima), con il weekend verso la
// stagione scorsa se eri in pausa. TSS orario, ore automatiche, giorni disponibili e lunga massima si calcolano su
// questo, così non li cambiano le uscite proposte dal piano stesso (né quelle più corte dello scarico né quelle che
// crescono) e scheda Obiettivo e calendario restano d'accordo per tutta la stagione.
export function goalRef(h, acts, ly, goal) {
  let h0 = h;
  if (goal?.start && acts?.length) { const x = habits(acts, { now: new Date(goal.start + 'T12:00:00').getTime() }); if (x.enough) h0 = x; }
  const ph = planHabits(h0, acts, ly), hol = holidayHabits(acts);
  return { h: h0, ph, hol, lostH: lostHoursFn(ph, goal, hol), rate: tssRate(h0, ly), hours: autoHours(h0, ly, cycleAvgOf(goal)), capH: daysHours(ph, goal),
    long: Math.max(0, ...ph.days.filter(d => d.rides > 0).map(d => d.secs || 0)) };
}
// Stato all'inizio di una settimana: fitness della domenica prima e carico (TSS) delle 4 settimane precedenti
export function weekState(pmc, ws) {
  let c = null;
  const recent = [0, 0, 0, 0], from = addDays(ws, -28);
  for (const x of pmc || []) {
    if (x.date < ws) c = x.ctl;
    if (x.date >= from && x.date < ws) recent[Math.min(3, Math.floor(daysBetween(x.date, from) / 7))] += x.load || 0;
  }
  return { ws, c: c ?? pmc?.[pmc.length - 1]?.ctl ?? 0, recent };
}
// Livello di un blocco (carico della settimana al 100%) perché a fine blocco, scarico compreso, la fitness sia salita di
// g per ogni settimana: così la fitness cresce in modo regolare blocco dopo blocco, invece di restare ferma (lo scarico
// si mangerebbe il guadagno) e salire solo alla fine. Partendo a metà blocco contano le settimane già fatte.
function blockLevel(S, w, c, past, g) {
  const n = w.L, f = BLOCK_F[n], last = w.block === S.lens.length - 1;
  const m = n - w.j + (last ? 0 : 1), a = A42 ** 7, b = (1 - a) / 7;
  // fitness a fine blocco = c·a^m + b·Σ carico_i·a^(m−1−i): lineare nel livello
  let A = c * a ** m, B = 0;
  for (let j = w.j; j < n; j++) B += b * f[j] * a ** (m - 1 - (j - w.j));
  if (!last) { // scarico: il 60% della media del blocco (settimane già fatte e quelle che mancano)
    A += b * DL * past.reduce((x, y) => x + y, 0) / n;
    B += b * DL * f.slice(w.j).reduce((x, y) => x + y, 0) / n;
  }
  return Math.max(0, (c + g * m - A) / B);
}
// Simulazione settimana per settimana, con le stesse regole del Piano: ogni blocco ha un livello (settimana al 100%)
// che fa salire la fitness di k a settimana (scarico compreso), dentro le ore di quel periodo e i giorni che hai;
// settimane del blocco al 90–110%, scarico al 60% del blocco, scarico finale al 60% dell'ultimo blocco; mai oltre la
// rampa (+R di fitness a settimana) né oltre il 115% della settimana più carica del mese prima, mai sotto il mantenimento.
// reach = la fitness al picco, a fine costruzione (il giorno prima dello scarico finale).
// st: { ws (primo lunedì), c (fitness prima), recent (4 settimane prima), actual (carichi già fatti: Map data → TSS), from (primo giorno da prevedere) }
// wkCut: settimane in cui nel Piano hai tolto giorni e il carico non ci sta tutto (data del lunedì → TSS in meno)
function simSeason(S, st, { rate, hoursOf, ramp = SAFE_RAMP, k = Infinity, maxH = Infinity, lostH = () => 0, wkCut = null }) {
  const out = [], weeks = [], from = st.from ?? st.ws;
  let c = st.c, hist = st.recent.slice(), block = [], prevBlock = [], reach = null, lvl = Infinity, lvlBlock = -1;
  for (let ws = st.ws; ws <= S.gd; ws = addDays(ws, 7)) {
    const w = S.at(ws);
    if (!w || w.type === 'transition') break;
    const c0 = c;
    let T;
    if (w.type === 'load') {
      if (w.j === 0) block = [];
      else if (!block.length) block = hist.slice(-w.j); // si parte a metà blocco: le settimane già fatte
      if (lvlBlock !== w.block) { lvlBlock = w.block; lvl = k === Infinity ? Infinity : blockLevel(S, w, c0, block, k); }
      const cap100 = weekTss(hoursOf(ws), rate);
      T = Math.max(Math.min(lvl, cap100), Math.min(0.95 * 7 * c0, cap100)) * w.factor;
      T = Math.min(T, rampCap(c0, ramp), relCap(hist, c0), weekTss(Math.max(0, maxH - lostH(ws)), rate)); // feste: meno giorni
      block.push(T);
    } else if (w.type === 'deload') {
      T = DL * (block.length ? mean(block) : mean(hist.slice(-w.L)) || 7 * c0); prevBlock = block; block = [];
    } else T = TAPER * (block.length ? mean(block) : prevBlock.length ? mean(prevBlock) : mean(hist.slice(-Math.min(4, w.L || 3))) || 7 * c0);
    const cut = wkCut?.get(ws) || 0;
    if (cut > 0) { T = Math.max(0, T - cut); if (w.type === 'load') block[block.length - 1] = T; }
    // nella prima settimana i giorni già passati con il carico vero, il resto diviso sui giorni che mancano
    let done = 0, left = 0;
    for (let i = 0; i < 7; i++) { const t = addDays(ws, i); if (t > S.gd) break; if (t < from) done += st.actual?.get(t) || 0; else left++; }
    const per = left ? Math.max(0, T - done) / left : 0;
    for (let i = 0; i < 7; i++) {
      const t = addDays(ws, i);
      if (t > S.gd) break;
      c += ((t < from ? st.actual?.get(t) || 0 : per) - c) * (1 - A42);
      if (t >= from) out.push({ t, c });
      if (t === addDays(S.taperFrom, -1)) reach = c;
    }
    weeks.push({ ws, type: w.type, T, j: w.j, L: w.L, phase: w.phase, block: w.block, cut });
    hist = [...hist.slice(1), T];
  }
  if (reach == null) reach = st.ws >= S.taperFrom ? st.c : out.length ? Math.max(...out.map(x => x.c)) : st.c;
  return { reach, end: out.length ? out[out.length - 1].c : st.c, out, weeks };
}
// La crescita settimanale più bassa che porta alla fitness voluta (così non si carica più del necessario e la
// fitness sale in modo regolare); Infinity se non basta nemmeno il massimo sostenibile
function levelFor(S, st, opt, ctl) {
  if (simSeason(S, st, opt).reach < ctl - 0.5) return Infinity;
  let lo = 0, hi = 5;
  for (let n = 0; n < 20; n++) { const mid = (lo + hi) / 2; if (simSeason(S, st, { ...opt, k: mid }).reach >= ctl - 0.5) hi = mid; else lo = mid; }
  return hi;
}
// La strada del Piano: rampa tranquilla (+5) se basta, altrimenti fino a +8; se non basta nemmeno così, il massimo
// sostenibile dentro le ore
function planPath(S, st, opt, ctl) {
  // si punta alla fitness voluta piena (la scheda la considera raggiunta da mezzo punto sotto)
  const kE = levelFor(S, st, { ...opt, ramp: EASY_RAMP }, ctl + 0.5);
  const o = kE < Infinity ? { ...opt, ramp: EASY_RAMP, k: kE } : { ...opt, ramp: SAFE_RAMP, k: levelFor(S, st, { ...opt, ramp: SAFE_RAMP }, ctl + 0.5) };
  return { ...simSeason(S, st, o), k: o.k, ramp: o.ramp };
}
// Carico di una settimana di carico del Piano (stessa simulazione della scheda Obiettivo)
export function weekPlanTarget(goal, st, { rate, hoursOf, maxH = Infinity, lostH, now = Date.now() }) {
  const S = season(goal, now);
  const p = planPath(S, { ...st, from: st.ws }, { rate, hoursOf, maxH, lostH }, goal.ctl);
  return { T: p.weeks[0]?.T ?? 0, k: p.k, reach: p.reach, ramp: p.ramp };
}
// Punto di partenza della simulazione per la scheda: la settimana del piano (di domenica la prossima), fitness prima
// del lunedì, carichi delle 4 settimane prima e quelli già fatti questa settimana
function simStart(pmc, now, C0) {
  const today = sod(now), ws = mondayOf(today); // la settimana di oggi anche di domenica, come il Piano
  if (!pmc?.length) return { ws, c: C0, recent: [7 * C0, 7 * C0, 7 * C0, 7 * C0], actual: new Map(), from: ws };
  const st = weekState(pmc, ws);
  const actual = new Map(pmc.filter(x => x.date >= ws && x.date <= today).map(x => [x.date, x.load || 0]));
  return { ...st, actual, from: (actual.get(today) || 0) > 0 ? addDays(today, 1) : Math.max(ws, today) };
}
// Fattibilità dell'obiettivo con le ore che hai (anche crescenti) e i tuoi giorni: 'ok' (rampa fino a +5 a settimana),
// 'risk' (+5–8), 'impossible' (oltre +8, o le ore/i giorni non bastano). Più la data più vicina sostenibile,
// la fitness proposta e la strada del Piano settimana per settimana (la stessa che usa il calendario).
export function goalCheck(goal, C0, { tph, now = Date.now(), fallback = 0, pmc = null, capH = Infinity, lostH, wkCut = null }) {
  const gt = goalTarget(goal, C0, now);
  if (!gt) return null;
  const today = sod(now), S = season(goal, now), st = simStart(pmc, now, C0);
  const hoursOf = t => Math.min(hoursAt(goal, t, fallback), capH);
  const base = { rate: tph, hoursOf, maxH: capH, lostH, wkCut };
  const safe = simSeason(S, st, base), easy = simSeason(S, st, { ...base, ramp: EASY_RAMP });
  const prof = planPath(S, st, base, goal.ctl);
  const hours = hoursAt(goal, today, fallback), hoursEnd = hoursAt(goal, addDays(gt.date, -1), fallback);
  const after = prof.out.filter(x => x.t > today).map(x => x.c);
  const ramp = after.length >= 7 ? after[6] - C0 : 0; // quanto sale la fitness nella prima settimana
  const ok = r => r >= goal.ctl - 0.5;
  let verdict = 'ok', reason = null;
  if (gt.phase === 'taper' || gt.days <= 7) verdict = 'taper';
  else if (goal.ctl <= C0 + 1) verdict = 'hold';
  else if (ok(easy.reach)) verdict = 'ok';
  else if (ok(safe.reach)) verdict = 'risk';
  else { verdict = 'impossible'; reason = ok(simSeason(S, st, { ...base, hoursOf: () => 40, maxH: 40 }).reach) ? 'hours' : 'ramp'; }
  // data più vicina in cui ci arrivi con rampa ≤ +5 (fissando l'obiettivo adesso, con le tue ore)
  let earliest = null;
  if (goal.ctl > C0 + 1) for (let d = 14; d <= 400; d++) {
    const g2 = { ...goal, date: isoD(addDays(today, d)), start: isoD(st.ws) };
    if (ok(simSeason(season(g2, now), st, { ...base, ramp: EASY_RAMP }).reach)) { earliest = sod(new Date(g2.date + 'T00:00:00').getTime()); break; }
  }
  // ore finali che servirebbero per arrivarci alla data (le ore di adesso restano quelle)
  let hoursNeeded = null;
  if (verdict === 'impossible' && reason === 'hours') for (let h1 = Math.ceil(hoursEnd * 2) / 2; h1 <= 25; h1 += 0.5) {
    const g3 = { ...goal, hoursEnd: h1, hours: goal.hours > 0 ? goal.hours : fallback };
    if (ok(simSeason(S, st, { ...base, hoursOf: t => hoursAt(g3, t, fallback), maxH: Infinity }).reach)) { hoursNeeded = h1; break; }
  }
  return { ...gt, ramp, weekly: prof.weeks[0]?.T || 0, reach: safe.reach, end: safe.end, suggest: Math.round(easy.reach), proj: after,
    verdict, reason, earliest, hoursNeeded, hours, hoursEnd, tph, weeks: prof.weeks, season: S, capH, limitedByDays: capH < hoursAt(goal, addDays(gt.date, -1), fallback) };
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
  if (!['taper', 'transition', 'yfree'].includes(phaseKey)) n = style === 'intensity' ? 3 : 2; // sempre 2 specifici a settimana (3 con poco tempo)
  const longMul = ['taper', 'transition'].includes(phaseKey) ? 1 : (type === 'granfondo' && ['build', 'specific'].includes(phaseKey) ? 1.15 : 1) * (style === 'volume' ? 1.1 : 1);
  const endMul = style === 'intensity' ? 0.85 : 1; // poco tempo: uscite di fondo più corte
  const strength = { base: 2, keep: 2, build: 1, specific: 1, taper: 0, transition: 1, ybase: 2, ybuild: 1, yrace: 1, ytr: 1, yfree: 1 }[phaseKey];
  const names = [...new Set(quality.slice(0, Math.max(n, 1)))].map(k => KIND_NAME[k].toLowerCase());
  const text = !n ? P.text : `${NUM[n]} di qualità (${LIST(names)})${style === 'volume' ? ', più fondo' : style === 'intensity' ? ', uscite più corte' : ''}${longMul > 1 ? ', lunga più lunga' : ''}${strength ? `, ${strength === 1 ? 'un corpo libero' : `${strength} corpo libero`}` : ''}`;
  return { ...P, quality, n, longMul, endMul, strength, text, type, style };
}

export const PHASES = {
  base: { name: 'Base', text: 'due sedute di qualità moderate (tempo e sweet spot)', quality: ['tempo', 'sweetspot'], n: 2 },
  build: { name: 'Costruzione', text: 'due sedute di qualità: soglia e VO2max', quality: ['threshold', 'vo2'], n: 2 },
  specific: { name: 'Specifica', text: 'lavori vicini all’impegno dell’evento', quality: ['threshold', 'sweetspot'], n: 2 },
  taper: { name: 'Scarico', text: 'meno volume, brevi richiami di intensità', quality: ['vo2'], n: 1 },
  transition: { name: 'Transizione', text: 'dopo l’obiettivo: uscite facili e corte per recuperare', quality: [], n: 0 },
  ybase: { name: 'Base', text: 'forza a cadenza bassa e un lavoro di ritmo', quality: ['tempo', 'sweetspot'], n: 2 },
  ybuild: { name: 'Build', text: 'lavori alla soglia o fuori soglia', quality: ['threshold', 'vo2'], n: 2 },
  yrace: { name: 'Racing', text: 'gare e richiami di soglia e VO2max', quality: ['threshold', 'vo2'], n: 2 },
  ytr: { name: 'Transizione', text: 'uscite facili con il lavoro del mese', quality: ['tempo', 'sweetspot'], n: 2 },
  yfree: { name: 'Transizione', text: 'uscite libere e facili, a sensazione', quality: [], n: 0 },
  keep: { name: 'Crescita graduale', text: 'nessun obiettivo: si mantiene la fitness e la si fa salire piano', quality: ['sweetspot', 'vo2'], n: 2 },
};

// ---------- Allenamenti: blocchi in % FTP, testo per intervals, nome breve con i watt ----------
const ZONE = p => (p < 56 ? 'Z1' : p < 76 ? 'Z2' : p < 88 ? 'Z3' : p < 95 ? 'SS' : p < 106 ? 'Z4' : p < 121 ? 'Z5' : 'Z6');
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
// varianti con serie fuori dai limiti del loro lavoro: SFR (ripetute brevi in salita), VO2max lungo (4×8′)
// micro-intervalli: [secondi forte, secondi facile, % sopra il lavoro]
export const MICRO = { 3015: [30, 15, 5], 4020: [40, 20, 3], 3030: [30, 30, 10] };
const VLIM = { sfr: { work: [3, 8], sets: [3, 10] }, long8: { work: [6, 10], sets: [2, 5], total: 40 } };
const limOf = (kind, v) => (LIMITS[kind] && VLIM[v] ? { ...LIMITS[kind], ...VLIM[v] } : LIMITS[kind]);
const lowCad = v => v === 'torque' || v === 'sfr'; // forza a cadenza bassa: anche in Z2
// TSS massimo di un giorno: 3,5 volte la fitness, almeno 150; la lunga (o un giro da 2 ore in su) il 30% in più.
// Lo stesso limite per le proposte del piano, ↑ Aumenta sui giorni del piano e sugli allenamenti in calendario
export const dayTssCap = (ctl, long = false) => Math.max(150, 3.5 * (ctl || 0)) * (long ? 1.3 : 1);
// Un allenamento è sostenibile? (limiti del lavoro + TSS del giorno non oltre ~3,5 volte la fitness, minimo 150)
export function withinLimits(edit, wo, ctl = 0) {
  const dayCap = dayTssCap(ctl, edit.kind === 'long');
  if (wo.tss > dayCap) return `oltre ${Math.round(dayCap)} TSS in un giorno`;
  if (!LIMITS[edit.kind]) return null;
  const p = { ...(wo.params || {}), ...['sets', 'work', 'pct'].reduce((o, k) => (edit[k] != null ? { ...o, [k]: edit[k] } : o), {}) }; // valori chiesti, non quelli già corretti
  const L = limOf(edit.kind, p.variant);
  if (L.work) {
    if (p.work < L.work[0] || p.work > L.work[1]) return `serie da ${L.work[0]}–${L.work[1]}′`;
    if (p.sets < L.sets[0] || p.sets > L.sets[1]) return `al massimo ${L.sets[1]} serie`;
    if (p.sets * p.work > L.total) return `al massimo ${L.total}′ totali in zona`;
    const lo = lowCad(p.variant) ? 60 : L.pct[0];
    if (p.pct < lo || p.pct > L.pct[1]) return `potenza tra ${lo} e ${L.pct[1]}% FTP`;
  } else if ((edit.secs ?? wo.secs) / 60 > L.mins[1]) return `al massimo ${fmtDur(L.mins[1] * 60)}`;
  return null;
}
export const RECALL_NAME = 'Richiamo leggero';
export const KIND_NAME = { rest: 'Riposo', recovery: 'Recupero', endurance: 'Fondo', long: 'Lunga', openers: 'Attivazione', strength: 'Corpo libero', tempo: 'Tempo', sweetspot: 'Sweet spot', threshold: 'Soglia', vo2: 'VO2max', sprint: 'Sprint' };
// Tipo di un workout scritto o modificato a mano, dai suoi blocchi (il piano non genera mai «sprint»):
// sprint = almeno 3 sforzi fino a 30″ dal 200% FTP in su (gli allunghi del fondo sono al 150%);
// poi il lavoro dall'88% in su, se almeno 10′, secondo la sua intensità media: VO2max dal 106%, Soglia 95–105%,
// altrimenti Sweet spot; Tempo se almeno 15′ al 76–87% (sopra le 2 ore almeno un quarto dell'uscita);
// Recupero se quasi tutto sotto il 56%; Lunga da 2 ore; altrimenti Fondo
export const TYPE_KINDS = ['recovery', 'endurance', 'long', 'tempo', 'sweetspot', 'threshold', 'vo2', 'sprint'];
export function guessKind(blocks) {
  const B = blocks || [], T = B.reduce((a, b) => a + b.secs, 0);
  if (!T) return 'endurance';
  const avg = b => (b.from + b.to) / 2, at = (lo, hi) => B.filter(b => avg(b) >= lo && avg(b) < hi).reduce((a, b) => a + b.secs, 0);
  if (B.filter(b => b.secs <= 30 && avg(b) >= 200).length >= 3) return 'sprint';
  // lavoro dall'88% in su (almeno 10′): conta la sua intensità media, così un over/under (2′ al 92% + 1′ al 108%)
  // è Soglia, un 30/15 VO2max, un metabolico (sweet spot con qualche over) Sweet spot
  const hardB = B.filter(b => avg(b) >= 88 && b.secs >= 30), // senza scatti e allunghi brevi (sotto i 30″)
    hard = hardB.reduce((a, b) => a + b.secs, 0), tempo = at(76, 88);
  if (hard >= 600) {
    const mean = hardB.reduce((a, b) => a + b.secs * avg(b), 0) / hard;
    return mean >= 106 && at(106, 1e9) >= 360 ? 'vo2' : mean >= 95 ? 'threshold' : 'sweetspot';
  }
  if (tempo >= 900 && (T < 7200 || tempo >= T * 0.25)) return 'tempo'; // una lunga col finale in tempo resta una lunga
  if (at(56, 1e9) <= T * 0.15) return 'recovery';
  return T >= 7200 ? 'long' : 'endurance';
}
// Etichetta di un giorno scritto a mano: il tipo scelto da te (o il nome libero), altrimenti quello dai blocchi.
// Il colore segue sempre il tipo (dai blocchi, se hai scritto un nome); il tipo del piano (d.kind) non cambia.
const tagWritten = d => {
  const e = d.edit || {}, auto = guessKind(d.blocks);
  d.tk = e.tk && KIND_NAME[e.tk] ? e.tk : auto;
  d.name = e.tname || KIND_NAME[d.tk];
  d.tkMan = !!(e.tname || (e.tk && KIND_NAME[e.tk]));
  return d;
};
export const isQuality = k => ['tempo', 'sweetspot', 'threshold', 'vo2'].includes(k);
// Il fattore per un giorno del Piano all'aperto: tipo (dal tipo di allenamento proposto) e dislivello del giorno;
// con poche uscite di quel tipo vale il fattore generale. Sui rulli, nel recupero e nelle attivazioni: nessuno.
// Pesato per quanto esci davvero quel giorno (pOut: la quota dei tuoi giorni fuori, dalle ultime 12 settimane): se
// quel giorno finisci spesso sui rulli, il Piano non conta su TSS che poi non fai. pOut = 1 se l'hai scelto tu (🌳).
// accanto ai TSS di un giorno all'aperto: il fattore strada usato
export const roadTag = d => (d.roadF >= 1.005 ? ` <span class="pl-rf">su strada ×${String(d.roadF.toFixed(2)).replace('.', ',')}</span>` : '');
export function roadF(road, kind, wd, pOut = null) {
  if (!road?.ok || !road.general) return 1;
  const type = isQuality(kind) || kind === 'hard' ? 'lavori' : kind === 'long' ? 'lunga' : kind === 'endurance' || kind === 'easy' ? (road.dayType[wd] === 'gruppo' ? 'gruppo' : 'facile') : null;
  if (!type) return 1;
  const h = road.dayHill[wd], f = road.f[`${type}|${h}`] ?? road.f[type] ?? road.general;
  const p = Math.max(0, Math.min(1, pOut ?? road.pOut?.[wd] ?? 1));
  return 1 + (f - 1) * p;
}
// Il fattore strada dell'atleta per la scheda Obiettivo (TSS all'ora delle settimane di carico): lo imposta l'app
let ROAD = null;
export const setRoad = r => { ROAD = r?.ok ? r : null; };
const ROAD_KIND = { facile: 'endurance', gruppo: 'endurance', mista: 'endurance', lunga: 'long', lavori: 'sweetspot' };
// Di quanto salgono i TSS all'ora della settimana con le uscite fuori: ogni giorno pesa per le ore che ci fai di
// solito, con il fattore del suo tipo di uscita, pesato per quanto esci davvero quel giorno
function roadMult(h) {
  if (!ROAD || !h?.days?.length) return 1;
  let w = 0, x = 0;
  for (const d of h.days) {
    const hrs = (d.freq || 0) * (d.secs || 0);
    if (!(hrs > 0)) continue;
    const t = ROAD.dayType?.[d.i], kind = t ? ROAD_KIND[t] : d.long ? 'long' : 'endurance';
    w += hrs; x += hrs * (roadF(ROAD, kind, d.i) - 1);
  }
  return w > 0 ? 1 + x / w : 1;
}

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
// alt: quando il tema torna (secondo giro, quarto…) le stesse qualità con strutture diverse, non le stesse più lunghe
const THEMES = {
  base1: { name: 'forza resistente', s: [['tempo', 'torque'], ['sweetspot', 'forza']], alt: { name: 'SFR e progressivi', s: [['tempo', 'sfr'], ['sweetspot', 'progressive']] } },
  base2: { name: 'sweet spot lungo', s: [['sweetspot', 'steady'], ['threshold', 'overunder']], alt: { name: 'rilanci e criss-cross', s: [['sweetspot', 'surges'], ['threshold', 'crisscross']] } },
  base3: { name: 'tempo e soglia', s: [['threshold', 'steady'], ['tempo', 'surges']], alt: { name: 'decrescenti e tempo progressivo', s: [['threshold', 'descending'], ['tempo', 'progressive']] } },
  // Costruzione: la soglia lunga ogni settimana (vedi thrB in buildPlan), il VO2max cambia a ogni blocco
  buildA: { name: 'soglia e VO2max', s: [['threshold', 'steady'], ['vo2', 'steady']], alt: { name: 'soglia e 4×8′', s: [['threshold', 'steady'], ['vo2', 'long8']] } },
  buildB: { name: 'soglia e 30/15', s: [['threshold', 'steady'], ['vo2', '3015']], alt: { name: 'soglia e 30/30', s: [['threshold', 'steady'], ['vo2', '3030']] } },
  buildC: { name: 'soglia e 40/20', s: [['threshold', 'steady'], ['vo2', '4020']], alt: { name: 'soglia e piramidi', s: [['threshold', 'steady'], ['vo2', 'pyramid']] } },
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
  if (variant === '4020') return { series: [2, 3, 3][i], reps: [8, 9, 10][i] };
  if (variant === '3030') return { series: [2, 3, 3][i], reps: [10, 10, 12][i] };
  if (variant === 'long8') return { sets: [3, 4, 4][i], work: [8, 8, 9][i] };
  if (variant === 'sfr') return { sets: [6, 7, 8][i], work: 5 };
  if (variant === 'crisscross') return { sets: 2, work: [12, 15, 18][i] };
  if (variant === 'descending') return { sets: 3, work: [12, 14, 16][i] };
  if (variant === 'progressive') return { sets: 3, work: kind === 'threshold' ? [8, 10, 12][i] : [12, 15, 18][i] };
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
  if (kind === 'strength') return strengthWorkout(secs, opts);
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
    short = `50′ facili con 2×5′ a ${W(pct)}`; params = { sets: 2, work: 5, pct, rec: 3, recall: true };
  } else {
    const L = limOf(kind, opts.variant), cl = (x, [a, b]) => Math.max(a, Math.min(b, x));
    const s = SETS[kind], pct = Math.max(lowCad(opts.variant) ? 60 : L.pct[0], Math.min(L.pct[1], opts.pct || (opts.variant === 'long8' ? 108 : s.pct))), total = Math.max(m(45), Math.min(m(240), secs));
    const rec = opts.variant === 'sfr' ? 3 : s.rec; // SFR: si recupera scendendo
    const room = total / 60 - 25; // 15′ riscaldamento + 10′ defaticamento
    // anche le modifiche salvate restano dentro i limiti realistici del lavoro
    let work = cl(opts.work || s.work, L.work);
    let n = cl(opts.sets || Math.max(s.min, Math.min(s.max, Math.floor((room + rec) / (s.work + rec)))), L.sets);
    n = Math.max(L.sets[0], Math.min(n, Math.floor(L.total / work)));
    // sui rulli la seduta deve stare nel tempo: prima una serie in meno, poi blocchi più corti
    if (opts.fit) {
      n = Math.max(L.sets[0], Math.min(n, 2), Math.min(n, Math.floor((room + rec) / (work + rec))));
      if (n * (work + rec) - rec > room + 2) work = Math.max(L.work[0], Math.floor((room + rec) / n - rec));
    }
    // varianti a rotazione (stesse serie, durata e potenza media: cambia come si spinge)
    const VAR = { tempo: ['steady', 'torque', 'surges'], sweetspot: ['steady', 'forza', 'metabolic', 'pyramid', 'surges'], threshold: ['steady', 'overunder', 'metabolic', 'pyramid'], vo2: ['steady', '3015', 'pyramid'] };
    let v0 = opts.variant || VAR[kind][(opts.v || 0) % VAR[kind].length];
    if (v0 === 'metabolic' && room < 32 + (opts.ext || 15)) v0 = 'steady'; // serve almeno un'ora e mezza abbondante
    const v = v0;
    // riscaldamento con 2 allunghi
    add(9, 50, 75); for (let i = 0; i < 2; i++) { add(0.5, 105, 105, '100-110rpm'); add(2.5, 60); }
    desc.push('Riscaldamento', '- 9m ramp 50-75% 90rpm', '', 'Allunghi 2x', '- 30s 105% 100-110rpm', '- 2m30s 60%', '');
    let used = 25, label = '', mic = null;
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
      const n2 = Math.max(1, Math.min(n, Math.floor((room - 21 + rec) / (work + rec))));
      for (let i = 0; i < n2; i++) { add(work, pct, pct, '45-55rpm'); add(rec, 55); }
      used += 21 + n2 * (work + rec);
      short = `forza: 8×10″ massimali + ${n2}×${work}′ a ${W(pct)} a 45–55 rpm`; label = 'forza';
    } else if (MICRO[v]) { // VO2max a micro-intervalli: serie di 30″ forte / 15″ facile (o 40/20, 30/30)
      const [on1, off1, up] = MICRO[v], cy = (on1 + off1) / 60;
      const series = Math.max(1, Math.min(opts.series || cl(Math.round(n / 2), [2, 3]), opts.fit ? Math.floor(room / ((opts.reps || 11) * cy + 3)) : 9)), reps = opts.reps || Math.round(work * 2 * 60 / 45), on = Math.min(130, pct + up);
      for (let i = 0; i < series; i++) {
        for (let r = 0; r < reps; r++) { B.push({ secs: on1, from: on, to: on, rpm: '95-105rpm' }); B.push({ secs: off1, from: 50, to: 50 }); }
        add(3, 55);
      }
      used += series * (reps * cy + 3);
      short = `${series} serie di ${reps}×${on1}″/${off1}″ a ${W(on)}`; label = `${on1}/${off1}`; mic = { series, reps };
    } else if (v === 'descending') { // blocchi sempre più corti e un po' più forti (es. 12-10-8′)
      const lens = Array.from({ length: n }, (_, i) => Math.max(L.work[0], work - 2 * i)), ps = lens.map((_, i) => Math.min(L.pct[1], pct + 2 * i));
      lens.forEach((len, i) => { add(len, ps[i]); add(rec, 55); });
      used += lens.reduce((x, y) => x + y, 0) + n * rec;
      short = `decrescenti ${lens.join('-')}′ ${ps[0] === ps[n - 1] ? `${ZONE(pct)} a ${W(pct)}` : `da ${W(ps[0])} a ${W(ps[n - 1])}`}`; label = 'decrescenti';
    } else if (v === 'sfr') { // SFR: ripetute brevi in salita, rapporto duro a 50–60 rpm, giù facile
      for (let i = 0; i < n; i++) { add(work, pct, pct, '50-60rpm'); add(rec, 55); }
      used += n * (work + rec);
      short = `SFR ${n}×${work}′ ${opts.fit ? "col rapporto duro" : "in salita"} a ${W(pct)}, 50–60 rpm`; label = 'SFR';
    } else if (v === 'pyramid') { // durate a piramide, stesso tempo totale in zona
      const mid = (n - 1) / 2, step = kind === 'vo2' ? 1 : work >= 10 ? 4 : 2;
      let lens = Array.from({ length: n }, (_, i) => Math.max(kind === 'vo2' ? 2 : 4, work + step * (Math.round(mid - Math.abs(i - mid)) - Math.round(mid / 2))));
      for (const [i, len] of lens.entries()) { add(len, pct); add(rec, 55); desc.push(`Serie ${i + 1}`, `- ${len}m ${pct}%`, `- ${rec}m 55%`, ''); }
      used += lens.reduce((x, y) => x + y, 0) + n * rec;
      short = `piramide ${lens.join('-')}′ ${ZONE(pct)} a ${W(pct)}`; label = 'piramide';
    } else {
      desc.push(`Serie ${n}x`);
      for (let i = 0; i < n; i++) {
        if (v === 'overunder') { // blocchi da 3′: 2′ sotto soglia, 1′ sopra
          const k3 = Math.max(1, Math.round(work / 3)), lo = P(pct - 6), hi = P(pct + 10);
          for (let j = 0; j < k3; j++) { add(2, lo); add(1, hi); }
          if (i === 0) desc.splice(desc.length - 1, 1, `Serie ${n}x (ogni serie ${k3}x 2m+1m)`, `- 2m ${lo}%`, `- 1m ${hi}%`);
        } else if (v === 'crisscross') { // criss-cross: 3′ sotto e 3′ sopra soglia, alternati
          const k3 = Math.max(2, Math.round(work / 3));
          for (let j = 0; j < k3; j++) add(3, j % 2 ? P(pct + 5) : P(pct - 5));
        } else if (v === 'progressive') { // progressivo: tre parti a salire
          const a = Math.round(work / 3);
          add(a, P(pct - 4)); add(a, pct); add(work - 2 * a, P(pct + 4));
        } else if (v === 'surges') { // rilanci da 15″ ogni 4′ dentro la serie
          const k4 = Math.max(1, Math.floor(work / 4));
          for (let j = 0; j < k4; j++) { add(3.75, pct); B.push({ secs: 15, from: 130, to: 130 }); }
          if (work - k4 * 4 > 0) add(work - k4 * 4, pct);
          if (i === 0) desc.push(`- ${work}m ${pct}% con un rilancio di 15s a 130% ogni 4m`);
        } else {
          add(work, pct, pct, v === 'torque' ? '50-60rpm' : undefined);
        }
        add(rec, 55);
        if (i === 0) desc.push(`- ${rec}m 55% 90rpm`, '');
      }
      used += n * (work + rec);
      if (v === 'overunder') { short = `over/under ${n}×${Math.max(1, Math.round(work / 3)) * 3}′ (2′ a ${W(P(pct - 6))} / 1′ a ${W(P(pct + 10))})`; label = 'over/under'; }
      else if (v === 'surges') { short = `${n}×${work}′ ${ZONE(pct)} a ${W(pct)} con rilanci`; label = 'rilanci'; }
      else if (v === 'torque') { short = `${n}×${work}′ ${ZONE(pct)} a ${W(pct)} a cadenza bassa (50–60 rpm)${opts.climb ? ' in salita' : ''}`; label = 'forza'; }
      else if (v === 'crisscross') { short = `criss-cross ${n}×${Math.max(2, Math.round(work / 3)) * 3}′ (3′ a ${W(P(pct - 5))} / 3′ a ${W(P(pct + 5))})`; label = 'criss-cross'; }
      else if (v === 'progressive') { short = `${n}×${work}′ progressivi da ${W(P(pct - 4))} a ${W(P(pct + 4))}`; label = 'progressivo'; }
      else short = `${n}×${work}′ ${ZONE(pct)} a ${W(pct)}${opts.climb && kind === 'vo2' ? ' in salita' : ''}`;
    }
    const fill = Math.max(0, Math.round((total / 60 - used) / 5) * 5);
    if (fill) { add(fill, 65); desc.push(`- ${fill}m 65%`, ''); }
    add(10, 50);
    desc.push('Defaticamento', '- 10m 50%');
    params = { sets: n, work, pct, rec, v: opts.v || 0, label, variant: v, ...['series', 'reps', 'ext', 'climb'].reduce((o, k) => (opts[k] ? { ...o, [k]: opts[k] } : o), {}), ...(mic || {}) };
  }
  // cadenza in ogni blocco: quella del lavoro se c'è, altrimenti 85–95 rpm (95–105 dal 106% FTP in su)
  for (const b of B) if (!b.rpm) b.rpm = Math.max(b.from, b.to) >= 106 ? '95-105rpm' : '85-95rpm';
  // testo per intervals generato dai blocchi: le coppie che si ripetono diventano "Nx"; i titoli di riscaldamento e defaticamento
  if (B.length) {
    desc.length = 0; desc.push(...stepsText(B));
    const L = B[B.length - 1];
    if (B.length > 2 && desc[0].startsWith('-') && (B[0].from !== B[0].to || B[0].from < 76)) { desc.unshift('Riscaldamento'); if (desc[2]?.startsWith('-')) desc.splice(2, 0, ''); }
    if (B.length > 2 && L.from < 60 && L.to < 60 && desc[desc.length - 1].startsWith('-') && desc[desc.length - 2] !== '') desc.splice(desc.length - 1, 0, '', 'Defaticamento');
    else if (B.length > 2 && L.from < 60 && desc[desc.length - 2] === '') desc.splice(desc.length - 1, 0, 'Defaticamento');
  }
  const T = B.reduce((x, b) => x + b.secs, 0);
  const IF = blocksIF(B); // come la potenza normalizzata di intervals (media mobile di 30″)
  return { kind, params, name: params?.recall ? RECALL_NAME : KIND_NAME[kind], short, blocks: B, description: desc.join('\n'), secs: T, tss: Math.round(T / 3600 * IF * IF * 100), IF: +IF.toFixed(2) };
}

// Corpo libero al posto della bici: circuito a casa, senza attrezzi (al massimo una sedia o un muro), 20, 30 o 45′.
// Due circuiti che si alternano nella settimana (A gambe e core, B spinta e stabilità); in ogni posto 3 esercizi che
// cambiano a rotazione di settimana in settimana; nel blocco di carico un po' più di ripetizioni (o secondi) ogni settimana,
// nello scarico una serie in meno e le ripetizioni di base. [esercizio, quantità, unità] (″ = secondi; tutto a serie)
const CIRCUITS = {
  A: { name: 'gambe e core', ex: [
    [['Squat', 12, ''], ['Squat con pausa 2″ in basso', 10, ''], ['Squat bulgaro (piede dietro su una sedia)', 8, ' per gamba']],
    [['Affondi alternati', 10, ' per gamba'], ['Affondi indietro', 10, ' per gamba'], ['Step-up su una sedia', 10, ' per gamba']],
    [['Ponte glutei', 15, ''], ['Ponte glutei a una gamba', 8, ' per gamba'], ['Ponte glutei con pausa 3″ in alto', 12, '']],
    [['Plank', 40, '″'], ['Plank con tocco alla spalla', 30, '″'], ['Plank alzando una gamba alla volta', 30, '″']],
    [['Sedia al muro', 40, '″'], ['Squat jump leggeri', 10, ''], ['Squat a metà, lenti', 12, '']],
    [['Dead bug', 10, ' per lato'], ['Hollow hold (barchetta)', 25, '″'], ['Bird dog', 10, ' per lato']],
    [['Calf raise a una gamba', 12, ' per gamba'], ['Affondi laterali', 10, ' per lato'], ['Calf raise (sulle punte)', 20, '']],
    [['Mountain climber', 30, '″'], ['Skater (balzi laterali)', 30, '″'], ['Mountain climber lenti', 40, '″']]] },
  B: { name: 'spinta e stabilità', ex: [
    [['Push-up (anche sulle ginocchia)', 10, ''], ['Push-up con pausa in basso', 8, ''], ['Push-up a mani strette', 8, '']],
    [['Affondi laterali', 10, ' per lato'], ['Affondi incrociati', 10, ' per gamba'], ['Affondo laterale con pausa', 8, ' per lato']],
    [['Plank laterale', 30, '″ per lato'], ['Plank laterale con gamba alzata', 20, '″ per lato'], ['Plank laterale con rotazione', 8, ' per lato']],
    [['Superman', 12, ''], ['Superman a braccia a Y', 10, ''], ['Superman alternato', 10, ' per lato']],
    [['Dip su una sedia', 10, ''], ['Pike push-up', 8, ''], ['Dip su una sedia, lenti', 8, '']],
    [['Stacco a una gamba (senza peso)', 10, ' per gamba'], ['Equilibrio su una gamba', 30, '″ per gamba'], ['Good morning', 15, '']],
    [['Bird dog', 10, ' per lato'], ['Dead bug', 10, ' per lato'], ['Plank inverso', 30, '″']],
    [['Jumping jack', 40, '″'], ['Burpee lenti', 8, ''], ['Corsa sul posto a ginocchia alte', 30, '″']]] },
};
// o: { circ: 'A'|'B', rot: settimana (rotazione), lvl: 0–2 (progressione), light: scarico }
function strengthWorkout(secs, o = {}) {
  const mins = [20, 30, 45].reduce((a, b) => (Math.abs(b - secs / 60) < Math.abs(a - secs / 60) ? b : a));
  const circ = CIRCUITS[o.circ] ? o.circ : 'A', C = CIRCUITS[circ], rot = Math.abs(Math.trunc(o.rot || 0)), light = !!o.light;
  const lvl = light ? 0 : Math.max(0, Math.min(2, Math.trunc(o.lvl || 0)));
  const sets = Math.max(2, { 20: 2, 30: 3, 45: 3 }[mins] - (light ? 1 : 0)), rec = mins === 45 ? '1′' : '45″';
  // più ripetizioni: +20% a livello (i secondi a 5″)
  const qty = (n, u) => (u.startsWith('″') ? Math.round(n * (1 + 0.2 * lvl) / 5) * 5 : Math.round(n * (1 + 0.2 * lvl)));
  const ex = C.ex.slice(0, mins === 45 ? 8 : 6).map((opts, i) => { const [n, q, u] = opts[(rot + i) % opts.length]; return { name: n, reps: `${sets}×${qty(q, u)}${u}` }; });
  // le righe con "•" restano testo per intervals (non diventano passi da ciclismo)
  const desc = [`Corpo libero · circuito ${circ}, ${C.name} · senza attrezzi`, '', 'Riscaldamento 5′: mobilità di anche e spalle, saltelli leggeri', '',
    ...ex.map(e => `• ${e.name}: ${e.reps}`), '', `Recupero ${rec} tra le serie, 30″ per cambiare esercizio`, '', 'Allungamento finale 3–5′'];
  return { kind: 'strength', params: { circ, rot, lvl, light }, name: KIND_NAME.strength, short: `${mins}′ · ${C.name}, ${sets} serie`,
    blocks: [], description: desc.join('\n'), secs: m(mins), tss: Math.round(mins * 0.7), IF: 0.6, exercises: ex, sets, rec };
}

// Che tipo di allenamento è un evento già in calendario: dal nome dato dal piano ("Soglia · …"), dal tipo
// (forza), dalla durata (lunga) o dall'intensità prevista. Stesse soglie dell'allenamento consigliato.
export function fixedKind(e, name, IF, hrs) {
  const byName = Object.entries(KIND_NAME).find(([, v]) => name.startsWith(v + ' ·'))?.[0];
  if (byName) return byName === 'sprint' ? 'vo2' : byName; // per il piano uno sprint è un lavoro duro come il VO2max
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

// nome di un'uscita senza la data davanti (es. "MyWhoosh - 2026-12-01 - Sweet Spot" → "MyWhoosh · Sweet Spot")
const cleanName = n => String(n ?? '').replace(/^(MyWhoosh\s*-\s*)?\d{4}-\d{2}-\d{2}\s*-?\s*/, (x, p) => (p ? 'MyWhoosh · ' : ''));
// ---------- Il piano ----------
// ctx: { habits, pmc, events, acts, goal, ready, ftp, now }
// edits: modifiche dell'utente per giorno ({ 'AAAA-MM-GG': { skip, add, kind, secs, sets, work, pct, ok, sent } })
export function buildPlan({ habits: h, pmc = [], events = [], acts = [], goal = null, ready = null, ftp = null, now = Date.now(), edits = {}, noAlt = false, weekStart = null, others = [], signals = null, road = null, io = {} } = {}) {
  const args = arguments[0];
  const today = sod(now);
  // La settimana del piano: quella in corso (lunedì–domenica); di domenica si guarda già la prossima
  const wkStart = weekStart ?? mondayOf(today); // la settimana di oggi, anche di domenica ("Oggi" porta qui, come nel calendario)
  // settimana scelta (scorrendo avanti/indietro): forma e fitness di partenza = quelle del giorno prima del lunedì
  const last = (weekStart != null && [...pmc].reverse().find(x => x.date < weekStart)) || pmc[pmc.length - 1] || { ctl: 0, atl: 0 };
  const C0 = last.ctl || 0, A0 = last.atl || 0;
  // Anno a periodi: la settimana viene dalla tabella dell'anno (periodo, lavoro, intensità, volume), senza gara obiettivo
  const Y = yearMode(goal);
  // La stagione verso l'obiettivo: questa settimana è di carico (N di M), di scarico, lo scarico finale o la transizione
  const S = Y ? seasonYear(goal, now) : goal?.date ? season(goal, now) : null;
  const wk = S ? S.at(wkStart) : null;
  // nell'anno la gara obiettivo è facoltativa (goal.yGoal): scarico finale, attivazione, il giorno della gara, recupero
  let g = Y ? null : goalTarget(goal, C0, now);
  if (Y && S.goal && S.goal.gd >= sod(now)) {
    const days = Math.round((S.goal.gd - sod(now)) / D), taperFrom = Math.max(S.goal.taperFrom, sod(now));
    g = { ...goal, type: '', style: goal.style || 'balanced', name: S.goal.name, date: S.goal.gd, days, taperFrom, taper: Math.max(0, Math.round((S.goal.gd - taperFrom) / D)), phase: wk?.type === 'taper' || days <= 0 ? 'taper' : wk?.phase || 'ybase', ctl: 0, year: true };
  }
  const trans = !g && !Y && wk?.type === 'transition';
  const yFree = Y && wk?.type === 'free', yRow = Y ? wk?.row || null : null;
  const taperWk = !!g && wk?.type === 'taper';
  // scarico: quello della stagione, o anticipato da te (anche senza obiettivo)
  const forced = !taperWk && !trans && (wk?.type === 'deload' ? !!wk.forced : forcedDeload(wkStart));
  const inDeload = ((!!g || Y) && wk?.type === 'deload') || forced, loadWk = (!!g || Y) && wk?.type === 'load' && !forced;
  const dlL = wk?.type === 'deload' ? wk.L : 3;
  // all'inizio della settimana: fitness e carico delle 4 settimane prima (per la crescita graduale)
  const st = weekState(pmc, wkStart);
  // l'anno scorso negli stessi mesi, TSS orario e ore (scelte nell'obiettivo, altrimenti automatiche): come la scheda Obiettivo
  const ly0 = goal?.date ? lastYearRef(goal, acts, pmc) : null;
  // riferimento dell'obiettivo (come uscivi quando l'hai fissato): TSS orario, ore automatiche, giorni, lunga massima
  const ref = goal?.date ? goalRef(h, acts, ly0, goal) : null;
  const rate = ref ? ref.rate : tssRate(h, ly0), fb = ref ? ref.hours : autoHours(h, ly0);
  // in pausa il weekend va verso come esci in stagione (stessa data dell'anno scorso), in proporzione: nessun salto
  const ph = planHabits(h, acts, ly0);
  const capH = ref ? ref.capH : daysHours(ph, goal);
  const hoursOf = t => hoursAt(goal, t, fb);
  const phaseKey = trans ? 'transition' : Y ? (wk ? wk.phase : 'keep') : g ? (wk ? (taperWk ? 'taper' : wk.phase) : g.phase) : 'keep';
  // ore dell'anno: il volume del mese in % delle ore abituali delle settimane di carico (o di quelle scelte nell'obiettivo)
  const yH = yRow ? (goal.hours || (ref ? ref.hours : autoHours(h, ly0, cycleAvgOf(goal)))) * yRow.vol / 100 : 0;
  // gare in calendario questa settimana (anno a periodi): con una gara A la settimana si alleggerisce per arrivarci freschi
  const racesWk = Y ? events.filter(e => /RACE/.test(e.category || '') && sod(e.date) >= wkStart && sod(e.date) < addDays(wkStart, 7) && sod(e.date) !== gDateOf(S)) : [];
  const raceA = racesWk.some(e => /RACE_A/.test(e.category || ''));
  const P = phasePlan(phaseKey, g);
  const notes = [];
  const userDays = Array.isArray(goal?.days) && goal.days.length ? goal.days : null; // giorni scelti nell'obiettivo (0 = lunedì)
  const wantStrength = goal?.strength !== false;
  const dlEasy = goal?.dlEasy === true; // scarico tutto facile, senza richiami (scheda Obiettivo)
  // rulli o fuori: come l'hai scelto per quel giorno nel Piano (🏠/🌳), altrimenti come l'hai dichiarato
  // nell'obiettivo, altrimenti come esci di solito quel giorno
  const modes = goal?.mode || {}, ioOf = d => (io || {})[dayKey(d.date)] || null;
  const indoor = d => (ioOf(d) ?? modes[d.wd] ?? (d.habit.rides > 0 ? (d.habit.indoor >= 0.5 ? 'in' : 'out') : (d.wd >= 5 ? 'out' : 'in'))) === 'in';
  // fattore strada di un giorno fuori: pesato per quanto esci davvero quel giorno, pieno se l'hai scelto tu (🌳)
  const rfOf = (d, kind) => (indoor(d) ? 1 : roadF(road, kind, d.wd, ioOf(d) === 'out' ? 1 : null));

  // Carico della settimana: la stessa simulazione della scheda Obiettivo (blocchi, ore, rampa, crescita graduale)
  let target, unreachable = false;
  if (taperWk) target = TAPER * (mean(weekState(pmc, S.taperFrom).recent.slice(-Math.max(1, Math.min(4, wk.L)))) || 7 * C0);
  else if (inDeload) target = DL * (mean(st.recent.slice(-dlL)) || 7 * C0);
  else if (trans) target = 0.5 * 7 * st.c;
  else if (loadWk && Y) target = Math.min(weekTss(Math.min(yH, capH), rate) * wk.factor, rampCap(st.c, SAFE_RAMP), relCap(st.recent, st.c));
  else if (yFree) target = Math.min(Math.min(yH, capH) * (rate.z2 || 45), relCap(st.recent, st.c)); // transizione: solo uscite facili
  else if (loadWk) {
    const r = weekPlanTarget(goal, st, { rate, hoursOf: t => Math.min(hoursOf(t), capH), maxH: capH, lostH: ref?.lostH, now });
    target = r.T; unreachable = r.k === Infinity;
  } else if (g) target = Math.min(7 * Math.max(C0, st.c), relCap(st.recent, st.c)); // settimana fuori dalla stagione (es. prima di fissare l'obiettivo)
  else target = Math.min(Math.max(C0 * 7, h.weeklyTss4) * 1.08, (C0 + 5 / (1 - A42 ** 7)) * 7, relCap(st.recent, st.c));
  if (raceA && loadWk) target *= 0.7;
  target = Math.max(target, inDeload || trans || taperWk || yFree ? 60 : 120);
  // ore della settimana: le ore tipo (scelte o automatiche); la settimana più carica del blocco può superarle del 10%
  const hoursWk = Y ? (loadWk ? yH * Math.max(1, wk.factor) : yFree ? yH : null) : loadWk ? hoursOf(wkStart) * Math.max(1, wk.factor) : g && !inDeload && !taperWk ? hoursOf(wkStart) : !g && !trans ? autoHours(h, ly0) * 1.15 : null;
  const hoursCap = hoursWk ? Math.round(hoursWk * 2) / 2 * 3600 : null;

  // I 7 giorni: fatto oggi, allenamenti già in calendario (fissi), giorni liberi
  const plan = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(wkStart, i), wd = (new Date(date).getDay() + 6) % 7;
    // fatto: uscite in bici e altri sport (palestra, corsa, camminata) dello stesso giorno
    const done = acts.filter(a => sod(a.date) === date).concat(others.filter(a => sod(a.date) === date));
    const fixed = events.filter(e => sod(e.date) === date && (e.category === 'WORKOUT' || /RACE/.test(e.category || '')));
    const day = { date, wd, habit: ph.days[wd] };
    day.io = ioOf(day); day.out = !indoor(day); // rulli o fuori (scelto da te, o automatico)
    if (done.length) Object.assign(day, { state: 'done', gym: done.some(a => a.sport === 'gym'), name: done.map(a => cleanName(a.name)).join(' + '), nameHtml: done.map(a => `${a.sport ? `${ico({ gym: 'manubrio', run: 'corsa', walk: 'camminata', other: 'battito' }[a.sport])} ` : ''}${esc(cleanName(a.name))}`).join(' + '),
      rideIds: done.filter(a => !a.sport && !a.planned).map(a => a.id), dups: done.flatMap(a => a.dups || []), rideBlk: done.filter(a => !a.sport && a.blk?.b).sort((x, y) => y.movingTime - x.movingTime)[0]?.blk || null, doneEvent: fixed.find(e => e.category === 'WORKOUT') || null, tss: done.reduce((s, a) => s + (a.tss || 0), 0), secs: done.reduce((s, a) => s + (a.movingTime || 0), 0), bikeSecs: done.filter(a => !a.sport).reduce((s, a) => s + (a.movingTime || 0), 0), hard: done.some(a => (a.ifactor ?? 0) >= HARD_IF) });
    else if (date < today) Object.assign(day, { state: 'past', name: 'Nessuna uscita', tss: 0, secs: 0 });
    else if (fixed.length) {
      const e = fixed[0], hrs = (e.duration || 0) / 3600, IF = e.load && hrs ? Math.sqrt(e.load / hrs / 100) : 0;
      const name = String(e.name || '').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '');
      const fk = fixedKind(e, name, IF, hrs);
      // allenamento in bici in un giorno all'aperto: i TSS di intervals contano come sui rulli, si usa il fattore strada
      const rf = e.category === 'WORKOUT' && fk !== 'strength' && e.load > 0 ? rfOf(day, fk) : 1;
      Object.assign(day, { state: 'fixed', event: e, fk, name, tss: rf > 1 ? Math.round(e.load * rf) : e.load || 0, ...(rf > 1 ? { roadF: rf, tss0: e.load } : {}), secs: e.duration || 0, hard: /RACE/.test(e.category || '') || isQuality(fk) || fk === 'hard' });
    } else if (g && date === g.date) Object.assign(day, { state: 'goal', name: g.name || 'Obiettivo', tss: 0, secs: 0, hard: true });
    else { day.state = 'free'; day.edit = edits[dayKey(date)] || null; }
    plan.push(day);
  }
  const locked = plan.filter(d => d.state !== 'free').reduce((s, d) => s + (d.tss || 0), 0);
  // ore della bici: il corpo libero (e palestra, corsa, camminata) non conta nelle ore a settimana
  const rideSecs = d => (d.state === 'done' ? d.bikeSecs || 0 : d.kind === 'strength' || d.fk === 'strength' ? 0 : d.secs || 0);
  const lockedSecs = plan.filter(d => d.state !== 'free').reduce((s, d) => s + rideSecs(d), 0);
  // Dopo l'obiettivo (fino a 3 giorni): niente qualità né lunga, il giorno dopo recupero
  const gDate = Y ? S.goal?.gd ?? null : goal?.date ? sod(new Date(goal.date + 'T00:00:00').getTime()) : null;
  const afterGoal = d => gDate != null && daysBetween(d.date, gDate) >= 1 && daysBetween(d.date, gDate) <= 3;
  // Ieri un'uscita dura o lunga: oggi conta come giorno attaccato a un lavoro duro
  const yHard = acts.some(a => sod(a.date) === addDays(today, -1) && ((a.ifactor ?? 0) >= HARD_IF || (a.movingTime || 0) >= 9000));

  // Giorni in cui allenarsi: quelli abituali; se non bastano per il carico, anche quelli "a volte"
  const free = plan.filter(d => d.state === 'free');
  let use = free.filter(d => d.habit.kind === 'usual');
  const habitTss = list => list.reduce((s, d) => s + Math.max(d.habit.tss, 40), 0);
  // nello scarico gli stessi giorni di una settimana di carico (uscite più corte, non meno uscite)
  const selTarget = inDeload ? target / DL : target;
  if (userDays) use = free.filter(d => userDays.includes(d.wd)); // giorni scelti da te: solo quelli
  else {
    if (habitTss(use) < 0.85 * (selTarget - locked)) use = free.filter(d => d.habit.kind !== 'rare');
    if (!use.length && target - locked > 0) use = free.slice(0, 3);
  }
  // Solo OK (la proposta confermata così com'è): nella scelta dei lavori il giorno conta come una proposta del piano,
  // così confermarlo non rimescola gli altri giorni; la versione confermata torna prima delle durate
  const okOnly = free.filter(d => d.edit?.ok && !['mod', 'moved', 'fz', 'text', 'skip', 'add', 'sent'].some(k => d.edit[k]) && d.edit.kind);
  for (const d of okOnly) { d.okEdit = d.edit; d.edit = null; }
  // Modifiche dell'utente: "non posso" toglie il giorno (il piano si ridistribuisce), "esco" lo aggiunge, un tipo scelto resta
  use = use.filter(d => !d.edit?.skip && d.edit?.kind !== 'rest');
  for (const d of free) if (!d.edit?.skip && (d.edit?.add || (d.edit?.kind && d.edit.kind !== 'rest')) && !use.includes(d)) use.push(d);
  for (const d of use) if (d.edit?.kind) { d.kind = d.edit.kind; if (d.edit.recall) d.recall = true; } // un richiamo spostato o bloccato resta un richiamo
  for (const d of free) if (d.edit?.skip) d.why = 'non disponibile';
  // Feste in cui di solito non esci: niente allenamento (salvo che tu l'abbia aggiunto); il carico va sugli altri giorni
  const hol = ref ? ref.hol : holidayHabits(acts);
  for (const d of free) {
    const f = hol.skip(d.date);
    if (!f || d.edit?.add || (d.edit?.kind && d.edit.kind !== 'rest')) continue;
    d.holiday = f; d.why = `${f}: di solito non esci`;
    use = use.filter(x => x !== d);
  }

  // Scarico finale: niente lunga né lavori lunghi; negli ultimi 3 giorni prima dell'obiettivo niente qualità
  const inTaper = d => g && d.date < g.date && (g.taper ? d.date >= g.taperFrom : daysBetween(g.date, d.date) <= 3);
  const nearGoal = d => (g && d.date < g.date && daysBetween(g.date, d.date) <= 3) || afterGoal(d);
  // Obiettivo dentro la settimana: il giorno prima attivazione, il giorno dopo recupero
  if (gDate != null && gDate >= addDays(today, -1) && gDate < addDays(today, 7)) for (const d of free) {
    const k = daysBetween(gDate, d.date);
    if (d.edit?.skip || (d.edit?.kind && d.edit.kind !== 'openers')) continue; // "non posso" o una scelta tua restano
    if (k === 1 && g) { d.kind = 'openers'; if (!use.includes(d)) use.push(d); }
    else if (k === -1 && use.includes(d)) d.kind = 'recovery';
  }
  // Gare in calendario (anno a periodi): il giorno prima attivazione, il giorno dopo recupero
  if (Y) for (const e of events.filter(x => /RACE/.test(x.category || ''))) {
    const rd = sod(e.date);
    if (rd < addDays(wkStart, -1) || rd > addDays(wkStart, 7) || rd === gDate) continue;
    for (const d of free) {
      if (d.edit?.skip || (d.edit?.kind && !['openers', 'recovery'].includes(d.edit.kind))) continue;
      const k = daysBetween(rd, d.date);
      if (k === 1) { d.kind = 'openers'; d.why = `attivazione: domani ${cleanName(e.name) || 'gara'}`; if (!use.includes(d)) use.push(d); }
      else if (k === -1 && use.includes(d)) { d.kind = 'recovery'; d.why = 'recupero dopo la gara'; }
    }
  }
  if (raceA && loadWk) notes.push({ level: 'good', text: `Settimana con una <b>gara A</b>: carico ridotto di circa un terzo, per arrivarci freschi.` });
  use.sort((a, b) => a.date - b.date);
  // Weekend all'aperto, lunga, 2 specifici (mai attaccati tra loro né alla lunga), 1 recupero, poi fondo
  // settimane decise da te (Piano: "Fai scarico" / "Fai carico"), e l'avviso se i carichi di fila diventano troppi
  const userDl = DELOADS.map(monK).includes(wkStart), userLd = noDlT().includes(wkStart);
  if (userLd && loadWk) notes.push({ level: 'good', text: 'Settimana di <b>carico</b> decisa da te: lo scarico passa alla settimana prossima.' });
  if (loadWk && S) { let n = 0; for (let t = wkStart; S.at(t)?.type === 'load' && n < 12; t = addDays(t, -7)) n++;
    if (n > 4) notes.push({ level: 'warn', text: `<b>${n} settimane di carico di fila</b>: di solito si scarica dopo 3–4. Valuta uno scarico.` }); }
  if (inDeload && wk?.post) notes.push({ level: 'good', text: 'Settimana di recupero dopo la gara obiettivo: uscite facili e più corte, poi i blocchi ripartono.' });
  else if (inDeload) notes.push({ level: 'good', text: `${forced ? (userDl && wkStart > mondayOf(sod(now)) ? 'Scarico deciso da te' : 'Scarico anticipato da te') : 'Settimana di scarico'}: circa il 60% delle settimane di carico, con le stesse uscite ma più corte e ${dlEasy ? 'tutte facili (scelta nella scheda Obiettivo)' : 'solo richiami leggeri (2×5′ a ritmo; tutto facile dalla scheda Obiettivo)'}, così la fitness costruita si assorbe.${forced && g ? ' Dalla settimana prossima i blocchi ripartono.' : ''}` });
  // segnali di fatica (solo per la settimana di oggi, se non è già scarico o scarico finale)
  let deloadAlert = null;
  if (forced && wkStart === mondayOf(Date.now())) deloadAlert = { forced: true };
  else if (signals?.level === 'note' && wkStart === mondayOf(Date.now()) && !trans) notes.push({ level: 'warn', text: `${signals.list[0].text}: da tenere d’occhio.` });
  else if (signals?.level && wkStart === mondayOf(Date.now()) && !inDeload && !taperWk && !trans) {
    const nxt = S?.at(addDays(wkStart, 7));
    // la settimana prossima è già di scarico: dalla stagione o scelta da te (anche senza obiettivo)
    deloadAlert = { level: signals.level, list: signals.list, nextDeload: (!!nxt && ['deload', 'taper'].includes(nxt.type)) || forcedDeload(addDays(wkStart, 7)) };
  }
  if (trans) notes.push({ level: 'good', text: 'Settimana di transizione dopo l’obiettivo: solo uscite facili e corte per recuperare, poi si riparte.' });
  if (yFree && !inDeload) notes.push({ level: 'good', text: `Transizione: uscite libere e facili, a sensazione${yRow?.w !== 'free' ? '' : ', niente lavori'}. Circa ${fmtH(Math.round(yH * 2) / 2 * 3600)} a settimana (${yRow.vol}% delle tue ore).` });
  const raceWeek = d => (g && d.date < g.date && daysBetween(g.date, d.date) <= 6) || afterGoal(d); // settimana dell'obiettivo: niente lunga
  // Giri all'aperto del weekend: tengono almeno la durata delle tue uscite e crescono un po' alla volta
  const isOut = d => d.wd >= 5 && !indoor(d) && d.habit.rides > 0 && d.habit.secs >= m(120);
  // Sabato e domenica entrambi da pianificare: la lunga e uno specifico su strada (dentro la lunga se lo fai lì)
  const satD = use.find(d => d.wd === 5 && !d.kind), sunD = use.find(d => d.wd === 6 && !d.kind);
  const friD = plan.find(d => d.wd === 4);
  const weekendPair = !!(satD && sunD && !inTaper(sunD) && !raceWeek(sunD) && !trans);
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
  // Qualità già decise (in calendario o scelte da te) contano nel numero della settimana
  let nQ = P.n - plan.filter(d => (d.state === 'fixed' && d.hard) || (d.state === 'free' && isQuality(d.kind))).length;
  const lowToday = ready && (ready.score < 60 || ready.layoff); // anche al rientro da un fermo: oggi niente qualità
  // Costruzione con almeno 2 giorni sui rulli in settimana: soglia e VO2max lì (lavori precisi, a casa); il weekend
  // fuori nella settimana 1 è un giro normale, nelle settimane 2 e 3 ha il terzo lavoro, il più leggero (vedi lightDay)
  const wkdIn = use.filter(d => d.wd <= 4 && !d.kind && indoor(d) && !nearGoal(d) && !(d.date === today && lowToday));
  const buildIn = phaseKey === 'build' && !yRow && !!qD && !indoor(qD) && wkdIn.length >= 2 && P.n === 2 && nQ === 2;
  if (buildIn && !(loadWk && wk.j >= 1 && !lowToday)) qD = null;
  const satQ = !!qD, qLong = satQ && qD === wkLong;
  const outs = use.filter(d => !d.kind && isOut(d) && !inTaper(d) && !raceWeek(d) && !trans && !(satQ && d === qD));
  outs.forEach(d => { d.outFixed = true; });
  const longTaken = use.some(d => d.kind === 'long') || plan.some(d => d.state === 'fixed' && d.fk === 'long') || racesWk.length > 0; // la gara è già lo sforzo lungo
  let longDay = null;
  if (!longTaken && !trans) {
    const ok = d => !d.kind && !inTaper(d) && !raceWeek(d);
    if (weekendPair) longDay = qLong ? null : wkLong; // con lo specifico dentro, la lunga è quella giornata
    else if (outs.length) longDay = [...outs].sort((a, b) => b.habit.secs - a.habit.secs)[0];
    // con 3 giorni tutti sui rulli niente lunga: 2 specifici e un recupero
    else if (ph.days.some(x => x.long) && !(use.length <= 3 && use.every(indoor)))
      longDay = use.find(d => d.habit.long && ok(d)) || use.filter(d => ok(d) && d.habit.secs >= m(75)).sort((a, b) => b.habit.secs - a.habit.secs)[0]
        || (userDays && use.filter(d => ok(d) && d.wd >= 5).pop()) || null;
  }
  if (longDay) longDay.kind = 'long';
  for (const d of outs) if (!d.kind) d.kind = 'endurance';
  const hardDates = () => plan.filter(d => d.hard || isQuality(d.kind) || d.kind === 'long' || d.fk === 'long' || d.state === 'goal').map(d => d.date).concat(yHard ? [addDays(today, -1)] : []);
  const chosen = new Set(use.filter(d => isQuality(d.kind)).map(d => d.kind));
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
  // Settimane 2 e 3 del blocco con lo specifico del weekend: un terzo specifico, breve e leggero (tempo o sweet spot,
  // al massimo 1 ora) sul giorno feriale più vicino al weekend; nella prima settimana e nello scarico restano 2
  const extra3 = satQ && loadWk && wk.j >= 1 && P.n === 2 && nQ === 2 && !lowToday;
  if (extra3) nQ = 3;
  const k = Math.max(0, Math.min(nQ, cand.length));
  const best = k ? combos(cand, k).filter(set => !satQ || !cand.includes(qD) || set.includes(qD)).reduce((bst, set) => { const sc = scoreSet(set); return !bst || sc > bst.sc ? { set, sc } : bst; }, null).set : [];
  // Tema del blocco (cambia a ogni blocco, dal primo della fase) e progressione dentro il blocco; in scarico solo richiami
  const mi = wk?.mi ?? (phaseKey === 'keep' ? Math.floor(Math.round(wkStart / (7 * D)) / 4) : 0);
  const posQ = wk?.posQ ?? (phaseKey === 'specific' ? 2 : 1);
  const heavyWk = loadWk && (wk.factor >= 1.05 || phaseKey === 'specific'); // la settimana più carica del blocco
  const themeKey = ['taper', 'transition'].includes(phaseKey) ? null : mesoTheme(phaseKey, P.type, mi);
  const rounds = Math.floor(mi / ({ base: 3, build: 3, keep: 6 }[phaseKey] || 99));
  const theme = themeKey ? (rounds % 2 && THEMES[themeKey].alt) || THEMES[themeKey] : null; // al secondo giro il tema con le altre strutture
  const ySess = yRow ? yearSessions(yRow, wk) : null;
  // Costruzione: la soglia lunga ogni settimana e sempre più lunga: primo blocco 3×10′ → 2×15′ → 2×20′, dal secondo
  // 2×15′ → 2×20′ → 3×15′ (per una gara breve 3×8′ → 3×10′ → 3×12′); anche su strada
  const thrB = phaseKey === 'build' && !ySess ? (([sets, work]) => ({ sets, work }))((P.type === 'breve' ? [[3, 8], [3, 10], [3, 12]] : mi ? [[2, 15], [2, 20], [3, 15]] : [[3, 10], [2, 15], [2, 20]])[Math.max(0, Math.min(2, posQ))]) : null;
  const sessions = ySess ? [...ySess, ['tempo', 'steady']] : theme ? [...theme.s.map(([k, v, e]) => (thrB && k === 'threshold' && v === 'steady' ? [k, v, { ...(e || {}), ...thrB }] : [k, v, e])), ['tempo', 'steady']] : P.quality.map(k => [k, 'steady']);
  let si = Math.max(0, P.n - nQ); // le qualità già decise occupano i primi posti
  // in Costruzione con soglia e VO2max sui rulli il terzo lavoro è il giro fuori del weekend: tempo 2×20′ (settimana 2)
  // o sweet spot 2×15′ (settimana 3), anche in salita
  const lightDay = extra3 && best.length === 3 ? (buildIn && best.includes(qD) ? qD : best.filter(d => d.wd <= 4).sort((a, b) => b.date - a.date)[0]) : null;
  if (lightDay) {
    const kind = wk.j === 1 ? 'tempo' : 'sweetspot', road = lightDay === qD && !indoor(qD);
    Object.assign(lightDay, { kind, light: true, why: road ? 'leggero: soglia e VO2max sono sui rulli' : 'terzo specifico, breve: settimana di carico', q: { variant: 'steady', ...(road ? { sets: 2, work: kind === 'tempo' ? 20 : 15 } : progression(kind, 'steady', 0, P.type)) }, ...(road ? { roadQ: true } : {}) });
    chosen.add(kind);
  }
  // tipi dei richiami già fissati (spostati, bloccati), già caricati su intervals o già fatti questa settimana:
  // l'alternanza 83% / 88% continua da lì anche se elimini o sposti un richiamo
  const recallOf = e => { const m = String(e?.description || '').match(/2x\s*\n\s*-\s*5m\s+(8\d)%/);
    return m && (/richiamo leggero/i.test(e.name || '') || /-\s*3m\s+55%/.test(e.description)) ? (+m[1] <= 85 ? 'tempo' : 'sweetspot') : null; };
  const rk = plan.filter(d => d.state === 'free' && d.recall && !best.includes(d)).map(d => d.kind)
    .concat(plan.map(d => recallOf(d.state === 'done' ? d.doneEvent : d.state === 'fixed' ? d.event : null)).filter(Boolean));
  for (const d of best.filter(x => x !== lightDay).sort((a, b) => a.date - b.date)) {
    if (inDeload && dlEasy) { d.kind = 'endurance'; d.why = 'scarico tutto facile: fondo in Z2'; continue; } // scelta nella scheda Obiettivo
    if (inDeload) { // richiami alternati, contando anche quelli già fissati (spostati, bloccati) della settimana
      const base = ['sweetspot', 'tempo'][si++ % 2], other = base === 'tempo' ? 'sweetspot' : 'tempo', n = k => rk.filter(x => x === k).length;
      d.kind = n(base) <= n(other) ? base : other; rk.push(d.kind); d.recall = true; d.why = 'richiamo leggero (scarico): 2×5′ a ritmo per non perdere brillantezza'; continue; }
    const [kind, variant, extra] = sessions[si++ % sessions.length];
    d.kind = kind; chosen.add(kind);
    d.q = { variant, ...progression(kind, variant, posQ, P.type, rounds), ...(extra || {}) };
    if (extra?.climb) d.why = 'forza in salita: rapporto duro, 50–60 rpm';
    if (variant === 'sfr') d.why = 'SFR: ripetute in salita col rapporto duro, giù facile';
  }
  // Specifico su strada (sabato o altri giorni fuori): niente lavori frazionati, solo blocchi lunghi che si fanno
  // su una salita anche in gruppo (soglia lunga, sweet spot, Z3, forza, SFR, progressivi, decrescenti). Quelli
  // articolati vanno sui rulli. Nell'anno a periodi il fuori soglia a ripetute lunghe (3–5′, 4×8′) anche su una salita
  const ROAD_V = ['steady', 'torque', 'forza', 'sfr', 'progressive', 'descending', 'long8'];
  const ROAD_ALT = { tempo: ['steady', 'progressive', 'torque'], sweetspot: ['steady', 'progressive'], threshold: ['steady', 'descending', 'torque'], vo2: ['steady', 'long8'] };
  const roadOk = d => (d.kind !== 'vo2' || (Y && ['steady', 'long8'].includes(d.q?.variant || 'steady'))) && ROAD_V.includes(d.q?.variant || 'steady');
  for (const d of best) {
    if (d.recall || d.light || !isQuality(d.kind) || indoor(d)) continue;
    if (!roadOk(d)) {
      const sw = best.find(x => x !== d && !x.recall && !x.light && indoor(x) && isQuality(x.kind) && roadOk(x));
      if (sw) { [d.kind, sw.kind] = [sw.kind, d.kind]; [d.q, sw.q] = [sw.q, d.q]; }
      else {
        // nessuno da scambiare: il lavoro più frazionato (VO2max) va sui rulli, su strada la versione a blocchi lunghi
        const x = best.find(y => y !== d && !y.recall && !y.light && indoor(y) && isQuality(y.kind) && y.kind !== 'vo2');
        if (x && d.kind === 'vo2') { [d.kind, x.kind] = [x.kind, d.kind]; [d.q, x.q] = [x.q, d.q]; }
        // senza rulli il VO2max in Costruzione resta, su strada a ripetute lunghe in salita; nelle altre fasi diventa soglia
        const kind = d.kind === 'vo2' && !Y && phaseKey !== 'build' ? 'threshold' : d.kind; d.kind = kind;
        // la versione da strada diversa da quella degli altri giorni con lo stesso lavoro (niente due sedute uguali)
        const usedV = best.filter(y => y !== d && y.kind === kind).map(y => y.q?.variant || 'steady');
        const ra = ROAD_ALT[kind] || ['steady'], r0 = mi % ra.length; // a ogni blocco si parte da una versione diversa
        const alt = [...ra.slice(r0), ...ra.slice(0, r0)].find(v => !usedV.includes(v)) || 'steady';
        const pq = d.q?.pct && alt === 'long8' ? Math.max(105, Math.min(108, d.q.pct - 7)) : d.q?.pct;
        d.q = { variant: alt, ...progression(kind, alt, posQ, P.type, rounds), ...(pq ? { pct: pq } : {}), ...(kind === 'vo2' && !Y ? { climb: true } : {}) }; }
    }
    // blocchi lunghi che crescono nelle settimane del blocco
    const ROAD = { threshold: [[3, 10], [2, 15], [2, 20]], sweetspot: [[3, 12], [2, 20], [3, 20]], tempo: [[2, 20], [3, 20], [2, 30]], ...(Y ? {} : { vo2: [[5, 4], [4, 5], [5, 5]] }) };
    if ((d.q?.variant || 'steady') === 'steady' && ROAD[d.kind]) { const [sets, work] = d.kind === 'threshold' && thrB ? [thrB.sets, thrB.work] : ROAD[d.kind][Math.max(0, Math.min(2, posQ))]; d.q = { ...d.q, variant: 'steady', sets, work }; }
    d.roadQ = true; d.why = d.kind === 'vo2' ? 'VO2max su strada: ripetute lunghe in salita, giù piano' : 'su strada: blocchi lunghi, da fare su una salita anche in gruppo';
  }
  // l'intestazione dice quello che fai davvero: senza rulli il VO2max della Costruzione è su strada, in salita
  const roadV = phaseKey === 'build' && theme ? best.find(d => d.kind === 'vo2' && d.q?.climb) : null;
  const thName = roadV ? `soglia e ${roadV.q.variant === 'long8' ? '4×8′' : 'VO2max'} in salita` : theme?.name;
  // Un recupero: meglio tra due specifici, altrimenti il giorno dopo un lavoro duro o la lunga. Solo con 5 o più
  // giorni in bici (con meno giorni ogni uscita conta, il riposo c'è già) e non nello scarico (è già tutto leggero)
  const restUse = use.filter(d => !d.kind);
  const rideDays = use.length + plan.filter(d => (d.state === 'done' && d.bikeSecs > 0) || (d.state === 'fixed' && d.fk !== 'strength')).length;
  if (restUse.length && !(g && g.phase === 'taper') && !inDeload && (rideDays >= 5 || trans)) {
    const qd = use.filter(d => isQuality(d.kind) || d.kind === 'long' || d.fk === 'long').map(d => d.date).concat(plan.filter(d => d.state === 'fixed' && d.hard).map(d => d.date));
    const sc = d => (qd.some(t => daysBetween(d.date, t) >= 1 && daysBetween(d.date, t) <= 2) && qd.some(t => daysBetween(t, d.date) >= 1 && daysBetween(t, d.date) <= 2) ? 5 : 0)
      + (qd.some(t => daysBetween(d.date, t) === 1) ? 3 : 0) + (indoor(d) ? 1 : 0);
    const r = restUse.reduce((bst, d) => (!bst || sc(d) > sc(bst) ? d : bst), null);
    r.kind = 'recovery'; r.why = trans ? 'recupero dopo l’obiettivo' : 'recupero tra i lavori';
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
  for (const d of okOnly) {
    d.edit = d.okEdit; delete d.okEdit;
    if (d.kind !== d.edit.kind) { for (const k of ['q', 'light', 'recall', 'roadQ', 'lowCap', 'why', 'holiday']) delete d[k]; d.kind = d.edit.kind; }
    if (d.kind !== 'rest' && !use.includes(d)) { use.push(d); use.sort((a, b) => a.date - b.date); }
  }

  // Durate. Per ogni giorno: un minimo, la durata abituale e un massimo. Sui rulli 1h (1h30 nelle settimane più cariche,
  // per la lunga e in Costruzione quando il lavoro lo chiede). Fuori la lunga cresce di 20′ per settimana di carico rispetto all'uscita più lunga delle ultime
  // 4 settimane, gli altri giri di 15′, fino al tetto della stagione; i giri all'aperto non scendono sotto la tua durata
  // abituale. Poi una sola scala per tutti i giorni, trovata per arrivare al carico della settimana dentro le ore.
  // Un giorno con durata/serie/potenza scelte dall'utente resta com'è.
  const vOf = d => Math.round(d.date / (7 * D)) + d.wd;
  const sized = d => d.edit && ['secs', 'sets', 'work', 'pct', 'text'].some(k => d.edit[k] != null);
  // uscite più lunghe delle ultime 4 settimane: per giorno della settimana e in assoluto
  const rec = Array(7).fill(0); let recMax = 0;
  { const by = new Map(); for (const a of acts) if (a.date >= addDays(wkStart, -28) && a.date < wkStart) { const k = sod(a.date); by.set(k, (by.get(k) || 0) + (a.movingTime || 0)); }
    for (const [k, s] of by) { const wd = (new Date(k).getDay() + 6) % 7; rec[wd] = Math.max(rec[wd], s); recMax = Math.max(recMax, s); } }
  const grow = loadWk || (!g && !trans && !Y) ? 1 : 0; // si cresce solo nelle settimane di carico (o senza obiettivo)
  const habLong = ref ? ref.long : Math.max(0, ...ph.days.filter(x => x.rides > 0).map(x => x.secs || 0));
  const longCap = Math.min(longCapOf(P.type, habLong), hoursCap ? Math.max(m(120), hoursCap * 0.5) : Infinity);
  const clampS = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  // [minimo, abituale, massimo, come si scala]: 'f' con la scala, 'q' fino a +15% (qualità), 'x' fisso
  const bounds = d => {
    const out = !indoor(d), pref0 = d.habit.secs || m(60);
    if (d.kind === 'openers') return [m(45), m(45), m(45), 'x'];
    if (d.recall) return [m(50), m(50), m(50), 'x'];
    if (d.kind === 'recovery') { const t = clampS(pref0, m(30), out ? m(60) : m(45)); return [t, t, t, 'x']; }
    let lo, pref, hi, mode = 'f';
    const satLong = satQ && d === qD && isQuality(d.kind) && out && d.habit.secs >= m(120);
    if (satLong) { // lo specifico dentro il giro lungo del weekend: cresce come la lunga
      pref = pref0; hi = Math.min(qLong ? longCap : m(300), Math.max(qLong ? recMax : rec[d.wd] || pref0, m(90)) + grow * m(20)); lo = Math.min(pref, hi);
    } else if (isQuality(d.kind)) {
      pref = Math.max(m(45), pref0); mode = 'q'; lo = m(45);
      hi = !out ? (d.light ? m(60) : Math.max(heavyWk ? m(90) : m(60), pref0)) : d.light ? m(75) : m(150);
      // Costruzione sui rulli: il tempo che serve al lavoro intero (2×20′ = 1h15, 3×15′ = 1h25), fino a 1h30. La soglia
      // resta sempre intera; il VO2max si accorcia se la settimana è già piena
      if (!out && !d.light && phaseKey === 'build' && d.q) {
        const up5 = x => Math.ceil(x / m(5)) * m(5), need = up5(makeWorkout(d.kind, m(45), ftp, { ...d.q }).secs);
        hi = Math.min(m(90), Math.max(hi, need)); pref = Math.max(pref, Math.min(need, hi));
        if (d.kind === 'threshold') lo = Math.min(need, hi);
        else if (MICRO[d.q.variant]) lo = Math.min(hi, up5(makeWorkout(d.kind, m(45), ftp, { ...d.q, series: Math.min(2, d.q.series || 2) }).secs)); // almeno 2 serie
      }
      if (inTaper(d)) hi = Math.min(hi, m(60));
    } else if (d.kind === 'long') {
      pref = Math.max(pref0, ...ph.days.filter(x => x.long).map(x => x.secs), m(90)) * P.longMul * P.endMul;
      if (!out) { lo = m(60); hi = Math.max(m(90), pref0); } else { hi = Math.min(longCap, Math.max(recMax, m(90)) + grow * m(20)); lo = d.outFixed ? Math.min(pref, hi) : Math.min(m(90), hi); }
      if (inDeload) { hi = Math.min(hi, Math.max(m(90), 0.65 * pref)); lo = m(60); pref = Math.min(pref, hi); } // scarico: circa 2/3 della lunga
      if (inTaper(d)) { hi = Math.min(hi, m(120)); lo = m(60); }
    } else { // fondo
      pref = pref0 * P.endMul; lo = m(45);
      if (!out) hi = Math.max(heavyWk ? m(90) : m(60), pref0);
      else if (d.outFixed) { hi = Math.min(m(180), Math.max(rec[d.wd] || pref, m(60)) + grow * m(15)); lo = Math.min(pref, hi); }
      else hi = Math.min(m(150), Math.max(pref * 1.3, pref + m(20)));
      if (inDeload) { hi = Math.min(hi, Math.max(m(60), 0.7 * pref)); lo = m(40); }
      if (inTaper(d) || trans) { hi = Math.min(hi, m(75)); lo = m(40); }
    }
    if (d.lowCap) hi = Math.min(hi, m(60));
    hi = Math.max(hi, m(30)); lo = Math.min(lo, hi);
    return [lo, pref, hi, mode];
  };
  const secsAt = (d, f) => { const [lo, pref, hi, mode] = d.bnd; return clampS(Math.round(pref * (mode === 'x' ? 1 : mode === 'q' ? Math.min(f, 1.15) : f) / m(5)) * m(5), lo, hi); };
  // intensità del fondo: quella delle tue uscite di quel giorno (tra il 65% e il 75% della FTP); se quel giorno di
  // solito fai lavori (o non esci) quella delle tue uscite facili, la stessa che usa la scheda Obiettivo
  const outPct = d => {
    const r = d.habit.secs > 0 && (d.habit.qualShare || 0) < QS && (d.habit.hardShare || 0) < QS ? d.habit.tss / (d.habit.secs / 3600) : 0;
    return Math.max(65, Math.min(75, r > 0 ? Math.round(100 * Math.sqrt(r / 100)) : rate.pct || 68));
  };
  // fattore strada: i TSS stimati di un giro all'aperto moltiplicati per quanto rendi davvero fuori (dalle tue uscite)
  const roadOf = (d, wo) => {
    const f = wo.tss > 0 ? rfOf(d, d.kind) : 1;
    return Object.assign(wo, f > 1 ? { tss: Math.round(wo.tss * f), roadF: f, tss0: wo.tss } : { roadF: null, tss0: null });
  };
  const build = (d, secs) => Object.assign(d, roadOf(d, build0(d, secs)));
  const build0 = (d, secs) => {
    if (!d.kind || d.kind === 'rest') return makeWorkout('rest', 0, ftp);
    if (d.kind === 'strength') { // circuito A/B alternato nella settimana (e da una settimana all'altra), esercizi a rotazione, progressione nel blocco
      const i = plan.filter(x => x.state === 'free' && x.kind === 'strength').indexOf(d), wn = Math.round(wkStart / (7 * 864e5));
      const sv = d.edit?.circ ? d.edit : { circ: (Math.max(0, i) + wn) % 2 ? 'B' : 'A', rot: wn, lvl: loadWk ? wk.j ?? 1 : 1, light: inDeload || taperWk };
      return Object.assign(d, makeWorkout('strength', d.edit?.secs || m(P.strength >= 2 ? 30 : 20), ftp, sv));
    }
    if (d.edit?.text) return tagWritten(Object.assign(d, makeWorkout(d.kind, d.edit.secs ?? secs ?? m(60), ftp, { v: vOf(d), ...(d.q || {}), ...d.edit }), written(d.edit.text)));
    if (sized(d)) return Object.assign(d, makeWorkout(d.kind, d.edit.secs ?? secs ?? m(60), ftp, { v: vOf(d), ...(d.q || {}), ...d.edit }));
    if (d.recall) return Object.assign(d, makeWorkout(d.kind, m(50), ftp, { recall: true }));
    const satLong = satQ && d === qD && isQuality(d.kind) && !indoor(d) && d.habit.secs >= m(120);
    // lunga: in Specifica (e nella settimana più carica della Costruzione) con il finale in tempo
    const lv = d.kind === 'long' ? ((phaseKey === 'specific' && P.type !== 'breve') || (phaseKey === 'build' && heavyWk) ? 1 : 0) : vOf(d);
    const q = isQuality(d.kind) ? { ...(d.q || { variant: 'steady', ...progression(d.kind, 'steady', posQ, P.type) }), fit: indoor(d) } : {};
    const pct = ['long', 'endurance'].includes(d.kind) ? outPct(d) : undefined;
    let wo = makeWorkout(d.kind, secs, ftp, { v: lv, ...q, ...(pct ? { pct } : {}) });
    // Readiness non piena (sotto 70): oggi il lavoro di qualità ha una serie in meno
    if (d.date === today && ready && ready.score < 70 && isQuality(d.kind) && wo.params.sets > 1) {
      wo = makeWorkout(d.kind, secs, ftp, { v: lv, ...q, sets: wo.params.sets - 1, ...(q.series > 1 ? { series: q.series - 1 } : {}) });
      d.why = `Readiness ${ready.score}: una serie in meno`;
    }
    // mai oltre il TSS massimo di un giorno (lo stesso limite di "↑ Aumenta")
    const cap = dayTssCap(C0, d.kind === 'long' || satLong), rf = rfOf(d, d.kind); // con il fattore strada
    d.atCap = wo.tss * rf > cap; // al tetto del giorno: per l'avviso sul carico della settimana
    if (wo.tss * rf > cap) wo = makeWorkout(d.kind, Math.round(secs * cap / (wo.tss * rf) / m(5)) * m(5), ftp, { v: lv, ...q, ...(pct ? { pct } : {}) });
    return Object.assign(d, wo);
  };
  const flex = () => plan.filter(d => d.state === 'free' && d.kind && d.kind !== 'rest');
  const apply = f => { let tss = locked, secs = lockedSecs; for (const d of flex()) { build(d, d.bnd ? secsAt(d, f) : null); tss += d.tss || 0; secs += rideSecs(d); } return { tss, secs }; };
  // la scala più alta che resta dentro il carico della settimana e dentro le ore
  const fill = () => {
    for (const d of flex()) d.bnd = d.kind === 'strength' || sized(d) ? null : bounds(d);
    let lo = 0.3, hi = 4;
    for (let n = 0; n < 24; n++) { const mid = (lo + hi) / 2, r = apply(mid); if (r.tss <= target && (!hoursCap || r.secs <= hoursCap)) lo = mid; else hi = mid; }
    return apply(lo);
  };
  let res = fill();
  // Se i giorni non bastano per il carico: si aggiunge un'uscita (al massimo due) tra i giorni di riposo, prima quelli
  // in cui a volte esci; resta sempre almeno un giorno di riposo vero; mai il giorno prima o dopo l'obiettivo
  const added = [];
  if (!userDays && !inDeload && !trans && !yFree && !(gDate != null && daysBetween(gDate, today) >= 0 && daysBetween(gDate, today) <= 1)) {
    const pure = () => free.filter(d => (!d.kind || d.kind === 'rest') && !d.edit && !d.holiday);
    const cands = pure().filter(d => !nearGoal(d) && !(gDate != null && Math.abs(daysBetween(d.date, gDate)) <= 1) && !(d.date === today && lowToday))
      .sort((a, b) => (isKey(plan[plan.indexOf(a) + 1]) ? 1 : 0) - (isKey(plan[plan.indexOf(b) + 1]) ? 1 : 0) || b.habit.freq - a.habit.freq || b.habit.secs - a.habit.secs);
    for (const d of cands) {
      if (res.tss >= 0.92 * target || added.length >= 2 || pure().length < 2 || (hoursCap && res.secs + m(60) > hoursCap)) break;
      d.kind = 'endurance'; d.why = taperWk ? 'uscita facile per tenere il ritmo nello scarico' : 'aggiunta per arrivare al carico dell’obiettivo'; use.push(d); added.push(d);
      res = fill();
    }
  }
  plan.filter(d => d.state === 'free' && !d.kind).forEach(d => Object.assign(d, makeWorkout('rest', 0, ftp)));
  // perché un giro all'aperto ha quella durata
  for (const d of flex()) {
    if (!d.bnd || d.recall || !['long', 'endurance'].includes(d.kind) && !(satQ && d === qD)) continue;
    const pref = d.bnd[1], hi = d.bnd[2];
    if (inDeload && !indoor(d)) d.why = 'scarico: giro più corto';
    else if (d.outFixed || d.kind === 'long' || d === qD) {
      if (pref > hi + m(10) && d.secs >= hi - m(5) && grow) d.why = `${d.why && d === qD ? d.why + ' · ' : ''}verso le ${fmtH(pref)} che fai in stagione: +${d.kind === 'endurance' ? 15 : 20}′ a settimana`;
      else if (d.secs > pref + m(10)) d.why = `${d.why && d === qD ? d.why + ' · ' : ''}${fmtDur(d.secs - pref)} più del solito: il carico cresce un po’ alla volta`;
      else if (d.outFixed && !d.why) d.why = 'giro all’aperto: durata dalle tue uscite';
    }
    if (satQ && d === qD && !/specifico dentro/.test(d.why || '')) d.why = `${qLong ? 'la tua lunga' : 'giro lungo abituale'} con lo specifico dentro${d.roadQ ? ': blocchi lunghi, cerca una salita' : ''}${d.why ? ' · ' + d.why : ''}`;
  }
  // Ore a settimana: se le durate minime non ci stanno, si accorcia prima il fondo, poi la lunga e i giri fuori,
  // poi il recupero, poi la parte facile degli specifici
  if (hoursCap) {
    const wkSecs = () => plan.reduce((t, x) => t + rideSecs(x), 0);
    const order = ['endurance', 'long', 'recovery', 'tempo', 'sweetspot', 'threshold', 'vo2'];
    const mins = { endurance: m(45), long: m(75), recovery: m(30) };
    const list = plan.filter(d => d.state === 'free' && order.includes(d.kind) && !sized(d) && !d.recall)
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.outFixed ? 1 : 0) - (b.outFixed ? 1 : 0) || b.secs - a.secs);
    for (const d of list) {
      const over = wkSecs() - hoursCap;
      if (over <= 0) break;
      const tgt = Math.max(mins[d.kind] ?? (isQuality(d.kind) && indoor(d) && d.bnd ? d.bnd[0] : m(45)), Math.round((d.secs - over) / m(5)) * m(5)); // sui rulli non sotto il minimo del lavoro
      if (tgt >= d.secs) continue;
      const wo = makeWorkout(d.kind, tgt, ftp, isQuality(d.kind) ? { ...(d.q || {}), fit: indoor(d) } : { v: d.params?.v || 0, ...(d.params?.pct ? { pct: d.params.pct } : {}) });
      if (wo.secs < d.secs) Object.assign(d, roadOf(d, wo), { why: `accorciato per stare nelle ${fmtH(hoursCap)} a settimana` });
    }
    if (wkSecs() > hoursCap + m(10)) notes.push({ level: 'warn', text: `Con ${fmtH(hoursCap)} a settimana non ci sta tutto: la settimana resta di ${fmtH(wkSecs())}. Togli un giorno nell’obiettivo o aumenta le ore.` });
  }
  if (inDeload && locked > target) notes.push({ level: 'warn', text: `Per lo scarico servirebbero circa <b>${Math.round(target)} TSS</b>, ma gli allenamenti già fatti o in calendario ne fanno ${Math.round(locked)}: valuta di eliminarne uno (tocca ${ico('puntina')} e poi Elimina).` });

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
    d.kind = 'endurance'; d.bnd = bounds(d); build(d, secsAt(d, 1)); simulate();
  }

  const total = plan.reduce((s, d) => s + (d.tss || 0), 0);
  const end = plan[plan.length - 1];
  const WDN = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
  if (added.length) notes.push({ level: '', text: `Con i tuoi giorni abituali non arrivavi al carico ${taperWk ? 'dello scarico' : 'dell’obiettivo'}: ho aggiunto un’uscita di fondo ${LIST(added.map(d => WDN[d.wd]))}. Se non puoi, tocca <b>Non posso</b>.` });
  if (unreachable) notes.push({ level: '', text: `Con ${fmtH(Math.round(Math.min(hoursOf(wkStart), capH) * 2) / 2 * 3600)} a settimana la fitness voluta non ci sta: il piano fa il massimo sostenibile (${Math.round(target)} TSS questa settimana). Nella scheda Obiettivo trovi dove arrivi e quante ore servirebbero.` });
  // previsione all'obiettivo (la stessa simulazione della scheda Obiettivo, ripartendo da come finisce la settimana)
  let atGoal = null;
  if (g && !Y) {
    const eve = plan.find(d => d.date === addDays(g.date, -1)); // obiettivo dentro la settimana: fitness della vigilia
    atGoal = eve?.ctl ?? end.ctl;
    if (g.days > 7) {
      const st2 = { ws: addDays(wkStart, 7), c: end.ctl, recent: [...st.recent.slice(1), total] };
      atGoal = Math.max(Math.min(g.ctl, weekPlanTarget(goal, st2, { rate, hoursOf: t => Math.min(hoursOf(t), capH), maxH: capH, lostH: ref?.lostH, now }).reach), loadWk || inDeload ? 0 : end.ctl);
    }
  }
  const reached = atGoal != null && Math.round(atGoal) >= g.ctl - 1;
  // settimana sotto il carico: se all'obiettivo arrivi comunque non è un problema (niente avviso), altrimenti
  // l'avviso dice il motivo vero: ore piene, uscite già al massimo della crescita graduale o giorni che mancano
  let short = false;
  if (total < target * 0.9 && !taperWk && !inDeload && !trans && !yFree && !reached) {
    short = true;
    // un'altra strada darebbe più carico con gli stessi giorni? si prova e, se conviene, si propone
    let alt = null;
    if (g && !Y && !noAlt) for (const style of Object.keys(GOAL_STYLES)) {
      if (style === P.style) continue;
      const t = buildPlan({ ...args, goal: { ...goal, style }, noAlt: true }).total;
      if (t > total * 1.05 && (!alt || t > alt.t)) alt = { style, t };
    }
    const byH = hoursCap && plan.reduce((t, x) => t + rideSecs(x), 0) >= hoursCap - m(15);
    const rides = flex().filter(d => d.bnd && d.state === 'free' && d.date >= today);
    const atMax = rides.length && rides.every(d => d.atCap || d.secs >= secsAt(d, 10) - m(5)); // ogni giorno già alla durata massima che il piano gli dà
    notes.push({ level: 'warn', text: `Questa settimana arrivi a ${Math.round(total)} TSS su ${Math.round(target)}.${alt
      ? ` Con la strada <b>${GOAL_STYLES[alt.style]}</b> arriveresti a circa ${Math.round(alt.t)}. <button class="pl-style" data-style="${alt.style}">Passa a ${GOAL_STYLES[alt.style].split(' (')[0]}</button>`
      : byH ? ` Le ${fmtH(hoursCap)} della settimana sono piene: per crescere servono più ore nell’obiettivo.`
      : atMax ? ` Le uscite sono già al massimo per la tua fitness di oggi: crescono un po’ alla volta, senza salti.${userDays ? ' Per arrivarci prima aggiungi un giorno nell’obiettivo.' : ''}`
      : userDays ? ' Per restare nel piano aggiungi un giorno nell’obiettivo, allunga qualche uscita o abbassa la fitness voluta.' : ' Per restare nel piano allunga qualche uscita o abbassa la fitness voluta.'}` });
  }
  if (atGoal != null) notes.push({ level: reached ? 'good' : '', text: `Tenendo questo ritmo arrivi ${g.name ? `a ${esc(g.name)} ` : ''}con fitness circa <b>${Math.round(atGoal)}</b> al picco (obiettivo ${g.ctl})${reached && total < target * 0.9 && !taperWk && !inDeload ? `, anche con ${Math.round(total)} TSS questa settimana: le uscite crescono un po’ alla volta` : ''}.` });
  const wkName = inDeload ? `${P.name} · scarico` : loadWk ? `${P.name} · settimana ${wk.j + 1} di ${wk.L}` : P.name;
  const yName = yRow && yRow.w !== 'free' && !taperWk ? `${YEAR_W[yRow.w].toLowerCase()}${yRow.pct ? ` ${yRow.pct}%` : ''}` : null;
  // settimana già chiusa (da oggi niente più da fare: solo riposi, «non posso» o palestra), oppure il fatto arriva già
  // quasi al carico di questa settimana fatta di scarico (manca meno di 50′ facili): lo scarico si propone dalla settimana
  // prossima, il fatto non si tocca. Il carico di scarico è quello vero: il piano rifatto con questa settimana di scarico
  if (deloadAlert && !deloadAlert.forced) {
    let next = !plan.some(d => d.date >= sod(now) && toDo(d));
    if (!next) {
      const keep = DELOADS; DELOADS = [...DELOADS, isoD(wkStart)];
      let dlT = null; try { dlT = buildPlan({ ...args, signals: null, noAlt: true }).target; } finally { DELOADS = keep; }
      const doneT = plan.filter(d => d.state === 'done').reduce((s, d) => s + (d.tss || 0), 0);
      next = dlT != null && dlT - doneT < makeWorkout('endurance', m(50), ftp).tss;
    }
    deloadAlert.next = next;
  }
  return { days: plan, wkStart, deload: inDeload, dlEasy, deloadAlert, wkMode: { type: taperWk ? 'taper' : trans || yFree ? 'free' : inDeload ? 'deload' : 'load', user: userDl ? 'deload' : userLd ? 'load' : null, post: !!wk?.post, season: !!S }, ready: ready ? { score: ready.score, layoff: !!ready.layoff, tss: todayTss(ready.score, ready.layoff, pmc[pmc.length - 1]?.ctl).tss } : null, target: Math.round(target), total: Math.round(total), phase: phaseKey, themeName: theme ? thName : yName, phaseInfo: { name: wkName, text: inDeload ? 'settimana di scarico: stesse uscite, più corte' : trans ? 'dopo l’obiettivo: uscite facili' : `${themeKey ? `tema del blocco: ${thName} · ` : yName ? `lavoro del mese: ${yName} · ` : ''}${phaseText(P, plan)}` }, year: Y ? { row: yRow, hours: yH } : null, goal: g, ctl0: C0, ctlEnd: end.ctl, tsbEnd: end.tsb, short, enough: reached, notes };
}
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Modifiche proposte per un giorno: "troppo" o "poco" ----------
// Ogni opzione è una modifica completa (tipo, durata, serie, potenza) con l'anteprima del risultato.
// Lavoro da mettere in un'uscita accorciata (o allungata): tempo se la settimana ha già i suoi lavori di qualità
// (fatti, in calendario o nel piano) o se il giorno prima o dopo è duro; altrimenti sweet spot. Mai soglia o VO2max
// al posto della lunga: da lì ci si aspetta volume aerobico
function swapWork(plan, d) {
  if (!plan) return 'tempo';
  const qual = x => x !== d && (x.state === 'free' ? isQuality(x.kind) : x.state === 'fixed' ? !!x.hard
    : x.state === 'done' ? !!x.hard || (!!x.doneEvent && isQuality(fixedKind(x.doneEvent, cleanName(x.doneEvent.name), 0, 0))) || /sweet\s*-?\s*spot|soglia|threshold|\btempo\b|vo2|over\s*-?\s*\/?\s*under/i.test(x.name || '') : false);
  const n = PHASES[plan.phase]?.n ?? 2, nQ = plan.days.filter(qual).length;
  const near = plan.days.filter(x => Math.round(Math.abs(x.date - d.date) / D) === 1 && (qual(x) || x.hard));
  return nQ >= Math.max(1, n) || near.length ? 'tempo' : 'sweetspot';
}
export function adjustOptions(d, dir, ftp, ctl = 0, plan = null) {
  const W = p => (ftp ? `${round5(p * ftp / 100)} W` : `${p}%`);
  const out = [];
  const opt = (label, edit, note = '') => {
    if (d.params?.v != null && edit.v == null) edit = { ...edit, v: d.params.v }; // la variante resta
    if (d.params?.variant && edit.kind === d.kind && !edit.variant) edit = { ...['variant', 'series', 'reps', 'ext'].reduce((o, k) => (d.params[k] != null ? { ...o, [k]: d.params[k] } : o), {}), ...edit };
    if (d.kind === 'strength' && edit.kind === 'strength') edit = { ...d.params, ...edit }; // stesso circuito, solo più corto o più lungo
    const wo = makeWorkout(edit.kind, edit.secs ?? d.secs, ftp, edit);
    // aumentare oltre i limiti sostenibili non è possibile: l'opzione non compare
    const limit = edit.kind === 'rest' ? null : withinLimits(edit, wo, ctl);
    if (limit && dir !== 'less') { out.blocked = (out.blocked || []).concat(`${label}: ${limit}`); return; }
    if (dir === 'less' && edit.kind !== 'rest') {
      if (['sets', 'work', 'pct'].some(k => edit[k] != null && wo.params?.[k] != null && wo.params[k] !== edit[k])) return; // già al minimo
      if (edit.kind === d.kind && wo.secs === d.secs && wo.tss === d.tss) return; // non cambierebbe niente
    }
    const tss = edit.kind === 'rest' ? 0 : wo.tss;
    out.push({ label, edit, tss, preview: edit.kind === 'rest' ? 'riposo' : `${wo.short} · ${fmtDur(wo.secs)} · ${wo.tss} TSS${note ? ` ${note(wo)}` : ''}` });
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
  if (isQuality(k) && MICRO[p.variant] && p.series && p.reps) { // micro-intervalli: si cambiano le serie e le ripetute
    const base = { kind: k, sets: p.sets, work: p.work, pct: p.pct, secs: d.secs }, cy = MICRO[p.variant][0] + MICRO[p.variant][1], s1 = m(p.reps * cy / 60 + 3);
    if (dir === 'less') {
      opt(`Potenza −5% (${W(Math.round(p.pct * 0.95))})`, { ...base, pct: Math.round(p.pct * 0.95) });
      if (p.series > 1) opt(`${p.series - 1} serie da ${p.reps}`, { ...base, series: p.series - 1, secs: Math.max(m(45), d.secs - s1) });
      if (p.reps - 2 >= 6) opt(`${p.reps - 2} ripetute per serie`, { ...base, reps: p.reps - 2, secs: Math.max(m(45), d.secs - m(2 * cy * p.series / 60)) });
      opt('Fondo al posto della qualità', { kind: 'endurance', secs: d.secs });
      noBike();
    } else {
      opt(`Potenza +5% (${W(Math.round(p.pct * 1.05))})`, { ...base, pct: Math.round(p.pct * 1.05) });
      if (p.series < 4) opt(`${p.series + 1} serie da ${p.reps}`, { ...base, series: p.series + 1, secs: d.secs + s1 });
      if (p.reps + 2 <= 16) opt(`${p.reps + 2} ripetute per serie`, { ...base, reps: p.reps + 2, secs: d.secs + m(2 * cy * p.series / 60) });
    }
  } else if (isQuality(k)) {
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
      // più corta con un lavoro dentro (es. sui rulli al posto della lunga): recupera una parte del carico
      if (k !== 'recovery' && min >= 90) {
        const w = swapWork(plan, d), other = w === 'tempo' ? 'sweetspot' : 'tempo', NM = { tempo: 'lavoro tempo', sweetspot: 'sweet spot' };
        const of = () => `su ${d.tss} ${k === 'long' ? 'della lunga' : 'del fondo'}`; // quanto carico recuperi
        const ch = [[w, 90], [w, 60], [other, 90]].filter(([, mm]) => min > mm + 10);
        ch.forEach(([kk, mm], i) => opt(`${kk === w && i === 0 ? '★ ' : ''}${mm}′ con ${NM[kk]}`, { kind: kk, secs: m(mm), variant: 'steady' }, of));
      }
      if (k !== 'recovery') opt('Recupero al posto del fondo', { kind: 'recovery', secs: m(45) });
      noBike();
      opt('Riposo', { kind: 'rest' });
    } else {
      opt('15′ in più', { kind: k === 'recovery' ? 'endurance' : k, secs: d.secs + m(15) });
      opt('30′ in più', { kind: k === 'recovery' ? 'endurance' : k, secs: d.secs + m(30) });
      if (k === 'endurance') {
        const w = swapWork(plan, d);
        for (const kk of w === 'tempo' ? ['tempo', 'sweetspot'] : ['sweetspot', 'tempo'])
          opt(`${kk === w ? '★ ' : ''}Con un lavoro ${kk === 'tempo' ? 'tempo' : 'sweet spot'}`, { kind: kk, secs: Math.max(d.secs, m(60)), variant: 'steady' });
      }
    }
  } else if (k === 'openers' && dir === 'less') { noBike(); opt('Riposo', { kind: 'rest' }); }
  return out;
}

// ---------- Scheda "Prossimi 7 giorni" ----------
const WD = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
export function renderPlan(el, plan, { svg = () => '', blocksOf = () => [], ftp = null, onEdit = null, onUpload = null, onGoal = null, onDeleteEvent = null, onWeek = null, offset = 0, onMenu = null, limits = null, onDeload = null, onMove = null, onWeekMode = null, onUnpin = null, onIO = null } = {}) {
  const P = plan.phaseInfo || PHASES[plan.phase];
  const today = sod(Date.now());
  const dayLbl = d => d.date === today ? 'Oggi' : d.date === addDays(today, 1) ? 'Domani' : `${WD[d.wd]} ${new Date(d.date).getDate()}`;
  // editor lasciato aperto (l'app è stata chiusa da iOS): si riapre sullo stesso giorno con le modifiche
  const dr = draftGet();
  if (!el._restored) {
    el._restored = true;
    if (dr?.kind === 'plan' && !el._open?.key && plan.days.some(d => dayKey(d.date) === dr.key && d.state === 'free')) {
      el._open = { key: dr.key, dir: dr.mode }; el._sel = dr.key; if (dr.mode === 'wtext') el._draft = dr.text;
    }
  }
  const open = el._open || {}; // pannello di opzioni aperto: { key, dir }
  // etichetta breve sempre visibile (il perché completo si legge toccando il giorno)
  const tag = d => d.lowCap || /^Readiness/.test(d.why || '') ? ' · <span class="pl-tag warn">Readiness</span>' : /aggiunta/.test(d.why || '') ? ' · <span class="pl-tag">aggiunta</span>' : '';
  // ↑ ↓ sposta l'allenamento al giorno prima/dopo (scambio): da oggi a domenica, giorni liberi o già in calendario
  const movable = d => !!onMove && d.date >= today && ((d.state === 'free' && !d.edit?.sent) || (d.state === 'fixed' && !!onDeleteEvent && d.event?.id != null && d.event.category === 'WORKOUT'));
  const nb = (d, k) => plan.days[plan.days.indexOf(d) + k];
  const mvBtns = d => { if (!movable(d)) return ''; const up = nb(d, -1), dn = nb(d, 1), key = dayKey(d.date);
    const b = (n, k, sym, lbl) => `<button class="pl-mvb" data-mv="${key}" data-to="${n && movable(n) ? dayKey(n.date) : ''}"${n && movable(n) ? '' : ' disabled'} aria-label="${lbl}" title="${lbl}">${sym}</button>`;
    return `<div class="pl-mv">${b(up, -1, '↑', 'Sposta al giorno prima')}${b(dn, 1, '↓', 'Sposta al giorno dopo')}</div>`; };
  // 🏠 rulli / 🌳 fuori per quel giorno (da oggi): scelto da te vale solo quel giorno; ritoccato torna automatico
  const ioAble = d => !!onIO && d.date >= today && ((d.state === 'free' && d.kind && !['rest', 'strength'].includes(d.kind) && !d.edit?.sent)
    || (d.state === 'fixed' && d.event?.category === 'WORKOUT' && d.fk !== 'strength'));
  const ioBtns = d => { if (!ioAble(d)) return ''; const key = dayKey(d.date);
    const b = (v, lbl) => { const on = (v === 'out') === !!d.out, man = on && d.io === v;
      return `<button class="pl-iob${on ? ' on' : ''}${man ? ' man' : ''}" data-io="${key}" data-v="${on && man ? '' : v}" aria-pressed="${on}" title="${man ? 'Scelto da te · tocca per tornare automatico' : on ? 'Automatico (dalle tue abitudini)' : ''}">${lbl}</button>`; };
    return `<div class="pl-io">${b('in', `${ico('casa')} Rulli`)}${b('out', `${ico('albero')} Fuori`)}${d.io ? '' : '<small>auto</small>'}</div>`; };
  const rows = plan.days.map(d => {
    const key = dayKey(d.date), ed = d.edit, sel = el._sel === key;
    let body, acts = '', okBtn = '';
    if (d.state === 'past') body = `<div class="pl-n muted">Nessuna uscita</div>`;
    // fatto: il workout previsto, come nel calendario; un'uscita libera con i blocchi ricostruiti dai tuoi watt
    else if (d.state === 'done') body = `<div class="pl-n">✓ ${d.nameHtml || esc(d.name)}</div>${!sel ? '' : d.doneEvent && blocksOf(d.doneEvent).length ? svg(blocksOf(d.doneEvent)) : d.rideBlk ? svg(d.rideBlk.b.map(([secs, w]) => { const p = Math.round(100 * w / d.rideBlk.ftp); return { secs, from: p, to: p }; })) : ''}<div class="pl-s">${fmtDur(d.secs)} · ${Math.round(d.tss)} TSS</div>${d.dups?.length ? `<div class="pl-s pl-dup">⚠︎ Doppione: ${d.dups.map(x => `«${esc(cleanName(x.name) || 'Uscita')}»${x.device && !cleanName(x.name).includes(x.device) ? ` (${esc(x.device)})` : ''}`).join(', ')} è la stessa uscita, contata una volta sola. Cancellalo su intervals.</div>` : ''}`;
    else if (d.state === 'fixed') {
      // toccato: il profilo del workout, come nel calendario e nelle proposte
      const prof = sel && d.event ? svg(blocksOf(d.event)) : '';
      body = `<div class="pl-n">${ico('puntina')} ${esc(d.name)}</div>${prof}${d.secs || d.tss ? `<div class="pl-s">${[d.secs && fmtDur(d.secs), d.tss && `${d.tss} TSS${roadTag(d)}`].filter(Boolean).join(' · ')}</div>` : ''}${sel ? ioBtns(d) : ''}`;
    }
    else if (d.state === 'goal') body = `<div class="pl-n">${ico('bandiera')} ${esc(d.name)}</div><div class="pl-s">obiettivo</div>`;
    else if (d.kind === 'rest') {
      body = `<div class="pl-n muted">Riposo${ed?.skip ? ' · non puoi' : d.holiday ? ` · ${ico('stella')} ${esc(d.holiday)}` : ''}</div>`;
      // riposo arrivato con uno spostamento (o fermato da uno spostamento): come un riposo del piano, si può aggiungere
      if (onEdit && sel) acts = ed && !ed.moved && !ed.fz ? `<button data-undo="${key}">↺ annulla</button>` : `<button data-dir="add" data-k="${key}">+ Aggiungi</button>`;
    } else {
      // scritto a mano: etichetta dai blocchi (o scelta da te, con ✎); toccandola si cambia il tipo
      const tkEd = d.written && onEdit && !ed?.sent;
      const tagTxt = d.written ? `${esc(d.name)}${d.tkMan ? '<i class="pl-km">✎</i>' : ''}` : d.recall ? RECALL_NAME : KIND_NAME[d.kind];
      const tagEl = tkEd ? `<button class="pl-k pl-kb k-${d.tk}" data-dir="type" data-k="${key}" title="Cambia il tipo" aria-label="Tipo: ${esc(d.name)}, tocca per cambiarlo">${tagTxt}</button>`
        : `<span class="pl-k k-${d.written ? d.tk : d.kind}">${tagTxt}</span>`;
      body = `<div class="pl-n">${tagEl} ${esc(d.short)}${ed?.sent ? ' <span class="pl-sent">inviato</span>' : ''}</div>
        ${d.kind === 'strength' ? `<ul class="pl-ex">${d.exercises.map(e => `<li>${esc(e.name)} <b>${esc(e.reps)}</b>${exHowHtml(e.name, esc)}</li>`).join('')}<li class="pl-rec">Recupero ${d.rec} tra le serie</li></ul>${timerBtn(d.description, esc)}` : svg(d.blocks)}<div class="pl-s">${fmtDur(d.secs)} · ${d.tss} TSS${roadTag(d)}${tag(d)}${ed?.ok ? ' · <b class="pl-tag ok">✓ ok</b>' : ''}${ed?.mod && !ed.sent ? ' · <em>modificato</em>' : ''}</div>${sel && d.why ? `<div class="pl-why">${esc(d.why)}</div>` : ''}${sel ? ioBtns(d) : ''}`;
      if (onEdit && !ed?.sent && sel) {
        acts = `<button data-dir="less" data-k="${key}">↓ Riduci</button><button data-dir="more" data-k="${key}">↑ Aumenta</button>${d.kind !== 'strength' ? `<button data-dir="write" data-k="${key}">✎ Modifica</button>` : ''}<button data-skip="${key}">✕ Non posso</button>${ed?.mod ? `<button data-undo="${key}" title="Annulla la modifica" aria-label="Annulla la modifica">↺</button>` : ''}`;
        okBtn = `<button class="pl-okbtn${ed?.ok ? ' on' : ''}" data-ok="${key}" aria-pressed="${!!ed?.ok}" title="${ed?.ok ? 'Confermato: tocca per togliere' : 'Va bene così'}">${ed?.ok ? '✓ OK' : 'OK'}</button>`;
      }
    }
    // Oggi: un allenamento già deciso (in calendario o confermato) che non va d'accordo con la Readiness di oggi
    let warn = '';
    const rd = plan.ready;
    const heavy = d.state === 'fixed' ? (d.hard || d.fk === 'long') : d.state === 'free' && ed && (isQuality(d.kind) || d.kind === 'long');
    if (d.date === today && rd && heavy && (rd.score < 70 || rd.layoff)) {
      const strong = rd.score < 60 || rd.layoff;
      // sotto 60 il limite è il tipo di lavoro, non il volume: lo si dice, con i TSS facili della Dashboard
      const what = d.kind === 'long' || d.fk === 'long' ? 'la lunga è un carico pesante' : d.state === 'fixed' && d.event && /RACE/.test(d.event.category || '') ? 'una gara è uno sforzo intenso' : `${{ tempo: 'il Tempo', sweetspot: 'lo Sweet spot', threshold: 'la Soglia', vo2: 'il VO2max' }[d.kind] || 'questo allenamento'} è un lavoro di qualità`;
      const txt = strong ? `Oggi la Readiness (${rd.score}${rd.layoff ? ', rientro da un fermo' : ''}) consiglia solo lavoro facile: ${what}.${rd.tss ? (d.tss <= rd.tss ? ` Il volume va bene: fino a circa <b>${rd.tss} TSS</b> in Z1–Z2.` : ` Oggi reggi circa <b>${rd.tss} TSS</b>, in Z1–Z2.`) : ''} Puoi rigenerare il giorno con un lavoro facile.`
        : `Readiness ${rd.score}: non sei al massimo. Puoi rigenerare il giorno con una serie in meno.`;
      const btn = d.state === 'fixed' ? (onDeleteEvent && d.event?.id != null ? `<button class="pl-regen" data-regen-ev="${key}">↻ Rigenera oggi</button>` : '')
        : `<button class="pl-regen" data-undo="${key}" data-regen="1">↻ Rigenera oggi</button>`;
      warn = `<div class="ana-note ${strong ? 'warn' : ''} pl-warn">${txt}${d.state === 'fixed' && btn ? ' L’allenamento viene tolto dal calendario e il piano ne propone uno adatto.' : ''} ${btn}</div>`;
    }
    let panel = '';
    if (open.key === key && open.dir === 'type' && d.written) {
      const cur = d.edit || {};
      panel = `<div class="pl-opts pl-tkp"><div class="wk-h">Tipo di allenamento</div><div class="pl-tkl">${TYPE_KINDS.map(k2 => `<button class="pl-k k-${k2}${d.tk === k2 && !cur.tname ? ' on' : ''}" data-tk="${k2}">${KIND_NAME[k2]}</button>`).join('')}</div>
        <div class="pl-tkw"><input data-tki maxlength="20" placeholder="✎ Scrivi tu un nome" value="${esc(cur.tname || '')}" autocomplete="off"><button data-tkw="${key}">OK</button></div>
        <div class="wk-foot">${d.tkMan ? `<button data-tk="">Automatico (${KIND_NAME[guessKind(d.blocks)]})</button>` : ''}<button class="pl-cancel" data-close>Chiudi</button></div></div>`;
    } else if (open.key === key && open.dir === 'write') panel = `<div class="pl-opts pl-write" data-wbox="${key}"></div>`; // editor guidato, montato dopo
    else if (open.key === key && open.dir === 'wtext') {
      panel = `<div class="pl-opts pl-write"><div class="wk-h">✎ Scrivi il workout <small>formato intervals.icu</small></div>
        <textarea class="wk-ta" rows="9" spellcheck="false" autocapitalize="off" autocomplete="off" data-wta>${esc(el._draft ?? d.description ?? '')}</textarea>
        <div class="wk-prev" data-wprev></div>
        <details class="wk-help"><summary>Come si scrive</summary><pre>- 10m ramp 50-75%   riscaldamento in salita
- 20m 88-94% 90rpm  passo: durata, % FTP, cadenza
3x                  le righe sotto si ripetono 3 volte
- 5m 105%
- 3m 55%
                    (riga vuota: fine delle ripetute)
- 1h30m 65-72%      durate: 30s, 5m, 1h, 1m30s</pre></details>
        <div class="wk-foot"><button class="wk-save" data-wsave="${key}">Salva</button><button class="pl-cancel" data-close>Annulla</button></div></div>`;
    } else if (open.key === key) {
      const list = adjustOptions(d, open.dir, ftp, plan.ctl0, plan);
      const why = list.blocked?.length ? `<small class="pl-limit">Già al limite sostenibile per questo lavoro${list.length ? ' su alcune voci' : ''} (${esc(list.blocked.map(x => x.split(': ')[1]).filter((x, i, a) => a.indexOf(x) === i).join(', '))}).</small>` : '';
      panel = `<div class="pl-opts">${list.map((o, i) => `<button data-opt="${i}"><b>${o.label}</b><small>${esc(o.preview)}</small></button>`).join('')}${list.length || why ? why : '<small>Nessuna modifica possibile.</small>'}<button class="pl-cancel" data-close>Chiudi</button></div>`;
      el._opts = list;
    }
    // pulsanti e opzioni sotto, a tutta larghezza della riga (anche sui telefoni piccoli stanno in una riga)
    // tocco sulla giornata: si evidenzia e compaiono i comandi (come nel calendario)
    // fatto e già in calendario: come nel calendario (⬇ FIT, Dettagli; il cestino sotto la data per eliminarlo)
    const menuable = !!onMenu && ((d.state === 'fixed' && d.event) || (d.state === 'done' && (d.rideIds?.length || d.doneEvent)));
    const selectable = menuable || (d.state === 'fixed' && onDeleteEvent && d.event?.id != null) || (d.state === 'free' && onEdit && !(d.edit?.sent));
    const delEv = d.state === 'fixed' ? d.event : d.state === 'done' ? d.doneEvent : null; // fatto: si elimina il workout abbinato, come nel calendario
    const trash = sel && onDeleteEvent && delEv?.id != null ? `<button class="cal-trash" data-delev="${key}" title="Elimina dal calendario" aria-label="Elimina dal calendario"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button>` : '';
    const menu = sel && menuable ? `<div class="cal-menu pl-menu" data-menu="${key}"></div>` : '';
    return `<div class="pl-day ${d.state}${d.date === today ? ' today' : ''}${d.date < today ? ' past-day' : ''} ${d.kind || ''}${ed?.ok ? ' ok' : ''}${selectable ? ' selectable' : ''}${selectable && sel ? ' sel' : ''}"${selectable ? ` data-day="${key}"` : ''}><div class="pl-d">${dayLbl(d)}${sel ? mvBtns(d) : ''}</div><div class="pl-b">${body}</div>${okBtn || trash ? `<div class="pl-okc">${okBtn}${trash}</div>` : ''}${acts ? `<div class="pl-acts">${acts}</div>` : ''}${menu}${warn}${panel}</div>`;
  }).join('');
  const pct = plan.target ? Math.round(plan.total / plan.target * 100) : 0;
  // si caricano su intervals solo i giorni confermati con OK
  const proposed = plan.days.filter(d => d.state === 'free' && d.kind && d.kind !== 'rest' && !d.edit?.sent);
  const toSend = proposed.filter(d => d.edit?.ok);
  // segnali di fatica: scarico consigliato o da fare, con il perché; oppure lo scarico anticipato (si può tornare indietro)
  const da = plan.deloadAlert;
  // scarico anticipato: anche lui un pulsantino sotto il titolo
  const dlChip = da?.forced && onDeload ? '<button class="pl-wm on" data-dl="undo" title="Scarico anticipato da te · tocca per tornare al piano">↺ Annulla scarico</button>' : '';
  const dlHtml = !da || !onDeload || da.forced ? '' : `<div class="ana-note ${da.level === 'must' ? 'bad' : 'warn'} pl-dl"><b>${da.level === 'must' ? 'Scarico da fare' : 'Scarico consigliato'}${da.next ? ' dalla settimana prossima' : ''}</b>
      <ul>${da.list.map(x => `<li>${x.grave ? '<b>' : ''}${esc(x.text)}${x.grave ? '</b>' : ''}</li>`).join('')}</ul>
      ${da.next ? (da.nextDeload ? '<span class="hint">La settimana prossima è già di scarico.</span>' : '<button class="pl-dl-b" data-dl="next">Fai scarico la prossima settimana</button>')
      : `<span class="hint">${da.nextDeload ? 'La settimana prossima è già di scarico: puoi anticiparlo da oggi.' : `Anticipando, i giorni che mancano diventano di scarico (uscite più corte, ${plan.dlEasy ? 'tutte facili' : 'solo richiami leggeri'})${plan.goal ? ' e i blocchi ripartono dalla settimana prossima' : ''}.`}</span>
      <button class="pl-dl-b" data-dl="now">Anticipa lo scarico</button>`}</div>`;
  // "Fai scarico" / "Fai carico" su questa settimana o su una futura (con la stagione): i blocchi dopo si riadattano
  const wm = plan.wkMode, curWk = mondayOf(today);
  // ↺ Ricalcola: almeno due allenamenti già su intervals (da oggi) da togliere insieme, tornano proposte
  const pins = plan.days.filter(d => d.state === 'fixed' && d.date >= today && d.event?.category === 'WORKOUT' && !d.event.local).length;
  const unpinHtml = onUnpin && pins >= 2 ? '<button class="pl-wm" data-unpin title="Togli gli allenamenti già su intervals: i giorni tornano proposte da confermare">↺ Ricalcola</button>' : '';
  // scarico/carico deciso da te: un pulsantino sulla riga sotto il titolo (la spiegazione nel suggerimento)
  const wmHtml = !onWeekMode || !wm || plan.wkStart < curWk || (da && plan.wkStart === curWk) ? ''
    : wm.user ? `<button class="pl-wm on" data-wm="undo" title="${wm.user === 'deload' ? 'Scarico deciso da te' : 'Carico deciso da te: lo scarico passa alla settimana dopo'} · tocca per tornare al piano">↺ Annulla ${wm.user === 'deload' ? 'scarico' : 'carico'}</button>`
    : wm.type === 'deload' && !wm.post && wm.season ? '<button class="pl-wm" data-wm="load" title="Lo scarico passa alla settimana dopo">Fai carico</button>'
    : wm.type === 'load' ? `<button class="pl-wm" data-wm="deload" title="Questa settimana di scarico${wm.season ? ': i blocchi dopo ripartono da qui' : ''}">Fai scarico</button>` : '';
  const urgent = pct > 115 && plan.days.some(d => d.date >= sod(Date.now()) && toDo(d)) ? `<div class="ana-note bad">Settimana del ${pct - 100}% sopra il carico giusto: rischio di sovraccarico. Tocca un giorno e riducilo con <b>↓ Riduci</b>.</div>` : '';
  const notes = plan.notes.filter(n => n.text);
  const hasWarn = notes.some(n => n.level === 'warn');
  // date corte su una riga: "17–23 mag" o "28 dic – 3 gen"
  const d0 = new Date(plan.wkStart), d1 = new Date(addDays(plan.wkStart, 6)), mo = d => d.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '');
  const dates = d0.getMonth() === d1.getMonth() ? `${d0.getDate()}–${d1.getDate()} ${mo(d1)}` : `${d0.getDate()} ${mo(d0)} – ${d1.getDate()} ${mo(d1)}`;
  const wkTag = offset < 0 ? '<span class="pl-wtag">passata</span>' : offset > 0 ? '<span class="pl-wtag">provvisoria</span>' : '';
  // totale TSS e "?" sulla riga del titolo della scheda: la riga in grassetto ha tutto lo spazio
  const totHtml = `<span class="pl-tot ${pct > 115 ? 'high' : pct >= 90 || plan.deload || plan.enough ? 'ok' : 'low'}"><b>${plan.total}${hasWarn ? '<i class="pl-dot" title="C’è una nota sulla settimana"></i>' : ''}</b><span>/ ${plan.target} TSS</span></span><a class="pl-help" href="guida.html#piano" target="_blank" rel="noopener" title="Come funziona il Piano" aria-label="Come funziona il Piano">?</a>`;
  const tot = el.parentElement?.querySelector('#planTot');
  if (tot) tot.innerHTML = totHtml;
  const nw = t => `<span class="nw">${t}</span>`;
  // frecce delle settimane in cima: restano ferme cambiando settimana, gli avvisi stanno sotto
  el.innerHTML = `${onWeek ? `<div class="pl-nav"><button data-wk="-1" aria-label="Settimana precedente">‹</button><div class="pl-nav-mid"><b>${dates}</b>${wkTag}</div><button data-wk="1" aria-label="Settimana successiva">›</button><button data-wk="0" class="pl-today"${offset ? '' : ' disabled'}>Oggi</button></div>` : ''}
    <div class="pl-head">
      <div><b>${P.name}${plan.themeName && !plan.deload ? ` · ${plan.themeName}` : ''}</b>${plan.goal || wmHtml || dlChip || unpinHtml ? `<div class="pl-sub"><span>${plan.goal ? `${plan.goal.days} gg all'obiettivo` : ''}</span><div class="pl-bt">${unpinHtml}${dlChip || wmHtml}</div></div>` : ''}</div>
      ${tot ? '' : totHtml}
    </div>
    ${dlHtml}${urgent}
    <div class="pl-list">${rows}</div>
    ${onUpload && toSend.length ? `<button class="primary pl-send" data-send>Carica su intervals (${toSend.length})</button>` : ''}
    ${onUpload && proposed.length && !toSend.length ? `<p class="hint pl-send-hint">Conferma con <b>OK</b> i giorni da caricare su intervals.</p>` : ''}
    <div class="pp" data-ppmc><div class="pp-t">${ico('trend')} Fitness · Fatica · Forma</div><div class="pmc-leg"></div><div class="pp-day"></div><div class="pp-c"><canvas id="planPmcChart"></canvas></div><div class="pp-k"><span><i></i>fatto</span><span><i class="d"></i>col piano</span><span><i class="b"></i>TSS del giorno</span></div></div>
    ${notes.length ? `<div class="pl-notes${el._notes ? ' open' : ''}"><button class="pl-notes-btn" data-notes>ⓘ ${notes.length === 1 ? '1 nota' : `${notes.length} note`} sulla settimana${hasWarn ? ' <i class="pl-dot"></i>' : ''} <span>${el._notes ? '▴' : '▾'}</span></button>${el._notes ? `<div class="pl-notes-body"><p class="hint">${esc(P.text)}</p>${notes.map(n => `<div class="ana-note ${n.level}">${n.text}</div>`).join('')}</div>` : ''}</div>` : ''}`;
  // editor guidato: blocchi con − / +, ripetizioni, aggiungi blocco scegliendo la zona
  const wbox = el.querySelector('[data-wbox]');
  if (wbox) {
    const k = wbox.dataset.wbox, d = plan.days.find(x => dayKey(x.date) === k);
    guidedEditor(wbox, { text: dr?.kind === 'plan' && dr.key === k && dr.mode === 'write' ? dr.text : d.description || '', ftp, title: `${d.written ? d.name : d.recall ? RECALL_NAME : KIND_NAME[d.kind] || ''} · ${fmtDur(d.secs)}`,
      onChange: t => draftSet({ kind: 'plan', key: k, mode: 'write', text: t }), limits,
      onSave: text => { draftDrop(); const cur = d.edit || {}; el._open = {}; onEdit(k, { ...cur, ...freeze(plan, k), text, mod: true, ok: true }); },
      onText: t => { el._draft = t; draftSet({ kind: 'plan', key: k, mode: 'wtext', text: t }); el._open = { key: k, dir: 'wtext' }; onEdit(null, undefined); },
      onClose: () => { draftDrop(); el._open = {}; onEdit(null, undefined); } });
  }
  // anteprima del workout scritto a mano, mentre scrivi
  const wta = el.querySelector('[data-wta]');
  if (wta) {
    const pv = el.querySelector('[data-wprev]');
    const upd = () => { const st = wkStats(wta.value); pv.innerHTML = st.secs ? `${svg(st.blocks)}<small>${fmtDur(st.secs)} · circa ${st.tss} TSS</small>` : '<small class="wk-warn">Non riconosco ancora nessun passo con durata e % FTP.</small>'; };
    wta.oninput = () => { el._draft = wta.value; draftSet({ kind: 'plan', key: open.key, mode: 'wtext', text: wta.value }); upd(); }; upd();
    wta.onclick = e => e.stopPropagation();
  }
  if (!wbox && !wta && dr?.kind === 'plan') draftDrop(); // editor chiuso
  // pulsanti del giorno selezionato (fatto o in calendario): li mette l'app, gli stessi del calendario
  const slot = el.querySelector('[data-menu]');
  if (slot && onMenu) onMenu(slot, plan.days.find(d => dayKey(d.date) === slot.dataset.menu));
  // scorrimento col dito a destra/sinistra: settimana precedente/successiva (come le frecce)
  el._onWeek = onWeek; // il gestore si aggancia una volta sola e usa sempre il callback dell'ultimo disegno
  if (!el._swipe) {
    el._swipe = true;
    let t0 = null;
    el.addEventListener('touchstart', e => { const t = e.touches[0]; // niente cambio settimana mentre è aperto un pannello (modifica del workout, dettaglio, opzioni) o si scrive
      const busy = el.querySelector('.wk-ed, .cal-inline, .pl-opts') || /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName || '');
      const navEdge = t.clientX < 24 && !document.body.classList.contains('side-nav'); // dal bordo sinistro si apre il menu (telefono)
      t0 = el._onWeek && !busy && !navEdge && e.touches.length === 1 && !e.target.closest('.pl-opts, .cal-inline, .wk-ed, .pp, input, select, textarea') ? { x: t.clientX, y: t.clientY, ms: Date.now() } : null; }, { passive: true });
    el.addEventListener('touchend', e => {
      if (!t0) return;
      const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y, fast = Date.now() - t0.ms < 700; t0 = null;
      if (!fast || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8) return; // gesto orizzontale deciso, non uno scroll
      const dir = dx < 0 ? 1 : -1;
      el._open = {}; el._sel = null; el._onWeek?.(dir);
      el.classList.remove('pl-swipe-l', 'pl-swipe-r'); void el.offsetWidth; el.classList.add(dir > 0 ? 'pl-swipe-l' : 'pl-swipe-r');
    });
  }
  const tki = el.querySelector('[data-tki]');
  if (tki) tki.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); el.querySelector('[data-tkw]')?.click(); } };
  el.onclick = e => {
    const redraw = () => onEdit?.(null, undefined);
    if (e.target.closest('[data-ppmc]')) return; // grafico della forma: lo gestisce l'app
    if (e.target.closest('.pl-menu, .cal-inline')) return; // pulsanti e dettaglio del giorno: li gestisce l'app
    if (e.target.closest('[data-tki]')) return; // campo del nome libero
    const b = e.target.closest('button');
    if (!b) { // tocco su una giornata: la seleziona (o deseleziona) e mostra i comandi
      const row = e.target.closest('.pl-day[data-day]');
      if (row?.classList.contains('sel') && e.target.closest('.wo-b')) return; // tocco sul grafico: la barretta, la riga resta ferma
      if (row) { el._sel = el._sel === row.dataset.day ? null : row.dataset.day; if (el._open?.key !== el._sel) el._open = {}; redraw(); }
      return;
    }
    if (b.dataset.notes != null) { el._notes = !el._notes; redraw(); return; }
    if (b.dataset.dir) { el._open = open.key === b.dataset.k && open.dir === b.dataset.dir ? {} : { key: b.dataset.k, dir: b.dataset.dir }; redraw(); }
    else if (b.dataset.opt != null) {
      const o = el._opts[+b.dataset.opt], k = open.key, d = plan.days.find(x => dayKey(x.date) === k);
      // se il cambio di TSS è piccolo (entro il 20% della settimana) gli altri giorni restano come sono;
      // se stravolge la settimana il piano li riadatta
      const small = d && plan.target > 0 && Math.abs((o.tss ?? 0) - (d.tss || 0)) <= plan.target * 0.2;
      const keep = small ? plan.days.filter(x => x !== d && x.state === 'free' && !x.edit && x.date >= today).map(x => [dayKey(x.date), moveSpec(plan, x)]) : [];
      el._open = {}; onEdit(k, { ...o.edit, mod: true }, { keep });
    }
    else if (b.dataset.close != null) { el._open = {}; redraw(); }
    else if (b.dataset.tk != null || b.dataset.tkw) { // tipo scelto dall'elenco, nome libero, o di nuovo automatico
      const k = open.key, cur = plan.days.find(d => dayKey(d.date) === k)?.edit;
      if (!cur?.text) return;
      const { tk, tname, ...rest } = cur; // tname: il nome scritto da te (label è un parametro del lavoro)
      const nm = b.dataset.tkw ? (el.querySelector('[data-tki]')?.value || '').trim().slice(0, 20) : '';
      el._open = {};
      onEdit(k, { ...rest, mod: true, ...(nm ? { tname: nm } : b.dataset.tk ? { tk: b.dataset.tk } : {}) });
    }
    else if (b.dataset.dl === 'next') { el._open = {}; onWeekMode?.(addDays(plan.wkStart, 7), 'deload'); }
    else if (b.dataset.dl) { el._open = {}; onDeload?.(b.dataset.dl === 'now'); }
    else if (b.dataset.wsave) { // testo scritto a mano: sostituisce la proposta e il giorno resta confermato
      const k = b.dataset.wsave, text = el.querySelector('[data-wta]')?.value || '';
      if (!wkStats(text).secs) { alert('Non riconosco nessun passo con durata e % (es. "- 20m 88-94%"): controlla il testo.'); return; }
      const cur = plan.days.find(d => dayKey(d.date) === k)?.edit || {};
      el._open = {}; el._draft = null; draftDrop(); onEdit(k, { ...cur, ...freeze(plan, k), text, mod: true, ok: true });
    }
    else if (b.dataset.ok) {
      el._open = {};
      const k = b.dataset.ok, cur = plan.days.find(d => dayKey(d.date) === k)?.edit || {};
      if (cur.ok) { const { ok, ...rest } = cur; onEdit(k, rest.mod || rest.moved || rest.fz ? rest : null); } // togli la conferma (le modifiche restano)
      else onEdit(k, { ...cur, ...freeze(plan, k), ok: true });
    }
    else if (b.dataset.mv) {
      const A = plan.days.find(x => dayKey(x.date) === b.dataset.mv), B = plan.days.find(x => dayKey(x.date) === b.dataset.to);
      if (!A || !B) return;
      el._open = {}; el._sel = b.dataset.to; // la selezione segue l'allenamento: si può premere di nuovo
      // gli altri giorni liberi della settimana si fermano come sono: lo spostamento è solo uno scambio, il piano
      // non ridistribuisce i lavori (prima poteva rimettere lo stesso lavoro in un altro giorno)
      const others = plan.days.filter(x => x !== A && x !== B && x.state === 'free' && !x.edit && x.date >= today).map(x => [dayKey(x.date), moveSpec(plan, x)]);
      onMove(A, B, moveSpec(plan, A), moveSpec(plan, B), moveWarn(plan, A, B), others);
    }
    else if (b.dataset.wm) { el._open = {}; onWeekMode?.(plan.wkStart, b.dataset.wm); }
    else if (b.dataset.unpin != null) { el._open = {}; onUnpin?.(); }
    else if (b.dataset.skip) { el._open = {}; onEdit(b.dataset.skip, { skip: true }); }
    else if (b.dataset.io) { el._open = {}; onIO?.(b.dataset.io, b.dataset.v || null); }
    // ↺ annulla la modifica (un allenamento spostato torna com'era spostato); Rigenera torna sempre alla proposta
    else if (b.dataset.undo) { el._open = {}; onEdit(b.dataset.undo, null, { regen: !!b.dataset.regen }); }
    else if (b.dataset.wk != null) { el._open = {}; el._sel = null; onWeek?.(+b.dataset.wk); }
    else if (b.dataset.send != null) onUpload(toSend);
    else if (b.dataset.style) onGoal?.({ style: b.dataset.style });
    else if (b.dataset.regenEv) { const d = plan.days.find(x => dayKey(x.date) === b.dataset.regenEv); const ev = d?.state === 'done' ? d.doneEvent : d?.event; if (ev) onDeleteEvent(ev); }
    else if (b.dataset.delev) { el._open = {}; const d = plan.days.find(x => dayKey(x.date) === b.dataset.delev); const ev = d?.state === 'done' ? d.doneEvent : d?.event; if (ev) onDeleteEvent(ev); }
  };
}
// Contenuto di un giorno da spostare: l'evento del calendario, oppure la proposta congelata (come con OK)
function moveSpec(plan, d) {
  if (d.state === 'fixed') return { event: d.event };
  if (d.kind === 'rest') return { kind: 'rest' };
  const e = d.edit || {};
  // si sposta identico: testo, tipo, conferma, ed eventuale modifica (con com'era prima, per ↺)
  return { ...freeze(plan, dayKey(d.date)), ...(e.text ? { text: e.text, ...(e.tk ? { tk: e.tk } : {}), ...(e.tname ? { tname: e.tname } : {}) } : {}),
    ...(e.ok ? { ok: true } : {}), ...(e.mod ? { mod: true } : {}), ...(e.base ? { base: e.base } : {}) };
}
// Dopo lo scambio: due lavori duri (qualità, lunga, intenso in calendario) attaccati? Si avvisa, senza bloccare
function moveWarn(plan, A, B) {
  const hard = d => d && (d.state === 'fixed' ? !!(d.hard || d.fk === 'long') : d.state === 'free' && (isQuality(d.kind) || d.kind === 'long'));
  const name = d => d.state === 'fixed' ? `«${String(d.name || 'allenamento').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '')}»` : (d.recall ? RECALL_NAME : KIND_NAME[d.kind] || '').toLowerCase();
  const arr = plan.days.slice(), ia = arr.indexOf(A), ib = arr.indexOf(B);
  arr[ia] = B; arr[ib] = A;
  for (let k = 0; k < arr.length - 1; k++) {
    if (![k, k + 1].some(i => i === ia || i === ib)) continue; // solo le coppie toccate dallo spostamento
    if (hard(arr[k]) && hard(arr[k + 1])) return `${name(arr[k])} e ${name(arr[k + 1])} sono in giorni attaccati`;
  }
  return null;
}
// "Va bene": il giorno resta com'è anche se domani il piano si ricalcola
function freeze(plan, key) {
  const d = plan.days.find(x => dayKey(x.date) === key);
  return d ? { kind: d.kind, secs: d.secs, ...d.params } : {};
}
