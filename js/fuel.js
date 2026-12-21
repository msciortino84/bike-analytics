import { ico } from './icons.js';
// Consigli di integrazione (liquidi e carboidrati) in base a durata e intensità.
// Indicazioni generali per il ciclismo di endurance, non sostituiscono un nutrizionista.

const r5 = x => Math.round(x / 5) * 5;

// Orario abituale di partenza, dalle uscite degli ultimi 3 mesi: per giorno della settimana (almeno 3 uscite
// quel giorno), altrimenti di tutte le uscite. Serve per il consiglio "prima": alle 5:30 non si fa un pasto 2 ore prima.
let START = { wd: {}, all: null };
const median = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
export function setStartHabits(acts, now = Date.now()) {
  const from = now - 90 * 864e5, by = {}, all = [];
  for (const a of acts || []) {
    if (!(a.date >= from)) continue;
    const d = new Date(a.date), h = d.getHours() + d.getMinutes() / 60;
    if (h === 0) continue; // senza orario
    (by[d.getDay()] ||= []).push(h); all.push(h);
  }
  START = { wd: Object.fromEntries(Object.entries(by).filter(([, v]) => v.length >= 3).map(([k, v]) => [k, median(v)])), all: all.length >= 3 ? median(all) : null };
}
// ora di partenza: quella vera se c'è (un evento con l'orario), altrimenti quella abituale di quel giorno
export function startHourOf(date) {
  if (date == null) return null;
  const d = new Date(date), h = d.getHours() + d.getMinutes() / 60;
  if (h > 0) return { h, real: true };
  const u = START.wd[d.getDay()] ?? START.all;
  return u != null ? { h: u, real: false } : null;
}
const hhmm = h => `${Math.floor(h)}:${String(Math.round(h % 1 * 60 / 5) * 5 % 60).padStart(2, '0')}`;

