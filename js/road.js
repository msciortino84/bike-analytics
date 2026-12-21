// Fattore strada: quanti TSS all'ora fai davvero nelle uscite all'aperto rispetto a quelli che il Piano stima per lo
// stesso tipo di uscita (che conta come sui rulli: watt costanti nella zona prevista). Salite, rilanci, vento e gruppo
// alzano la potenza normalizzata: fuori, a parità di tempo, si fanno più TSS. Il Piano moltiplica i TSS stimati dei
// giorni all'aperto per il tuo fattore, così la fitness prevista segue quella vera.
// Uscite usate: all'aperto, con potenza, da 1h, delle ultime 12 settimane; le gare no.
// Il tipo di ogni uscita: quello dell'allenamento in calendario quel giorno (il più preciso: c'erano anche i TSS previsti),
// altrimenti dai numeri dell'uscita (tratti regolari sopra sweet spot, strappi, durata, zone).
import { makeWorkout, fixedKind, isQuality } from './plan.js';
import { ico } from './icons.js';

const D = 864e5;
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
export const ROAD_TYPES = { facile: 'Facile', lunga: 'Lunga', lavori: 'Con lavori', gruppo: 'Gruppo', mista: 'Mista' };
export const HILLY = 8; // m di dislivello per km da cui un giro è «mosso»
const F_MIN = 1, F_MAX = 1.5, N_ALL = 4, N_TYPE = 3, WEEKS = 12;
const RACE = /\b(gara|granfondo|gran\s*fondo|mediofondo|race|crono(metro)?|criterium|campionato)\b/i;
const clampF = f => Math.max(F_MIN, Math.min(F_MAX, f));
const cleanName = n => String(n ?? '').replace(/^(MyWhoosh\s*-\s*)?\d{4}-\d{2}-\d{2}\s*-?\s*/, '');
const wdOf = t => (new Date(t).getDay() + 6) % 7;

// Il tipo di un'uscita dai suoi numeri
function rideType(a, ftp) {
  const t = a.movingTime || 1, z = a.zones || [], zt = z.reduce((s, x) => s + x, 0) || t;
  const z12 = ((z[0] || 0) + (z[1] || 0)) / zt, z5 = ((z[4] || 0) + (z[5] || 0) + (z[6] || 0)) / zt, z4 = z5 + (z[3] || 0) / zt;
  const IF = a.ifactor || 0, VI = a.np && a.avgPower ? a.np / a.avgPower : 1;
  const f = a.blk?.ftp || a.ftp || ftp;
  // lavori: almeno 10′ in tratti regolari da 3′ in su sopra l'83% della FTP (dai blocchi dell'uscita, se ci sono)
  const work = a.blk?.b && f ? a.blk.b.filter(([s, w]) => s >= 180 && w >= 0.83 * f).reduce((s, [x]) => s + x, 0) : null;
  if (work != null ? work >= 600 : IF >= 0.8 && z4 >= 0.1 && VI < 1.1) return 'lavori';
  if (IF >= 0.75 && (VI >= 1.12 || z5 >= 0.04)) return 'gruppo';
  if (t >= 9000 && IF < 0.8) return 'lunga';
  if (IF < 0.75 && z12 >= 0.7) return 'facile';
  return 'mista';
}
const KIND_OF = { facile: 'endurance', lunga: 'long', gruppo: 'endurance', mista: 'endurance', lavori: 'sweetspot' };
const TYPE_OF_KIND = k => (k === 'long' ? 'lunga' : isQuality(k) || k === 'hard' || k === 'vo2' ? 'lavori' : 'facile');

// TSS all'ora che il Piano darebbe a quel tipo di uscita, con la stessa intensità del fondo che usa per quel giorno
function planRate(kind, secs, pct) {
  const wo = makeWorkout(kind, secs, null, kind === 'endurance' || kind === 'long' ? { pct } : {});
  return wo.secs > 0 ? wo.tss / (wo.secs / 3600) : null;
}

