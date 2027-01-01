// Calendario mensile stile intervals: uscite fatte, allenamenti pianificati con mini schema, totali settimanali.
import { startOfDay } from './metrics.js';
import { fuelPlan, fuelHtml } from './fuel.js';
import { ico } from './icons.js';
import { exHowHtml } from './exhow.js';
import { timerBtn, timerSteps } from './extimer.js';

// ---------- Struttura del workout ----------
// Ritorna un elenco piatto di blocchi { secs, from, to } con intensità in % FTP.
export function workoutBlocks(ev) {
  if (ev.steps?.length) {
    const out = flattenDoc(ev.steps);
    if (out.length) return out;
  }
  return parseDescription(ev.description || '');
}

// workout_doc di intervals: { duration, power: {value|start,end, units}, reps, steps }
function flattenDoc(steps) {
  const out = [];
  for (const s of steps) {
    if (s.reps && s.steps) {
      const inner = flattenDoc(s.steps);
      for (let i = 0; i < s.reps; i++) out.push(...inner);
      continue;
    }
    const secs = s.duration || 0;
    if (!secs) continue;
    const p = s.power || {};
    const pct = v => (p.units && p.units !== '%ftp' ? null : v);
    let from = pct(p.start ?? p.value), to = pct(p.end ?? p.value);
    if (from == null && s.hr) from = to = 65; // passi a battito: altezza indicativa
    if (from == null) from = to = 50;
    out.push({ secs, from, to });
  }
  return out;
}

