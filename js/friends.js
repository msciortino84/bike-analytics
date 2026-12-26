import { ico } from './icons.js';
import { levelOf } from './readiness.js';
// Amici: pagina e scheda della Dashboard. Solo disegno (HTML); dati e pulsanti li gestisce l'app.
// Ogni persona: { id, name, me?, s: valori riassunti, updated }. I valori riassunti (s) li manda ognuno dalla sua app:
//   week { from, h (secondi), km, up (m), load, n }, wks { from (lunedì), h [secondi], t [TSS] } (ultime 6 settimane; le app vecchie ne mandano 12), ctl, atl, form, fit [fitness degli ultimi 91 giorni], fitTo (giorno),
//   goal { name, date }, pw { 5, 60, 300, 1200 } (watt migliori delle ultime 6 settimane);
//   solo se la persona lo condivide: ready, hrv, rhr (come sta oggi) e kg (peso, per i W/kg).
//   hide: le voci che la persona ha spento in Condivisione (week, fit, pw, goal, health): lì si mostra 🔒.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// colori ben distinti dal tuo blu e tra loro, assegnati agli amici in ordine (mai due uguali finché bastano)
const COLS = ['#e0703a', '#1f9d55', '#c2416b', '#8e44ad', '#c99a06', '#17a2b8', '#7a5230', '#e84393', '#d62728', '#7d8f1f', '#4a5568', '#0f766e'];
const ME_COL = '#2f6fde';
const hash = t => { let h = 0; for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
let colOf = new Map();
const setCols = friends => { colOf = new Map(friends.map(f => f.id).sort().map((id, i) => [id, COLS[i % COLS.length]])); };
export const frColor = p => (p.me ? ME_COL : colOf.get(p.id) || COLS[hash(p.id) % COLS.length]);
// Confronto: tu sempre, più gli amici scelti (uno o più); senza scelta, tutti
const pickHtml = (friends, sel) => `<div class="fr-pick"><span class="fr-chip me on" style="--c:${ME_COL}">Tu</span>${friends.map(f => { const on = sel.includes(f.id);
  return `<button type="button" class="fr-chip${on ? ' on' : ''}" data-fr-pick="${esc(f.id)}" aria-pressed="${on}" style="--c:${frColor(f)}">${esc(shortName(f))}</button>`; }).join('')}</div>`;
// «Luca Amico» → «Luca A.»
export const shortName = p => { if (p.me) return 'Tu'; if (p.nk) return String(p.name || p.id); const w = String(p.name || p.id).trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : w[0]; };
const initials = p => (p.me ? 'Tu' : String(p.name || p.id).trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join(''));
const av = p => `<span class="fr-av" style="--c:${frColor(p)}">${esc(initials(p))}</span>`;
const isoDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const mondayIso = (now = Date.now()) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDay(d); };
// la settimana di qualcuno vale solo se è quella in corso (chi non apre l'app da giorni ha ancora quella vecchia)
const weekOf = p => (p.s?.week?.from === mondayIso() ? p.s.week : null);
const fmtH = s => { const m = Math.round((s || 0) / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const n0 = v => String(Math.round(v || 0)).replace(/\B(?=(\d{3})+$)/g, '.'); // 9.233 anche con 4 cifre
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
const readyCol = v => levelOf(Math.max(0, +v || 0)).color; // gli stessi colori della Readiness in Dashboard (Pronto, Buono, Attenzione, Recupera)
const pill = p => (p.s?.ready != null ? `<span class="fr-pill" style="--c:${readyCol(p.s.ready)}" title="Readiness">${Math.round(p.s.ready)}</span>` : `<span class="fr-lock" title="Non condivide come sta">${ico('lucchetto')}</span>`);
export const METRICS = {
  h: { lbl: 'Ore', val: w => w?.h || 0, fmt: fmtH },
  km: { lbl: 'Km', val: w => w?.km || 0, fmt: v => n0(v) },
  up: { lbl: 'D+', val: w => w?.up || 0, fmt: v => `${n0(v)} m` },
  load: { lbl: 'Carico', val: w => w?.load || 0, fmt: v => n0(v) },
};
const hid = (p, k) => !p.me && !!p.s?.hide?.includes(k);
const fitLine = p => (hid(p, 'fit') ? `${ico('lucchetto')} Fitness non condivisa` : p.s?.ctl != null ? `Fitness ${Math.round(p.s.ctl)} · Forma ${sgn(p.s.form ?? (p.s.ctl - (p.s.atl ?? p.s.ctl)))}` : 'Nessun dato ancora');
const ranked = (people, m) => [...people].sort((a, b) => METRICS[m].val(weekOf(b)) - METRICS[m].val(weekOf(a)));

// Scheda della Dashboard: tu e gli amici per ore della settimana, con fitness, forma e Readiness
// Pagina Amici senza cloud: cosa trovi e il pulsante per collegarlo (o, senza intervals, per accedere prima)
export function friendsOffHtml({ logged }) {
  const li = (i, t) => `<li>${ico(i)}<span>${t}</span></li>`;
  return `<div class="card fr-off"><div class="fr-off-i">${ico('amici')}</div><h3>Allenati in compagnia</h3>
    <p>Per confrontarti con gli amici serve il <b>cloud di KAIROS</b>: si collega con un tocco e condividi solo ciò che scegli.</p>
    <ul>${li('coppa', 'Classifica della settimana')}${li('trend', 'Fitness e potenza a confronto')}${li('cuore', 'Come stanno oggi')}</ul>
    ${logged ? '<button type="button" class="primary" data-fr-connect>Collega il cloud</button><small>Lo scolleghi quando vuoi da <span class="kk">K</span>loud › Il mio cloud.</small>'
      : '<button type="button" class="primary" data-fr-login>Accedi a intervals.icu</button><small>Prima collega il tuo account in Impostazioni.</small>'}</div>`;
}
export function friendsCardHtml({ me, friends, incoming = 0 }) {
  setCols(friends);
  if (!friends.length) {
    return `<p class="fr-empty">Ancora nessun amico.</p>
      <button type="button" class="primary" data-fr-open>${ico('amici')} Invita o aggiungi${incoming ? ` · ${incoming} richiest${incoming === 1 ? 'a' : 'e'}` : ''}</button>`;
  }
  const all = ranked([me, ...friends], 'h'), pos = all.indexOf(me) + 1;
  // tocca un amico: si apre Amici con il confronto solo tra te e lui (tu: Amici con tutti)
  return `<div class="fr-list">${all.map(p => `<div class="fr-row fr-tap${p.me ? ' me' : ''}" data-fr-open="${p.me ? '' : esc(p.id)}" role="button" tabindex="0" title="${p.me ? 'Apri Amici' : `Confronta con ${esc(shortName(p))}`}">${av(p)}<div class="fr-nm"><b>${esc(shortName(p))}</b><small>${fitLine(p)}</small></div>
      <span class="fr-num">${weekOf(p) ? fmtH(weekOf(p).h) : hid(p, 'week') ? ico('lucchetto') : '–'}</span>${pill(p)}</div>`).join('')}</div>
    <p class="hint fr-foot">Sei ${pos}° su ${all.length} questa settimana (ore)${incoming ? ` · <b>${incoming} richiest${incoming === 1 ? 'a' : 'e'} di amicizia</b>` : ''} · <button type="button" class="linkbtn" data-fr-open>Apri Amici</button></p>`;
}

// Periodo dei confronti: 42 giorni, 6 mesi o di sempre (uno per tutta la pagina)
const PER = { 42: '42 gg', '6m': '6 mesi', all: 'di sempre' };
const DAY = 864e5;
const dLbl = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
const sLbl = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }).replace('.', '');
const mKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const mLbl = k => new Date(k + '-15T12:00').toLocaleDateString('it-IT', { month: 'short', year: 'numeric' }).replace('.', '');
// i mesi da k0 (AAAA-MM) a questo
function monthsFrom(k0) {
  const out = [], end = mKey(Date.now()), d = new Date(k0 + '-01T12:00');
  for (let g = 0; g < 600; g++) { const k = mKey(d.getTime()); out.push(k); if (k >= end) break; d.setMonth(d.getMonth() + 1); }
  return out;
}
// etichette dei mesi: con più di 2 anni solo gli anni (a gennaio), altrimenti un mese ogni 2 o 3
function monthLabs(keys) {
  const n = keys.length;
  if (n > 24) { const yrs = keys.map((k, i) => [k, i]).filter(([k]) => k.endsWith('-01')), st = Math.ceil(yrs.length / 6); return yrs.filter((_, j) => j % st === 0).map(([k, i]) => ({ i, t: k.slice(0, 4) })); }
  const st = n > 12 ? 3 : n > 6 ? 2 : 1;
  return keys.map((k, i) => ({ i, t: new Date(k + '-15T12:00').toLocaleDateString('it-IT', { month: 'short' }).replace('.', '') })).filter(x => x.i % st === 0);
}
// arrotonda in su a 1, 2, 2,5 o 5 per una potenza di 10
const nice = v => { const e = 10 ** Math.floor(Math.log10(Math.max(v, 1e-9))); return [1, 2, 2.5, 5, 10].map(x => x * e).find(x => x >= v); };
// Grafico a linee degli Amici: un punto per giorno, settimana o mese; una linea per persona, con la barretta
// Il grafico si disegna alla larghezza vera della scheda (1 unità = 1 pixel), come quelli della Dashboard
let chartW = 340;
export const setFrChartW = px => { chartW = Math.max(300, Math.round(px || 0)); };
// Curva morbida che passa per i punti senza «sforare» (monotona, come cubicInterpolationMode della Dashboard)
function smooth(pts) {
  const n = pts.length; if (n < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3, [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    d += `C${(x0 + h).toFixed(1)} ${(y0 + t[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)} ${(y1 - t[i + 1] * h).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`; }
  return d;
}
function lineSvg({ series, d, labs, zero, fmt, yfmt, aria, leg, partial, sort }) {
  const W = chartW, H = W < 500 ? 170 : 200, L = 32, R = 8, B = 22, T = 8, n = d.length;
  const all = series.flatMap(x => x.v.filter(v => v != null));
  if (!all.length) return '<p class="hint">Ancora nessun dato: arriva quando gli amici aprono KAIROS.</p>';
  let lo = 0, hi;
  if (zero) hi = nice(Math.max(...all) || 1);
  else { lo = Math.max(0, Math.floor((Math.min(...all) - 5) / 10) * 10); hi = Math.ceil((Math.max(...all) + 5) / 10) * 10; }
  const X = i => L + (n > 1 ? i / (n - 1) : 0) * (W - L - R), Y = v => T + (hi - v) / (hi - lo || 1) * (H - B - T);
  const ticks = [0, 1, 2, 3, 4].map(k => lo + (hi - lo) * k / 4);
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${yfmt(v)}</text>`).join('')
    + labs.map(({ i }) => `<line x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${H - B}"/>`).join('');
  const lab = labs.map(({ i, t }) => `<text x="${X(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 && n > 1 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${t}</text>`).join('');
  // partial: l'ultimo punto (settimana o mese in corso) è a metà, tratteggiato e con il pallino vuoto
  const lines = series.map(({ p, v }, k) => {
    const c = frColor(p), end = partial ? n - 1 : n, pt = i => [X(i), Y(v[i])];
    let path = '', run = [];
    const flush = () => { if (run.length) path += smooth(run); run = []; };
    v.slice(0, end).forEach((y, i) => { if (y == null) flush(); else run.push(pt(i)); }); flush();
    const tail = partial && v[n - 1] != null && v[n - 2] != null ? `<path d="M${pt(n - 2).map(z => z.toFixed(1)).join(' ')}L${pt(n - 1).map(z => z.toFixed(1)).join(' ')}" fill="none" stroke="${c}" stroke-width="1.5" stroke-dasharray="4 4" opacity=".7"/>` : '';
    const li = v.map((y, i) => (y == null ? -1 : i)).filter(i => i >= 0).pop();
    const dot = li == null ? '' : partial && li === n - 1 ? `<circle cx="${X(li).toFixed(1)}" cy="${Y(v[li]).toFixed(1)}" r="3" fill="var(--card)" stroke="${c}" stroke-width="1.5"/>` : `<circle cx="${X(li).toFixed(1)}" cy="${Y(v[li]).toFixed(1)}" r="3" fill="${c}"/>`;
    return `<g class="fr-ln" data-k="${k}"><path d="${path}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>${tail}${dot}</g>`;
  }).join('');
  const meta = { W, top: T, bot: H - B, x: d.map((_, i) => +X(i).toFixed(1)), d, ids: series.map(({ p }) => p.id), ...(sort ? { sort: 1 } : {}),
    y: series.map(({ v }) => v.map(y => (y == null ? null : +Y(y).toFixed(1)))), s: series.map(({ v }) => v.map(y => (y == null ? '–' : fmt(y)))) };
  return chartBox(meta, `<svg class="fr-fit" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${aria}"><g class="fr-grid">${grid}${lab}</g>${lines}${scrubSvg(series)}</svg><div class="fr-leg">${leg(series)}</div>`);
}
const lastOf = v => { for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return v[i]; return null; };
// Legenda in tabellina: una riga per atleta (pallino, nome, valori in colonna). La prima colonna segue la barretta.
const legTab = (cols, rows) => `<table class="fr-lg"><tr><th></th>${cols.map((c, i) => `<th${i ? '' : ` class="fr-vh"`}>${c}</th>`).join('')}</tr>${rows.map(([p, vals], k) => `<tr data-k="${k}" tabindex="0" title="Evidenzia nel grafico"${p.me ? ' class="me"' : ''}><td><i style="background:${frColor(p)}"></i>${esc(shortName(p))}</td>${vals.map((v, i) => `<td${i ? '' : ' class="fr-v"'}>${v}</td>`).join('')}</tr>`).join('')}</table>`;

// dalla fitness più alta (l'ultimo valore); chi non ne ha in fondo. Riordina le linee, così la legenda e la barretta restano allineate
const byLast = ser => [...ser].sort((a, b) => (lastOf(b.v) ?? -1) - (lastOf(a.v) ?? -1));
// Fitness del periodo: un punto al giorno (42 gg e 6 mesi) o a fine mese (di sempre)
function fitSvg(people, per) {
  const fmt = v => String(Math.round(v)), leg = ser => legTab([per === 'all' ? 'Ultimo mese' : 'Oggi'], ser.map(({ p, v }) => { const l = lastOf(v); return [p, [l == null ? '–' : fmt(l)]]; }));
  if (per === 'all') {
    const ser = people.map(p => { const f = p.s?.fitM; if (!f?.from || !Array.isArray(f.v)) return null; const ks = monthsFrom(f.from), m = new Map(); f.v.forEach((v, i) => { if (v != null && ks[i]) m.set(ks[i], v); }); return m.size > 1 ? { p, m } : null; }).filter(Boolean);
    if (!ser.length) return '<p class="hint">Nessun dato di fitness ancora.</p>';
    const keys = monthsFrom(ser.map(x => [...x.m.keys()][0]).sort()[0]);
    return lineSvg({ series: byLast(ser.map(({ p, m }) => ({ p, v: keys.map(k => m.get(k) ?? null) }))), d: keys.map((k, i) => (i === keys.length - 1 ? 'questo mese' : mLbl(k))), labs: monthLabs(keys), fmt, yfmt: fmt, aria: 'Fitness di sempre', leg, sort: true });
  }
  const n = per === '6m' ? 182 : 42, now = new Date(isoDay(Date.now()) + 'T12:00').getTime(), days = Array.from({ length: n }, (_, i) => now - (n - 1 - i) * DAY);
  const ser = people.map(p => {
    const f = p.s?.fit, to = p.s?.fitTo ? new Date(p.s.fitTo + 'T12:00').getTime() : null;
    if (!Array.isArray(f) || !to) return null;
    const m = new Map(f.map((v, i) => [isoDay(to - (f.length - 1 - i) * DAY), v]));
    const v = days.map(t => m.get(isoDay(t)) ?? null);
    return v.filter(x => x != null).length > 1 ? { p, v } : null;
  }).filter(Boolean);
  if (!ser.length) return '<p class="hint">Nessun dato di fitness ancora.</p>';
  const labs = per === '6m' ? days.map((t, i) => ({ i, t: new Date(t).getDate() === 1 ? new Date(t).toLocaleDateString('it-IT', { month: 'short' }).replace('.', '') : '' })).filter(x => x.t && x.i > 6)
    : [0, 14, 28, 41].map(i => ({ i, t: i === 41 ? 'oggi' : sLbl(days[i]) }));
  return lineSvg({ series: byLast(ser), d: days.map(dLbl), labs, fmt, yfmt: fmt, aria: `Fitness · ${PER[per]}`, leg, sort: true });
}

// Barretta: tieni premuto (o passa col mouse) sul grafico per leggere data e valori di tutti; lasciando torna a oggi
const scrubSvg = series => `<g class="fr-scrub" style="display:none"><line class="fr-vl"/>${series.map(({ p }) => `<circle class="fr-vd" r="4" fill="${frColor(p)}"/>`).join('')}</g>`;
const chartBox = (meta, html) => `<div class="fr-ch" data-ch="${esc(JSON.stringify(meta))}">${html}</div>`;
// atleta evidenziato in ogni grafico (per posizione nella pagina): resta anche quando la pagina si ridisegna
const frHl = new Map();
export function bindFrCharts(root) {
  root.querySelectorAll('.fr-ch').forEach((box, ci) => {
    const m = JSON.parse(box.dataset.ch), svg = box.querySelector('svg'), g = svg.querySelector('.fr-scrub');
    const vl = g.querySelector('.fr-vl'), dots = [...g.querySelectorAll('.fr-vd')], vs = [...box.querySelectorAll('.fr-v')], def = vs.map(v => v.textContent);
    const vh = box.querySelector('.fr-vh'), vh0 = vh?.textContent;
    // legenda ordinata (Fitness): sul giorno osservato le righe si riordinano dal valore più alto; lasciando tornano a oggi
    const rows = m.sort ? vs.map(v => v.closest('tr')) : [], order = ks => ks.forEach(k => rows[k]?.parentNode.appendChild(rows[k]));
    vl.setAttribute('y1', m.top); vl.setAttribute('y2', m.bot);
    // tocca un atleta in tabella: la sua linea (o le sue barre) in risalto, le altre sbiadite; ritocca per tornare normale
    const hl = id => {
      const k = id == null ? -1 : (m.ids || []).indexOf(id);
      box.classList.toggle('hl', k >= 0);
      box.querySelectorAll('.fr-ln').forEach(x => x.classList.toggle('on', +x.dataset.k === k));
      box.querySelectorAll('.fr-lg tr[data-k]').forEach(x => { const on = +x.dataset.k === k; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      if (k >= 0) { frHl.set(ci, id); box.querySelector(`.fr-ln[data-k="${k}"]`)?.parentNode.insertBefore(box.querySelector(`.fr-ln[data-k="${k}"]`), g); } else frHl.delete(ci); // sopra le altre
    };
    const pick = tr => { const id = m.ids?.[+tr.dataset.k]; hl(frHl.get(ci) === id ? null : id); };
    box.querySelectorAll('.fr-lg tr[data-k]').forEach(tr => { tr.onclick = () => pick(tr); tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(tr); } }; });
    if (frHl.has(ci)) hl(frHl.get(ci));
    const show = i => {
      if (i == null) { g.style.display = 'none'; vs.forEach((v, k) => { v.textContent = def[k]; }); order(rows.map((_, k) => k)); if (vh) { vh.textContent = vh0; vh.classList.remove('on'); } return; }
      const x = m.x[i]; g.style.display = ''; vl.setAttribute('x1', x); vl.setAttribute('x2', x);
      if (vh) { vh.textContent = m.d[i]; vh.classList.add('on'); }
      dots.forEach((c, k) => { const y = m.y[k]?.[i]; c.style.display = y == null ? 'none' : ''; if (y != null) { c.setAttribute('cx', x); c.setAttribute('cy', y); } });
      vs.forEach((v, k) => { v.textContent = m.s[k]?.[i] ?? '–'; });
      order(rows.map((_, k) => k).sort((a, b) => (m.y[a]?.[i] ?? 1e9) - (m.y[b]?.[i] ?? 1e9))); // y più piccola = valore più alto
    };
    const at = e => { const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * m.W; let b = 0; m.x.forEach((x, i) => { if (Math.abs(x - vx) < Math.abs(m.x[b] - vx)) b = i; }); return b; };
    svg.addEventListener('pointerdown', e => show(at(e)));
    svg.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) show(at(e)); });
    svg.addEventListener('pointerleave', () => show(null));
    svg.addEventListener('pointercancel', () => show(null));
    svg.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') show(null); });
  });
}

