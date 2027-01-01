// Timer del corpo libero: dalla descrizione del workout (righe «• esercizio: 3×10») una sequenza guidata a tutto schermo:
// riscaldamento → serie ed esercizi (a tempo col conto alla rovescia, a ripetizioni con «Fatto») → recuperi → allungamento.
// Il tempo si conta sugli orari (non sui tic), così regge anche se l'iPhone rallenta la pagina o si esce un momento.
import { exFig } from './exfig.js';
import { exHow, howList } from './exhow.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = s => String(s || '').toLowerCase().replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[″"]/g, '″').replace(/\s+/g, ' ').trim();
const mmss = s => { const c = Math.max(0, Math.ceil(s)); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
const secOf = (n, u) => (u === '′' || u === "'" ? n * 60 : n);

// Dalla descrizione ai passi. null se non ci sono esercizi riconoscibili.
export function timerSteps(text) {
  const L = String(text || '').split('\n').map(x => x.trim()).filter(Boolean);
  // righe degli esercizi: «• nome: 3×10» (non i passi da bici «- 10m 70%»)
  const bul = L.filter(x => /^[•·*-]\s+/.test(x) && !/\d\s*%|\brpm\b/i.test(x));
  if (!bul.length || !bul.some(x => /\d\s*[×x]\s*\d/i.test(x))) return null;
  const all = L.join('\n');
  const rm = all.match(/Recupero\s+(\d+)\s*([″′"'])/i), rest = rm ? secOf(+rm[1], rm[2]) : 45;
  const cm = all.match(/(\d+)\s*[″"]\s+per cambiare/i), change = cm ? +cm[1] : 30;
  const wm = all.match(/Riscaldamento\s+(\d+)\s*[′']\s*:?\s*(.*)/i), cl = all.match(/Allungamento[^\n]*?(\d+)(?:\s*[–-]\s*(\d+))?\s*[′']/i);
  const ex = bul.map(x => { const t = x.replace(/^[•·*-]\s+/, ''), i = t.lastIndexOf(':'), name = i > 0 ? t.slice(0, i).trim() : t, q = i > 0 ? t.slice(i + 1).trim() : '';
    const m = q.match(/^(\d+)\s*[×x]\s*(\d+)\s*([″"′'])?\s*(.*)$/i);
    if (!m) return { name, sets: 1, reps: null, secs: null, extra: q };
    const unit = m[3], extra = m[4].trim(), side = /per (lato|gamba)/i.test(extra);
    return unit ? { name, sets: +m[1], secs: secOf(+m[2], unit) * (side ? 2 : 1), side, extra } : { name, sets: +m[1], reps: +m[2], extra };
  });
  const S = [];
  if (wm) S.push({ kind: 'warm', title: 'Riscaldamento', text: wm[2] || '', secs: +wm[1] * 60 });
  ex.forEach((e, i) => {
    for (let k = 1; k <= e.sets; k++) {
      S.push({ kind: 'work', ex: e, idx: i, n: ex.length, set: k, secs: e.secs });
      if (k < e.sets) S.push({ kind: 'rest', title: 'Recupero', secs: rest });
      else if (i < ex.length - 1) S.push({ kind: 'rest', title: 'Cambio esercizio', secs: change });
    }
  });
  if (cl) S.push({ kind: 'cool', title: 'Allungamento', text: 'Gambe, glutei, schiena e spalle: respira lento', secs: +(cl[2] || cl[1]) * 60 });
  return S;
}
const estSecs = s => s.secs || (s.ex?.reps ? s.ex.reps * 3 * (/per (lato|gamba)/i.test(s.ex.extra) ? 2 : 1) : 30);

// ---------- suoni e schermo acceso ----------
let ac = null;
function beep(f = 880, d = 0.12, vol = 0.25) {
  try { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02); } catch { /* niente suono */ }
}
let lock = null;
const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } };

// ---------- la schermata ----------
let T = null;
export function openTimer(text, title = 'Corpo libero') {
  const steps = timerSteps(text); if (!steps?.length) return;
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* */ }   // iPhone: i bip si mescolano alla musica, senza fermarla
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch { ac = null; }
  wake();
  const el = document.createElement('div'); el.className = 'tm'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Timer ' + title);
  document.body.append(el); document.body.classList.add('tm-open');
  T = { el, steps, i: 0, title, t0: Date.now(), paused: 0, pauseAt: 0, end: 0, left: 0, beeped: -1, mid: false, total: steps.reduce((a, s) => a + estSecs(s), 0), tick: 0 };
  start(0);
  T.tick = setInterval(loop, 200);
  el.onclick = e => { const b = e.target.closest('[data-tm]'); if (!b) return; act(b.dataset.tm); };
}
function start(i) {
  T.i = i; T.beeped = -1; T.mid = false;
  const s = T.steps[i];
  if (!s) return finish();
  T.end = s.secs ? Date.now() + s.secs * 1000 : 0; T.left = s.secs || 0; T.pauseAt = 0;
  draw();
}
function act(a) {
  const s = T.steps[T.i];
  if (a === 'x') { if (T.i > 0 && T.i < T.steps.length && !confirm('Interrompo la sessione?')) return; return close(); }
  if (a === 'pause') { if (T.pauseAt) { const d = Date.now() - T.pauseAt; T.paused += d; if (T.end) T.end += d; T.pauseAt = 0; wake(); } else T.pauseAt = Date.now(); return draw(); }
  if (a === 'skip' || a === 'done') { if (T.pauseAt) { T.paused += Date.now() - T.pauseAt; T.pauseAt = 0; } beep(1320, 0.08, 0.15); return start(T.i + 1); }
  if (a === 'prev') { if (T.pauseAt) { T.paused += Date.now() - T.pauseAt; T.pauseAt = 0; } return start(Math.max(0, T.i - 1)); }
  if (a === 'plus' && s?.secs) { T.end += 15000; T.beeped = -1; return draw(); }
  if (a === 'close') return close();
}
function loop() {
  if (!T || T.done) return;
  const s = T.steps[T.i]; if (!s) return;
  const now = T.pauseAt || Date.now();
  // tempo trascorso
  const el = T.el.querySelector('.tm-el'); if (el) el.textContent = `${Math.floor((now - T.t0 - T.paused) / 60000)}′ / ~${Math.round(T.total / 60)}′`;
  if (!s.secs) return;
  const left = (T.end - now) / 1000, sec = Math.ceil(left);
  // cerchio e secondi: anche in pausa mostrano il tempo rimasto (prima si ridisegnava pieno)
  const r = T.el.querySelector('.tm-ring'); if (r) { r.querySelector('b').textContent = mmss(left); const c = r.querySelector('.tm-arc'), L = +c.dataset.l; c.style.strokeDashoffset = String(L * (1 - Math.max(0, left) / s.secs)); }
  const q = T.el.querySelector('.tm-seq'); if (q) { const k = Math.min(q.children.length - 1, Math.floor((s.secs - Math.max(0, left)) / +q.dataset.per));
    const per = +q.dataset.per;
    [...q.children].forEach((li, j) => { li.classList.toggle('ok', j < k); li.classList.toggle('on', j === k); li.querySelector('i').textContent = mmss(j === k ? per * (k + 1) - (s.secs - Math.max(0, left)) : j < k ? 0 : per); }); }
  if (T.pauseAt) return;
  if (s.ex?.side && !T.mid && left <= s.secs / 2) { T.mid = true; beep(660, 0.25); const h = T.el.querySelector('.tm-side'); if (h) h.textContent = 'Cambia lato'; }
  if (sec <= 3 && sec >= 1 && T.beeped !== sec) { T.beeped = sec; beep(880, 0.1); }
  if (left <= 0) { beep(1320, 0.45, 0.3); return start(T.i + 1); }
}
const ring = (s, rest) => { const R = 88, L = 2 * Math.PI * R;
  return `<div class="tm-ring${rest ? ' rest' : ''}"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="${R}" class="tm-trk"/><circle cx="100" cy="100" r="${R}" class="tm-arc" data-l="${L}" stroke-dasharray="${L}" stroke-dashoffset="0" transform="rotate(-90 100 100)"/></svg><div><b>${mmss(s.secs)}</b><small>di ${s.secs >= 60 ? Math.round(s.secs / 60) + '′' : s.secs + '″'}</small></div></div>`; };
// riscaldamento/allungamento: il testo diventa una scaletta di movimenti, ognuno con la sua parte di tempo
const seqOf = st => { const [body, hint = ''] = (st.text || '').split(':'), out = [];
  for (const p of body.split(/[,;]/).map(x => x.trim()).filter(Boolean)) {
    const m = p.match(/^(.+?) di (.+)$/);
    if (m) m[2].split(/\s+e\s+/).forEach(x => out.push(`${m[1]} ${x}`)); else p.split(/\s+e\s+/).forEach(x => out.push(x)); }
  const L = out.length ? out : st.kind === 'warm' ? ['Mobilità articolare', 'Attivazione leggera'] : [];
  return { items: L.map(x => x.charAt(0).toUpperCase() + x.slice(1)), hint: hint.trim() }; };
const seqHtml = st => { const q = seqOf(st); if (!q.items.length) return ''; const per = st.secs / q.items.length;
  return `<ol class="tm-seq" data-per="${per}">${q.items.map((x, k) => `<li${k ? '' : ' class="on"'}><span>${esc(x)}</span><i>${mmss(per)}</i></li>`).join('')}</ol>${q.hint ? `<div class="tm-txt">${esc(q.hint.charAt(0).toUpperCase() + q.hint.slice(1))}</div>` : ''}`; };
const nextTxt = i => { const n = T.steps[i]; if (!n) return 'fine!';
  return n.kind === 'work' ? `${esc(n.ex.name)} · serie ${n.set} di ${n.ex.sets}` : n.kind === 'rest' ? `${n.title.toLowerCase()} ${n.secs}″` : esc(n.title.toLowerCase()); };
function draw() {
  const s = T.steps[T.i], p = T.i / T.steps.length, paused = !!T.pauseAt;
  let mid = '', stage = '', name = '', fig = '', set = '', btns = '', foot = '';
  if (s.kind === 'work') {
    const e = s.ex; stage = `Esercizio ${s.idx + 1} di ${s.n}`; name = esc(e.name);
    fig = exFig(norm(e.name)); const how = exHow(e.name);
    set = `<div class="tm-set"><span>Serie <b>${s.set}</b> di ${e.sets}</span><span class="tm-dots">${Array.from({ length: e.sets }, (_, k) => `<i class="${k < s.set - 1 ? 'ok' : k === s.set - 1 ? 'on' : ''}"></i>`).join('')}</span></div>`;
    if (e.secs) { mid = ring(s) + (e.side ? `<div class="tm-side">${esc(e.extra.replace(/^.*?(per (lato|gamba)).*$/i, '$1'))}: cambia a metà</div>` : '');
      btns = `<button data-tm="pause">${paused ? '▶ Riprendi' : '⏸ Pausa'}</button><button data-tm="skip">⏭ Salta</button>`; }
    else if (e.reps) { mid = `<div class="tm-reps"><b>${e.reps}</b><small>ripetizioni${e.extra ? ' ' + esc(e.extra) : ''}</small></div>`;
      btns = `<button data-tm="prev">‹ Indietro</button><button class="tm-go" data-tm="done">✓ Fatto</button>`; }
    else { mid = `<div class="tm-reps"><small>${esc(e.extra)}</small></div>`; btns = `<button data-tm="prev">‹ Indietro</button><button class="tm-go" data-tm="done">✓ Fatto</button>`; }
    if (how) foot = `<div class="tm-how"><b>Come si fa</b>${howList(how, esc)}</div>`;
  } else {
    const rest = s.kind === 'rest'; stage = rest ? s.title : s.kind === 'warm' ? 'Inizio' : 'Fine';
    name = rest ? 'Respira, scuoti le gambe' : esc(s.title); mid = ring(s, true) + (rest ? (s.text ? `<div class="tm-txt">${esc(s.text)}</div>` : '') : seqHtml(s));
    const n = T.steps[T.i + 1]; if (rest && n?.kind === 'work') fig = `<div class="tm-nf">${exFig(norm(n.ex.name))}</div>`;
    btns = `${rest ? '<button data-tm="plus">+15″</button>' : `<button data-tm="pause">${paused ? '▶ Riprendi' : '⏸ Pausa'}</button>`}<button data-tm="skip">⏭ Salta</button>`;
  }
  const work = s.kind === 'work';
  T.el.innerHTML = `<div class="tm-top"><button class="tm-x" data-tm="x" aria-label="Chiudi">✕</button><span>${esc(T.title)}</span><span class="tm-el"></span></div>
    <div class="tm-prog"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
    <div class="tm-body"><div class="tm-stage${work ? '' : ' rest'}">${stage}</div><div class="tm-name">${name}</div>
    ${work && fig ? `<div class="tm-fig">${fig}</div>` : ''}${set}${mid}${paused ? '<div class="tm-pz">In pausa</div>' : ''}</div>
    ${!work && fig ? fig : ''}<div class="tm-next">Poi: <b>${nextTxt(T.i + 1)}</b></div>${foot}<div class="tm-btns">${btns}</div>`;
  loop();
}
function finish() {
  T.done = true; clearInterval(T.tick); beep(1320, 0.2); setTimeout(() => beep(1760, 0.4), 220);
  const m = Math.max(1, Math.round((Date.now() - T.t0 - T.paused) / 60000)), nex = new Set(T.steps.filter(s => s.kind === 'work').map(s => s.idx)).size;
  T.el.innerHTML = `<div class="tm-top"><button class="tm-x" data-tm="close" aria-label="Chiudi">✕</button><span>${esc(T.title)}</span><span></span></div>
    <div class="tm-body tm-end"><div class="tm-stage">Sessione finita</div><div class="tm-big">Fatto!</div><div class="tm-sum">${m}′ · ${nex} esercizi</div></div>
    <div class="tm-btns one"><button class="tm-go" data-tm="close">Chiudi</button></div>`;
}
function close() {
  if (!T) return; clearInterval(T.tick); T.el.remove(); document.body.classList.remove('tm-open'); T = null;
  try { lock?.release(); } catch { /* */ } lock = null;
}
// Pulsante «▶ Inizia» da mettere sotto l'elenco degli esercizi
export const timerBtn = (text, esc2 = esc) => (timerSteps(text) ? `<button type="button" class="tm-start" data-tmstart="${esc2(text)}">▶ Inizia la sessione</button>` : '');
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-tmstart]'); if (!b) return;
    e.stopPropagation(); e.preventDefault(); openTimer(b.dataset.tmstart, (b.dataset.tmstart.split('\n')[0] || 'Corpo libero').replace(/,.*$/, '')); }, true);
  document.addEventListener('visibilitychange', () => { if (T && !T.done && document.visibilityState === 'visible') { wake(); loop(); } });
}