// Passi con le ripetute raggruppate, per il dettaglio compatto: [{ reps, steps: [{ secs, from, to, ramp, cad }] }]
// Dal testo (quello che KAIROS scrive su intervals); se non c'è, dalla struttura di intervals.
export function workoutGroups(ev) {
  const g = groupsFromText(ev.description || '');
  if (g.length) return g;
  const fromDoc = (steps, reps = 1) => {
    const out = [];
    for (const st of steps || []) {
      if (st.reps && st.steps) { out.push({ reps: st.reps, steps: fromDoc(st.steps).flatMap(x => x.steps) }); continue; }
      if (!st.duration) continue;
      const p = st.power || {}, ok = !p.units || p.units === '%ftp';
      const from = ok ? (p.start ?? p.value) : null, to = ok ? (p.end ?? p.value) : null;
      const c = st.cadence || {};
      out.push({ reps, steps: [{ secs: st.duration, from: from ?? 50, to: to ?? from ?? 50, ramp: !!st.ramp || (from != null && to != null && from !== to), cad: c.start != null ? `${c.start}${c.end && c.end !== c.start ? '–' + c.end : ''}` : c.value != null ? String(c.value) : null }] });
    }
    return out;
  };
  return fromDoc(ev.steps);
}
function groupsFromText(text) {
  const out = [];
  let reps = 1, block = [];
  const flush = () => { if (block.length) out.push({ reps, steps: block }); block = []; reps = 1; };
  const dur = x => { const m = x.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/); return m && m[0] ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
  const num = v => +String(v).replace(',', '.');
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const rep = line.match(/(?:^|\s)(\d+)\s*x\s*$/i);
    if (rep && !line.startsWith('-')) { flush(); reps = +rep[1]; continue; }
    if (!line.startsWith('-')) continue;
    const body = line.slice(1).trim(), inline = body.match(/^(\d+)x\s+(.*)$/i);
    const re = /(\d+h)?(\d+m)?(\d+s)?\s+(ramp\s+)?(\d+(?:[.,]\d+)?)(?:-(\d+(?:[.,]\d+)?))?%(?:\s+(\d+(?:-\d+)?)\s*rpm)?/gi;
    const steps = []; let m;
    while ((m = re.exec(inline ? inline[2] : body))) {
      const secs = dur((m[1] || '') + (m[2] || '') + (m[3] || ''));
      if (secs) steps.push({ secs, from: num(m[5]), to: num(m[6] || m[5]), ramp: !!m[4], cad: m[7] ? m[7].replace('-', '–') : null });
    }
    if (inline) { flush(); out.push({ reps: +inline[1], steps }); }
    else block.push(...steps);
  }
  flush();
  // passi singoli di seguito: un gruppo ciascuno (le righe del dettaglio)
  return out.flatMap(g => (g.reps > 1 ? [g] : g.steps.map(x => ({ reps: 1, steps: [x] }))));
}
const zoneOf = p => (p < 56 ? 1 : p < 76 ? 2 : p < 91 ? 3 : p < 106 ? 4 : p < 121 ? 5 : p < 151 ? 6 : 7);
const fmtStep = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return h ? `${h}h${m ? String(m).padStart(2, '0') + '′' : ''}` : m ? `${m}′${x ? String(x).padStart(2, '0') + '″' : ''}` : `${x}″`; };
// Il workout come si mostra ovunque in KAIROS (calendario, Piano, Dashboard): elenco compatto dei passi; le righe di
// testo libero restano come nota (non i titoli di sezione tipo "Warmup"); se non ci sono passi, il testo com'è.
// Workout scritto a testo (palestra, corpo libero): come nel Piano. Le righe «• esercizio: serie» diventano un elenco
// con le serie in evidenza; le righe prima sono il titolo, quelle dopo (recupero, allungamento) note in grigio.
function textWorkout(text) {
  const L = String(text).split('\n').map(x => x.trim()).filter(Boolean), isB = x => /^[•·*-]\s+/.test(x);
  if (!L.some(isB)) return `<div class="ws-txt">${esc(text)}</div>`;
  const first = L.findIndex(isB), last = L.length - 1 - [...L].reverse().findIndex(isB);
  const li = x => { const t = x.replace(/^[•·*-]\s+/, ''), i = t.lastIndexOf(':');
    return i > 0 ? `<li>${esc(t.slice(0, i))} <b>${esc(t.slice(i + 1).trim())}</b>${exHowHtml(t.slice(0, i), esc)}</li>` : `<li>${esc(t)}${exHowHtml(t, esc)}</li>`; };
  return `${L.slice(0, first).map(x => `<p class="ws-th">${esc(x)}</p>`).join('')}<ul class="pl-ex">${L.slice(first, last + 1).map(x => (isB(x) ? li(x) : `<li class="pl-rec">${esc(x)}</li>`)).join('')}${L.slice(last + 1).map(x => `<li class="pl-rec">${esc(x)}</li>`).join('')}</ul>${timerBtn(text, esc)}`;
}
export function stepsBlock(ev, ftp) {
  const groups = workoutGroups(ev);
  if (!groups.length) return ev.description ? textWorkout(ev.description) : '';
  const notes = (ev.description || '').split('\n').map(x => x.trim())
    .filter(x => x && !x.startsWith('-') && !/(?:^|\s)\d+\s*x\s*$/i.test(x) && !/^(warm ?up|main ?set|cool ?down|riscaldamento|parte centrale|defaticamento|recupero)$/i.test(x)).join(' · ');
  return stepsHtml(groups, ftp) + (notes ? `<p class="hint ws-note">${esc(notes)}</p>` : '');
}
// Elenco compatto dei passi: durata, colore della zona, zona e %, cadenza, watt
export function stepsHtml(groups, ftp) {
  const W = p => (ftp ? Math.round(ftp * p / 100 / 5) * 5 : null);
  const row = st => {
    const mid = (st.from + st.to) / 2, ramp = st.ramp && st.from !== st.to;
    const z = !ramp && mid >= 56 && mid < 106 ? (mid >= 88 && mid < 95 ? 'SS ' : `Z${zoneOf(mid)} `) : '';
    const pct = ramp ? `${Math.round(st.from)}→${Math.round(st.to)}%` : `${Math.round(mid)}%`;
    const w = ftp ? (ramp ? `${W(st.from)}–${W(st.to)} W` : `${W(mid)} W`) : '';
    return `<span class="ws-z"><i style="background:${zoneColor(mid)}"></i>${z}${pct}${st.cad ? ` <small>${esc(st.cad)} rpm</small>` : ''}</span><span class="ws-w">${w}</span>`;
  };
  // dove cade ogni passo (data-o: "inizio-fine" in secondi, una coppia per ripetuta) e ogni serie: col grafico grande
  // accanto (linkSteps) toccando una riga si evidenziano i suoi blocchi
  let t = 0, n = 0;
  const occ = groups.map(g => {
    const len = g.steps.reduce((x, st) => x + st.secs, 0), g0 = t;
    const steps = g.steps.map((st, j) => { const off = g.steps.slice(0, j).reduce((x, y) => x + y.secs, 0);
      return Array.from({ length: g.reps }, (_, r) => `${g0 + r * len + off}-${g0 + r * len + off + st.secs}`).join(','); });
    t += len * g.reps;
    return { all: `${g0}-${t}`, steps };
  });
  const cells = (st, o) => { const k = n++; return row(st).replace(/^<span class="ws-z"/, `<span class="ws-z" data-k="${k}" data-o="${o}"`).replace(/<span class="ws-w"/, `<span class="ws-w" data-k="${k}" data-o="${o}"`).replace(/^/, `<span class="ws-d" data-k="${k}" data-o="${o}">${fmtStep(st.secs)}</span>`); };
  // una linea sottile tra un blocco e l'altro (un passo da solo o una serie di ripetute)
  return `<div class="wsteps" data-total="${t}">${groups.map((g, k) => (k ? '<i class="ws-sep"></i>' : '') + (g.reps > 1
    ? `<div class="ws-rep"><b class="ws-x" data-k="g${k}" data-o="${occ[k].all}" style="grid-row:span ${g.steps.length}">${g.reps}×</b>${g.steps.map((st, j) => cells(st, occ[k].steps[j])).join('')}</div>`
    : cells(g.steps[0], occ[k].steps[0]))).join('')}</div>`;
}
// Cursore su un grafico del workout: una barretta verticale al punto x (px dal bordo sinistro) e sopra la durata e la %
// del passo che c'è lì, con i watt. x null toglie il cursore.
let curFtp = 0; // FTP per i watt nel cursore (dalle Impostazioni)
export const setCursorFtp = f => { curFtp = +f || 0; };
export function barCursor(bar, x) {
  bar.querySelector('.wo-cur')?.remove();
  if (x == null || !bar.dataset.bl) return;
  const t = barTime(bar, x);
  if (t == null) return;
  let t0 = 0, st = null;
  for (const it of bar.dataset.bl.split(',')) { const [secs, from, to] = it.split(':').map(Number); if (t < t0 + secs || !st) st = { secs, from, to }; if (t < t0 + secs) break; t0 += secs; }
  if (!st) return;
  const el = document.createElement('i');
  el.className = 'wo-cur'; el.style.left = `${Math.round(x)}px`;
  const W = p => Math.round(p * curFtp / 100 / 5) * 5, rng = (f, g) => (st.from !== st.to ? `${f(st.from)}→${f(st.to)}` : f(st.from));
  el.innerHTML = `<em>${fmtStep(st.secs)} · ${rng(Math.round)}%${curFtp ? ` · ${rng(W)} W` : ''}</em>`;
  bar.append(el);
  const tip = el.firstChild, w = bar.clientWidth, half = tip.offsetWidth / 2; // il fumetto resta dentro il grafico
  tip.style.marginLeft = `${Math.round(Math.min(Math.max(-half, -x), w - x - 2 * half))}px`;
}
// secondi dall'inizio del workout al punto x (px) del grafico
const barTime = (bar, x) => {
  const boxes = [...bar.querySelectorAll('.wo-bk')].map(el => ({ a: +el.dataset.a, b: +el.dataset.b, x: el.offsetLeft, w: el.offsetWidth }));
  if (!boxes.length) return null;
  const bx = boxes.find(q => x <= q.x + q.w + 1) || boxes[boxes.length - 1];
  return bx.a + Math.min(1, Math.max(0, (x - bx.x) / (bx.w || 1))) * (bx.b - bx.a);
};
// Elenco dei passi e grafico grande del workout insieme: passando sopra una riga (o toccandola) si evidenziano i suoi
// blocchi nel grafico, toccando "3×" tutta la serie. Un secondo tocco sulla stessa riga toglie l'evidenza.
// Al contrario, passando sul grafico: barretta con durata e % del passo, e si evidenzia la sua riga (toccando resta).
export function linkSteps(root) {
  const list = root.querySelector('.wsteps'), bar = root.querySelector('.wo-svg.wo-b[data-total]');
  if (!list || !bar || +list.dataset.total !== +bar.dataset.total) return;
  let pinned = null;
  const show = k => {
    bar.querySelectorAll('.wo-hl').forEach(x => x.remove());
    list.querySelectorAll('.ws-on').forEach(x => x.classList.remove('ws-on'));
    if (k == null || !bar.offsetWidth) return;
    const cells = list.querySelectorAll(`[data-k="${k}"]`);
    cells.forEach(x => x.classList.add('ws-on'));
    if (String(k).startsWith('g')) list.querySelectorAll(`.ws-x[data-k="${k}"] ~ [data-k]`).forEach(x => x.classList.add('ws-on'));
    const boxes = [...bar.querySelectorAll('.wo-bk')].map(el => ({ a: +el.dataset.a, b: +el.dataset.b, x: el.offsetLeft, w: el.offsetWidth }));
    const px = s => { const bx = boxes.find(q => s <= q.b) || boxes[boxes.length - 1]; return bx.x + (Math.min(Math.max(s, bx.a), bx.b) - bx.a) / (bx.b - bx.a || 1) * bx.w; };
    for (const pair of (cells[0]?.dataset.o || '').split(',')) {
      const [a, b] = pair.split('-').map(Number); if (!(b > a)) continue;
      const x0 = px(a), x1 = Math.max(px(b), x0 + 4), hl = document.createElement('i');
      hl.className = 'wo-hl'; hl.style.left = `${x0 - 2}px`; hl.style.width = `${x1 - x0 + 4}px`;
      bar.prepend(hl);
    }
  };
  const keyOf = e => e.target.closest?.('[data-k]')?.dataset.k ?? null;
  list.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && pinned == null) show(keyOf(e)); });
  list.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') show(pinned); });
  list.addEventListener('click', e => { const k = keyOf(e); pinned = k == null || k === pinned ? null : k; show(pinned); });
  // dal grafico alla riga: il passo che contiene l'istante sotto il cursore
  const stepAt = e => {
    const x = e.clientX - bar.getBoundingClientRect().left, t = barTime(bar, x);
    if (t == null) return [x, null];
    const c = [...list.querySelectorAll('.ws-d[data-o]')].find(el => el.dataset.o.split(',').some(p => { const [a, b] = p.split('-').map(Number); return t >= a && t < b; }));
    return [x, c ? c.dataset.k : null];
  };
  // col mouse vero (sul telefono si tocca: resta evidenziato finché non ritocchi); la barretta la mette l'app
  bar.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const [, k] = stepAt(e); if (pinned == null) show(k); });
  bar.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') show(pinned); });
  bar.addEventListener('click', e => { const [, k] = stepAt(e); pinned = k == null || k === pinned ? null : k; show(pinned); });
  list.classList.add('ws-link');
}

// Sintassi testuale di intervals: "- 10m 55%", "- 15m ramp 50-75%", righe "3x" per le ripetute,
// oppure in linea "- 3x 1m 110% 1m 50%".
export function parseDescription(text) {
  const out = [];
  let reps = 1, block = [];
  const flush = () => { for (let i = 0; i < reps; i++) out.push(...block); block = []; reps = 1; };
  const dur = s => {
    const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m && m[0] ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const rep = line.match(/(?:^|\s)(\d+)\s*x\s*$/i);
    if (rep && !line.startsWith('-')) { flush(); reps = +rep[1]; continue; }
    if (!line.startsWith('-')) continue;
    const body = line.slice(1).trim();
    const inline = body.match(/^(\d+)x\s+(.*)$/i);
    const parts = inline ? inline[2] : body;
    const steps = [];
    const re = /(\d+h)?(\d+m)?(\d+s)?\s+(?:ramp\s+)?(\d+(?:[.,]\d+)?)(?:-(\d+(?:[.,]\d+)?))?%/gi; // anche percentuali coi decimali (57.9%)
    let m;
    while ((m = re.exec(parts))) {
      const secs = dur((m[1] || '') + (m[2] || '') + (m[3] || ''));
      const num = v => +String(v).replace(',', '.');
      if (secs) steps.push({ secs, from: num(m[4]), to: num(m[5] || m[4]) });
    }
    if (inline) for (let i = 0; i < +inline[1]; i++) block.push(...steps);
    else block.push(...steps);
  }
  flush();
  return out;
}