// acts: uscite in bici; events: calendario (anche i giorni passati); hab: abitudini (habits); ratePct: intensità del fondo
export function roadFactor({ acts = [], events = [], ftp = null, hab = null, ratePct = 68, now = Date.now() } = {}) {
  const from = sod(now) - WEEKS * 7 * D;
  const dayPct = wd => {
    const h = hab?.days?.[wd];
    const r = h?.secs > 0 && (h.qualShare || 0) < 0.4 && (h.hardShare || 0) < 0.4 ? h.tss / (h.secs / 3600) : 0;
    return Math.max(65, Math.min(75, r > 0 ? Math.round(100 * Math.sqrt(r / 100)) : ratePct || 68));
  };
  const rides = [];
  for (const a of acts) {
    if (a.indoor || a.sport || a.planned || a.dupOf || a.date < from || a.date >= sod(now) + D) continue;
    if ((a.movingTime || 0) < 3600 || !(a.tss > 0) || !(a.avgPower > 0)) continue;
    const day = sod(a.date), evs = events.filter(e => sod(e.date) === day);
    if (RACE.test(a.name || '') || evs.some(e => /RACE/.test(e.category || ''))) continue;
    const wd = wdOf(a.date), hrs = a.movingTime / 3600, km = (a.distance || 0) / 1000;
    const hill = km > 5 && (a.ascent || 0) / km >= HILLY ? 'mosso' : 'piatto';
    // allenamento in calendario quel giorno: tipo e TSS previsti (all'ora) da lì, se la durata è confrontabile
    const ev = evs.find(e => e.category === 'WORKOUT' && !/weight|strength/i.test(e.type || '') && e.load > 0 && e.duration > 0);
    let type, base, planned = false;
    if (ev && a.movingTime >= 0.6 * ev.duration && a.movingTime <= 2.5 * ev.duration) {
      const eh = ev.duration / 3600, IF = Math.sqrt(ev.load / eh / 100);
      type = TYPE_OF_KIND(fixedKind(ev, cleanName(ev.name), IF, eh));
      base = ev.load / eh * hrs; planned = true;
    } else {
      type = rideType(a, ftp);
      const rate = planRate(KIND_OF[type], a.movingTime, dayPct(wd));
      if (!rate) continue;
      base = rate * hrs;
    }
    rides.push({ id: a.id, date: a.date, name: a.name, wd, hill, type, planned, tss: a.tss, base: Math.round(base), secs: a.movingTime, mpk: km > 5 ? (a.ascent || 0) / km : null });
  }
  const group = list => { const t = list.reduce((s, r) => s + r.tss, 0), b = list.reduce((s, r) => s + r.base, 0); return { n: list.length, raw: b ? t / b : null, f: b ? clampF(t / b) : null }; };
  const all = group(rides);
  const f = {}, stats = {};
  for (const k of Object.keys(ROAD_TYPES)) {
    const l = rides.filter(r => r.type === k);
    stats[k] = { ...group(l), flat: group(l.filter(r => r.hill === 'piatto')), hilly: group(l.filter(r => r.hill === 'mosso')) };
    if (k === 'mista') continue;
    if (l.length >= N_TYPE) f[k] = stats[k].f;
    for (const [h, g] of [['piatto', stats[k].flat], ['mosso', stats[k].hilly]]) if (g.n >= N_TYPE) f[`${k}|${h}`] = g.f;
  }
  // per ogni giorno della settimana: il tipo di uscita più frequente fuori (se è il gruppo, il fondo di quel giorno lo
  // diventa) e il dislivello tipico
  const allMpk = median(rides.map(r => r.mpk).filter(x => x != null));
  const dayType = [], dayHill = [];
  for (let wd = 0; wd < 7; wd++) {
    const l = rides.filter(r => r.wd === wd), cnt = {};
    l.forEach(r => { cnt[r.type] = (cnt[r.type] || 0) + 1; });
    dayType[wd] = Object.entries(cnt).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
    const mp = median(l.map(r => r.mpk).filter(x => x != null)) ?? allMpk;
    dayHill[wd] = mp != null && mp >= HILLY ? 'mosso' : 'piatto';
  }
  // quanto esci davvero ogni giorno: la quota dei giorni in bici fuori (dalle abitudini); il Piano pesa il fattore così
  const pOut = (hab?.days || []).map(d => (d?.rides > 0 ? 1 - (d.indoor || 0) : null));
  return { ok: all.n >= N_ALL, general: all.n >= N_ALL ? all.f : null, raw: all.raw, n: all.n, f, stats, rides, dayType, dayHill, pOut, weeks: WEEKS };
}

