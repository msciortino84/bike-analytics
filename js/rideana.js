// Analisi dell'uscita (dettaglio): sei schede calcolate dai dati secondo per secondo dell'uscita, dal workout previsto,
// dalle tue uscite precedenti e dal tuo carico. Ogni scheda si nasconde se mancano i dati che le servono.
import { POWER_ZONES, hrAtPower, hrPowerBins, startOfDay } from './metrics.js';
import { movingWatts, movingClock, mondayOf } from './calendar.js';
import { ico } from './icons.js';

const D = 864e5;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dec = (x, n = 1) => x.toFixed(n).replace('.', ',');
const sgn = (x, n = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + dec(Math.abs(x), n);
const mins = s => { s = Math.round(s); return s < 60 ? `${s}″` : s < 3600 ? `${Math.floor(s / 60)}′${s % 60 ? String(s % 60).padStart(2, '0') + '″' : ''}` : `${Math.floor(s / 3600)}h${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`; };
const clockLbl = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}′`; };
const clockLbl2 = s => s < 60 ? `${Math.round(s)}″` : s % 60 && s < 600 ? mins(s) : clockLbl(Math.round(s / 60) * 60); // 36′, 4′30″, 1h05
const day = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const GOOD = '#1f9d55', WARN = '#d98a00', BAD = '#d64545', BLUE = '#2f6fde';
const ZONE_COLORS = ['#8891a0', '#2f6fde', '#1f9d55', '#d98a00', '#e0662b', '#d64545', '#7b3fbf'];
const zoneOf = (pct) => { const i = POWER_ZONES.findIndex(z => pct / 100 <= z.max); return i < 0 ? POWER_ZONES.length - 1 : i; };
// Forma: stesse zone e colori del grafico Fitness · Fatica · Forma
const FORM_Z = [[-Infinity, '#d64545', 'Alto rischio'], [-30, '#3fae49', 'Ottimale'], [-10, '#9aa0a8', 'Zona grigia'], [5, '#4a9fe0', 'Fresco'], [20, '#e0b020', 'Transizione']];
const formZone = v => FORM_Z.reduce((z, x) => (v >= x[0] ? x : z), FORM_Z[0]);

const verdict = (big, small, col) => `<div class="ra-v" style="--c:${col}"><b>${big}</b>${small ? `<span>${small}</span>` : ''}</div>`;
const cells = (list, id = '') => `<div class="ra-cells"${id ? ` id="${id}"` : ''}>${list.map(([l, v, sub, col, vcol]) => `<div><span>${l}</span><b${vcol ? ` style="color:${vcol}"` : ''}>${v}</b>${sub ? `<i${col ? ` style="color:${col}"` : ''}>${sub}</i>` : ''}</div>`).join('')}</div>`;
const badge = (txt, col) => `<em class="ra-b" style="--c:${col}">${txt}</em>`;

// Un valore per ogni secondo in movimento (le stesse regole di movingWatts: un buco di oltre 5″ è una pausa)
function moving(time, arr) {
  const out = [];
  for (let i = 0; i < time.length; i++) {
    const dt = i ? time[i] - time[i - 1] : 1, v = arr?.[i] ?? null;
    for (let k = 0; k < (dt >= 1 && dt <= 5 ? dt : 1); k++) out.push(v);
  }
  return out;
}
const mean = (arr, a, b, ok = v => v > 0) => { let s = 0, n = 0; for (let i = Math.max(0, a); i < Math.min(arr.length, b); i++) if (ok(arr[i])) { s += arr[i]; n++; } return n ? s / n : null; };

// Dove comincia il workout nella tua uscita: se l'uscita è più lunga del previsto, lo scarto più piccolo tra la tua
// potenza e quella prevista (a passi di 10″), come il tratteggio dei Blocchi per zona
function alignPlan(sec, plan, ftp) {
  const pSecs = plan.reduce((t, b) => t + b.secs, 0);
  if (sec.length <= pSecs + 60) return 0;
  const P = [0]; for (const w of sec) P.push(P[P.length - 1] + w);
  const avg = (a, b) => { a = Math.max(0, a); b = Math.min(sec.length, b); return b > a ? (P[b] - P[a]) / (b - a) : 0; };
  const want = [];
  for (const b of plan) for (let k = 0; k < b.secs; k += 10) want.push((b.from + (b.to - b.from) * (k + 5) / b.secs) * ftp / 100);
  const A = Array.from({ length: Math.ceil(sec.length / 10) }, (_, k) => avg(k * 10, k * 10 + 10));
  let best = Infinity, t = 0;
  for (let o = 0; o + want.length <= A.length; o++) { let e = 0; for (let k = 0; k < want.length && e < best; k++) e += (A[o + k] - want[k]) ** 2; if (e < best) { best = e; t = o; } }
  return t * 10;
}

// ---------- 1. Workout: fatto vs previsto ----------
// Righe: i tratti facili di fila diventano una riga (Riscaldamento, Recupero, Defaticamento), ogni ripetuta (da Z3 in su,
// almeno 30″) una riga; le serie di ripetute brevi (≤ 60″ con recuperi ≤ 2′) una riga sola
export function workoutRows(sec, hr, plan, ftp) {
  const off = alignPlan(sec, plan, ftp);
  let t = off;
  const bl = plan.map(b => { const m = (b.from + b.to) / 2, r = { start: t, secs: b.secs, pct: m, work: m >= 76 && b.secs >= 30 }; t += b.secs; return r; });
  const raw = [];
  for (const b of bl) {
    const last = raw[raw.length - 1];
    if (!b.work && last && !last.work) { last.pct = (last.pct * last.secs + b.pct * b.secs) / (last.secs + b.secs); last.secs += b.secs; last.parts.push(b); }
    else raw.push({ ...b, parts: [b] });
  }
  // serie di ripetute brevi
  const rows = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (r.work && r.secs <= 60) {
      let j = i; const on = [r];
      while (raw[j + 1] && !raw[j + 1].work && raw[j + 1].secs <= 120 && raw[j + 2]?.work && raw[j + 2].secs <= 60) { on.push(raw[j + 2]); j += 2; }
      if (on.length >= 3) { rows.push({ kind: 'series', on, off: raw.slice(i + 1, j + 1).filter(x => !x.work), start: r.start, secs: raw[j].start + raw[j].secs - r.start, pct: on.reduce((s, x) => s + x.pct * x.secs, 0) / on.reduce((s, x) => s + x.secs, 0), work: true }); i = j; continue; }
    }
    rows.push({ ...r, kind: r.work ? 'rep' : 'easy' });
  }
  const works = rows.filter(r => r.work), firstW = rows.indexOf(works[0]), lastW = rows.indexOf(works[works.length - 1]);
  let n = 0;
  rows.forEach((r, i) => {
    if (r.kind === 'easy') r.name = !works.length ? 'Fondo' : i < firstW ? 'Riscaldamento' : i > lastW ? 'Defaticamento' : 'Recupero';
    else if (r.kind === 'rep') r.name = `Ripetuta ${++n}`;
    else { const med = v => { const q = v.map(x => x.secs).sort((x, y) => x - y); return q[q.length >> 1]; }; r.name = `Serie ${r.on.length} × ${mins(med(r.on))}`; r.sub2 = r.off.length ? `/${mins(med(r.off))}` : ''; }
    r.target = r.pct * ftp / 100;
    // watt fatti: nelle ripetute senza i primi secondi (il tempo di salire di potenza)
    const segs = r.kind === 'series' ? r.on : [r];
    let s = 0, k = 0, hs = 0, hk = 0, avail = 0;
    for (const g of segs) {
      // ripetute brevi (fino a 60″): i primi 10″ (un terzo se è più corta di 30″), le altre il 10% fino a 10″
      const lag = !r.work ? 0 : g.secs <= 60 ? Math.min(10, Math.round(g.secs / 3)) : Math.min(10, Math.round(g.secs * 0.1));
      for (let x = g.start + lag; x < g.start + g.secs; x++) if (x < sec.length) { s += sec[x]; k++; }
      for (let x = g.start; x < g.start + g.secs; x++) if (x < sec.length) { avail++; if (hr[x] > 0) { hs += hr[x]; hk++; } }
    }
    const need = segs.reduce((q, g) => q + g.secs, 0);
    r.done = avail >= need * 0.5 && k ? s / k : null;
    r.hr = hk ? hs / hk : null;
    r.d = r.done != null ? r.done / r.target - 1 : null;
    r.ok = r.d != null && Math.abs(r.d) <= 0.05;
  });
  return { rows, off };
}

function drawWorkout(W, a, ev) {
  const { rows } = W, reps = rows.filter(r => r.work);
  let big, small, col;
  if (reps.length) {
    // giudizio pesato sulla durata: conta il tempo di ripetuta nel ±5%, non quante ripetute (un allungo da 30″ non vale una da 18′)
    const wsec = r => r.kind === 'series' ? r.on.reduce((q, g) => q + g.secs, 0) : r.secs;
    const miss = reps.filter(r => r.done == null).length, all = reps.reduce((q, r) => q + wsec(r), 0), okS = reps.filter(r => r.ok).reduce((q, r) => q + wsec(r), 0), f = all ? okS / all : 0;
    [big, col] = f >= 0.8 ? ['Centrato', GOOD] : f >= 0.6 ? ['Quasi centrato', WARN] : ['Mancato', BAD];
    small = `${clockLbl2(okS)} su ${clockLbl2(all)} nel ±5%${miss ? ` · ${miss} ${miss === 1 ? 'ripetuta non fatta' : 'ripetute non fatte'}` : ''}`;
  } else {
    const done = rows.filter(r => r.done != null), t = done.reduce((s, r) => s + r.target * r.secs, 0), d = t ? done.reduce((s, r) => s + r.done * r.secs, 0) / t - 1 : null;
    if (d == null) return '';
    [big, col] = Math.abs(d) <= 0.05 ? ['Centrato', GOOD] : Math.abs(d) <= 0.1 ? ['Quasi centrato', WARN] : ['Mancato', BAD];
    small = `potenza media ${sgn(d * 100)}% rispetto al previsto`;
  }
  // lavoro fatto rispetto al previsto (kJ sul tempo del workout)
  const tot = rows.reduce((s, r) => s + r.target * r.secs, 0), doneKj = rows.reduce((s, r) => s + (r.done ?? 0) * r.secs, 0);
  const right = [...(ev.load && a.tss ? [['TSS', `${Math.round(a.tss)} / ${Math.round(ev.load)}`]] : []), ...(tot ? [['lavoro', `${Math.round(doneKj / tot * 100)}%`]] : [])];
  let html = `<div class="ra-v ra-vw" style="--c:${col}"><div><b>${big}</b><span>${small}</span></div>${right.map(([l, v]) => `<div class="ra-vn"><span>${l}</span><b>${v}</b></div>`).join('')}</div>`;
  html += `<div class="ra-wk"><div class="ra-wh"><span>blocco</span><span>previsto</span><span>fatto</span><span>FC</span><span></span></div>${rows.map(r => {
    const z = ZONE_COLORS[zoneOf(r.pct)];
    const es = !r.work || r.done == null ? (r.done == null ? badge('–', '#8891a0') : '') : r.ok ? badge('✓', GOOD) : badge(`${r.d < 0 ? '▼' : '▲'} ${Math.round(Math.abs(r.d) * 100)}%`, r.d < 0 ? WARN : BLUE);
    return `<div class="ra-wr${r.work ? ' w' : ''}" style="--z:${z}"><div class="ra-wn"><b>${esc(r.name)}${r.sub2 || ''}</b><i>${mins(r.secs)} · ${Math.round(r.pct)}% FTP</i></div><span>${Math.round(r.target)} W</span><b>${r.done != null ? Math.round(r.done) + ' W' : '–'}</b><span class="hr">${r.hr ? Math.round(r.hr) : '–'}</span><span>${es}</span></div>`;
  }).join('')}</div>`;
  return html;
}

// Ripetuta per ripetuta (solo quelle di almeno 3′): quanto sei stato nel previsto ±5%, quanto ci hai messo ad arrivare
// ai watt (media di 10″ al 95%), la 2ª metà rispetto alla 1ª (senza i primi 30″ di avvio), il battito dei primi e degli
// ultimi 30″ e la cadenza media. Sotto: il battito a fine ripetuta da una all'altra, sulle ripetute agli stessi watt.
function repTable(W, sec, hr, cad) {
  const reps = W.rows.filter(r => r.kind === 'rep' && r.secs >= 180 && r.done != null).slice(0, 10);
  if (!reps.length) return '';
  const hasHr = reps.some(r => mean(hr, r.start, r.start + r.secs) != null), hasCad = reps.some(r => mean(cad, r.start, r.start + r.secs) != null);
  const rows = reps.map(r => {
    const a = r.start, e = Math.min(sec.length, r.start + r.secs), T = r.target;
    let n = 0, inb = 0;
    for (let i = a; i < e; i++) if (sec[i] != null) { n++; if (sec[i] >= T * 0.95 && sec[i] <= T * 1.05) inb++; }
    let lag = null;
    for (let i = a + 9; i < e && lag == null; i++) if (mean(sec, i - 9, i + 1, v => v != null) >= T * 0.95) lag = i - 9 - a;
    const mid = a + Math.round((e - a) / 2), w1 = mean(sec, a + 30, mid, v => v != null), w2 = mean(sec, mid, e, v => v != null);
    return { r, inb: n ? inb / n : null, lag, half: w1 && w2 ? w2 / w1 - 1 : null,
      h0: mean(hr, a, a + 30), h1: mean(hr, e - 30, e), c: mean(cad, a, e) };
  });
  const cls = 'ra-rt' + (hasHr ? '' : ' nohr') + (hasCad ? '' : ' nocad');
  const head = `<div class="${cls} ra-rth"><span></span><span>in fascia</span><span>avvio</span><span>2ª metà</span>${hasHr ? '<span>FC</span>' : ''}${hasCad ? '<span>cad</span>' : ''}</div>`;
  const body = rows.map(x => {
    const f = x.inb, fc = f == null ? 'var(--muted)' : f >= 0.8 ? GOOD : f >= 0.6 ? WARN : BAD;
    const hp = x.half == null ? null : Math.round(x.half * 100), hc = hp == null ? 'var(--muted)' : Math.abs(hp) <= 3 ? GOOD : WARN;
    return `<div class="${cls}"><b>R${x.r.name.replace(/\D/g, '')}</b>`
      + `<span class="ra-fb"><u><i style="width:${Math.round((f ?? 0) * 100)}%;background:${fc}"></i></u><em style="color:${fc}">${f == null ? '–' : Math.round(f * 100) + '%'}</em></span>`
      + `<b>${x.lag == null ? '–' : mins(x.lag)}</b>`
      + `<b style="color:${hc}">${hp == null ? '–' : hp === 0 ? '±0%' : sgn(hp) + '%'}</b>`
      + (hasHr ? `<b class="ra-hr">${x.h0 && x.h1 ? `${Math.round(x.h0)}→${Math.round(x.h1)}` : '–'}</b>` : '')
      + (hasCad ? `<b>${x.c ? Math.round(x.c) : '–'}</b>` : '') + '</div>';
  }).join('');
  let html = `<div class="ra-sub">Ripetuta per ripetuta</div><div class="ra-rtab">${head}${body}</div>
    <div class="ra-note">in fascia: tempo nel previsto ±5% · avvio: secondi per arrivare ai watt · 2ª metà: watt rispetto alla 1ª</div>`;
  // battito a fine ripetuta: le ripetute fatte davvero (±10%) con lo stesso obiettivo più frequente (±3%)
  if (hasHr) {
    const ok = rows.filter(x => x.h1 && Math.abs(x.r.d) <= 0.1);
    const tg = ok.map(x => x.r.target).sort((p, q) => ok.filter(y => Math.abs(y.r.target / q - 1) <= 0.03).length - ok.filter(y => Math.abs(y.r.target / p - 1) <= 0.03).length)[0];
    const g = ok.filter(x => Math.abs(x.r.target / tg - 1) <= 0.03);
    if (g.length >= 2) {
      const v = g.map(x => Math.round(x.h1)), lo = Math.min(...v), hi = Math.max(...v), span = Math.max(6, hi - lo);
      const X = i => 4 + i * (92 / (v.length - 1)), Y = h => 34 - (h - lo) / span * 26; // X in %, Y in px dentro 40px
      const up = v[v.length - 1] - v[0], pc = up / v[0];
      const [txt, col] = pc <= 0.05 ? ['normale', GOOD] : pc <= 0.1 ? ['la fatica sale', WARN] : ['molta fatica', BAD];
      html += `<div class="ra-sub">FC a fine ripetuta</div>
        <div class="ra-hrl"><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${v.map((h, i) => `${X(i)},${Y(h)}`).join(' ')}" fill="none" stroke="${BAD}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>${v.map((h, i) => `<i style="left:${X(i)}%;top:${16 + Y(h)}px"></i><b style="left:${X(i)}%;top:${Y(h) - 2}px">${h}</b>`).join('')}</div>
        ${verdict(`${up > 0 ? '+' : up < 0 ? '−' : '±'}${Math.abs(up)} bpm`, `in ${g.length} ripetute a ${Math.round(tg)} W · ${txt}`, col)}`;
    }
  }
  return html;
}

// ---------- 2. Deriva cardiaca ----------
// Ripetute uguali (stessi watt ±3%, almeno 3′): la prima e l'ultima, battito della seconda metà di ognuna (il battito
// sale in ritardo). Altrimenti l'uscita senza i primi 10′ e gli ultimi 5′, divisa in due metà.
function driftOf(sec, hr, cad, a, W) {
  if (!hr.some(v => v > 0)) return null;
  const reps = W ? W.rows.filter(r => r.kind === 'rep' && r.secs >= 180 && r.done != null && Math.abs(r.d) <= 0.1) : []; // solo ripetute fatte davvero
  let grp = [];
  for (const r of reps) { const g = reps.filter(x => Math.abs(x.target / r.target - 1) <= 0.03); if (g.length > grp.length) grp = g; }
  const ef = (p, h) => (p && h ? p / h : null);
  if (grp.length >= 2) {
    const one = r => ({ w: r.done, h: mean(hr, r.start + Math.floor(r.secs / 2), r.start + r.secs) });
    const A = one(grp[0]), B = one(grp[grp.length - 1]);
    if (!A.h || !B.h) return null;
    return { mode: 'rep', A: { ...A, l: grp[0].name }, B: { ...B, l: grp[grp.length - 1].name }, d: (ef(A.w, A.h) / ef(B.w, B.h) - 1) * 100, sub: 'stessi watt, battito a confronto' };
  }
  const N = sec.length;
  if (N < 2400) return null;
  const s0 = 600, s1 = N - 300, mid = Math.round((s0 + s1) / 2), hasC = cad.some(v => v > 0);
  const half = (x0, x1) => { let ps = 0, hs = 0, n = 0; for (let i = x0; i < x1; i++) if (hr[i] > 0 && (!hasC || cad[i] > 0)) { ps += sec[i]; hs += hr[i]; n++; } return n > 300 ? { w: ps / n, h: hs / n } : null; };
  const A = half(s0, mid), B = half(mid, s1);
  if (!A || !B || !A.w) return null;
  // regolarità, come il disaccoppiamento: VI ≤ 1,08 e meno del 10% a pedali fermi
  const why = [], vi = a.np && a.avgPower ? a.np / a.avgPower : null;
  if (vi > 1.08) why.push(`VI ${dec(vi, 2)}`);
  if (hasC) { const c = cad.filter(v => v != null), z = c.filter(v => !(v > 0)).length; if (c.length && z / c.length >= 0.1) why.push(`${Math.round(z / c.length * 100)}% a pedali fermi`); }
  return { mode: 'half', A: { ...A, l: '1ª metà' }, B: { ...B, l: '2ª metà' }, d: (ef(A.w, A.h) / ef(B.w, B.h) - 1) * 100, sub: `${clockLbl(s1 - s0)} senza i primi 10′ e gli ultimi 5′`, why: why.join(' · ') };
}
function drawDrift(x) {
  const [big, col] = x.why ? ['non valutabile', '#8891a0'] : x.d < 5 ? ['tiene', GOOD] : x.d <= 8 ? ['al limite', WARN] : ['hai ceduto', BAD];
  const box = h => `<div class="ra-half"><span>${h.l}</span><div><b>${Math.round(h.w)} W</b><b class="hr">${Math.round(h.h)} bpm</b></div><i>${dec(h.w / h.h, 2)} W/bpm</i></div>`;
  const MX = 12, pos = Math.max(0, Math.min(MX, x.d)) / MX * 100;
  return `<div class="ra-line"><b>${x.mode === 'rep' ? 'Ripetute uguali' : 'Uscita intera'}</b><span>${x.sub}</span></div>
    <div class="ra-halves">${box(x.A)}${box(x.B)}</div>
    <div class="ra-dr"><span>deriva</span><b style="color:${col}">${sgn(x.d, 1)}%</b>${badge(big, col)}</div>
    <div class="ra-gauge"><i style="width:${5 / MX * 100}%;background:${GOOD}"></i><i style="width:${3 / MX * 100}%;background:${WARN}"></i><i style="flex:1;background:${BAD}"></i><u style="left:${pos}%"></u></div>
    <div class="ra-gl"><span style="left:0">0%</span><span style="left:${5 / MX * 100}%">5%</span><span style="left:${8 / MX * 100}%">8%</span></div>
    <div class="ra-note">${x.why ? `Uscita troppo irregolare (${x.why}): la deriva non è affidabile.` : '< 5% tiene · 5–8% al limite · > 8% hai ceduto'}</div>`;
}

// ---------- 3. Rispetto alle volte scorse ----------
// A parità di watt: le ultime 4 uscite (rulli con rulli, strada con strada) in cui hai tenuto gli stessi watt (±5%) in
// modo regolare per almeno 5′, qualunque nome e percorso abbiano. Battito di quei secondi, dal riassunto watt/battito
// salvato con ogni uscita (dopo i primi 10′, pedalando, potenza regolare).
const MIN_S = 300;
function sameWatts(a, acts, band) {
  return acts.filter(x => x.id !== a.id && !x.sport && !x.planned && !x.dupOf && x.date < a.date && !!x.indoor === !!a.indoor && x.hrp?.b)
    .map(x => { const v = hrAtPower(x.hrp, band[0], band[1], MIN_S); return v ? { a: x, w: v.p, h: v.hr, temp: v.temp } : null; })
    .filter(Boolean).sort((x, y) => y.a.date - x.a.date).slice(0, 4);
}
// Watt di riferimento: con ripetute fatte (entro il 10%) la potenza più frequente tra loro; senza, la fascia di ±5%
// dove hai pedalato regolare più a lungo (sopra il 55% della FTP, così non vale il recupero)
function refBand(hrp, W, ftp) {
  const rep = W?.rows.filter(r => r.kind === 'rep' && r.secs >= 180 && r.done != null && Math.abs(r.d) <= 0.1) || [];
  if (rep.length) {
    const near = r => rep.filter(x => Math.abs(x.target / r.target - 1) <= 0.03).length;
    const t = rep.reduce((m, r) => (near(r) > near(m) ? r : m)).target;
    return { band: [t * 0.95, t * 1.05], reps: true };
  }
  if (!hrp?.b) return null;
  let best = null;
  for (const [w] of hrp.b) {
    if (ftp && w < 0.55 * ftp) continue;
    const n = hrp.b.reduce((t, [x, k]) => t + (x >= w * 0.95 && x <= w * 1.05 ? k : 0), 0);
    if (!best || n > best.n) best = { w, n };
  }
  return best && best.n >= MIN_S ? { band: [best.w * 0.95, best.w * 1.05], reps: false } : null;
}

// ---------- 4. Riserva sopra soglia (W′) ----------
// Modello di Skiba: sopra CP la riserva scende dei watt in più; sotto risale con costante di tempo 546·e^(−0,01·(CP−P)) + 316 s
function wbal(sec, cp, wp) {
  const out = new Float32Array(sec.length); let w = wp, spent = 0, above = 0;
  for (let i = 0; i < sec.length; i++) {
    const p = sec[i] || 0;
    if (p > cp) { w -= p - cp; spent += p - cp; above++; }
    else { const tau = 546 * Math.exp(-0.01 * (cp - p)) + 316; w += (wp - w) * (1 - Math.exp(-1 / tau)); }
    out[i] = w / wp * 100;
  }
  return { bal: out, spent, above };
}

// ---------- 5. Cadenza ----------
function cadOf(sec, cad, ftp) {
  const idx = []; for (let i = 0; i < cad.length; i++) if (cad[i] > 0) idx.push(i);
  if (idx.length < 300) return null;
  const B = [[0, 70, '<70', BAD], [70, 85, '70–85', WARN], [85, 95, '85–95', GOOD], [95, 999, '>95', BLUE]].map(([lo, hi, l, c]) => ({ l, c, n: idx.filter(i => cad[i] >= lo && cad[i] < hi).length }));
  const avg = idx.reduce((s, i) => s + cad[i], 0) / idx.length;
  const Z = ftp ? POWER_ZONES.map((z, k) => { const ii = idx.filter(i => sec[i] > 0 && zoneOf(sec[i] / ftp * 100) === k); return { k, name: `Z${k + 1}`, n: ii.length, c: ii.length ? ii.reduce((s, i) => s + cad[i], 0) / ii.length : null }; }).filter(z => z.n >= 60) : [];
  return { B, avg, n: idx.length, Z };
}
function drawCad(c) {
  const tot = c.n;
  let html = `<div class="ra-line"><b>media ${Math.round(c.avg)} rpm</b><span>solo il tempo in cui pedali</span></div><div class="ra-sub">Tempo per fascia</div>
    <div class="ra-bands">${c.B.filter(b => b.n).map(b => { const f = b.n / tot; return `<i style="flex:${f};background:${b.c}">${f >= 0.1 ? `${Math.round(f * 100)}%` : ''}</i>`; }).join('')}</div>
    <div class="ra-bl">${c.B.filter(b => b.n).map(b => `<span style="flex:${b.n / tot}">${b.n / tot >= 0.07 ? b.l : ''}</span>`).join('')}</div>`;
  if (c.Z.length) {
    html += `<div class="ra-sub">Cadenza media per zona</div><div class="ra-cz">${c.Z.map(z => `<div><b>${z.name}</b><i>${clockLbl(z.n)}</i><span><u style="width:${Math.max(4, Math.min(100, (z.c - 60) / 50 * 100)).toFixed(1)}%;background:${ZONE_COLORS[z.k]}"></u></span><b>${Math.round(z.c)}</b></div>`).join('')}</div>`;
    const z2 = c.Z.find(z => z.k === 1), hard = c.Z.filter(z => (z.k === 3 || z.k === 4) && z.n >= 120);
    const low = z2 ? hard.filter(z => z2.c - z.c >= 5).sort((x, y) => x.c - y.c)[0] : null;
    if (low) html += verdict(`In ${low.name} la cadenza cala`, `${Math.round(low.c)} rpm in ${low.name} contro ${Math.round(z2.c)} in Z2 (−${Math.round(z2.c - low.c)})${low.c < 85 ? ': prova a tenerla sopra 85' : ''}`, WARN);
    else if (z2 && hard.length) html += verdict('Cadenza costante', `anche in ${hard.map(z => z.name).join(' e ')} resti vicino alla cadenza di Z2`, GOOD);
  }
  return html + '<div class="ra-note">Pedalate a vuoto e soste non contano.</div>';
}

// ---------- 6. Effetto sul carico ----------
const KC = 1 - Math.exp(-1 / 42), KA = 1 - Math.exp(-1 / 7);
function loadOf(a, ev, ctx) {
  const tss = a.tss || 0; if (!tss) return null;
  const d0 = startOfDay(a.date), p = ctx.p || [];
  const i = p.findIndex(x => startOfDay(x.date) === d0);
  let pre = null;
  if (i > 0) {
    const prev = p[i - 1], acts = ctx.acts || [];
    const before = acts.filter(x => x.id !== a.id && !x.planned && !x.dupOf && x.date >= d0 && x.date < a.date).reduce((s, x) => s + (x.tss || 0), 0);
    const at = L => ({ ctl: prev.ctl + (L - prev.ctl) * KC, atl: prev.atl + (L - prev.atl) * KA });
    const b = at(before), f = at(before + tss);
    pre = { b, f, formB: b.ctl - b.atl, formF: f.ctl - f.atl };
  }
  // settimana (lunedì–domenica): fatto prima, questa uscita, fatto dopo, previsto dai workout in calendario
  const ws = mondayOf(a.date), we = ws + 7 * D + 3600e3;
  const wk = (ctx.acts || []).filter(x => x.id !== a.id && !x.planned && !x.dupOf && x.date >= ws && x.date < we);
  const bef = wk.filter(x => x.date < a.date).reduce((s, x) => s + (x.tss || 0), 0), aft = wk.filter(x => x.date > a.date).reduce((s, x) => s + (x.tss || 0), 0);
  const plan = (ctx.events || []).filter(e => e.category === 'WORKOUT' && e.date >= ws && e.date < we).reduce((s, e) => s + (e.load || 0), 0);
  return { tss, pre, bef, aft, plan, ws, we };
}
function drawLoad(L, a, ev) {
  let html = '';
  if (ev?.load) {
    const r = L.tss / ev.load, [big, col] = Math.abs(r - 1) <= 0.1 ? ['Come previsto', GOOD] : r > 1 ? ['Più del previsto', WARN] : ['Meno del previsto', WARN];
    html += `<div class="ra-line"><span>dal Piano: «${esc(String(ev.name).replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, ''))}» · ${Math.round(ev.load)} TSS previsti</span></div>` + verdict(big, `TSS ${Math.round(L.tss)} su ${Math.round(ev.load)} (${sgn((r - 1) * 100)}%)`, col);
  } else html += `<div class="ra-line"><b>${Math.round(L.tss)} TSS</b><span>nessun workout previsto quel giorno</span></div>`;
  if (L.pre) {
    const { b, f, formB, formF } = L.pre, fz = formZone(formF);
    html += cells([['Fitness', sgn(f.ctl - b.ctl, 1), `${dec(b.ctl, 1)} → ${dec(f.ctl, 1)}`, GOOD], ['Fatica', sgn(f.atl - b.atl), `${Math.round(b.atl)} → ${Math.round(f.atl)}`, WARN],
      ['Forma dopo', sgn(formF), `prima ${sgn(formB)}`, null, fz[1]]]);
  }
  const done = L.bef + L.tss + L.aft, scale = Math.max(done, L.plan) || 1, now = Date.now(), cur = now >= L.ws && now < L.we;
  const seg = (v, cls, txt = '') => (v > 0 ? `<i class="${cls}" style="width:${(v / scale * 100).toFixed(2)}%">${txt}</i>` : '');
  const left = L.plan - done, daysLeft = cur ? Math.max(0, Math.round((L.we - 3600e3 - startOfDay(now)) / D) - 1) : 0;
  html += `<div class="ra-sub">Settimana <span class="ra-r">${Math.round(done)}${L.plan ? ` / ${Math.round(L.plan)}` : ''} TSS</span></div>
    <div class="ra-wkbar">${seg(L.bef, 'b')}${seg(L.tss, 't', L.tss / scale >= 0.12 ? 'questa' : '')}${seg(L.aft, 'a')}</div>
    <div class="ra-note">${[L.bef ? 'prima' : '', 'questa uscita', L.aft ? 'dopo' : ''].filter(Boolean).join(' · ')}${L.plan ? (cur && left > 0 ? ` · mancano ${Math.round(left)} TSS${daysLeft ? ` in ${daysLeft} ${daysLeft === 1 ? 'giorno' : 'giorni'}` : ''}` : ` · ${Math.round(done / L.plan * 100)}% del previsto`) : ''}</div>`;
  // recupero: solo per un'uscita appena fatta (entro 36 ore)
  if (L.pre && now - a.date < 36 * 3600e3) {
    const h = Math.max(6, Math.min(72, Math.round(L.tss * 0.3))), fF = L.pre.formF;
    const tip = fF < -30 ? 'domani riposo o solo Z1' : fF < -10 ? 'domani un\'uscita facile (Z1–Z2) o come da Piano' : 'domani puoi fare qualità';
    html += `<div class="ra-sub">Recupero stimato</div><div class="ra-rec"><b>~${h} ore</b><span>${tip}</span></div>`;
  }
  return html;
}

// ---------- Schede ----------
// ctx: { a, s, ftp, ev (workout previsto o null), plan (blocchi % FTP), acts, p (fitness/fatica giorno per giorno),
// events, cpw (async → { cp, wp } o null), chart, charts, vLinePlugin, openDetail, isCurrent }
export async function drawRideAnalysis(ctx) {
  const { a, s, ftp, ev, plan } = ctx;
  const ids = ['dWkCard', 'dLoadCard', 'dDriftCard', 'dVsCard', 'dWpCard', 'dCadCard'];
  ids.forEach(id => { if ($(id)) $(id).hidden = true; });
  if (!s?.time?.length) return;
  const sec = movingWatts(s.time, s.power || []), hasP = sec.some(w => w > 0);
  const hr = moving(s.time, s.hr || []), cad = moving(s.time, s.cad || []), clock = movingClock(s.time);

  // 1. workout
  let W = null;
  if (ev && plan?.length && hasP && ftp) {
    W = workoutRows(sec, hr, plan, ftp);
    const html = drawWorkout(W, a, ev);
    if (html) { $('dWk').innerHTML = html + repTable(W, sec, hr, cad); $('dWkCard').hidden = false; }
  }
  // 6. effetto sul carico
  const L = loadOf(a, ev, ctx);
  if (L) { $('dLoad').innerHTML = drawLoad(L, a, ev); $('dLoadCard').hidden = false; }
  // 2. deriva
  const dr = hasP ? driftOf(sec, hr, cad, a, W) : null;
  if (dr) { $('dDrift').innerHTML = drawDrift(dr); $('dDriftCard').hidden = false; }
  // 3. volte scorse
  drawVs(ctx, W, sec, hr);
  // 5. cadenza
  const c = cadOf(sec, cad, ftp);
  if (c) { $('dCad').innerHTML = drawCad(c); $('dCadCard').hidden = false; }
  ctx.layout?.();
  // 4. W′ (CP e W′ dai tuoi migliori sforzi: può servire scaricarli)
  if (hasP && ctx.cpw) {
    let f = null; try { f = await ctx.cpw(); } catch { f = null; }
    if (!ctx.isCurrent() || !f?.cp || !f?.wp) return;
    drawWp(ctx, sec, clock, f, W); ctx.layout?.();
  }
}

function drawVs(ctx, W, sec, hr) {
  const { a, s } = ctx;
  const hrp = a.hrp?.b ? a.hrp : hrPowerBins(s);
  const ref = refBand(hrp, W, ctx.ftp); if (!ref) return;
  const { band } = ref, v = hrAtPower(hrp, band[0], band[1], MIN_S); if (!v) return;
  const me = { w: v.p, h: v.hr, temp: v.temp };
  const prev = sameWatts(a, ctx.acts || [], band);
  if (!prev.length) return;
  const list = [{ a, ...me, me: true }, ...prev], ef = x => x.w / x.h;
  const old = list[list.length - 1], d = (ef(me) / ef(old) - 1) * 100;
  const [big, col] = d >= 3 ? ['Stai migliorando', GOOD] : d <= -3 ? ['In calo', BAD] : ['Stabile', BLUE];
  const wks = Math.round((a.date - old.a.date) / (7 * D));
  const avg = k => prev.reduce((t, x) => t + (k === 'ef' ? ef(x) : x[k]), 0) / prev.length;
  const dW = me.w - avg('w'), dH = me.h - avg('h'), dE = (ef(me) / avg('ef') - 1) * 100;
  const hot = x => (!a.indoor && x.temp != null && me.temp != null && Math.abs(x.temp - me.temp) >= 8 ? ` <i class="ra-t" title="Temperatura molto diversa da oggi">${ico('termometro')} ${Math.round(x.temp)}°</i>` : '');
  const mid = Math.round((band[0] + band[1]) / 2);
  const title = `<b>a ${mid} W</b> · ${ref.reps ? 'i watt delle ripetute' : 'i watt che hai tenuto più a lungo'} · ${a.indoor ? 'sui rulli' : 'su strada'}`;
  let html = `<div class="ra-line"><span>${title}</span></div>`
    + verdict(big, `W/bpm ${sgn(d)}% rispetto al ${day(old.a.date)}${wks >= 2 ? ` (${wks} settimane fa)` : ''}`, col)
    + cells([['watt', `${Math.round(me.w)} W`, `${sgn(dW)} W vs media`, dW >= 0 ? GOOD : WARN], ['FC', `${Math.round(me.h)} bpm`, `${sgn(dH)} vs media`, dH <= 0 ? GOOD : WARN], ['W/bpm', dec(ef(me), 2), `${sgn(dE)}% vs media`, dE >= 0 ? GOOD : WARN]], 'dVsCells')
    + `<div class="ra-vs"><div class="ra-vh"><span>data</span><span>W</span><span>FC</span><span>W/bpm</span></div>${list.map(x => `<button type="button" class="ra-vr${x.me ? ' me' : ''}" data-id="${esc(x.a.id)}"><span>${x.me ? 'questa · ' : ''}${day(x.a.date)}${x.me ? '' : hot(x)}</span><span>${Math.round(x.w)}</span><span class="hr">${Math.round(x.h)}</span><span>${dec(ef(x), 2)}</span></button>`).join('')}</div>`
    + `<div class="ra-note">Battito nei tratti a ${Math.round(band[0])}–${Math.round(band[1])} W tenuti in modo regolare (almeno 5′, dopo i primi 10′): stessi watt, numeri confrontabili.</div>`;
  $('dVs').innerHTML = html; $('dVsCard').hidden = false;
  $('dVs').querySelectorAll('.ra-vr:not(.me)').forEach(b => { b.onclick = () => { const x = list.find(y => y.a.id === b.dataset.id); if (x) ctx.openDetail(x.a); }; });
  // grafico W/bpm nel tempo, con le caselline che seguono il dito
  const ser = [...list].reverse();
  // scorrendo sul grafico le tre caselline mostrano l'uscita toccata; senza tocco oggi rispetto alla media
  const box = [...$('dVsCells').children], keep = box.map(c => c.innerHTML), at = $('dVsAt');
  const V = [x => `${Math.round(x.w)} W`, x => `${Math.round(x.h)} bpm`, x => dec(ef(x), 2)];
  const show = i => {
    if (i < 0) { box.forEach((c, k) => { c.innerHTML = keep[k]; }); at.innerHTML = ''; return; }
    const x = ser[i]; box.forEach((c, k) => { c.querySelector('b').textContent = V[k](x); const sub = c.querySelector('i'); sub.textContent = x.me ? 'questa uscita' : day(x.a.date); sub.style.color = ''; });
    at.innerHTML = `<b>${x.me ? 'questa uscita' : day(x.a.date)}</b>`;
  };
  show(-1);
  const cfg = { type: 'line', data: { labels: ser.map(x => day(x.a.date)), datasets: [{ label: 'W/bpm', data: ser.map(x => +ef(x).toFixed(3)), borderColor: GOOD, backgroundColor: GOOD, borderWidth: 2.5, tension: .3, pointRadius: ser.map(x => (x.me ? 5 : 3.5)), pointBackgroundColor: ser.map(x => (x.me ? GOOD : '#fff')), pointBorderColor: GOOD, pointBorderWidth: 2 }] },
    options: { layout: { padding: { top: 18 } }, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, tooltip: { enabled: false } },
      onHover: (e, _x, c) => { if (e.type === 'mouseout') return show(-1); const i = Math.round(c.scales.x.getValueForPixel(e.x)); if (i >= 0 && i < ser.length) show(i); },
      scales: { y: { grace: '20%', ticks: { callback: v => dec(+v, 2) } } } },
    plugins: [ctx.vLinePlugin] };
  ctx.chart('dVsChart', cfg);
  const cv = $('dVsChart'), out = () => { const c = ctx.charts.dVsChart; if (c) { c.setActiveElements([]); c.update('none'); } show(-1); };
  cv.onmouseleave = out; cv.ontouchend = out; cv.ontouchcancel = out;
}

function drawWp(ctx, sec, clock, f, W) {
  const { cp, wp } = f, { bal, spent, above } = wbal(sec, cp, wp);
  if (above < 60) return;
  let mi = 0; for (let i = 1; i < bal.length; i++) if (bal[i] < bal[mi]) mi = i;
  const min = bal[mi];
  let below = 0, segs = 0, prev = false; for (const v of bal) { const b = v < 50; below += b; if (b && !prev) segs++; prev = b; }
  const tAt = clock[mi] ?? mi;
  const inRow = W?.rows.find(r => r.work && mi >= r.start && mi < r.start + r.secs + 30);
  const where = inRow ? `, ${mi >= inRow.start + inRow.secs - 30 ? 'alla fine della' : 'durante la'} ${inRow.name.replace(/^Ripetuta/, 'ripetuta').replace(/^Serie/, 'serie')}` : '';
  const [big, col] = min < 0 ? ['Oltre la riserva stimata', BAD] : min < 25 ? ['Sei andato a fondo', BAD] : min < 60 ? ['Impegnativo', WARN] : ['Margine ampio', GOOD];
  const small = min < 0 ? 'CP o W′ sono probabilmente più alti: aggiorna la stima con uno sforzo a tutta' : `minimo ${Math.round(min)}% al ${clockLbl(tAt)}${where}`;
  $('dWp').innerHTML = `<div class="ra-line"><span>CP ${Math.round(cp)} W · W′ ${dec(wp / 1000)} kJ · stima dei 90 giorni prima</span></div>`
    + verdict(big, small, col)
    + cells([['minimo', `${Math.max(0, Math.round(min))}%`, `al ${clockLbl(tAt)}`], ['sotto il 50%', clockLbl(below), `in ${segs} ${segs === 1 ? 'tratto' : 'tratti'}`], ['W′ speso', `${Math.round(spent / 1000)} kJ`, `${dec(spent / wp)} volte la riserva`]]);
  // grafico: ~300 punti, in ogni pezzo il valore più basso (le discese restano visibili)
  const N = Math.min(300, bal.length), step = bal.length / N, pts = [], lbl = [], wat = [], el = []; // el: secondo dall'inizio (mappa)
  for (let k = 0; k < N; k++) {
    const a0 = Math.floor(k * step), a1 = Math.max(a0 + 1, Math.floor((k + 1) * step)); let m = Infinity, j = a0;
    for (let i = a0; i < a1; i++) if (bal[i] < m) { m = bal[i]; j = i; }
    pts.push(+Math.max(0, m).toFixed(1)); lbl.push(clockLbl(clock[j] ?? j)); wat.push(mean(sec, j - 15, j + 15, v => v != null)); el.push(clock[j] ?? j);
  }
  const leg = $('dWpLeg'), at = $('dWpAt');
  const B = [['Riserva', '#7b3fbf', i => `${Math.round(pts[i])}%`], ['Watt (30″)', '#8891a0', i => (wat[i] != null ? `${Math.round(wat[i])} W` : '–')]];
  leg.innerHTML = B.map(([l, c]) => `<div class="pmc-box" style="--c:${c}"><span>${l}</span><b>–</b></div>`).join('');
  const minK = pts.indexOf(Math.min(...pts));
  const show = i => { const k = i < 0 ? minK : i; leg.querySelectorAll('b').forEach((el, q) => { el.textContent = B[q][2](k); }); at.innerHTML = i < 0 ? `minimo al <b>${lbl[minK]}</b>` : `<b>${lbl[k]}</b>`; ctx.sync?.(i < 0 ? null : el[i]); };
  show(-1);
  const band = { id: 'wpBand', beforeDatasetsDraw(c) { const { ctx: g, chartArea: A, scales: { y } } = c, y25 = y.getPixelForValue(25); g.save(); g.fillStyle = BAD + '14'; g.fillRect(A.left, y25, A.right - A.left, A.bottom - y25); g.restore(); } };
  const dot = { id: 'wpMin', afterDatasetsDraw(c) { const { ctx: g, scales: { x, y } } = c, px = x.getPixelForValue(minK), py = y.getPixelForValue(pts[minK]); g.save(); g.fillStyle = BAD; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5, 0, Math.PI * 2); g.fill(); g.stroke(); g.restore(); } };
  $('dWpCard').hidden = false; // prima del grafico: in una scheda nascosta avrebbe larghezza zero
  ctx.chart('dWpChart', { type: 'line', data: { labels: lbl, datasets: [{ label: 'Riserva', data: pts, borderColor: '#7b3fbf', backgroundColor: '#7b3fbf1c', fill: true, pointRadius: 0, borderWidth: 2, tension: .2 }] },
    options: { interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, tooltip: { enabled: false } },
      onHover: (e, _x, c) => { if (e.type === 'mouseout') return show(-1); const i = Math.round(c.scales.x.getValueForPixel(e.x)); if (i >= 0 && i < N) show(i); },
      scales: { x: { ticks: { maxTicksLimit: 7 } }, y: { min: 0, max: 100, ticks: { stepSize: 25, callback: v => v + '%' } } } },
    plugins: [band, ctx.vLinePlugin, dot] });
  const cv = $('dWpChart'), out = () => { const c = ctx.charts.dWpChart; if (c) { c.setActiveElements([]); c.update('none'); } show(-1); };
  cv.onmouseleave = out; cv.ontouchend = out; cv.ontouchcancel = out;
}