// sweet spot (88–94% FTP, a cavallo tra Z3 e Z4): un colore suo, giallo ambra
const zoneColor = pct =>
  pct < 56 ? '#8891a0' : pct < 76 ? '#2f6fde' : pct < 88 ? '#1f9d55' : pct < 95 ? '#e3b505' : pct < 106 ? '#d98a00' : pct < 121 ? '#e0662b' : pct < 151 ? '#d64545' : '#7b3fbf';
// la stessa zona più scura: il bordo superiore dei blocchi dell'uscita
const zoneDark = pct =>
  pct < 56 ? '#5d6573' : pct < 76 ? '#1d4fa8' : pct < 88 ? '#126b39' : pct < 95 ? '#9c7c00' : pct < 106 ? '#9a6200' : pct < 121 ? '#a8461a' : pct < 151 ? '#a02f2f' : '#572b8a';

// dentro la zona il colore scurisce con la potenza: un over in cima alla zona è più scuro dell'under alla base
const ZB = [0, 56, 76, 88, 95, 106, 121, 151, 200];
const zoneShade = pct => {
  const f = ZB.findIndex(b => pct < b), i = f < 0 ? ZB.length - 2 : Math.max(0, f - 1), t = i ? Math.min(1, Math.max(0, (pct - ZB[i]) / (ZB[i + 1] - ZB[i]))) : 0; // oltre il 200%: la più scura della Z7
  const a = zoneColor(pct), b = zoneDark(pct), c = k => { const A = parseInt(a.slice(k, k + 2), 16), L = A + (255 - A) * 0.3, B = parseInt(b.slice(k, k + 2), 16), v = i ? (t < 0.5 ? L + (A - L) * t * 2 : A + (B - A) * (t - 0.5) * 2) : A; return Math.round(v).toString(16).padStart(2, '0'); };
  return `#${c(1)}${c(3)}${c(5)}`;
};

// Mini grafico SVG: larghezza = durata, altezza = % FTP, colore = zona.
// Riquadri arrotondati staccati, a colore pieno della zona, alti quanto la % FTP (le rampe inclinate) e con la % dentro
// quando c'è posto. Gli sforzi brevissimi (allunghi, scatti) più alti dei vicini non spezzano il blocco sotto: sono
// lineette sopra, nel loro punto. h non serve più (l'altezza la dà il CSS): resta per chi lo passa.
export function workoutSvg(blocks, h = 34) {
  const total = blocks.reduce((s, b) => s + b.secs, 0);
  if (!total) return '';
  const lv = b => Math.max(b.from, b.to), base = [], bars = [];
  let t = 0;
  blocks.forEach((b, i) => {
    const prev = blocks[i - 1], next = blocks[i + 1];
    const spike = b.secs / total < 0.009 && b.from === b.to && (prev || next) && lv(b) > Math.max(prev ? lv(prev) : 0, next ? lv(next) : 0);
    if (spike) { bars.push({ at: (t + b.secs / 2) / total, p: b.from }); if (base.length) Object.assign(base[base.length - 1], { secs: base[base.length - 1].secs + b.secs, spk: true }); else base.push({ ...next, secs: b.secs, lead: true, spk: true }); }
    else { const l = base[base.length - 1];
      if (l?.lead) { l.lead = false; l.secs += b.secs; } // l'allungo in testa si unisce al blocco dopo
      else if (l && l.from === b.from && l.to === b.to) l.secs += b.secs; // lo stesso livello di qua e di là dall'allungo: un blocco solo
      else base.push({ ...b }); }
    t += b.secs;
  });
  // la scala la danno i blocchi (non gli scatti: un allungo al 300% schiaccerebbe tutto il resto), le lineette arrivano in cima
  const max = Math.max(130, ...base.map(lv)), pct = v => (Math.min(v, max) / max * 100).toFixed(1);
  let t0 = 0; // inizio e fine di ogni riquadro in secondi (data-a, data-b): per evidenziare un passo dell'elenco
  const boxes = base.map(b => {
    const at = ` data-a="${t0}" data-b="${(t0 += b.secs)}"`;
    const hi = lv(b), lab = b.spk ? '' : b.from === b.to ? `${b.from}%` : `${b.from}–${b.to}%`; // con le lineette sopra niente scritta
    const clip = b.from !== b.to ? `clip-path:polygon(0 ${Math.round((1 - Math.min(b.from, b.to) / hi) * 100)}%,100% 0,100% 100%,0 100%);${b.from > b.to ? 'transform:scaleX(-1);' : ''}` : '';
    return `<i class="wo-bk l${lab.length}"${at} style="flex:${b.secs} 1 0;height:${pct(hi)}%;background:${zoneColor((b.from + b.to) / 2)};${clip}"><span${b.from > b.to ? ' style="transform:scaleX(-1)"' : ''}>${lab}</span></i>`;
  }).join('');
  const over = bars.map(x => `<i class="wo-x" style="left:${(x.at * 100).toFixed(2)}%;height:${pct(x.p)}%;background:${zoneColor(x.p)}"></i>`).join('');
  const bl = blocks.map(x => `${x.secs}:${x.from}:${x.to}`).join(','); // i passi veri, per il cursore (barCursor)
  return `<div class="wo-svg wo-b" data-total="${total}" data-bl="${bl}" aria-hidden="true">${boxes}${over}</div>`;
}

export const blocksDuration = blocks => blocks.reduce((s, b) => s + b.secs, 0);

