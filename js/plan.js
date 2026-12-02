// Pagina "Piano": abitudini ricavate dallo storico (questo file), obiettivo (analysis.js → goalCard)
// e, nei passi successivi, il piano dei prossimi giorni legato all'obiettivo.
const D = 864e5;
const $ = id => document.getElementById(id);
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const mondayOf = t => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return sod(d.getTime()); };
const addDays = (t, n) => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() + n); return sod(d.getTime()); };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const DAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const HARD_IF = 0.85; // come nei consigli: IF da 0,85 in su = seduta intensa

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
    const k = sod(a.date), g = byDay.get(k) || { secs: 0, tss: 0, indoor: 0, hard: false, n: 0 };
    g.secs += a.movingTime || 0; g.tss += a.tss || 0; g.indoor += a.indoor ? 1 : 0; g.n++;
    g.hard ||= (a.ifactor ?? 0) >= HARD_IF;
    byDay.set(k, g);
  }
  const days = DAYS.map((name, i) => ({ i, name, n: 0, secs: [], tss: [], indoor: 0, hard: 0 }));
  for (const [k, g] of byDay) {
    const d = days[(new Date(k).getDay() + 6) % 7];
    d.n++; d.secs.push(g.secs); d.tss.push(g.tss); d.indoor += g.indoor / g.n; d.hard += g.hard ? 1 : 0;
  }
  const out = days.map(d => {
    const freq = d.n / nWeeks;
    return {
      i: d.i, name: d.name, freq, rides: d.n,
      secs: d.n ? Math.round(median(d.secs)) : 0, tss: d.n ? Math.round(median(d.tss)) : 0,
      indoor: d.n ? d.indoor / d.n : 0, hardShare: d.n ? d.hard / d.n : 0,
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
  };
}

// Chi non ha ancora storico: 3 uscite (martedì, giovedì, domenica lunga), carico basso
function defaultHabits(weeks) {
  const plan = { 1: 3600, 3: 3600, 6: 7200 };
  const days = DAYS.map((name, i) => ({
    i, name, freq: plan[i] ? 1 : 0, rides: 0, secs: plan[i] || 0, tss: plan[i] ? Math.round(plan[i] / 3600 * 50) : 0,
    indoor: 0, hardShare: 0, kind: plan[i] ? 'usual' : 'rare', long: i === 6,
  }));
  return { enough: false, weeks, days, ridesPerWeek: 3, hardPerWeek: 1, weeklyTss: 200, weeklyTss4: 200, weeklySecs: 14400 };
}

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