// ---------- Scheda «Fattore strada» (Analisi) ----------
const dec = (x, n = 2) => x.toFixed(n).replace('.', ',');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const DAYS3 = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const KIND_FOR = { facile: 'endurance', gruppo: 'endurance', mista: 'endurance', lunga: 'long', lavori: 'sweetspot' };
const fCol = f => (f == null ? 'var(--muted)' : f >= 1.2 ? '#d98a00' : f > 1.05 ? '#2f6fde' : '#1f9d55');
export function roadCardHtml(road, roadFn) {
  if (!road) return '';
  const R = road;
  let html = R.ok
    ? `<div class="ra-v" style="--c:${fCol(R.general)}"><b>×${dec(R.general)}</b><span>${R.general > 1.005 ? `fuori fai il ${Math.round((R.general - 1) * 100)}% di TSS all'ora in più di quanto stima il Piano` : 'fuori fai i TSS che stima il Piano: nessuna correzione'} · ${R.n} uscite in ${R.weeks} settimane</span></div>`
    : `<div class="ra-v" style="--c:var(--muted)"><b>Non ancora</b><span>Servono almeno 4 uscite all'aperto con potenza, da 1h in su, nelle ultime ${R.weeks} settimane (ne hai ${R.n}).</span></div>`;
  html += `<div class="rf-t"><div class="rf-r rf-h"><span>tipo</span><span>uscite</span><span>piatto</span><span>mosso</span><span>fattore</span></div>`;
  for (const [k, lbl] of Object.entries(ROAD_TYPES)) {
    const st = R.stats[k]; if (!st.n) continue;
    const own = k !== 'mista' && st.n >= 3, cell = g => (g.n >= 3 ? `<b style="color:${fCol(g.f)}">×${dec(g.f)}</b>` : g.n ? `<i>${g.n}</i>` : '<i>–</i>');
    const list = R.rides.filter(r => r.type === k).sort((a, b) => b.date - a.date);
    html += `<details class="rf-d"><summary class="rf-r"><span>${lbl}</span><span>${st.n}</span><span>${cell(st.flat)}</span><span>${cell(st.hilly)}</span><span>${own ? `<b style="color:${fCol(st.f)}">×${dec(st.f)}</b>` : `<i>${k === 'mista' ? 'nel generale' : 'generale'}</i>`}</span></summary>
      <div class="rf-l">${list.map(r => `<button type="button" class="rf-i" data-id="${esc(r.id)}"><span>${day(r.date)}${r.planned ? ` ${ico('calendario')}` : ''}</span><span>${esc(cleanName(r.name))}</span><span>${r.hill === 'mosso' ? ico('monte') : ''}</span><b>${Math.round(r.tss)}<i>/${r.base}</i></b><em style="color:${fCol(r.tss / r.base)}">×${dec(r.tss / r.base)}</em></button>`).join('')}</div></details>`;
  }
  html += '</div>';
  if (R.ok) {
    const days = [];
    for (let wd = 0; wd < 7; wd++) {
      const t = R.dayType[wd]; if (!t) continue;
      const f = roadFn(R, KIND_FOR[t], wd);
      const po = R.pOut?.[wd];
      days.push(`<span class="rf-day"><b>${DAYS3[wd]}</b>${ROAD_TYPES[t].toLowerCase()} · ${R.dayHill[wd]}${po != null && po < 0.995 ? ` · fuori ${Math.round(po * 100)}%` : ''}<em style="color:${fCol(f)}">×${dec(f)}</em></span>`);
    }
    if (days.length) html += `<div class="ra-sub">Nel Piano, nei giorni in cui esci</div><div class="rf-days">${days.join('')}</div>`;
  }
  html += `<div class="ra-note">TSS fatti / stimati dal Piano per la stessa durata · ${ico('calendario')} con l'allenamento in calendario (il confronto più preciso) · ${ico('monte')} da ${HILLY} m di dislivello per km · con meno di 3 uscite vale il fattore generale · tra ×1,00 e ×1,50 · nel Piano pesa per quanto esci davvero quel giorno (fuori %)</div>`;
  return html;
}