// ---------- Uscita fatta: blocchi ricostruiti dai watt ----------
// Potenza secondo per secondo, solo il tempo in movimento (un buco di oltre 5″ è una pausa e si salta)
export function movingWatts(time, watts) {
  const out = [];
  for (let i = 0; i < time.length; i++) {
    const dt = i ? time[i] - time[i - 1] : 1, w = Math.max(0, watts[i] || 0);
    for (let k = 0; k < (dt >= 1 && dt <= 5 ? dt : 1); k++) out.push(w);
  }
  return out;
}
// Per ogni secondo in movimento (lo stesso conto di movingWatts) il secondo dall'inizio dell'uscita, pause comprese:
// così i blocchi stanno sullo stesso tempo del grafico di potenza e battito
export function movingClock(time) {
  const out = [];
  for (let i = 0; i < time.length; i++) {
    const dt = i ? time[i] - time[i - 1] : 1, n = dt >= 1 && dt <= 5 ? dt : 1;
    for (let k = 0; k < n; k++) out.push(time[i] - (n - 1 - k));
  }
  return out;
}
// La potenza divisa in tratti a potenza quasi costante: partizione ottima su medie di 10″, con una penalità per
// ogni taglio (più alta se l'uscita è irregolare, così un giro fuori non diventa un mosaico) e tratti di almeno 30″;
// i tratti vicini della stessa zona diventano un blocco solo; poi gli sforzi brevi (allunghi, scatti, strappi) assorbiti
// nel blocco intorno tornano blocchi a sé. Ritorna { v, ftp, b: [[secondi, watt medi], …] } da salvare con l'uscita,
// o { v, none: true } senza potenza.
export const BLK_V = 6;
const ZMAX = [56, 76, 88, 95, 106, 121, 151, 1e9]; // limiti dei colori in % FTP (con la banda sweet spot), come workoutSvg
export function rideBlocks(sec, ftp, indoor = false) {
  if (!ftp || !sec.some(w => w > 0)) return { v: BLK_V, none: true };
  const bin = 10, minBins = 3, n = Math.ceil(sec.length / bin), b = [];
  for (let i = 0; i < n; i++) { let s = 0; const e = Math.min(sec.length, (i + 1) * bin); for (let k = i * bin; k < e; k++) s += sec[k]; b.push(s / (e - i * bin)); }
  const S = [0], Q = [0];
  for (const x of b) { S.push(S[S.length - 1] + x); Q.push(Q[Q.length - 1] + x * x); }
  const cost = (i, j) => { const s = S[j] - S[i]; return Q[j] - Q[i] - s * s / (j - i); };
  let dv = 0; for (let i = 1; i < n; i++) dv += (b[i] - b[i - 1]) ** 2;
  dv = n > 1 ? dv / (n - 1) / 2 : 0; // rumore tra medie vicine
  const beta = Math.max(0.25 * ftp * ftp, 12 * dv);
  const F = new Float64Array(n + 1).fill(Infinity), P = new Int32Array(n + 1);
  F[0] = 0;
  for (let j = 1; j <= n; j++)
    for (let i = Math.max(0, j - 2000); i < j; i++) {
      if (F[i] === Infinity || (j - i < minBins && !(i === 0 && j === n))) continue;
      const v = F[i] + cost(i, j) + beta;
      if (v < F[j]) { F[j] = v; P[j] = i; }
    }
  const cuts = []; for (let j = n; j > 0; j = P[j]) cuts.unshift(j);
  const zone = w => ZMAX.findIndex(z => 100 * w / ftp < z);
  const C = [0]; for (const w of sec) C.push(C[C.length - 1] + w);
  const mean = (a, b) => (C[b] - C[a]) / (b - a);
  // stessi colori attaccati → un blocco solo (in secondi: [inizio, fine])
  // stessi colori attaccati → un blocco solo; uno sforzo trovato resta a sé se si stacca di almeno il 6% della FTP
  const join = segs => { const out = []; for (const [a, b, f] of segs) { const l = out[out.length - 1], m = mean(a, b); if (l && zone(mean(l[0], l[1])) === zone(m) && (!(l[2] || f) || Math.abs(mean(l[0], l[1]) - m) < 0.06 * ftp)) { l[1] = b; l[2] = l[2] || f; } else out.push([a, b, f]); } return out; };
  const segs = join(cuts.map((c, k) => [k ? cuts[k - 1] * bin : 0, Math.min(sec.length, c * bin)]));
  // Sforzo breve dentro un blocco (allunghi, scatti, gli «over» di un over/under): per ogni durata (20″, 40″, 1′, 1′30,
  // 2′, 3′) il tratto che si stacca di più dal minuto prima e dopo, rispetto allo stacco che serve. Serve più del
  // disturbo di quest'uscita per quella durata (5 volte lo scarto atteso dal saliscendi tra medie di 10″ vicine: più
  // lungo è lo sforzo, meno conta) e: da 40″ in Z3 o più almeno il 6% della FTP, anche nella stessa zona (gli over al
  // 105% sugli under al 95% sono tutti Z4); gli altri (allunghi, scatti, uno sforzo facile nel recupero) una zona più
  // alta e almeno il 20%. All'aperto in più, come prima: almeno il 20% e 4 volte lo scarto tipico tra i tratti di 20″
  // e il minuto intorno, così un giro fuori irregolare non diventa un mosaico. I bordi si stringono o si allargano
  // finché la potenza resta più vicina allo sforzo che al resto (fino a 3′), si riprova con la durata vera e diventa un
  // blocco a sé, che non si riunisce ai vicini dello stesso colore. Si cerca ancora nei pezzi rimasti e dentro lo sforzo.
  const LS = [20, 40, 60, 90, 120, 180];
  const df = []; for (let i = 1; i < n; i++) df.push(Math.abs(b[i] - b[i - 1]));
  df.sort((x, y) => x - y);
  const sd10 = 1.4826 * (df[df.length >> 1] || 0) / Math.SQRT2;
  let gapOut = 0;
  if (!indoor) {
    const c = [];
    for (let t = 0; t + 20 <= sec.length; t += 20) { const l = Math.max(0, t - 60), r = Math.min(sec.length, t + 80), m = t - l + r - t - 20; if (m >= 20) c.push(Math.abs(mean(t, t + 20) - (C[t] - C[l] + C[r] - C[t + 20]) / m)); }
    c.sort((x, y) => x - y);
    gapOut = Math.max(0.2 * ftp, 4 * 1.4826 * (c[c.length >> 1] || 0));
  }
  const gapL = LS.map(L => Math.max(L < 40 ? 0.2 * ftp : 0.06 * ftp, 5 * sd10 * Math.sqrt(10 / L + 10 / 120), gapOut));
  const gapFor = len => { let k = 0; while (k + 1 < LS.length && LS[k + 1] <= len) k++; return gapL[k]; };
  const need = (m, rest, len) => !(m > rest) ? Infinity : len >= 40 && zone(m) >= 2 ? gapFor(len) : zone(m) > zone(rest) ? Math.max(gapFor(len), 0.2 * ftp) : Infinity;
  const carve = (a, b, d = 0) => {
    if (b - a < 50 || d > 60) return [[a, b]];
    const around = (s, e) => { const l = Math.max(a, s - 60), r = Math.min(b, e + 60), n = s - l + r - e; return n >= 20 ? (C[s] - C[l] + C[r] - C[e]) / n : null; };
    let pick = null;
    LS.forEach((L, k) => {
      for (let t = a; t + L <= b; t++) {
        const rest = around(t, t + L), m = mean(t, t + L); if (rest == null) continue;
        const sc = (m - rest) / need(m, rest, L);
        if (!pick || sc > pick.sc) pick = { sc, s: t, e: t + L };
      }
    });
    if (!pick || pick.sc < 1) return [[a, b]];
    const mid = (around(pick.s, pick.e) + mean(pick.s, pick.e)) / 2;
    const fit = lo => { let s = pick.s, e = pick.e;
      while (e - s > lo && mean(s, s + 3) < mid) s++; // i bordi più vicini al resto che allo sforzo si tolgono…
      while (e - s > lo && mean(e - 3, e) < mid) e--;
      while (s - 3 >= a && e - s < 180 && mean(s - 3, s) >= mid) s--; // …e si aggiungono quelli più vicini allo sforzo
      while (e + 3 <= b && e - s < 180 && mean(e, e + 3) >= mid) e++;
      const rest = around(s, e), m = mean(s, e);
      if (rest == null || m - rest < need(m, rest, e - s)) return null;
      // si stacca sia dal tratto prima sia da quello dopo (quando ci sono almeno 20″): non basta un calo da una parte sola
      for (const [x, y] of [[Math.max(a, s - 60), s], [e, Math.min(b, e + 60)]]) if (y - x >= 20) { const r = mean(x, y); if (m - r < need(m, r, e - s)) return null; }
      return { s, e }; };
    // trovato da 40″ in su in Z3 o più, se stretto sotto i 40″ non passa più (la regola della stessa zona vale da 40″):
    // si riprova senza scendere sotto i 40″ (un over di 40″ con il rullo che cambia piano si perdeva)
    const got = fit(20) || (pick.e - pick.s >= 40 && zone(mean(pick.s, pick.e)) >= 2 ? fit(40) : null);
    if (!got) return [[a, b]];
    const { s, e } = got;
    // dentro lo sforzo si cerca ancora (un over attaccato a un under alto)
    return [...carve(a, s, d + 1), ...carve(s, e, d + 1).map(([x, y]) => [x, y, 1]), ...carve(e, b, d + 1)];
  };
  let parts = segs.flatMap(([a, b]) => carve(a, b)).filter(([a, b]) => b > a);
  // ritagli di meno di 20″ rimasti accanto a uno sforzo: col vicino più simile
  for (let k = 0; k < parts.length; k++) {
    const [a, b] = parts[k]; if (b - a >= 20 || parts.length < 2) continue;
    const m = mean(a, b), L = parts[k - 1], R = parts[k + 1];
    const toL = L && (!R || Math.abs(mean(L[0], L[1]) - m) <= Math.abs(mean(R[0], R[1]) - m));
    if (toL) L[1] = b; else R[0] = a;
    parts.splice(k, 1); k--;
  }
  parts = join(parts);
  // Serie di ripetute brevi (30/15, 40/20…): i tratti si rifanno sulla potenza vera, una ripetuta forte e una facile alla
  // volta, così il grafico le mostra uguali e in fila invece di pezzi da 20–50″ mescolati
  for (const st of microSets(sec, ftp)) {
    const out = [];
    for (const q of parts) {
      const [a, b] = q;
      if (b <= st.s || a >= st.e) { out.push(q); continue; }
      if (a < st.s) out.push([a, st.s]);
      if (b > st.e) out.push([st.e, b]);
    }
    const k = out.findIndex(([a]) => a >= st.e), at = k < 0 ? out.length : k;
    out.splice(at, 0, ...st.ph.map(([a, b]) => [a, b, 2]));
    // ritagli di meno di 20″ ai bordi della serie: col blocco fuori accanto
    parts = out.filter(([a, b, f], i) => {
      if (f === 2 || b - a >= 20) return true;
      const L = out[i - 1], R = out[i + 1];
      if (L && L[2] !== 2) { L[1] = b; return false; }
      if (R && R[2] !== 2) { R[0] = a; return false; }
      return true;
    });
  }
  return { v: BLK_V, ftp, b: parts.map(([a, b]) => [b - a, Math.round(mean(a, b))]) };
}
// Ripetute brevi in serie sulla potenza secondo per secondo (media di 3″): forte o facile rispetto al punto medio tra
// il massimo e il minimo del minuto e mezzo intorno, dove lì la potenza oscilla di almeno il 25% della FTP; i pezzetti
// sotto i 5″ vanno col tratto prima. Serie: almeno 4 tratti forti di fila, alternati a facili, ognuno al massimo 90″,
// simili tra loro (durata entro ±35% / ±50% della mediana, watt entro il 12% / 15% della FTP) e i forti almeno il 15%
// della FTP sopra i facili. Va dal primo forte all'ultimo. Ritorna [{ s, e, ph: [[inizio, fine], …] }].
function microSets(sec, ftp) {
  const n = sec.length, W = 45, sm = sec.map((_, i) => { let t = 0, c = 0; for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) { t += sec[k]; c++; } return t / c; });
  // massimo e minimo scorrevoli (finestra ±45″) con una coda monotona
  const roll = cmp => { const out = new Float64Array(n), q = []; let h = 0;
    for (let i = 0, j = 0; i < n; i++) {
      for (; j < n && j <= i + W; j++) { while (q.length > h && cmp(sm[j], sm[q[q.length - 1]])) q.pop(); q.push(j); }
      while (q[h] < i - W) h++;
      out[i] = sm[q[h]];
    } return out; };
  const hi = roll((x, y) => x >= y), lo = roll((x, y) => x <= y);
  const st = i => (hi[i] - lo[i] < 0.25 * ftp ? 0 : sm[i] > (hi[i] + lo[i]) / 2 ? 2 : 1); // 0 piatto, 1 facile, 2 forte
  const ph = [];
  for (let i = 0; i < n;) { const v = st(i); let j = i; while (j < n && st(j) === v) j++; ph.push([i, j, v]); i = j; }
  for (let k = 1; k < ph.length; k++) if (ph[k][1] - ph[k][0] < 5 || ph[k][2] === ph[k - 1][2]) { ph[k - 1][1] = ph[k][1]; ph.splice(k, 1); k--; }
  for (let k = 1; k < ph.length; k++) if (ph[k][2] === ph[k - 1][2]) { ph[k - 1][1] = ph[k][1]; ph.splice(k, 1); k--; }
  const C = [0]; for (const w of sec) C.push(C[C.length - 1] + w);
  const mean = (a, b) => (C[b] - C[a]) / (b - a), med = v => { const x = [...v].sort((p, q) => p - q); return x[x.length >> 1]; };
  const ok = run => {
    const on = run.filter(p => p[2] === 2), off = run.filter(p => p[2] === 1);
    if (on.length < 4) return false;
    const dOn = med(on.map(p => p[1] - p[0])), dOff = med(off.map(p => p[1] - p[0])), wOn = med(on.map(p => mean(p[0], p[1]))), wOff = med(off.map(p => mean(p[0], p[1])));
    return wOn - wOff >= 0.15 * ftp && on.every(p => Math.abs(p[1] - p[0] - dOn) <= 0.35 * dOn && Math.abs(mean(p[0], p[1]) - wOn) <= 0.12 * ftp)
      && off.every(p => Math.abs(p[1] - p[0] - dOff) <= 0.5 * dOff && Math.abs(mean(p[0], p[1]) - wOff) <= 0.15 * ftp);
  };
  const sets = [];
  for (let k = 0; k < ph.length;) {
    if (ph[k][2] !== 2 || ph[k][1] - ph[k][0] > 90) { k++; continue; }
    let j = k + 1; // alternati, ognuno al massimo 90″, e simili al primo della serie
    while (j < ph.length && ph[j][2] && ph[j][1] - ph[j][0] <= 90) j++;
    let run = ph.slice(k, j);
    while (run.length && run[run.length - 1][2] !== 2) run.pop();
    // un tratto molto diverso spezza la serie: si tiene il pezzo più lungo che va bene, dall'inizio
    while (run.length >= 7 && !ok(run)) { run = run.slice(0, -2); }
    if (ok(run)) { sets.push({ s: run[0][0], e: run[run.length - 1][1], ph: run.map(p => [p[0], p[1]]) }); k += run.length; } else k++;
  }
  return sets;
}
// Serie di ripetute tra i blocchi salvati: blocchi di al massimo 90″ alternati forte / facile (almeno 4 forti), i forti
// simili tra loro e almeno il 15% della FTP sopra i facili accanto. Ritorna [[primo, ultimo+1], …] (indici dei blocchi).
export function blkSeries(blk) {
  const b = blk?.b || [], f = blk?.ftp || 1, out = [];
  const alt = (i, j) => Math.abs(b[i][1] - b[j][1]) >= 0.15 * f;
  for (let i = 0; i < b.length;) {
    if (b[i][0] > 90 || !(b[i + 1] && b[i + 1][1] < b[i][1] && alt(i, i + 1))) { i++; continue; }
    let j = i + 1;
    while (j < b.length && b[j][0] <= 90 && alt(j, j - 1) && (b[j][1] > b[j - 1][1]) === ((j - i) % 2 === 0)
      && (j - i < 2 || (Math.abs(b[j][1] - b[j - 2][1]) <= 0.15 * f && b[j][0] <= 1.7 * b[j - 2][0] && b[j][0] >= b[j - 2][0] / 1.7))) j++;
    if ((j - i) % 2 === 0) j--; // finisce con un forte
    if ((j - i + 1) / 2 >= 4) { out.push([i, j]); i = j; } else i++;
  }
  return out;
}
// Solo per disegnare su uno schermo stretto (i blocchi salvati non cambiano): un blocco più corto di minSecs si unisce
// al vicino con i watt più simili (la potenza del pezzo unito è la media vera); gli scatti da Z6 in su restano a sé.
export function blkSimplify(blk, minSecs) {
  if (!blk?.b?.length || !(minSecs > 0)) return blk;
  const pc = w => 100 * w / blk.ftp, b = blk.b.map(([s, w]) => [s, w]);
  // restano: da Z6 in su, e i picchi da Z3 in su che stanno sopra a entrambi i vicini di almeno il 12% della FTP (es. gli allunghi)
  b.forEach((x, i) => { x.k = pc(x[1]) >= ZMAX[5] || (pc(x[1]) >= ZMAX[1] && [b[i - 1], b[i + 1]].every(y => !y || pc(x[1]) - pc(y[1]) >= 12)); });
  for (const [i, j] of blkSeries(blk)) for (let k = i; k < j; k++) b[k].k = true; // le serie di ripetute restano intere
  const keepAt = i => b[i].k;
  for (;;) {
    let k = -1;
    b.forEach(([s], i) => { if (s < minSecs && !keepAt(i) && (k < 0 || s < b[k][0])) k = i; });
    if (k < 0 || b.length < 2) break;
    const w = b[k][1], near = [k - 1, k + 1].filter(j => b[j]);
    const cand = near.filter(j => !keepAt(j)).map(j => b[j]), pool = cand.length ? cand : near.map(j => b[j]);
    const t = pool.reduce((m, x) => (Math.abs(x[1] - w) < Math.abs(m[1] - w) ? x : m));
    t[1] = (t[0] * t[1] + b[k][0] * w) / (t[0] + b[k][0]); t[0] += b[k][0];
    b.splice(k, 1);
  }
  return { ...blk, b: b.map(([s, w]) => [s, Math.round(w)]) };
}
// nel formato dei workout ({ secs, from, to } in % FTP), per workoutSvg
export const blkBlocks = blk => (blk?.b || []).map(([secs, w]) => { const p = Math.round(100 * w / blk.ftp); return { secs, from: p, to: p }; });
// Grafico grande: i blocchi e sopra la tua potenza (media di 30″), sulla stessa scala. plan = i blocchi del workout
// previsto (in % FTP): sovrapposto come contorno tratteggiato, allineato dove la tua potenza gli somiglia di più
// (se l'hai cominciato dopo un riscaldamento tuo). Livelli: data-l 0 blocchi, 1 potenza, 2 workout previsto.
export function rideSvg(blk, sec, plan = null, h = 130, clock = null, minW = 0.8) {
  const blocks = blkBlocks(blk), done = blocksDuration(blocks);
  if (!done) return '';
  // clock: il secondo dall'inizio per ogni secondo in movimento (movingClock); le pause restano vuote
  const ck = clock?.length >= done ? clock : null, L = ck ? ck.length : 0;
  const el = m => (!ck ? m : m <= 0 ? ck[0] : m >= L ? ck[L - 1] + 1 + (m - L) : ck[Math.floor(m)] + (m - Math.floor(m)));
  const elEnd = m => (m <= 0 ? el(0) : el(m - 1) + 1); // fine del secondo m-1
  const P = [0]; for (const w of sec) P.push(P[P.length - 1] + w);
  const avg = (a, b) => { a = Math.max(0, a); b = Math.min(sec.length, b); return b > a ? (P[b] - P[a]) / (b - a) : 0; };
  const pl = plan?.length ? plan : null, pSecs = pl ? blocksDuration(pl) : 0;
  let off = 0;
  if (pl && done > pSecs + 60) { // allineamento a passi di 10″: lo scarto più piccolo tra la tua potenza e quella prevista
    const want = []; let t = 0;
    for (const b of pl) for (let k = 0; k < b.secs; k += 10) want.push((b.from + (b.to - b.from) * (k + 5) / b.secs) * blk.ftp / 100);
    const A = Array.from({ length: Math.ceil(sec.length / 10) }, (_, k) => avg(k * 10, k * 10 + 10));
    let best = Infinity;
    for (let o = 0; o + want.length <= A.length; o++) { let e = 0; for (let k = 0; k < want.length && e < best; k++) e += (A[o + k] - want[k]) ** 2; if (e < best) { best = e; t = o; } }
    off = t * 10;
  }
  const span = ck ? ck[L - 1] + 1 : done; // come il grafico di potenza: da 0 alla fine, pause comprese
  const total = Math.max(span, pl ? elEnd(off + pSecs) : 0), X = s => (s / total * 100).toFixed(2);
  const N = Math.min(400, sec.length), line = Array.from({ length: N }, (_, k) => { const c = Math.round((k + 0.5) * sec.length / N); return 100 * avg(c - 15, c + 15) / blk.ftp; });
  const top = Math.max(115, ...blocks.map(x => x.from), ...(pl || []).map(b => (b.from + b.to) / 2), [...line].sort((x, y) => x - y)[Math.floor(N * 0.995)] || 0);
  const y = p => (h - Math.min(p, top) / top * h).toFixed(1);
  let x = 0;
  // gli sforzi brevi restano visibili anche su un'uscita lunga: almeno minW % della larghezza (0,8%, sul telefono 5 px), disegnati sopra i vicini
  // ogni blocco con un filo del colore della scheda ai lati (due blocchi vicini dello stesso colore restano distinti) e il
  // bordo superiore più scuro (il gradino di un over sull'under si vede netto)
  const box = (x0, w, p, sep) => `<rect x="${x0.toFixed(2)}" y="${y(p)}" width="${w.toFixed(2)}" height="${(h - y(p)).toFixed(1)}" fill="${zoneShade(p)}"${sep ? ' style="stroke:var(--card)" stroke-width="1" vector-effect="non-scaling-stroke"' : ''}/><path d="M${x0.toFixed(2)} ${y(p)}H${(x0 + w).toFixed(2)}" stroke="${zoneDark(p)}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  // Sforzi brevi di fila (uno scatto e subito un tratto diverso, ripetute 30/30): stanno uno accanto all'altro, in ordine,
  // centrati dove sono davvero, mai uno sopra l'altro. La larghezza minima solo agli sforzi (sopra i blocchi intorno): le
  // pause brevi tra uno e l'altro restano larghe quanto sono, così il gruppo non si allarga sopra i blocchi vicini
  // pezzi di ogni blocco tra una pausa e l'altra (in secondi in movimento)
  const pause = []; if (ck) for (let m = 1; m < done; m++) if (ck[m] - ck[m - 1] > 5) pause.push(m);
  const pos = blocks.map(bk => { const a = x, b = x + bk.secs, cut = [a, ...pause.filter(m => m > a && m < b), b];
    const pcs = cut.slice(1).map((e, k) => ({ x0: +X(el(cut[k])), w: +X(elEnd(e)) - +X(el(cut[k])) }));
    const r = { x0: +X(el(a)), w: +X(elEnd(b)) - +X(el(a)), p: bk.from, pcs }; x += bk.secs; return r; });
  // Serie di ripetute (30/15…): ogni ripetuta larga quanto dura davvero, senza larghezza minima né fili ai lati; sopra
  // la serie quante sono e quanto durano di solito («13× 28″/17″»)
  const ser = blkSeries(blk);
  for (const [i, j] of ser) for (let k = i; k < j; k++) pos[k].ser = true;
  const thin = [];
  for (let i = 0; i < pos.length;) {
    if (pos[i].w >= minW || pos[i].ser) { i++; continue; }
    let j = i; while (j < pos.length && pos[j].w < minW && !pos[j].ser) j++;
    // sforzo: sopra i blocchi lunghi intorno al gruppo (una pausa ci torna sotto o vicino)
    const base = Math.max(pos[i - 1]?.p ?? 0, pos[j]?.p ?? 0) + 5;
    const run = pos.slice(i, j).map(r => ({ ...r, dw: r.p > base ? minW : r.w }));
    const a = run[0].x0, b = run[run.length - 1].x0 + run[run.length - 1].w, wc = run.reduce((t, r) => t + r.dw, 0);
    let x1 = wc <= b - a ? a : Math.max(0, Math.min(100 - wc, (a + b) / 2 - wc / 2));
    const k = wc <= b - a ? (b - a) / wc : 1; // c'è posto: si riempie lo spazio vero, in proporzione
    for (const r of run) { const w = r.dw * k; if (w > 0.05) thin.push(box(x1, w, r.p, false)); x1 += w; }
    i = j;
  }
  const rects = pos.map(r => (r.ser ? r.pcs.filter(q => q.w > 0.02).map(q => box(q.x0, q.w, r.p, false)).join('') : r.w < minW ? '' : r.pcs.filter(q => q.w > 0.02).map(q => box(q.x0, q.w, r.p, true)).join(''))).join('');
  const sDur = x => (x < 60 ? `${x}″` : `${Math.floor(x / 60)}′${x % 60 ? `${String(x % 60).padStart(2, '0')}″` : ''}`);
  const medS = v => { const q = [...v].sort((m, n) => m - n); return q[q.length >> 1]; };
  const serLbl = ser.map(([i, j]) => {
    const bs = blk.b.slice(i, j), on = bs.filter((_, k) => k % 2 === 0).map(x => x[0]), off = bs.filter((_, k) => k % 2).map(x => x[0]);
    const a = pos[i].x0, w = pos[j - 1].x0 + pos[j - 1].w - a;
    return `<span class="blk-ser" data-l="0" style="left:${a.toFixed(2)}%;width:${w.toFixed(2)}%"><em>${on.length}× ${sDur(medS(on))}/${sDur(medS(off))}</em></span>`;
  }).join('');
  // la tua potenza: un tratto per ogni pezzo tra una pausa e l'altra (nella pausa niente linea)
  const runs = [[]]; let prevM = null;
  line.forEach((p, k) => { const m = k / Math.max(1, N - 1) * (done - 1);
    if (prevM != null && el(m) - el(prevM) > m - prevM + 5) runs.push([]);
    runs[runs.length - 1].push(`${X(el(m))},${y(p)}`); prevM = m; });
  let ghost = '';
  if (pl) { // contorno a gradini del workout previsto: ogni passo piatto alla sua potenza media (anche intervalli e rampe)
    let t = off; const pp = [`${X(el(t))},${h}`];
    for (const b of pl) { const m = (b.from + b.to) / 2; pp.push(`${X(el(t))},${y(m)}`); t += b.secs; pp.push(`${X(elEnd(t))},${y(m)}`); }
    pp.push(`${X(elEnd(t))},${h}`);
    const d = pp.join(' ');
    ghost = `<g data-l="2"><polyline points="${d}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><polyline points="${d}" fill="none" stroke="#c2185b" stroke-width="1.8" stroke-dasharray="5 3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></g>`;
  }
  const svg = `<svg class="wo-svg ride" data-total="${total}" viewBox="0 0 100 ${h}" preserveAspectRatio="none" aria-hidden="true"><g data-l="0">${rects}</g>${ghost}${thin.length ? `<g data-l="0">${thin.join('')}</g>` : ''}<g data-l="1">${runs.filter(r => r.length > 1).map(r => `<polyline points="${r.join(' ')}" fill="none" stroke="currentColor" stroke-opacity=".8" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`).join('')}</g></svg>`; // gli sforzi brevi e la potenza sopra il tratteggio
  return serLbl ? `<div class="ride-w">${svg}${serLbl}</div>` : svg;
}

