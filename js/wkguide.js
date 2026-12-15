// Editor guidato di un workout: blocchi con [− durata +] e [− % +], ripetizioni, aggiungi blocco
// scegliendo la zona, togli blocco. Lavora sul testo nel formato di intervals.icu (lo stesso di ✎ Scrivi).
import { parse, stringify, stats } from './wkedit.js';
import { workoutSvg } from './calendar.js';

const ZONES = [ // limite superiore in % FTP, nome corto, % proposta per un blocco nuovo
  { max: 56, z: 'Z1', name: 'Recupero', add: 50 }, { max: 76, z: 'Z2', name: 'Fondo', add: 68 },
  { max: 91, z: 'Z3', name: 'Tempo', add: 83 }, { max: 106, z: 'Z4', name: 'Soglia', add: 98 },
  { max: 121, z: 'Z5', name: 'Fuori soglia', add: 113 }, { max: 151, z: 'Z6', name: 'Anaerobico', add: 130 },
  { max: 1e9, z: 'Z7', name: 'Sprint', add: 160 },
];
const zoneOf = p => ZONES.find(z => p < z.max);
const COLORS = ['#8891a0', '#2f6fde', '#1f9d55', '#d98a00', '#e0662b', '#d64545', '#7b3fbf'];
// sweet spot (88–94% FTP, tra Z3 e Z4): colore e nome suoi
const isSS = p => p >= 88 && p < 95;
// cadenza del passo ("85-95rpm" dopo la %): scritta accanto ai watt, scelte rapide sul blocco selezionato
const CAD_RE = /\s*\b(\d{2,3}(?:-\d{2,3})?)\s*rpm\b/i;
const cadOf = l => (String(l.after || '').match(CAD_RE) || [])[1] || null;
const setCad = (l, v) => { l.after = String(l.after || '').replace(CAD_RE, '') + (v ? ` ${v}rpm` : ''); };
const cadTxt = v => `${v.replace('-', '–')} rpm`;
const CADS = ['50-60', '85-95', '95-105', '105-110'];
const cadDef = p => (p >= 106 ? '95-105' : '85-95'); // blocchi nuovi
const colorOf = p => (isSS(p) ? '#e3b505' : COLORS[ZONES.indexOf(zoneOf(p))]);
const fmtDur = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}′`; };
const durLbl = s => (s >= 3600 ? fmtDur(s) : s >= 60 ? `${Math.floor(s / 60)}′${s % 60 ? String(s % 60).padStart(2, '0') + '″' : ''}` : `${s}″`);
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// passi sensati: 5′ sopra i 10′, 1′ sopra i 2′, 15″ sopra i 30″, 5″ sotto (sprint e partenze da fermo)
const PMIN = 30, PMAX = 400; // % FTP: fino al 400% per sprint e partenze da fermo
function stepDur(s, dir) {
  const st = s > 600 || (s === 600 && dir > 0) ? 300 : s > 120 || (s === 120 && dir > 0) ? 60 : s > 30 || (s === 30 && dir > 0) ? 15 : 5;
  // un valore fuori passo (es. 12″ scritto a mano) va al passo vicino: 12″ → 10″ con −, 15″ con +
  const n = dir > 0 ? Math.floor(s / st) * st + st : Math.ceil(s / st) * st - st;
  return Math.max(5, n);
}

// Dal testo a una lista di elementi: passo, gruppo di ripetute (con i suoi passi) o riga di testo
function toItems(text) {
  const lines = parse(text), items = [];
  let grp = null;
  lines.forEach((l, i) => {
    if (l.type === 'rep') { grp = { kind: 'group', head: l.head, n: l.n, list: [] }; items.push(grp); return; }
    if (l.type === 'blank') { grp = null; return; }
    if (grp && l.group != null) { grp.list.push(l); return; }
    grp = null;
    items.push(l.type === 'step' ? l : { ...l, type: 'text' });
  });
  return items;
}
function toText(items) {
  const out = [];
  const blank = () => { if (out.length && out[out.length - 1].type !== 'blank') out.push({ type: 'blank', raw: '' }); };
  for (const it of items) {
    if (it.kind === 'group') {
      if (!it.list.some(l => l.type === 'step')) continue;
      blank(); out.push({ type: 'rep', head: it.head, n: it.n }, ...it.list); out.push({ type: 'blank', raw: '' });
    } else out.push(it);
  }
  while (out.length && out[out.length - 1].type === 'blank') out.pop();
  return stringify(out);
}
// Blocchi espansi per il profilo, con il riferimento al passo (per toccare il grafico)
function expand(items) {
  const b = [];
  items.forEach((it, i) => {
    if (it.kind === 'group') { for (let r = 0; r < it.n; r++) it.list.forEach((l, j) => { if (l.type === 'step') for (let k = 0; k < (l.inl || 1); k++) b.push({ secs: l.secs, from: l.from, to: l.to, ref: `${i}.${j}` }); }); }
    else if (it.type === 'step') for (let k = 0; k < (it.inl || 1); k++) b.push({ secs: it.secs, from: it.from, to: it.to, ref: `${i}` });
  });
  return b;
}
// Nome del blocco: riscaldamento e defaticamento dalla posizione, recupero tra le ripetute, altrimenti la zona
function nameOf(l, { first, last, inGroup, prevWork }) {
  const p = (l.from + l.to) / 2;
  if (first && (l.ramp || p < 76)) return 'Riscaldamento';
  if (last && p < 60) return 'Defaticamento';
  if (inGroup && prevWork && p < 66) return 'Recupero';
  return isSS(p) ? 'Sweet spot' : zoneOf(p).name;
}

// Modifica in corso, salvata a ogni tocco: tornando sull'app (o se iOS l'ha chiusa) l'editor si riapre com'era.
// Non si sincronizza tra i dispositivi; vale 12 ore.
const DKEY = 'wkDraft';
export function draftGet() { try { const d = JSON.parse(localStorage.getItem(DKEY)); return d && Date.now() - d.t < 12 * 3600e3 ? d : null; } catch { return null; } }
export function draftSet(d) { try { localStorage.setItem(DKEY, JSON.stringify({ ...d, t: Date.now() })); } catch { /* ok */ } }
export function draftDrop() { try { localStorage.removeItem(DKEY); } catch { /* ok */ } }

// limits: { tss, secs, maxTss, maxSecs, ctl } dai dati dell'atleta (seduta più pesante e uscita più lunga delle
// ultime 8 settimane): oltre, un avviso sotto i totali e la conferma al salvataggio
const MAX_REP = 20;
export function guidedEditor(box, { text, ftp, title = '', saveLabel = 'Salva', origText = null, onSave, onText, onUndo, onClose, onChange, limits = null }) {
  let items = toItems(text), sel = null, adding = false, where = 'after'; // where: blocco nuovo dopo la serie o dentro
  const base = stats(text);
  const get = ref => { const [i, j] = String(ref).split('.').map(Number); return j == null ? items[i] : items[i].list[j]; };
  const watts = p => (ftp ? ` · ${Math.round(ftp * p / 100)} W` : '');
  function row(l, ref, ctx) {
    const p = (l.from + l.to) / 2, zn = zoneOf(p), pct = l.from !== l.to ? `${Math.round(l.from)}→${Math.round(l.to)}` : `${Math.round(l.from)}%`;
    const cad = cadOf(l), extra = String(l.after || '').replace(CAD_RE, '').trim();
    const cads = sel === ref ? ['', ...CADS, ...(cad && !CADS.includes(cad) ? [cad] : [])] : null;
    return `<div class="wg-row${sel === ref ? ' sel' : ''}" data-ref="${ref}"><span class="wg-z" style="background:${colorOf(p)}"></span>
      <div class="wg-nm"><b>${esc(nameOf(l, ctx))}${l.inl ? ` <em>${l.inl}×</em>` : ''}</b><small>${zoneOf(Math.min(l.from, l.to)) !== zoneOf(Math.max(l.from, l.to)) ? `${zoneOf(l.from).z}→${zoneOf(l.to).z}` : isSS(p) ? 'Z3–Z4' : zn.z}${l.from === l.to ? watts(p) : ''}${cad ? ' · ' + cadTxt(cad) : ''}${extra ? ' · ' + esc(extra) : ''}</small></div>
      <div class="wg-ctl wg-d"><button data-a="dur" data-d="-1" aria-label="Più corto">−</button><span class="wg-pin" data-a="durin" role="button" tabindex="0" title="Tocca per scrivere la durata">${durLbl(l.secs)}</span><button data-a="dur" data-d="1" aria-label="Più lungo">+</button></div>
      <div class="wg-ctl wg-p"><button data-a="pct" data-d="-1" aria-label="Meno intenso">−</button><span class="wg-pin" data-a="pctin" role="button" tabindex="0" title="Tocca per scrivere la %">${pct}</span><button data-a="pct" data-d="1" aria-label="Più intenso">+</button></div>${cads ? `
      <div class="wg-cad" role="group" aria-label="Cadenza">${cads.map(v => `<button data-a="cad" data-v="${v}" class="${(cad || '') === v ? 'on' : ''}">${v ? cadTxt(v) : 'libera'}</button>`).join('')}</div>` : ''}</div>`;
  }
  function warnings(st) {
    const w = [];
    if (limits?.tss && st.tss > limits.tss) w.push(`circa ${st.tss} TSS: oltre il carico che reggi ora (seduta più pesante delle ultime 8 settimane: ${limits.maxTss} TSS${limits.ctl && 3 * limits.ctl > limits.maxTss ? `; con la forma attuale circa ${Math.round(3 * limits.ctl)}` : ''})`);
    if (limits?.secs && st.secs > limits.secs) w.push(`${fmtDur(st.secs)}: molto più della tua uscita più lunga delle ultime 8 settimane (${fmtDur(limits.maxSecs)})`);
    return w;
  }
  function draw() {
    const txt = toText(items), st = stats(txt), blocks = expand(items), warn = warnings(st);
    const steps = []; items.forEach((it, i) => { if (it.kind === 'group') it.list.forEach((l, j) => l.type === 'step' && steps.push(`${i}.${j}`)); else if (it.type === 'step') steps.push(`${i}`); });
    const firstRef = steps[0], lastRef = steps[steps.length - 1];
    const dd = st.secs - base.secs, dt = st.tss - base.tss;
    const sgn = (v, f) => (v ? `<span class="${v > 0 ? 'up' : 'dn'}">${v > 0 ? '+' : '−'}${f(Math.abs(v))}</span>` : '');
    let body = '';
    items.forEach((it, i) => {
      if (it.kind === 'group') {
        let prevWork = false;
        body += `<div class="wg-grp"><div class="wg-gh"><span>Ripeti</span><div class="wg-ctl"><button data-a="rep" data-g="${i}" data-d="-1" aria-label="Una ripetizione in meno">−</button><span>${it.n}×</span><button data-a="rep" data-g="${i}" data-d="1" aria-label="Una ripetizione in più"${it.n >= MAX_REP ? ' disabled' : ''}>+</button></div></div>`;
        it.list.forEach((l, j) => {
          if (l.type !== 'step') return;
          const ref = `${i}.${j}`;
          body += row(l, ref, { first: ref === firstRef, last: ref === lastRef, inGroup: true, prevWork });
          prevWork = (l.from + l.to) / 2 >= 76;
        });
        body += '</div>';
      } else if (it.type === 'step') body += row(it, `${i}`, { first: `${i}` === firstRef, last: `${i}` === lastRef });
      else if (it.raw.trim() && !/^(riscaldamento|defaticamento)$/i.test(it.raw.trim())) body += `<div class="wg-txt">${esc(it.raw.trim())}</div>`; // i titoli restano nel testo, i blocchi hanno già il nome
    });
    box.innerHTML = `<div class="wk-ed wg">
      <div class="wk-h">✎ Modifica il workout${title ? ` <small>${esc(title)}</small>` : ''}</div>
      <div class="wg-svg">${workoutSvg(blocks.map(({ secs, from, to }) => ({ secs, from, to })), 46)}</div>
      <div class="wg-tot"><span>Durata <b>${fmtDur(st.secs)}</b> ${sgn(dd, fmtDur)}</span><span>circa <b>${st.tss} TSS</b> ${sgn(dt, v => v)}</span></div>
      ${warn.map(w => `<div class="wg-warn">⚠ ${esc(w)}</div>`).join('')}
      <div class="wg-hd"><span>Blocco</span><span>Durata</span><span>% FTP</span></div>
      ${body || '<small class="wk-warn">Nessun blocco con durata e % FTP: usa ✎ Scrivi a mano.</small>'}
      ${adding ? `<div class="wg-zones">${String(sel).includes('.') ? `<div class="wg-where" role="group" aria-label="Dove aggiungere"><button data-a="where" data-w="after" class="${where === 'after' ? 'on' : ''}">⤵ Dopo la serie</button><button data-a="where" data-w="in" class="${where === 'in' ? 'on' : ''}">↳ Dentro la serie</button></div>` : ''}<small>Aggiungi ${!sel ? 'prima del defaticamento' : String(sel).includes('.') ? (where === 'in' ? 'dentro la serie, dopo il blocco selezionato' : 'dopo la serie') : 'dopo il blocco selezionato'}: scegli la zona</small><div>${ZONES.slice(0, 6).map((z, k) => `<button data-a="addz" data-k="${k}" style="--zc:${COLORS[k]}"><b>${z.z}</b>${z.name}</button>`).join('')}<button data-a="addg" class="wg-ser"><b>⟳</b>Serie di ripetute</button></div></div>` : ''}
      <div class="wg-add"><button data-a="add" class="${adding ? 'on' : ''}">+ Aggiungi blocco</button><button data-a="del"${sel ? '' : ' disabled'}>✕ Togli blocco</button></div>
      <div class="wk-foot"><button class="wk-save" data-a="save">${esc(saveLabel)}</button>${origText != null && onUndo ? '<button data-a="undo">↺ Originale</button>' : ''}<button class="wk-close" data-a="close">Annulla</button></div>
      ${onText ? '<div class="wg-lk">Preferisci il testo? <button class="linkbtn" data-a="text">✎ Scrivi a mano</button></div>' : ''}
    </div>`;
    onChange?.(txt);
    // tocco sul profilo: seleziona il blocco corrispondente
    const svg = box.querySelector('.wg-svg .wo-svg');
    if (svg) svg.onclick = e => {
      e.stopPropagation();
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * st.secs;
      let acc = 0; for (const b of blocks) { acc += b.secs; if (x <= acc) { sel = b.ref; adding = false; draw(); box.querySelector('.wg-row.sel')?.scrollIntoView({ block: 'nearest' }); return; } }
    };
  }
  function insert(zk) {
    const z = ZONES[zk], [gi, gj] = sel ? String(sel).split('.').map(Number) : [];
    if (gj != null && where === 'in') { // dentro la serie, dopo il blocco selezionato
      const step = { ...parse(`- ${items[gi].list[gj].secs <= 600 ? '3m' : '10m'} ${z.add}% ${cadDef(z.add)}rpm`)[0] };
      items[gi].list.splice(gj + 1, 0, step); sel = `${gi}.${gj + 1}`; return;
    }
    place({ ...parse(`- 10m ${z.add}% ${cadDef(z.add)}rpm`)[0] });
  }
  // nuova serie: 4 × (4′ fuori soglia + 4′ recupero), poi si sistema con + e −
  function insertGroup() {
    place({ kind: 'group', head: '', n: 4, list: parse(`- 4m ${ZONES[4].add}% ${cadDef(ZONES[4].add)}rpm\n- 4m ${ZONES[0].add}% ${cadDef(ZONES[0].add)}rpm`) });
    sel = `${sel}.0`;
  }
  function place(it) {
    let at;
    if (sel) at = +String(sel).split('.')[0] + 1; // dopo il blocco (o dopo la serie che lo contiene)
    else {
      const lastStep = items.map((it, i) => (it.type === 'step' ? i : -1)).filter(i => i >= 0).pop();
      const last = items[lastStep];
      // prima del defaticamento: solo se è davvero l'ultimo elemento (non il riscaldamento prima di una serie finale)
      at = last && lastStep === items.length - 1 && (last.from + last.to) / 2 < 60 ? lastStep : items.length;
    }
    items.splice(at, 0, it);
    sel = `${at}`;
  }
  // durata scritta a mano: tocco sul tempo → minuti e secondi; Invio o tocco fuori applica (da 5″ a 6 ore)
  function editDur(sp, ref) {
    const l = get(ref), wrap = document.createElement('span');
    wrap.className = 'wg-durin';
    const mk = (v, lbl) => { const i = document.createElement('input'); Object.assign(i, { type: 'number', inputMode: 'numeric', min: 0, step: 1, value: v, className: 'wg-pinp' }); i.setAttribute('aria-label', lbl); return i; };
    const im = mk(Math.floor(l.secs / 60), 'minuti'), is = mk(l.secs % 60, 'secondi');
    wrap.append(im, '′', is, '″');
    const ctl = sp.parentElement; ctl.classList.add('wg-edit'); ctl.replaceChildren(wrap);
    const f = l.secs < 60 ? is : im; f.focus(); f.select();
    let done = false;
    const apply = ok => {
      if (done) return; done = true;
      im.onblur = is.onblur = null; document.activeElement?.blur?.(); // chiude il tastierino prima di ridisegnare (iPhone)
      const n = i => { const v = parseInt(String(i.value).replace(',', '.'), 10); return Number.isFinite(v) && v > 0 ? v : 0; };
      const t = n(im) * 60 + n(is);
      if (ok && t > 0) l.secs = Math.max(5, Math.min(6 * 3600, t));
      sel = ref; draw();
    };
    const key = ev => { if (ev.key === 'Enter') { ev.preventDefault(); if (ev.target === im) { is.focus(); is.select(); } else apply(true); } else if (ev.key === 'Escape') apply(false); };
    // si applica quando il fuoco esce da entrambi i campi (passare da minuti a secondi non chiude)
    const blur = ev => { if (ev.relatedTarget === im || ev.relatedTarget === is) return; setTimeout(() => { if (!wrap.contains(document.activeElement)) apply(true); }, 0); };
    im.onkeydown = is.onkeydown = key; im.onblur = is.onblur = blur;
  }
  // % scritta a mano: tocco sul numero → tastierino; Invio o tocco fuori applica, 30–400% (rampe: si sposta tutta, stessa ampiezza)
  function editPct(sp, ref) {
    const l = get(ref), inp = document.createElement('input');
    Object.assign(inp, { type: 'number', inputMode: 'numeric', min: PMIN, max: PMAX, step: 1, value: Math.round(l.from), className: 'wg-pinp' });
    inp.setAttribute('aria-label', '% FTP');
    sp.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const apply = ok => {
      if (done) return; done = true;
      inp.onblur = null; inp.blur(); // chiude il tastierino prima di ridisegnare: su iPhone il fuoco non salta su un campo dell'Obiettivo
      const v = Math.round(parseFloat(String(inp.value).replace(',', '.')));
      if (ok && Number.isFinite(v)) {
        const lo = Math.min(l.from, l.to), hi = Math.max(l.from, l.to);
        const sh = Math.max(PMIN - lo, Math.min(PMAX - hi, v - l.from));
        l.from += sh; l.to += sh;
      }
      sel = ref; draw();
    };
    inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); apply(true); } else if (ev.key === 'Escape') apply(false); };
    inp.onblur = () => apply(true);
  }
  // − / +: la pagina resta ferma sul pulsante premuto (su iPhone, dopo il tastierino della %, il fuoco restava su un campo dell'Obiettivo e ogni ridisegno ci scorreva)
  function holdScroll(b) {
    const sel = b.closest('.wg-row') ? `.wg-row[data-ref="${b.closest('.wg-row').dataset.ref}"] .${b.parentElement.classList[1]} [data-d="${b.dataset.d}"]` : `[data-a="rep"][data-g="${b.dataset.g}"][data-d="${b.dataset.d}"]`;
    const top = b.getBoundingClientRect().top, y0 = scrollY;
    b.blur();
    const ae = document.activeElement; if (ae && ae !== document.body && !box.contains(ae)) ae.blur(); // un campo rimasto attivo fuori dall'editor
    const fix = () => { const nb = box.querySelector(sel); if (nb) { const dy = nb.getBoundingClientRect().top - top; if (Math.abs(dy) > 1) scrollBy(0, dy); } else if (Math.abs(scrollY - y0) > 1) scrollTo(0, y0); };
    queueMicrotask(fix); requestAnimationFrame(() => { fix(); setTimeout(fix, 60); });
  }
  box.onclick = e => {
    e.stopPropagation();
    if (e.target.closest('.wg-pinp, .wg-durin')) return;
    const pin = e.target.closest('.wg-pin');
    if (pin) { (pin.dataset.a === 'durin' ? editDur : editPct)(pin, pin.closest('.wg-row').dataset.ref); return; }
    const b = e.target.closest('button');
    if (!b) { const r = e.target.closest('.wg-row'); if (r) { sel = sel === r.dataset.ref ? null : r.dataset.ref; adding = false; draw(); } return; }
    const a = b.dataset.a, d = +b.dataset.d || 0, ref = b.closest('.wg-row')?.dataset.ref;
    if (['dur', 'pct', 'rep'].includes(a)) holdScroll(b);
    if (a === 'dur') { const l = get(ref); l.secs = stepDur(l.secs, d); sel = ref; }
    else if (a === 'pct') {
      const l = get(ref), lo = Math.min(l.from, l.to), sh = d * 5;
      if (lo + sh >= PMIN && Math.max(l.from, l.to) + sh <= PMAX) { l.from += sh; l.to += sh; }
      sel = ref;
    }
    else if (a === 'cad') { setCad(get(ref), b.dataset.v || null); sel = ref; }
    else if (a === 'rep') { const g = items[+b.dataset.g]; g.n = Math.max(1, Math.min(MAX_REP, g.n + d)); }
    else if (a === 'add') { adding = !adding; where = 'after'; }
    else if (a === 'where') where = b.dataset.w;
    else if (a === 'addz') { insert(+b.dataset.k); adding = false; }
    else if (a === 'addg') { insertGroup(); adding = false; }
    else if (a === 'del' && sel) {
      const [i, j] = String(sel).split('.').map(Number);
      if (j == null) items.splice(i, 1); else { items[i].list.splice(j, 1); if (!items[i].list.some(l => l.type === 'step')) items.splice(i, 1); }
      sel = null;
    }
    else if (a === 'save') {
      const t = toText(items), st = stats(t); if (!st.secs) return;
      const w = warnings(st);
      if (w.length && !confirm(`Attenzione:\n• ${w.join('\n• ')}\n\nSalvo lo stesso?`)) return;
      onSave(t, b); return;
    }
    else if (a === 'undo') { onUndo(b); return; }
    else if (a === 'close') { onClose?.(); return; }
    else if (a === 'text') { onText(toText(items)); return; }
    draw();
  };
  draw();
}