const PW = [[5, '5″'], [60, '1′'], [300, '5′'], [1200, '20′']];
const it1 = v => v.toFixed(1).replace('.', ',');

// Settimane del periodo: ore o TSS di ogni settimana (42 gg: 6, 6 mesi: 26) o di ogni mese (di sempre), una linea per atleta
function weeksSvg(people, key, per) {
  const fmt = v => (key === 'h' ? fmtH(v * 3600) : n0(v)), yfmt = v => (key === 'h' ? `${Math.round(v)}h` : n0(v));
  // in tabellina: il periodo in corso e la media di quelli conclusi
  const leg = ser => legTab([per === 'all' ? 'Questo mese' : 'Questa sett.', per === 'all' ? 'Media mese' : 'Media sett.'], ser.map(({ p, v }) => { const last = v[v.length - 1], ok = v.slice(0, -1).filter(x => x != null);
    return [p, [last == null ? '–' : fmt(last), ok.length ? fmt(ok.reduce((a, b) => a + b, 0) / ok.length) : '–']]; }));
  if (per === 'all') {
    const ser = people.map(p => { const m = p.s?.mon; if (!m?.from || !Array.isArray(m[key])) return null; const ks = monthsFrom(m.from), mm = new Map(); m[key].forEach((v, i) => { if (v != null && ks[i]) mm.set(ks[i], key === 'h' ? v / 10 : v); }); return mm.size ? { p, mm } : null; }).filter(Boolean);
    if (!ser.length) return '<p class="hint">Ancora nessun dato: arriva quando gli amici aggiornano KAIROS.</p>';
    const keys = monthsFrom(ser.map(x => [...x.mm.keys()][0]).sort()[0]);
    return lineSvg({ series: byLast(ser.map(({ p, mm }) => ({ p, v: keys.map(k => mm.get(k) ?? null) }))), d: keys.map((k, i) => (i === keys.length - 1 ? 'questo mese' : mLbl(k))), labs: monthLabs(keys), zero: true, fmt, yfmt, aria: 'Mesi di sempre', leg, partial: true, sort: true });
  }
  const N = per === '6m' ? 26 : 6, mon = new Date(mondayIso() + 'T12:00'), D7 = 7 * DAY;
  const weeks = Array.from({ length: N }, (_, i) => mon.getTime() - (N - 1 - i) * D7);
  const ser = people.map(p => {
    const w = p.s?.wks; if (!w?.from || !Array.isArray(w[key])) return null;
    const f = new Date(w.from + 'T12:00').getTime();
    const v = weeks.map(t => { const i = Math.round((t - f) / D7); const x = w[key][i]; return x == null || i < 0 ? null : key === 'h' ? x / 3600 : x; });
    return v.some(x => x != null) ? { p, v } : null;
  }).filter(Boolean);
  const st = N > 6 ? 5 : 1, labs = weeks.map((t, i) => ({ i, t: sLbl(t) })).filter(x => (N - 1 - x.i) % st === 0);
  return lineSvg({ series: byLast(ser), d: weeks.map((t, i) => (i === N - 1 ? 'questa settimana' : `sett. del ${sLbl(t)}`)), labs, zero: true, fmt, yfmt, aria: `Settimane · ${PER[per]}`, leg, partial: true, sort: true });
}
// Mesi dell'anno: km, ore o dislivello di ogni mese, una barra per atleta affiancata alle altre; ‹ anno › per gli anni passati
const MESI = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
function yearHtml(people, key, yr) {
  const now = new Date(), thisYr = now.getFullYear(), nowM = now.getMonth();
  const ok = people.filter(p => !hid(p, 'week') && p.s?.mon?.from && Array.isArray(p.s.mon[key]));
  const y0 = ok.length ? Math.min(...ok.map(p => +p.s.mon.from.slice(0, 4))) : thisYr;
  yr = Math.max(y0, Math.min(thisYr, yr || thisYr));
  const val = (p, m) => { const f = p.s.mon.from, i = (yr - +f.slice(0, 4)) * 12 + m - (+f.slice(5, 7) - 1), x = i >= 0 ? p.s.mon[key][i] : null;
    return x == null ? (i >= 0 && (yr < thisYr || m <= nowM) && i < p.s.mon[key].length ? 0 : null) : key === 'h' ? x / 10 : x; };
  const ser = ok.map(p => ({ p, v: MESI.map((_, m) => (yr === thisYr && m > nowM ? null : val(p, m))) })).filter(x => x.v.some(v => v));
  const unit = { km: v => `${n0(v)} km`, h: v => fmtH(v * 3600), up: v => `${n0(v)} m` }[key];
  const head = `<div class="fr-head"><h3>${ico('barre')} Mesi · anno</h3><div class="seg mini">${[['km', 'Km'], ['h', 'Ore'], ['up', 'D+']].map(([k, l]) => `<button type="button" data-fr-ykm="${k}" class="${k === key ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="fr-yr"><button type="button" class="linkbtn" data-fr-yr="${yr - 1}"${yr <= y0 ? ' disabled' : ''} aria-label="Anno precedente">‹</button><b>${yr}</b><button type="button" class="linkbtn" data-fr-yr="${yr + 1}"${yr >= thisYr ? ' disabled' : ''} aria-label="Anno seguente">›</button></div>`;
  const lock = people.filter(p => hid(p, 'week')), miss = people.filter(p => !hid(p, 'week') && !ok.includes(p));
  const foot = (lock.length ? `<p class="hint">${ico('lucchetto')} Non condividono i mesi: ${lock.map(p => esc(shortName(p))).join(', ')}</p>` : '')
    + (miss.length ? `<p class="hint">«–» ${miss.map(p => esc(shortName(p))).join(', ')}: arriva quando aggiorna KAIROS.</p>` : '');
  if (!ser.length) return `<div class="card">${head}<p class="hint">Nessun dato per il ${yr}.</p>${foot}</div>`;
  const W = chartW, H = W < 500 ? 170 : 200, L = 38, R = 6, B = 22, T = 8;
  const mx = Math.max(1, ...ser.flatMap(x => x.v.filter(v => v != null))), e10 = 10 ** Math.floor(Math.log10(mx));
  const hi = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(x => x * e10).find(x => x >= mx), dv = [4, 5, 3, 2].find(k => Number.isInteger(hi / k)) || 4, Y = v => T + (hi - v) / hi * (H - B - T);
  const cw = (W - L - R) / 12, n = ser.length, gap = n > 1 ? 2 : 0, bw = Math.max(2, Math.min(22, (cw - 6 - gap * (n - 1)) / n));
  const ax = v => (key === 'h' ? `${Math.round(v)}h` : n0(v));
  const grid = Array.from({ length: dv + 1 }, (_, k) => hi * k / dv).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${ax(v)}</text>`).join('')
    + MESI.map((l, m) => `<text x="${(L + m * cw + cw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${W < 400 ? l[0] : l}</text>`).join('');
  const bars = ser.map(({ p, v }, k) => `<g class="fr-ln" data-k="${k}">` + v.map((y, m) => { if (!y) return ''; const x = L + m * cw + (cw - bw * n - gap * (n - 1)) / 2 + k * (bw + gap);
    return `<rect x="${x.toFixed(1)}" y="${Y(y).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - Y(y)).toFixed(1)}" rx="2" fill="${frColor(p)}"${yr === thisYr && m === nowM ? ' opacity=".5"' : ''}/>`; }).join('') + '</g>').join('');
  const meta = { W, top: T, bot: H - B, ids: ser.map(({ p }) => p.id), x: MESI.map((_, m) => +(L + m * cw + cw / 2).toFixed(1)), d: MESI.map((_, m) => new Date(yr, m, 15).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })),
    y: ser.map(() => MESI.map(() => null)), s: ser.map(({ v }) => v.map(y => (y == null ? '–' : unit(y)))) };
  const nm = yr === thisYr ? nowM + 1 : 12;
  const leg = legTab(['Anno', 'Media mese'], ser.map(({ p, v }) => { const t = v.reduce((a, b) => a + (b || 0), 0), k = Math.max(1, nm - v.slice(0, nm).findIndex(x => x != null)); return [p, [unit(t), unit(t / k)]]; }));
  return `<div class="card">${head}${chartBox(meta, `<svg class="fr-fit fr-bars" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Mesi del ${yr}"><g class="fr-grid">${grid}</g>${bars}${scrubSvg(ser)}</svg><div class="fr-leg">${leg}</div>`)}
    <p class="hint">Km e D+ solo bici${yr === thisYr ? ' · mese in corso più chiaro' : ''}.</p>${foot}</div>`;
}
// W/kg delle ultime 6 settimane: tutti (il migliore in verde) o tu e un amico, con la differenza
// Il più forte in alto: prima i 20′, a pari merito i 5′, poi 1′ e 5″; chi non ha valori va in fondo
const byStrong = (list, v) => [...list].sort((a, b) => { for (const s of [1200, 300, 60, 5]) { const d = (v(b, s) ?? -1) - (v(a, s) ?? -1); if (d) return d; } return 0; });
function wkgHtml(people, pk = 'pw') {
  const v = (p, s) => (p.s[pk][s] ? p.s[pk][s] / p.s.kg : null);
  const ok = byStrong(people.filter(p => p.s?.kg > 0 && p.s?.[pk] && !hid(p, 'pw')), v);
  const fr = ok.filter(p => !p.me), other = fr.length === 1 && fr[0], me = ok.find(p => p.me);
  if (other && me) {
    return `<table class="fr-pw fr-wkg"><tr><th></th><th>Tu</th><th>${esc(shortName(other))}</th><th>Differenza</th></tr>
      ${PW.map(([s, l]) => { const a = v(me, s), b = v(other, s), d = a != null && b != null ? a - b : null;
        return `<tr><td><b>${l}</b></td><td${a != null && b != null && a >= b ? ' class="fr-best"' : ''}>${a == null ? '–' : it1(a)}</td><td${a != null && b != null && b > a ? ' class="fr-best"' : ''}>${b == null ? '–' : it1(b)}</td>
          <td class="${d == null ? '' : d >= 0 ? 'fr-up' : 'fr-down'}">${d == null ? '–' : `${d >= 0 ? '+' : '−'}${it1(Math.abs(d))}`}</td></tr>`; }).join('')}
      <tr class="fr-kg"><td>Peso</td><td>${it1(me.s.kg)} kg</td><td>${it1(other.s.kg)} kg</td><td></td></tr></table>`;
  }
  const best = Object.fromEntries(PW.map(([s]) => [s, Math.max(...ok.map(p => v(p, s) ?? 0))]));
  return `<table class="fr-pw"><tr><th></th>${PW.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    ${ok.map(p => `<tr><td>${p.me ? '<b>Tu</b>' : esc(shortName(p))}</td>${PW.map(([s]) => { const x = v(p, s); return `<td${x && x === best[s] && ok.length > 1 ? ' class="fr-best"' : ''}>${x == null ? '–' : it1(x)}</td>`; }).join('')}</tr>`).join('')}</table>`;
}

// Pagina Amici
// Codice amico come si scrive: XXX-XXX. Il trattino lo mette l'app dopo la terza lettera (e lo toglie se lo incolli);
// incollando l'invito intero (testo con il link) si prende solo il codice.
export function frCodeFormat(v, { typing = true } = {}) {
  const t = String(v || '').toUpperCase();
  const m = t.match(/AMICO=([A-Z0-9]{3})-?([A-Z0-9]{3})/) || t.match(/(?:^|[^A-Z0-9])([A-Z0-9]{3})-([A-Z0-9]{3})(?![A-Z0-9])/)
    || (t.length > 8 ? [...t.matchAll(/(?:^|[^A-Z0-9])([A-Z0-9]{3})([A-Z0-9]{3})(?![A-Z0-9])/g)].pop() : null);
  const raw = m ? m[1] + m[2] : t.replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return raw.length > 3 || (raw.length === 3 && typing) ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw;
}
// «Invita»: ricerca per nome tra chi usa KAIROS e si fa trovare.
// Chi usa KAIROS: Invita (o Accetta / già amici); gli altri: il link con WhatsApp.
export function findResHtml({ q = '', res = null, err = '', list = null, more = false, busy = false } = {}) {
  const letters = q.replace(/[^\p{L}\p{N}]/gu, '').length, all = res || [];
  const btn = p => p.state === 'ok' ? '<span class="fr-st">Già amici</span>'
    : p.state === 'out' ? '<span class="fr-st">Richiesta inviata</span>'
      : p.state === 'in' ? `<button type="button" class="primary" data-fr-acc="${esc(p.id)}">Accetta</button>`
        : `<button type="button" class="primary" data-fr-ask="${esc(p.id)}">Invita</button>`;
  const row = p => `<div class="fr-row">${av(p)}<div class="fr-nm"><b>${esc(p.name || p.id)}</b></div>${btn(p)}</div>`;
  // se quello che scrivi sembra un codice amico (6 lettere e cifre, anche con trattino o dentro l'invito), c'è la riga per aggiungerlo
  const cf = frCodeFormat(q, { typing: false }), cc = cf.replace('-', '');
  const codeRow = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(cc) ? `<div class="fr-row fr-coderow"><div class="fr-nm"><b class="fr-cd">${esc(cf)}</b><small>Codice amico</small></div><button type="button" class="primary" data-fr-addcode="${esc(cc)}">Aggiungi</button></div>` : '';
  if (err) return codeRow + `<p class="fr-err">${esc(err)}</p>`;
  if (codeRow && (!res || !all.length)) return codeRow;
  if (letters < 3) {
    if (!list) return busy ? '<p class="hint">Carico gli utenti KAIROS…</p>' : '';
    if (!list.length) return '<p class="hint">Nessun altro utente KAIROS da invitare.</p>';
    return `<div class="fr-sub">Su KAIROS</div>${list.map(row).join('')}${more ? `<button type="button" class="fr-more" data-fr-more${busy ? ' disabled' : ''}>Mostra altri 10 ›</button>` : ''}`;
  }
  if (res && !all.length) return '<p class="hint">Nessun utente KAIROS con questo nome.</p>';
  return codeRow + all.map(row).join('');
}
function findHtml(find) {
  if (!find?.open) return '';
  return `<div class="fr-find">
    <input id="frFindQ" type="search" placeholder="Nome o codice amico, es. Luca Rossi o K7P-42X" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(find.q || '')}">
    <div id="frFindRes">${findResHtml(find)}</div>
    <button type="button" class="fr-wa" data-fr-invite>Non lo trovi? Invia con WhatsApp ${ico('telefono')}</button></div>`;
}
// Un'uscita di un amico si riconosce da amico, giorno e nome (non dalla durata, che cambia se la risincronizza);
// senza nome condiviso, dalla durata. Stesso amico, stesso giorno, stesso nome: un doppione, conta una volta sola.
export const rideKey = (p, r) => `${p.id}|${r.d}|${r.n ? String(r.n).toLowerCase().replace(/[|\s]+/g, ' ').trim().slice(0, 40) : r.s}`;
export const oldRideKey = (p, r) => `${p.id}|${r.d}|${r.s}`; // come si riconoscevano prima: servono per non ricontare quelle già viste
// le uscite in elenco: dalla più recente, senza doppioni, al massimo 15 più quelle nuove che resterebbero fuori
export function rideList(people, fresh = new Set()) {
  const seen = new Set(), all = people.flatMap(p => (p.s?.rides || []).map(r => ({ p, r, key: rideKey(p, r) })))
    .sort((a, b) => b.r.d.localeCompare(a.r.d)).filter(x => !seen.has(x.key) && seen.add(x.key));
  return all.filter((x, i) => i < 15 || fresh.has(x.key));
}
export function friendsPageHtml({ me, code, friends, incoming, outgoing, metric = 'h', sel = null, wkm = 'h', pwu = 'w', ykm = 'km', yr = new Date().getFullYear(), per = '42', ride = null, fresh = new Set(), share, err, push, find, findable }) {
  setCols(friends);
  const people = [me, ...friends];
  const pick = sel ? friends.filter(f => sel.includes(f.id)).map(f => f.id) : friends.map(f => f.id), chosen = [me, ...friends.filter(f => pick.includes(f.id))];
  const reqs = incoming.map(p => `<div class="fr-req">${av(p)}<div class="fr-nm"><b>${esc(p.name || p.id)}</b><small>vuole essere tuo amico</small></div>
      <button type="button" data-fr-rej="${esc(p.id)}">Rifiuta</button><button type="button" class="primary" data-fr-acc="${esc(p.id)}">Accetta</button></div>`).join('');
  const outs = outgoing.length ? `<p class="hint">In attesa che accettino: ${outgoing.map(p => `${esc(p.name || p.id)} <button type="button" class="linkbtn" data-fr-del="${esc(p.id)}" data-fr-what="la richiesta a">annulla</button>`).join(' · ')}</p>` : '';
  const top = `<div class="card fr-card fr-wide">
    <div class="fr-code"><div><div class="hint">Il tuo codice amico</div><span class="fr-cd">${esc(code || '…')}</span></div>
      <button type="button" class="primary${find?.open ? ' on' : ''}" data-fr-find aria-expanded="${find?.open ? 'true' : 'false'}">Invita ${ico('amici')}</button></div>
    ${findHtml({ ...find, open: true })}
    ${err ? `<p class="fr-err">${esc(err)}</p>` : ''}${outs}</div>`;
  // con almeno un amico il codice va nella scheda «I tuoi amici», compatto: Invita apre la ricerca e il campo per il codice
  const inv = `<div class="fr-inv"><div class="fr-code"><div class="fr-cdl"><small>Il tuo codice</small><span class="fr-cd">${esc(code || '…')}</span></div>
      <button type="button" class="primary${find?.open ? ' on' : ''}" data-fr-find aria-expanded="${find?.open ? 'true' : 'false'}">Invita ${ico('amici')}</button></div>
    ${find?.open ? findHtml(find) : ''}${err ? `<p class="fr-err">${esc(err)}</p>` : ''}${outs}</div>`;
  const inbox = incoming.length ? `<div class="card fr-reqs fr-wide"><h3>${ico('busta')} Richieste di amicizia <span class="nav-bdg">${incoming.length}</span></h3>${reqs}</div>` : '';
  if (!friends.length) {
    return `${inbox}${top}<div class="card"><p class="hint">Ancora nessun amico: tocca <b>Invita</b> per trovarlo.</p></div>${shareHtml(share)}`;
  }
  const M = METRICS[metric] || METRICS.h, rk = ranked(people, metric), max = Math.max(1, ...rk.map(p => M.val(weekOf(p))));
  const week = `<div class="card"><div class="fr-head"><h3>${ico('coppa')} Settimana</h3><div class="seg mini">${Object.entries(METRICS).map(([k, x]) => `<button type="button" data-fr-metric="${k}" class="${k === metric ? 'on' : ''}">${x.lbl}</button>`).join('')}</div></div>
    ${rk.map((p, i) => { const w = weekOf(p), v = M.val(w); return `<div class="fr-lb${p.me ? ' me' : ''}"><b>${i + 1}</b>${av(p)}<div class="fr-bw"><span>${esc(shortName(p))}</span><i style="width:${Math.round(v / max * 100)}%;--c:${frColor(p)}"></i></div><span class="fr-num">${w ? M.fmt(v) : hid(p, 'week') ? ico('lucchetto') : '–'}</span></div>`; }).join('')}
    <p class="hint">Da lunedì a oggi. «–»: non ha ancora aperto KAIROS questa settimana${rk.some(p => hid(p, 'week')) ? `; ${ico('lucchetto')}: non la condivide` : ''}.</p></div>`;
  const fitLock = chosen.filter(p => hid(p, 'fit'));
  if (!PER[per]) per = '42';
  const pk = { 42: 'pw', '6m': 'pw6', all: 'pwA' }[per];
  const bar = `<div class="card fr-bar fr-wide"><div class="fr-brow"><span class="fr-dt">Confronta</span>${pickHtml(friends, pick)}</div>
    <div class="fr-brow"><span class="fr-dt">Periodo</span><div class="seg mini">${[['42', '42 gg'], ['6m', '6 mesi'], ['all', 'Di sempre']].map(([k, l]) => `<button type="button" data-fr-per="${k}" class="${k === per ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>`;
  const fit = `<div class="card"><div class="fr-head"><h3>${ico('trend')} Fitness · ${PER[per]}</h3></div>
    ${fitSvg(chosen, per)}${fitLock.length ? `<p class="hint">${ico('lucchetto')} Non condividono la fitness: ${fitLock.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  // settimane (o mesi) e potenza del periodo scelto, per le persone scelte
  const wpeople = chosen;
  const weeks = `<div class="card"><div class="fr-head"><h3>${ico('barre')} ${per === 'all' ? 'Mesi' : 'Settimane'} · ${PER[per]}</h3><div class="seg mini"><button type="button" data-fr-wkm="h" class="${wkm === 'h' ? 'on' : ''}">Ore</button><button type="button" data-fr-wkm="t" class="${wkm === 't' ? 'on' : ''}">TSS</button></div></div>
    ${weeksSvg(wpeople, wkm, per)}${wpeople.some(p => hid(p, 'week')) ? `<p class="hint">${ico('lucchetto')} Non condividono le settimane: ${wpeople.filter(p => hid(p, 'week')).map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  const kgOk = me.s?.kg > 0 && friends.some(f => f.s?.kg > 0 && f.s?.[pk] && !hid(f, 'pw')), unit = kgOk && pwu === 'kg' ? 'kg' : 'w';
  const best = Object.fromEntries(PW.map(([s]) => [s, Math.max(...chosen.map(p => (hid(p, 'pw') ? 0 : p.s?.[pk]?.[s] ?? 0)))]));
  const wTab = `<table class="fr-pw"><tr><th></th>${PW.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    ${byStrong(chosen, (p, s) => (hid(p, 'pw') ? null : p.s?.[pk]?.[s] || null)).map(p => `<tr><td>${p.me ? '<b>Tu</b>' : esc(shortName(p))}</td>${PW.map(([s]) => { if (hid(p, 'pw')) return `<td>${ico('lucchetto')}</td>`; const v = p.s?.[pk]?.[s]; return `<td${v && v === best[s] && chosen.length > 1 ? ' class="fr-best"' : ''}>${v ? Math.round(v) : '–'}</td>`; }).join('')}</tr>`).join('')}</table>`;
  const pw = `<div class="card"><div class="fr-head"><h3>${ico('fulmine')} Potenza migliore · ${PER[per]}</h3>${kgOk ? `<div class="seg mini"><button type="button" data-fr-pwu="w" class="${unit === 'w' ? 'on' : ''}">W</button><button type="button" data-fr-pwu="kg" class="${unit === 'kg' ? 'on' : ''}">W/kg</button></div>` : ''}</div>
    ${unit === 'kg' ? wkgHtml(chosen, pk) : wTab}<p class="hint">Migliori ${{ 42: 'delle ultime 6 settimane', '6m': 'degli ultimi 6 mesi', all: 'di sempre' }[per]} · in alto il più forte sui 20′ · in verde il più alto${unit === 'kg' && per !== '42' ? ' · W/kg col peso di oggi' : ''}.</p></div>`;
  const hs = people.filter(p => p.s?.ready != null || p.s?.hrv != null || p.s?.rhr != null), locked = people.filter(p => !hs.includes(p));
  hs.sort((a, b) => (b.s.ready ?? -1) - (a.s.ready ?? -1)); // dalla Readiness più alta; chi non la condivide in fondo
  const health = `<div class="card"><h3>${ico('cuore')} Come stanno oggi</h3>
    ${hs.map(p => `<div class="fr-row${p.me ? ' me' : ''}">${av(p)}<div class="fr-nm"><b>${esc(shortName(p))}</b><small>${[p.s.hrv ? `HRV ${Math.round(p.s.hrv)} ms` : '', p.s.rhr ? `FC a riposo ${Math.round(p.s.rhr)}` : ''].filter(Boolean).join(' · ') || '–'}</small></div>${pill(p)}</div>`).join('')}
    ${locked.length ? `<p class="hint">${ico('lucchetto')} Non condividono come stanno: ${locked.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  const today = new Date(isoDay(Date.now()) + 'T12:00').getTime();
  const goals = people.map(p => ({ p, g: p.s?.goal })).filter(x => x.g?.date && new Date(x.g.date + 'T12:00').getTime() >= today)
    .sort((a, b) => a.g.date.localeCompare(b.g.date));
  const gl = `<div class="card"><h3>${ico('bersaglio')} Obiettivi</h3>${goals.length ? goals.map(({ p, g }) => `<div class="fr-row${p.me ? ' me' : ''}">${av(p)}<div class="fr-nm"><b>${esc(g.name || 'Gara')}</b><small>${esc(shortName(p))} · ${new Date(g.date + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}</small></div>
      <span class="fr-num">${Math.round((new Date(g.date + 'T12:00').getTime() - today) / 864e5)} gg</span></div>`).join('') : '<p class="hint">Nessuna gara obiettivo in arrivo.</p>'}${friends.some(f => hid(f, 'goal')) ? `<p class="hint">${ico('lucchetto')} Non condividono la gara: ${friends.filter(f => hid(f, 'goal')).map(f => esc(shortName(f))).join(', ')}</p>` : ''}</div>`;
  const list = `<div class="card fr-wide fr-list"><h3>${ico('amici')} I tuoi amici · ${friends.length}</h3>${inv}${friends.map(f => `<div class="fr-row">${av(f)}<div class="fr-nm"><b>${esc(f.name || f.id)}</b><small>${f.updated ? `dati del ${new Date(f.updated).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : 'nessun dato ancora'}</small></div>
      <button type="button" class="fr-ban" data-fr-del="${esc(f.id)}" data-fr-what="dagli amici" aria-label="Togli ${esc(f.name || f.id)} dagli amici" title="Togli dagli amici">${ico('divieto')}</button></div>`).join('')}</div>`;
  // ultime uscite di tutti (o di uno solo), dalla più recente: niente mappa né percorso
  const rpeople = chosen.filter(p => !p.me); // solo le uscite degli amici: le tue sono già in Attività
  const rl = rideList(rpeople, fresh);
  const rlock = rpeople.filter(p => hid(p, 'rides'));
  const rides = `<div class="card"><div class="fr-head"><h3>${ico('bici')} Le uscite dei tuoi amici</h3></div><div class="fr-rides">
    ${rl.length ? rl.map(({ p, r, key }) => { const more = hasMore(r), open = more && ride === key;
      return `<div class="fr-ride${more ? ' more' : ''}${open ? ' open' : ''}"${fresh.has(key) ? ` data-fr-key="${esc(key)}"` : ''}${more ? ` data-fr-ride="${esc(key)}" role="button" tabindex="0" aria-expanded="${open}"` : ''}>${av(p)}<div class="fr-nm"><div class="fr-rl">${fresh.has(key) ? '<span class="fr-new">Nuova</span>' : ''}<b>${esc(r.n || (r.o ? 'All\'aperto' : 'Rulli'))}${more ? '<i class="fr-chev"></i>' : ''}</b><em>${fmtH(r.s)}</em></div>
      <small>${p.me ? 'Tu' : esc(shortName(p))} · ${new Date(r.d + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')} · ${ico(r.o ? 'albero' : 'casa')}</small>
      <div class="fr-chips">${[r.km ? `${String(r.km).replace('.', ',')} km` : '', r.o && r.up ? `${String(r.up).replace(/\B(?=(\d{3})+$)/g, '.')} m` : '', r.tss ? `TSS ${r.tss}` : '', r.np ? `NP ${r.np} W` : ''].filter(Boolean).map(c => `<span>${c}</span>`).join('')}</div>${open ? rideDet(p, r, me) : ''}</div></div>`; }).join('')
      : !rpeople.length ? '<p class="hint">Scegli almeno un amico in Confronta.</p>' : rlock.length === rpeople.length ? '' : '<p class="hint">Nessuna uscita negli ultimi 14 giorni.</p>'}</div>
    ${rlock.length ? `<p class="hint">${ico('lucchetto')} Non condividono le uscite: ${rlock.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  // in cima chi sei e chi inviti, cosa e quando confronti; poi le schede nell'ordine scelto (richiudibili, si spostano dal titolo)
  const cards = { week, health, fit, weeks, yr: yearHtml(chosen, ykm, yr), pw, gl, tot: totHtml(chosen, per), rides, list, share: shareHtml(share) }, fold = frFolded(), ord = frOrder();
  const moved = ord.join() !== FR_ORDER.join();
  return inbox + bar + ord.map(k => foldCard(k, cards[k], fold.has(k))).join('')
    + `<p class="hint fr-ordhint fr-wide">Tieni premuto il titolo di una scheda per spostarla${moved ? ' · <button type="button" class="linkbtn" data-fr-ordreset>Ripristina l\'ordine</button>' : ''}.</p>`;
}

// Schede di Amici: ordine e schede chiuse, salvati sul dispositivo
export const FR_ORDER = ['list', 'week', 'health', 'fit', 'weeks', 'yr', 'pw', 'gl', 'tot', 'rides', 'share'];
// una volta: «I tuoi amici» sale sotto Confronta e parte chiusa (resta visibile la riga del codice con Invita)
function frMoveList() {
  try {
    if (localStorage.getItem('frList1')) return; localStorage.setItem('frList1', '1');
    const o = JSON.parse(localStorage.getItem('frOrder') || 'null'); if (Array.isArray(o)) localStorage.setItem('frOrder', JSON.stringify(['list', ...o.filter(k => k !== 'list')]));
    const f = JSON.parse(localStorage.getItem('frFold') || '[]'); if (!f.includes('list')) localStorage.setItem('frFold', JSON.stringify([...f, 'list']));
  } catch { /* ok */ }
}
export function frOrder() {
  frMoveList();
  let o = []; try { o = JSON.parse(localStorage.getItem('frOrder')) || []; } catch { /* ok */ }
  o = o.filter((k, i) => FR_ORDER.includes(k) && o.indexOf(k) === i);
  FR_ORDER.forEach((k, i) => { if (o.includes(k)) return; const p = FR_ORDER.slice(0, i).reverse().find(x => o.includes(x)); o.splice(p ? o.indexOf(p) + 1 : 0, 0, k); });
  return o;
}
export const frFolded = () => { frMoveList(); try { return new Set(JSON.parse(localStorage.getItem('frFold')) || []); } catch { return new Set(); } };
// la scheda con il pulsante − / + in alto a destra (come nel resto di KAIROS); il titolo è la maniglia per spostarla
function foldCard(k, html, shut) {
  if (!html) return '';
  return html.replace(/^<div class="card([^"]*)"/, (_, c) => `<div class="card${c}${shut ? ' collapsed' : ''}" data-fk="${k}"`)
    .replace('>', `><button type="button" class="card-toggle" data-fr-fold="${k}" aria-expanded="${!shut}" title="${shut ? 'Apri' : 'Chiudi'}">${shut ? '+' : '−'}</button>`)
    .replace(/<div class="fr-head">|<h3>/, m => (m === '<h3>' ? '<h3 class="card-title">' : '<div class="fr-head card-title">'));
}

// Statistiche a confronto: una colonna per persona (tu e gli amici scelti), solo bici
const tH = s => { const m = Math.round((s || 0) / 60); return `${n0(Math.floor(m / 60))}h${String(m % 60).padStart(2, '0')}`; };
const tKm = v => (v >= 1000 ? n0(v) : it1(v)); // l'unità sta nel nome della riga
const KM = 'Distanza <small class="fr-u">km</small>', UP = 'Dislivello <small class="fr-u">m</small>';
function totHtml(people, pd = '42') {
  const yr = new Date().getFullYear(), T = p => (hid(p, 'tot') ? 'lock' : p.s?.tot || null);
  // prima sezione: media a settimana nel periodo scelto (di sempre: dalla prima uscita)
  const pg = t => (pd === '6m' ? t.m6 : pd === 'all' ? t.all : t.w6);
  const nw = t => (pd === '6m' ? 26 : pd === 'all' ? Math.max(1, (Date.now() - new Date((t.from || isoDay(Date.now())) + 'T12:00').getTime()) / (7 * 864e5)) : 6);
  const avg = (v, t) => { const x = Math.round(v / nw(t) * 10) / 10; return Number.isInteger(x) ? String(x) : it1(x); };
  const row = (l, f) => `<tr><td>${l}</td>${people.map(p => { const t = T(p); return `<td>${t === 'lock' ? ico('lucchetto') : t ? f(t) ?? '–' : '–'}</td>`; }).join('')}</tr>`;
  const sec = l => `<tr class="sec"><td colspan="${people.length + 1}">${l}</td></tr>`;
  // l'anno: se i dati dell'amico sono ancora dell'anno scorso non valgono per quest'anno
  const per = (k, l) => { const g = t => (k === 'y' && t.yr !== yr ? null : t[k]);
    return sec(l) + row('Uscite', t => (g(t) ? n0(g(t).n) : null)) + row(KM, t => (g(t) ? tKm(g(t).km) : null)) + row(UP, t => (g(t) ? n0(g(t).up) : null)) + row('Tempo', t => (g(t) ? tH(g(t).s) : null)); };
  return `<div class="card"><h3>${ico('lista')} Statistiche a confronto</h3><div class="fr-totw"><table class="fr-tot"><tr><th></th>${people.map(p => `<th>${av(p)}<span style="color:${frColor(p)}">${esc(shortName(p))}</span></th>`).join('')}</tr>
    ${sec(`${PER[pd]} · a settimana`)}${row('Uscite', t => (pg(t) ? avg(pg(t).n, t) : null))}${row(KM, t => (pg(t) ? it1(pg(t).km / nw(t)) : null))}${row(UP, t => (pg(t) ? n0(pg(t).up / nw(t)) : null))}${row('Tempo', t => (pg(t) ? fmtH(pg(t).s / nw(t)) : null))}
    ${sec('Record · in un\'uscita')}${row(KM, t => (t.rec ? tKm(t.rec.km) : null))}${row(UP, t => (t.rec ? n0(t.rec.up) : null))}${row('Tempo', t => (t.rec ? fmtH(t.rec.s) : null))}
    ${per('y', String(yr))}${per('all', 'Da sempre')}</table></div>
    <p class="hint">Solo bici · dislivello all'aperto. «–»: l'amico deve ancora aggiornare KAIROS.</p></div>`;
}

// Uscita aperta: numeri, tempo nelle zone di potenza e sforzi migliori a confronto con i tuoi (ultime 6 settimane)
const hasMore = r => !!(r.ap || r.hr || r.z || r.b);
const ZCOL = ['#9aa3ad', '#2f6fde', '#1f9d55', '#d4a017', '#e0703a', '#d64545', '#7b3fbf'];
// Uscita simile tra le mie degli ultimi 3 mesi: stesso tipo (rulli o fuori), durata entro ±25%, IF entro ±0,08;
// tra più uscite, la più vicina per durata e IF insieme. Senza IF lo stimo dal TSS all'ora.
const ifOf = r => r.if || (r.tss && r.s ? Math.sqrt(r.tss / (r.s / 3600) / 100) : null);
function simRide(r, mine) {
  const fi = ifOf(r); if (!r.s || !fi || !Array.isArray(mine)) return null;
  let best = null, bs = Infinity;
  for (const m of mine) {
    const mi = ifOf(m); if (m.o !== r.o || !mi || !m.b) continue;
    const ds = Math.abs(m.s - r.s) / r.s / 0.25, di = Math.abs(mi - fi) / 0.08;
    if (ds > 1 || di > 1) continue;
    const sc = ds * ds + di * di; if (sc < bs) { bs = sc; best = m; }
  }
  return best;
}
function rideDet(p, r, me) {
  const kmh = r.km && r.s ? r.km / (r.s / 3600) : null;
  const k = [r.ap && ['Pot. media', `${r.ap} W`], r.np && ['NP', `${r.np} W`], r.if && ['IF', String(r.if.toFixed(2)).replace('.', ',')],
    kmh && ['Velocità', `${it1(kmh)} km/h`], r.hr && ['FC media', `${r.hr} bpm`], r.cad && ['Cadenza', `${r.cad} rpm`]].filter(Boolean);
  const z = Array.isArray(r.z) && r.z.some(x => x > 0) ? `<div class="fr-dt">Tempo nelle zone</div><div class="fr-zb">${r.z.map((v, i) => (v > 0 ? `<i style="flex:${v};background:${ZCOL[i]}"></i>` : '')).join('')}</div>
    <div class="fr-zl">${r.z.map((v, i) => (v > 0 ? `<span><b style="color:${ZCOL[i]}">●</b> Z${i + 1} ${v}%</span>` : '')).join('')}</div>` : '';
  const sim = p.me ? null : simRide(r, me.sim);
  const dl = x => new Date(x.d + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
  const b = r.b && Object.keys(r.b).length ? `<div class="fr-dt">Sforzi migliori${p.me ? '' : ' · uscita simile'}</div><table class="fr-pw fr-rb"><tr><th></th>${PW.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    <tr><td>${p.me ? 'Questa uscita' : esc(shortName(p))}</td>${PW.map(([s]) => `<td>${r.b[s] ?? '–'}</td>`).join('')}</tr>
    ${sim ? `<tr><td><b>Tu</b> · ${dl(sim)}</td>${PW.map(([s]) => { const a = sim.b[s], o = r.b[s]; return `<td${a && o ? ` class="${a >= o ? 'fr-up' : 'fr-down'}"` : ''}>${a ?? '–'}</td>`; }).join('')}</tr>` : ''}</table>
    ${p.me ? '' : sim ? `<p class="hint">${ico(sim.o ? 'albero' : 'casa')} ${esc(sim.n || (sim.o ? 'All\'aperto' : 'Rulli'))} · ${fmtH(sim.s)}${ifOf(sim) ? ` · IF ${String(ifOf(sim).toFixed(2)).replace('.', ',')}` : ''}</p>` : '<p class="hint">Nessuna tua uscita simile negli ultimi 3 mesi.</p>'}` : '';
  return `<div class="fr-det">${k.length ? `<div class="fr-kv">${k.map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')}</div>` : ''}${z}${b}</div>`;
}

// Privacy: le scelte stanno in Kloud → Condivisione
function shareHtml(share) {
  const on = ['week', 'tot', 'fit', 'pw', 'goal', 'health', 'kg', 'rides'].filter(k => share?.[k]).length;
  return `<div class="card"><h3>${ico('occhio')} Cosa vedono gli amici</h3>
    <div class="cm-act"><div class="cm-nm"><b>${on} voci su 8 condivise</b><small>Scegli cosa e guarda l'anteprima</small></div><button type="button" class="cm-btn" data-fr-goshare>Gestisci ›</button></div></div>`;
}