// ---------- Vista mensile ----------
const fmtDur = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}'`; };
const clean = n => String(n ?? '').replace(/^(MyWhoosh\s*-\s*)?\d{4}-\d{2}-\d{2}\s*-?\s*/, (m, p) => (p ? 'MyWhoosh · ' : ''));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Numero di settimana ISO (lunedì come primo giorno)
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
// Indicatore di passo: fatto rispetto al previsto fino a oggi (settimana in corso) o all'intera settimana (passate)
function paceBadge(tss, time, pTss, pTime, future) {
  if (future || (!pTss && !pTime)) return '';
  const r = pTss ? tss / pTss : time / pTime;
  const rt = pTime ? time / pTime : null;
  const cls = r >= 0.9 ? 'ok' : r >= 0.7 ? 'warn' : 'low';
  const txt = r >= 1.1 ? 'sopra' : r >= 0.9 ? 'al passo' : r >= 0.7 ? "un po' sotto" : 'sotto';
  return `<em class="pace ${cls}" title="TSS ${Math.round(r * 100)}%${rt != null ? ` · ore ${Math.round(rt * 100)}%` : ''} del previsto finora">${r >= 0.9 ? '▲' : '▼'} ${Math.round(r * 100)}%<small>${txt}</small></em>`;
}
const DOW = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