// secs = durata, ifactor = intensità (NP/FTP), weight = kg, kj = lavoro meccanico (≈ kcal spese), date = giorno/ora dell'uscita
export function fuelPlan({ secs, ifactor, weight, kj, hot = false, date = null }) {
  if (!secs) return null;
  const h = secs / 3600;
  const IF = ifactor || 0.7;
  const w = weight || 70;

  // Carboidrati/ora: crescono con durata e intensità
  let cho;
  if (h < 1) cho = IF >= 0.85 ? [20, 30] : [0, 0];
  else if (h < 1.5) cho = IF >= 0.8 ? [40, 60] : [30, 45];
  else if (h < 2.5) cho = IF >= 0.8 ? [60, 80] : [45, 60];
  else cho = IF >= 0.75 ? [75, 90] : [60, 75];
  // Liquidi/ora e sodio
  const fl = hot ? [750, 1000] : IF >= 0.8 ? [600, 800] : [500, 700];
  const na = hot ? [600, 1000] : [300, 600];

  const totCho = [r5(cho[0] * h), r5(cho[1] * h)];
  const totFl = [Math.round(fl[0] * h / 50) * 50, Math.round(fl[1] * h / 50) * 50];
  // I kJ meccanici prodotti equivalgono circa alle kcal spese (rendimento muscolare ~24%)
  const kcal = kj ? Math.round(kj) : null;

  // Equivalenti pratici: gel ~25 g, barretta ~40 g, borraccia 500 ml di bevanda al 6% = 30 g
  const avgCho = (totCho[0] + totCho[1]) / 2;
  const bottles = Math.max(1, Math.round((totFl[0] + totFl[1]) / 2 / 500));
  const fromDrink = Math.min(avgCho, bottles * 30);
  const rest = Math.max(0, avgCho - fromDrink);
  const gels = Math.round(rest / 25);

  // Il "prima" segue l'orario di partenza: si guarda quando cadrebbe il pasto (dalle 6 in poi è fattibile).
  //  - pasto 2–3 ore prima solo se si parte dalle 8:30 in poi;
  //  - partenza 7:30–8:30: colazione leggera 1–1,5 ore prima (e, se l'uscita è lunga o intensa, carboidrati la sera prima);
  //  - prima delle 7:30: niente pasto, carboidrati la sera prima e qualcosa di veloce al risveglio.
  // Testi in elenchi brevi, da leggere a colpo d'occhio.
  const st = startHourOf(date), big = h >= 1.5 || IF >= 0.8;
  const WD = ['la domenica', 'il lunedì', 'il martedì', 'il mercoledì', 'il giovedì', 'il venerdì', 'il sabato'];
  const when = st ? `${ico('orologio')} ${st.real ? 'partenza' : `${WD[new Date(date).getDay()].split(' ')[1]}: di solito`} ${hhmm(st.h)}` : null;
  const dinner = `sera prima: cena con carbo${big ? ` (${r5(w * 1.5)}–${r5(w * 2)} g)` : ''}`;
  const early = !!st && st.h < 7.5, mid = !!st && !early && st.h < 8.5;
  const pre = [when, ...(h < 1 && IF < 0.85 ? [early ? 'a digiuno va bene, solo acqua' : 'niente di particolare, parti idratato']
    : early ? ['niente pasto prima', dinner, 'risveglio: 20–30 g veloci (banana, gel)']
    : mid ? ['colazione leggera 1–1,5 h prima (40–60 g)', ...(big ? [dinner] : [])]
    : h >= 2 || IF >= 0.85 ? [`pasto 2–3 h prima: ${r5(w * 1.5)}–${r5(w * 2)} g di carbo`]
    : ['spuntino 1–2 h prima (30–60 g)'])].filter(Boolean);
  const during = cho[1] === 0 ? ['acqua o bevanda con sali, basta così']
    : [`${cho[0]}–${cho[1]} g/h → ${totCho[0]}–${totCho[1]} g`, `${bottles} borracc${bottles > 1 ? 'e' : 'ia'}${gels ? ` + ${gels} gel` : ''}`,
      `${early && big ? 'dal 15°' : 'dal 20°'} minuto, ogni 15–20′`];
  const post = h >= 1.5 || IF >= 0.85
    ? [`entro 1 h: ${r5(w * 1)}–${r5(w * 1.2)} g carbo + 20–30 g proteine`, `~${Math.round(Math.min(1500, 500 + Math.max(0, h - 1) * 250) / 100) / 10} L di liquidi`.replace('.', ',')]
    : ['un pasto normale e acqua'];

  return { h, IF, cho, fl, na, totCho, totFl, kcal, bottles, gels, pre, during, post };
}

export function fuelHtml(p, { planned = false } = {}) {
  if (!p) return '';
  // quattro valori su una riga (come i riquadri del Recupero), poi tre elenchi brevi
  const mid5 = r => r5((r[0] + r[1]) / 2);
  const box = (l, v, c, t) => `<div class="pmc-box" style="--c:${c}" title="${t}"><span>${l}</span><b>${v}</b></div>`;
  const list = (t, a) => `<div class="fu-l"><b>${t}</b><ul>${a.map(x => `<li>${x}</li>`).join('')}</ul></div>`;
  return `<div class="fuel">
    <div class="pmc-leg well-leg fuel-leg">
      ${box('Carbo', p.cho[1] ? `${mid5(p.totCho)} g` : '—', '#d98a00', p.cho[1] ? `${p.totCho[0]}–${p.totCho[1]} g (${p.cho[0]}–${p.cho[1]} g/h)` : 'non necessari')}
      ${box('Liquidi', `${String(Math.round((p.totFl[0] + p.totFl[1]) / 200) / 10).replace('.', ',')} L`, '#2bb5c4', `${p.fl[0]}–${p.fl[1]} ml/h`)}
      ${box('Sodio/h', `${mid5(p.na)}`, '#8891a0', `${p.na[0]}–${p.na[1]} mg/h`)}
      ${p.kcal ? box('kcal', p.kcal.toLocaleString('it-IT'), '#d64545', `energia ${planned ? 'stimata' : 'spesa'}`) : ''}
    </div>
    <div class="fu-lists">${list('Prima', p.pre)}${list('Durante', p.during)}${list('Dopo', p.post)}</div>
    <div class="hint">Indicativo · IF ${p.IF.toFixed(2)} · col caldo più liquidi e sodio</div>
  </div>`;
}
