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
  //  - partenza 7:30–8:30: colazione leggera 1–1,5 ore prima (e, se l'uscita è lunga o intensa, i carboidrati la sera prima);
  //  - prima delle 7:30: niente pasto, carboidrati la sera prima e qualcosa di veloce al risveglio.
  const st = startHourOf(date), big = h >= 1.5 || IF >= 0.8;
  const WD = ['la domenica', 'il lunedì', 'il martedì', 'il mercoledì', 'il giovedì', 'il venerdì', 'il sabato'];
  const when = st ? `${st.real ? 'Parti alle' : `Di solito ${WD[new Date(date).getDay()]} parti alle`} ${hhmm(st.h)}: ` : '';
  const dinner = `La sera prima cena ricca di carboidrati${big ? ` (circa ${r5(w * 1.5)}–${r5(w * 2)} g: pasta, riso, pane)` : ''}`;
  const early = !!st && st.h < 7.5, mid = !!st && !early && st.h < 8.5;
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
  const pre = cap(h < 1 && IF < 0.85
    ? `${when}non serve nulla di particolare${early ? ', a digiuno va bene' : ''}: parti idratato.`
    : early ? `${when}niente pasto prima. ${dinner}; al risveglio, se li tolleri, 20–30 g di carboidrati veloci (banana, gel, succo) 15–30′ prima di partire.`
    : mid ? `${when}colazione leggera 1–1,5 ore prima, con 40–60 g di carboidrati facili (fette biscottate e marmellata, pane, banana).${big ? ` ${dinner}.` : ''}`
    : h >= 2 || IF >= 0.85
      ? `${when}2–3 ore prima un pasto con circa ${r5(w * 1.5)}–${r5(w * 2)} g di carboidrati (pasta, riso, pane, frutta), poco grasso e fibre.`
      : `${when}uno spuntino con 30–60 g di carboidrati 1–2 ore prima (es. banana e fette biscottate).`);
  const post = h >= 1.5 || IF >= 0.85
    ? `Entro 1 ora: ${r5(w * 1)}–${r5(w * 1.2)} g di carboidrati e 20–30 g di proteine, più circa ${Math.round(Math.min(1500, 500 + Math.max(0, h - 1) * 250) / 100) * 100} ml di liquidi (di più se hai sudato molto).`
    : 'Un pasto normale e acqua bastano.';

  return { h, IF, cho, fl, na, totCho, totFl, kcal, bottles, gels, pre, post, early: early && big };
}

export function fuelHtml(p, { planned = false } = {}) {
  if (!p) return '';
  const during = p.cho[1] === 0
    ? 'Durante: bastano acqua o una bevanda con sali; i carboidrati non sono necessari sotto l\'ora a bassa intensità.'
    : `Durante: <b>${p.cho[0]}–${p.cho[1]} g/h</b> di carboidrati → <b>${p.totCho[0]}–${p.totCho[1]} g</b> in totale
       (es. ${p.bottles} borracc${p.bottles > 1 ? 'e' : 'ia'} di bevanda energetica${p.gels ? ` + ${p.gels} gel o barrett${p.gels > 1 ? 'e' : 'a'}` : ''}).
       ${p.early ? 'Partendo a digiuno, inizia già dal 15°–20° minuto' : 'Inizia entro i primi 20–30 minuti'} e poi a piccole dosi ogni 15–20 minuti.`;
  return `<div class="fuel">
    <div class="fuel-grid">
      <div class="fz cho"><span>Carboidrati</span><b>${p.cho[1] ? `${p.totCho[0]}–${p.totCho[1]} g` : '—'}</b><small>${p.cho[1] ? `${p.cho[0]}–${p.cho[1]} g/h` : 'non necessari'}</small></div>
      <div class="fz fl"><span>Liquidi</span><b>${(p.totFl[0] / 1000).toFixed(1)}–${(p.totFl[1] / 1000).toFixed(1)} L</b><small>${p.fl[0]}–${p.fl[1]} ml/h</small></div>
      <div class="fz na"><span>Sodio</span><b>${p.na[0]}–${p.na[1]}</b><small>mg/h</small></div>
      ${p.kcal ? `<div class="fz kc"><span>Energia ${planned ? 'stimata' : 'spesa'}</span><b>≈ ${p.kcal.toLocaleString('it-IT')}</b><small>kcal</small></div>` : ''}
    </div>
    <ul>
      <li><b>Prima</b> · ${p.pre}</li>
      <li><b>${during.split(':')[0]}</b> ·${during.slice(during.indexOf(':') + 1)}</li>
      <li><b>Dopo</b> · ${p.post}</li>
    </ul>
    <div class="hint">Indicazioni generali per durata e intensità (IF ${p.IF.toFixed(2)}); con il caldo aumenta liquidi e sodio.</div>
  </div>`;
}