// Lunedì della settimana che contiene t (a mezzanotte)
export function mondayOf(t) { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return startOfDay(d.getTime()); }
export const addWeeks = (t, n) => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() + 7 * n); return startOfDay(d.getTime()); };
const weekLbl = w => { const a = new Date(w), b = new Date(addWeeks(w, 1) - 864e5);
  return `Settimana ${isoWeek(new Date(a.getTime() + 432e5))} · ${a.getDate()} ${a.toLocaleDateString('it-IT', { month: 'short' })} – ${b.getDate()} ${b.toLocaleDateString('it-IT', { month: 'short' })}`; };

// weeks = { from, to } (lunedì): vista a settimane per il telefono, al posto del mese intero
export function renderCalendar(el, { month, acts, events, reverse = false, weeks = null }) {
  const first = weeks ? new Date(weeks.from) : new Date(month.getFullYear(), month.getMonth(), 1);
  const start = weeks ? weeks.from : startOfDay(first.getTime() - ((first.getDay() + 6) % 7) * 864e5); // lunedì
  const last = weeks ? new Date(addWeeks(weeks.to, 1) - 864e5) : new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const today = startOfDay(Date.now());
  const byDay = (list, d) => list.filter(x => startOfDay(x.date) === d);
  const dayOf = t => { const d = new Date(t); d.setHours(12); return d; };

  // Telefono: in alto la freccia per caricare una settimana in più, nel verso scelto in Impostazioni
  // (dal più recente: in alto si aggiunge la settimana dopo; dal più vecchio: quella prima). In fondo l'altra direzione.
  const nextW = weeks && addWeeks(weeks.to, 1), prevW = weeks && addWeeks(weeks.from, -1);
  const arrow = (dir, w, up) => `<button class="cal-more" data-calw="${dir}">${up ? '▲' : '▼'} ${weekLbl(w)}</button>`;
  const topBtn = weeks ? (reverse ? arrow('next', nextW, true) : arrow('prev', prevW, true)) : '';
  // dal più recente: in fondo nessun pulsante, la settimana precedente si carica da sola arrivando in fondo
  const botBtn = weeks ? (reverse ? `<div class="cal-auto" data-calauto="prev">${weekLbl(prevW)}…</div>` : arrow('next', nextW, false)) : '';
  let html = weeks
    ? `<div class="cal-head cal-head-w"><b>${weeks.from === weeks.to ? 'Questa settimana' : `${Math.round((weeks.to - weeks.from) / 6048e5) + 1} settimane`}</b>
      ${weeks.from !== mondayOf(Date.now()) || weeks.to !== mondayOf(Date.now()) ? '<button data-cal="0">Oggi</button>' : ''}</div>${topBtn}
      <div class="cal-grid${reverse ? ' rev' : ''}"><div class="cal-dow">${DOW.map(d => `<span>${d}</span>`).join('')}<span>Settimana</span></div>`
    : `<div class="cal-head"><button data-cal="-1" aria-label="Mese precedente">‹</button>
    <b>${first.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</b>
    <button data-cal="1" aria-label="Mese successivo">›</button>
    <button data-cal="0">Oggi</button></div>
    <div class="cal-grid${reverse ? ' rev' : ''}"><div class="cal-dow">${DOW.map(d => `<span>${d}</span>`).join('')}<span>Settimana</span></div>`;

  const head = html, weeksHtml = [];
  for (let w = start; w <= last.getTime(); w = startOfDay(dayOf(w).getTime() + 7 * 864e5)) { // passo da mezzogiorno: giusto anche col cambio dell'ora legale
    html = '';
    let wTss = 0, wTime = 0, pTss = 0, pTime = 0, pTssNow = 0, pTimeNow = 0; // *Now = previsto fino a oggi
    const wEnd = new Date(dayOf(w).getTime() + 6 * 864e5);
    const wk = isoWeek(dayOf(w));
    html += `<div class="cal-week"><div class="cal-wlabel">Settimana ${wk}
      <span>${dayOf(w).getDate()} ${dayOf(w).toLocaleDateString('it-IT', { month: 'short' })} – ${wEnd.getDate()} ${wEnd.toLocaleDateString('it-IT', { month: 'short' })}</span></div>`;
    for (let i = 0; i < 7; i++) {
      const d = startOfDay(dayOf(w).getTime() + i * 864e5); // dayOf parte già da mezzogiorno: giusto anche col cambio dell'ora legale
      const date = new Date(d);
      const out = !weeks && date.getMonth() !== month.getMonth();
      const dayActs = byDay(acts, d);
      const dayEvs = byDay(events, d);
      dayActs.forEach(a => { wTss += a.tss || 0; wTime += a.movingTime || 0; });
      html += `<div class="cal-day${out ? ' out' : ''}${d === today ? ' today' : ''}${d < today ? ' past' : ''}">
        <div class="cal-date"><span class="cal-dname">${DOW[i]}</span> ${date.getDate()}</div>`;
      // allenamento fatto: l'uscita registrata dello stesso giorno (in ordine di orario, una per allenamento, come nel dettaglio)
      // abbinamento per tipo: il corpo libero previsto con la palestra fatta (es. «Allenamento del core» da Salute), il resto con le uscite in bici
      const isStr = e => /WeightTraining/i.test(e.type || '') || !!timerSteps(e.description);
      const rides = dayActs.filter(a => !a.sport).sort((x, y) => x.date - y.date), wos = dayEvs.filter(e => e.category === 'WORKOUT');
      const gyms = dayActs.filter(a => a.sport === 'gym').sort((x, y) => x.date - y.date), wosS = wos.filter(isStr), wosR = wos.filter(e => !isStr(e));
      const doneOf = e => (isStr(e) ? gyms[wosS.indexOf(e)] : rides[wosR.indexOf(e)]) || null;
      for (const e of dayEvs) {
        const isRace = /RACE/.test(e.category || '');
        if (e.category === 'WORKOUT' || isRace) {
          const blocks = workoutBlocks(e);
          const secs = e.duration || blocksDuration(blocks);
          pTss += e.load || 0; pTime += secs || 0;
          if (d <= today) { pTssNow += e.load || 0; pTimeNow += secs || 0; }
          const done = e.category === 'WORKOUT' ? doneOf(e) : null, gymDone = done?.sport === 'gym';
          html += `<div class="cal-ev ${isRace ? 'race' : 'plan'}${done ? ' done' : ''}" data-ev="${esc(e.id)}"${done && !gymDone ? ` data-act="${esc(done.id)}"` : ''}${done ? ' title="Fatto"' : ''}>
            ${gymDone ? `<div class="cal-band cal-band-g" data-gym="${esc(done.id)}" data-gs="gym" role="button" title="Apri l'attività fatta">✓ ${fmtDur(done.movingTime)}${done.tss ? ` · ${Math.round(done.tss)} TSS` : ''} · ${esc(clean(done.name))} ›</div>`
              : done ? `<div class="cal-band">✓ ${fmtDur(done.movingTime)}${done.tss ? ` · ${Math.round(done.tss)} TSS` : ''}</div>` : ''}<div class="cal-ev-t">${isRace ? `${ico('bandiera')} ` : ''}${esc(clean(e.name))}</div>
            ${blocks.length ? workoutSvg(blocks) : done?.blk?.b ? workoutSvg(blkBlocks(done.blk)) : ''}
            <div class="cal-ev-s">${secs ? fmtDur(secs) : ''}${e.load ? ` · ${e.load} TSS` : ''}</div></div>`; // previsto; il fatto è nella fascia verde in alto
        } else if (e.category === 'NOTE') {
          html += `<div class="cal-ev note" data-ev="${esc(e.id)}">${ico('nota')} ${esc(clean(e.name))}</div>`;
        }
      }
      const paired = new Set(wos.map(e => doneOf(e)?.id).filter(Boolean)); // già mostrate sull'allenamento
      for (const a of dayActs) {
        if (paired.has(a.id)) continue;
        if (a.sport) { // palestra, corsa, camminata: solo riepilogo
          html += `<div class="cal-act other" data-gym="${esc(a.id)}" data-gs="${a.sport}"><div class="cal-ev-t">${{ gym: ico('manubrio'), run: ico('corsa'), walk: ico('camminata'), other: ico('battito') }[a.sport] || '✓'} ${esc(clean(a.name))}</div>
            <div class="cal-ev-s">${fmtDur(a.movingTime)}${a.distance >= 500 ? ` · ${(a.distance / 1000).toFixed(1)} km` : ''}${a.tss ? ` · ${Math.round(a.tss)} TSS` : ''}</div></div>`;
          continue;
        }
        html += `<div class="cal-act" data-open="${esc(a.id)}">
          <div class="cal-band">✓ ${fmtDur(a.movingTime)} · ${(a.distance / 1000).toFixed(0)} km${a.tss ? ` · ${a.tss} TSS` : ''}</div>
          <div class="cal-ev-t">${esc(clean(a.name))}</div>${a.blk?.b ? workoutSvg(blkBlocks(a.blk)) : ''}</div>`;
      }
      html += '</div>';
    }
    html += `<div class="cal-sum">
      <div><span>Fatto</span><b>${Math.round(wTss)} TSS</b><span>${fmtDur(wTime)}</span>${paceBadge(wTss, wTime, pTssNow, pTimeNow, w > today)}</div>
      ${pTss || pTime ? `<div class="pl"><span>Previsto</span><b>${Math.round(pTss)} TSS</b><span>${fmtDur(pTime)}</span></div>` : ''}
    </div></div>`;
    weeksHtml.push(html);
  }
  // Le settimane restano sempre in ordine cronologico: con "dal più recente" le capovolge il CSS
  // solo nella vista verticale (telefono); la griglia larga resta dal giorno 1 in alto.
  html = head + weeksHtml.join('') + '</div>' + botBtn + '<div id="calDetail"></div>';
  el.innerHTML = html;
}

