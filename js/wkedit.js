// Modifica di un workout già in calendario: scelte "Riduci" / "Aumenta" ricavate dai passi del workout stesso
// e modifica libera del testo nel formato di intervals.icu. Qui solo la logica sul testo (nessuna chiamata di rete).
import { parseDescription } from './calendar.js';
import { normalizedPower } from './metrics.js';

const DUR = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/;
const PCT = /(ramp\s+)?(\d+(?:[.,]\d+)?)(?:-(\d+(?:[.,]\d+)?))?%/i;
const num = v => +String(v).replace(',', '.');
const durSecs = t => { const m = String(t).match(DUR); return m && m[0] ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
export const durTxt = s => {
  s = Math.max(5, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return `${h ? h + 'h' : ''}${m ? m + 'm' : ''}${x ? x + 's' : ''}` || '0m';
};
const pctTxt = v => String(Math.round(v * 10) / 10);
const WORK = 76; // da Z3 in su è "lavoro"; sotto è fondo o recupero

// Righe del testo: testo libero, intestazione di ripetute ("2x"), passo ("- 20m 79-85% 90rpm")
export function parse(text) {
  const lines = String(text || '').split('\n').map(raw => {
    const t = raw.trim();
    if (!t) return { type: 'blank', raw };
    const rep = t.match(/^(.*?)(\d+)\s*x\s*$/i);
    if (rep && !t.startsWith('-')) return { type: 'rep', raw, head: rep[1], n: +rep[2] };
    if (!t.startsWith('-')) return { type: 'text', raw };
    let body = t.slice(1).trim(), inl = null;
    const im = body.match(/^(\d+)x\s+(.*)$/i);
    if (im) { inl = +im[1]; body = im[2]; }
    const dm = body.match(/^(\S+)\s+(.*)$/), secs = dm ? durSecs(dm[1]) : 0, pm = dm && dm[2].match(PCT);
    if (!secs || !pm) return { type: 'text', raw };
    const from = num(pm[2]), to = num(pm[3] || pm[2]);
    return { type: 'step', raw, inl, secs, from, to, ramp: !!pm[1], range: pm[3] != null,
      before: dm[2].slice(0, pm.index), after: dm[2].slice(pm.index + pm[0].length) };
  });
  // a quale gruppo di ripetute appartiene ogni passo (fino alla riga vuota)
  let g = null;
  lines.forEach((l, i) => { if (l.type === 'rep') g = i; else if (l.type === 'blank') g = null; else if (l.type === 'step') l.group = g; });
  return lines;
}
export function stringify(lines) {
  return lines.map(l => {
    if (l.type === 'rep') return `${l.head}${l.n}x`;
    if (l.type !== 'step') return l.raw;
    const p = l.range || l.from !== l.to ? `${pctTxt(l.from)}-${pctTxt(l.to)}%` : `${pctTxt(l.from)}%`;
    return `- ${l.inl ? l.inl + 'x ' : ''}${durTxt(l.secs)} ${l.before}${l.ramp ? 'ramp ' : ''}${p}${l.after}`;
  }).join('\n');
}
const avgP = l => (l.from + l.to) / 2;
const isWork = l => l.type === 'step' && avgP(l) >= WORK && !l.ramp;
const isEndur = l => l.type === 'step' && !l.ramp && avgP(l) >= 56 && avgP(l) < WORK;
const clone = lines => lines.map(l => ({ ...l }));
const roundDur = s => s >= 300 ? Math.round(s / 60) * 60 : s >= 60 ? Math.round(s / 30) * 30 : Math.max(10, Math.round(s / 5) * 5);

// IF dai blocchi come la potenza normalizzata di intervals: secondo per secondo (rampe comprese), media mobile
// di 30″, media alla quarta potenza. Così uno sprint di 10–12″ pesa come nella realtà, non come se fosse sostenuto
export function blocksIF(B) {
  const p = [];
  for (const b of B || []) {
    const n = Math.max(1, Math.round(b.secs));
    for (let i = 0; i < n; i++) p.push((b.from + (b.to - b.from) * (n > 1 ? i / (n - 1) : 0)) / 100);
  }
  if (!p.length) return 0;
  if (p.length < 30) return p.reduce((a, x) => a + x, 0) / p.length;
  return normalizedPower(p);
}
// Durata e TSS stimati dai blocchi
export function stats(text) {
  const b = parseDescription(text || '');
  const T = b.reduce((s, x) => s + x.secs, 0);
  if (!T) return { secs: 0, tss: 0, blocks: b };
  const IF = blocksIF(b);
  return { secs: T, tss: Math.round(T / 3600 * IF * IF * 100), IF, blocks: b };
}

// Scelte per "less" (troppo) o "more" (poco). maxTss: oltre, la scelta in più non compare (limite di sicurezza)
export function workoutOptions(text, dir, { maxTss = Infinity } = {}) {
  const base = parse(text), cur = stats(text);
  if (!cur.secs) return { list: [], blocked: [] };
  const out = [], blocked = [], seen = new Set([text.trim()]);
  const add = (label, lines) => {
    if (!lines) return;
    const desc = stringify(lines), st = stats(desc);
    if (!st.secs || seen.has(desc.trim())) return;
    if (dir === 'more' && st.tss > cur.tss && st.tss > maxTss) { blocked.push(label); return; }
    seen.add(desc.trim());
    out.push({ label, desc, ...st });
  };
  const sign = dir === 'less' ? -1 : 1;
  // pezzi di lavoro: gruppi di ripetute, passi "Nx" e passi singoli, con il loro tempo totale di lavoro.
  // Quelli prima della serie principale (es. gli allunghi del riscaldamento) restano come sono
  const units = [];
  base.forEach((l, i) => {
    if (l.type === 'rep') { const w = base.filter(s => s.group === i && isWork(s)).reduce((a, s) => a + s.secs * (s.inl || 1), 0); if (w) units.push({ i, w: w * l.n }); }
    else if (isWork(l) && l.group == null) units.push({ i, w: l.secs * (l.inl || 1) });
  });
  const big = Math.max(0, ...units.map(u => u.w)), first = units.find(u => u.w >= big / 2);
  const skip = new Set(units.filter(u => first && u.i < first.i).flatMap(u => [u.i, ...base.map((s, j) => (s.group === u.i ? j : -1)).filter(j => j >= 0)]));
  const isMain = l => isWork(l) && !skip.has(base.indexOf(l));
  const workReps = base.filter((l, i) => l.type === 'rep' && !skip.has(i) && base.some(s => s.group === i && isWork(s)));
  const inlWork = base.filter(l => isMain(l) && l.inl);
  // 1) una ripetuta in meno / in più
  if (workReps.length || inlWork.length) {
    const L = clone(base);
    let ok = false;
    L.forEach((l, i) => {
      if (l.type === 'rep' && workReps.includes(base[i])) { const n = l.n + sign; if (n >= 1) { l.n = n; ok = true; } }
      if (isMain(base[i]) && l.inl) { const n = l.inl + sign; if (n >= 1) { l.inl = n; ok = true; } }
    });
    if (ok) add(dir === 'less' ? 'Una ripetuta in meno' : 'Una ripetuta in più', L);
  }
  // 2) blocchi di lavoro più corti / più lunghi
  if (base.some(isMain)) {
    const L = clone(base);
    L.forEach((l, i) => { if (isMain(base[i])) l.secs = roundDur(l.secs * (dir === 'less' ? 0.75 : 1.25)); });
    add(dir === 'less' ? 'Blocchi di lavoro più corti' : 'Blocchi di lavoro più lunghi', L);
    // 3) intensità un po' più bassa / più alta
    const L2 = clone(base);
    L2.forEach((l, i) => { if (isMain(base[i])) { l.from = Math.max(WORK, l.from + 3 * sign); l.to = Math.max(WORK, l.to + 3 * sign); } });
    add(dir === 'less' ? 'Intensità un po’ più bassa (−3%)' : 'Intensità un po’ più alta (+3%)', L2);
  }
  // 4) troppo: tutto in fondo Z2, stessa durata (restano le note in cima)
  if (dir === 'less' && base.some(isWork)) {
    const notes = [];
    for (const l of base) { if (l.type === 'text') { if (!/^\s*(warm ?up|riscaldamento)\s*$/i.test(l.raw)) notes.push(l.raw); } else if (l.type !== 'blank') break; } // il titolo del riscaldamento non si ripete
    const mid = Math.max(600, cur.secs - 900);
    add('Tutto in fondo Z2, stessa durata', parse(`${notes.length ? notes.join('\n') + '\n\n' : ''}Riscaldamento\n- 10m ramp 50-65% 85-95rpm\n\n- ${durTxt(mid)} 65-72% 85-95rpm\n\nDefaticamento\n- 5m ramp 60-45% 85-95rpm`));
  }
  // 5) 15′ di fondo in meno / in più: solo un tratto di fondo vero, non il recupero dentro le ripetute
  // né il riscaldamento o il defaticamento (i passi sotto quei titoli, fino alla riga vuota)
  let sec = false;
  const wu = new Set(base.filter(l => { if (l.type === 'text') sec = /warm ?up|riscald|cool\s*down|defatic/i.test(l.raw); else if (l.type === 'blank') sec = false; return sec && l.type === 'step'; }));
  const en = base.filter(l => isEndur(l) && l.group == null && !l.inl && !wu.has(l)).sort((a, b) => b.secs - a.secs)[0];
  if (en && (dir === 'more' || en.secs >= 1500)) {
    const L = clone(base), t = L[base.indexOf(en)];
    t.secs += 900 * sign;
    add(dir === 'less' ? '15′ di fondo in meno' : '15′ di fondo in più', L);
  } else if (dir === 'more') {
    // nessun tratto di fondo: si aggiunge prima del defaticamento
    const L = clone(base), cd = L.findIndex(l => l.type === 'text' && /cool\s*down|defatic/i.test(l.raw));
    const step = parse('- 15m 65-72% 85-95rpm')[0];
    if (cd > 0) L.splice(cd, 0, step, { type: 'blank', raw: '' }); else L.push({ type: 'blank', raw: '' }, step);
    add('15′ di fondo in più', L);
  }
  return { list: out, blocked };
}

// Nome dopo una modifica (Riduci / Aumenta / Modifica): resta il tipo (il nome fino a « · »), il resto si riscrive dai
// passi nuovi: i pezzi di lavoro principali (almeno un quarto del lavoro del pezzo più grande) e gli sforzi da Z6 in su
// (es. le spinte massimali), con durata, watt e la cadenza se non è quella normale (85–100 rpm). Es. «Sweet spot ·
// 8×10″ a 390 W a 45 rpm + 3×9′ a 220 W»; senza lavoro il tratto più lungo. Un nome senza « · » (non di KAIROS) resta com'è.
const dShort = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : m ? `${m}′${x ? `${String(x).padStart(2, '0')}″` : ''}` : `${x}″`; };
export function wkName(name, text, ftp) {
  const nm = String(name || ''), cut = nm.indexOf(' · ');
  if (cut < 0 || !ftp) return nm;
  const L = parse(text), units = [];
  const cad = l => { const m = l.after.match(/(\d+)(?:-(\d+))?\s*rpm/i); if (!m) return ''; const a = +m[1], b = +(m[2] || m[1]); return a >= 85 && b <= 100 ? '' : ` a ${a}${m[2] ? `–${b}` : ''} rpm`; };
  const one = l => `${dShort(l.secs)} a ${Math.round(avgP(l) * ftp / 100 / 5) * 5} W${cad(l)}`;
  L.forEach((l, i) => {
    if (l.type === 'rep') { const ws = L.filter(s => s.group === i && isWork(s)); if (ws.length) units.push({ w: l.n * ws.reduce((a, s) => a + s.secs * (s.inl || 1), 0), p: Math.max(...ws.map(avgP)), txt: `${l.n}×${ws.length > 1 ? `(${ws.map(one).join(' + ')})` : one(ws[0])}` }); }
    else if (isWork(l) && l.group == null) units.push({ w: l.secs * (l.inl || 1), p: avgP(l), txt: `${l.inl ? `${l.inl}×` : ''}${one(l)}` });
  });
  const big = Math.max(0, ...units.map(u => u.w)), keep = units.filter(u => u.w >= big / 4 || u.p >= 121);
  if (!keep.length) { // senza lavoro (fondo, recupero): la durata totale, come le proposte del Piano (con riscaldamento e
    // defaticamento), e i watt del tratto più lungo, es. «2h05 Z2 a 160 W», «45′ Z1 sotto 135 W»
    const l = L.filter(x => x.type === 'step' && !x.ramp).sort((x, y) => y.secs * (y.inl || 1) - x.secs * (x.inl || 1))[0];
    if (!l) return nm;
    const W = Math.round(avgP(l) * ftp / 100 / 5) * 5;
    const tot = L.reduce((a, x) => a + (x.type === 'step' ? x.secs * (x.inl || 1) * (x.group != null ? L[x.group].n || 1 : 1) : 0), 0);
    return `${nm.slice(0, cut)} · ${dShort(tot)} ${avgP(l) < 56 ? `Z1 sotto ${Math.round(0.55 * ftp / 5) * 5} W` : `Z2 a ${W} W`}${cad(l)}`;
  }
  return `${nm.slice(0, cut)} · ${keep.map(u => u.txt).join(' + ')}`;
}