// Passi in elenco compatto (al posto del testo di intervals; le righe di testo libero restano come nota) e integrazione
// per l'allenamento previsto (intensità dal TSS pianificato: IF = √(TSS / ore / 100)). Su schermo largo affiancati.
export function detailCols(e, athlete = {}) {
  const blocks = workoutBlocks(e), secs = e.duration || blocksDuration(blocks);
  const IF = e.load && secs ? Math.sqrt(e.load / (secs / 3600) / 100) : null;
  const fuel = /WORKOUT|RACE/.test(e.category || '') && secs
    ? fuelPlan({ secs, ifactor: IF, weight: athlete.weight, kj: athlete.ftp && IF ? athlete.ftp * IF * secs / 1000 : null, date: e.date }) : null;
  return `<div class="cd-cols"><div class="cd-steps">${stepsBlock(e, athlete.ftp)}</div>
    ${fuel ? `<details class="fuel-box" open><summary>${ico('borraccia')} Integrazione consigliata</summary>${fuelHtml(fuel, { planned: true })}</details>` : ''}</div>`;
}
export function renderEventDetail(el, e, athlete = {}, { onDelete = null, actions = null } = {}) {
  const blocks = workoutBlocks(e);
  el.innerHTML = `<div class="card cal-detail">
    <h2>${new Date(e.date).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    <div class="cd-top"><div class="name">${esc(clean(e.name))}</div><span class="cd-act"></span></div>
    ${blocks.length ? workoutSvg(blocks, 60).replace('wo-svg', 'wo-svg big') : ''}
    <div class="hint cd-sum">${e.duration || blocks.length ? fmtDur(e.duration || blocksDuration(blocks)) : ''}${e.load ? ` · ${e.load} TSS previsti` : ''}</div>
    ${detailCols(e, athlete)}
    ${onDelete ? `<button class="cal-del" data-delev>${ico('cestino')} Elimina dal calendario</button>` : ''}
  </div>`;
  if (actions) el.querySelector('.cd-act').append(actions); // es. ⬇ FIT accanto al nome
  linkSteps(el);
  const del = el.querySelector('[data-delev]');
  if (del) del.onclick = async () => { del.disabled = true; if (!(await onDelete(e))) del.disabled = false; };
  // come «scrollIntoView» ma tenendo conto di intestazione e barra in basso (e senza spostare la parte visibile su iPhone)
  requestAnimationFrame(() => { const r = el.getBoundingClientRect(), top = (document.querySelector('header')?.getBoundingClientRect().bottom || 0) + 8,
    bot = innerHeight - ((document.querySelector('.tab-bar')?.offsetHeight || 0) + 24);
    const d = r.bottom > bot ? Math.min(r.bottom - bot, r.top - top) : r.top < top ? r.top - top : 0;
    if (Math.abs(d) > 2) window.scrollBy({ top: d, behavior: 'smooth' }); });
}
