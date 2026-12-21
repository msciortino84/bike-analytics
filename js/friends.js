import { ico } from './icons.js';
// Amici: pagina e scheda della Dashboard. Solo disegno (HTML); dati e pulsanti li gestisce l'app.
// Ogni persona: { id, name, me?, s: valori riassunti, updated }. I valori riassunti (s) li manda ognuno dalla sua app:
//   week { from, h (secondi), km, up (m), load, n }, wks { from (lunedì), h [secondi], t [TSS] } (ultime 6 settimane; le app vecchie ne mandano 12), ctl, atl, form, fit [fitness degli ultimi 91 giorni], fitTo (giorno),
//   goal { name, date }, pw { 5, 60, 300, 1200 } (watt migliori delle ultime 6 settimane);
//   solo se la persona lo condivide: ready, hrv, rhr (come sta oggi) e kg (peso, per i W/kg).
//   hide: le voci che la persona ha spento in Condivisione (week, fit, pw, goal, health): lì si mostra 🔒.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// colori ben distinti dal tuo blu e tra loro, assegnati agli amici in ordine (mai due uguali finché bastano)
const COLS = ['#e0703a', '#1f9d55', '#c2416b', '#8e44ad', '#c99a06', '#17a2b8', '#7a5230', '#e84393'];
const ME_COL = '#2f6fde';
const hash = t => { let h = 0; for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
let colOf = new Map();
const setCols = friends => { colOf = new Map(friends.map(f => f.id).sort().map((id, i) => [id, COLS[i % COLS.length]])); };
export const frColor = p => (p.me ? ME_COL : colOf.get(p.id) || COLS[hash(p.id) % COLS.length]);
// Confronto: tu sempre, più gli amici scelti (uno o più); senza scelta, tutti
const pickHtml = (friends, sel) => `<div class="fr-pick"><span class="fr-chip me on" style="--c:${ME_COL}">Tu</span>${friends.map(f => { const on = sel.includes(f.id);
  return `<button type="button" class="fr-chip${on ? ' on' : ''}" data-fr-pick="${esc(f.id)}" aria-pressed="${on}" style="--c:${frColor(f)}">${esc(shortName(f))}</button>`; }).join('')}</div>`;
// «Luca Amico» → «Luca A.»
export const shortName = p => { if (p.me) return 'Tu'; const w = String(p.name || p.id).trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : w[0]; };
const initials = p => (p.me ? 'Tu' : String(p.name || p.id).trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join(''));
const av = p => `<span class="fr-av" style="--c:${frColor(p)}">${esc(initials(p))}</span>`;
const isoDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const mondayIso = (now = Date.now()) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDay(d); };
// la settimana di qualcuno vale solo se è quella in corso (chi non apre l'app da giorni ha ancora quella vecchia)
const weekOf = p => (p.s?.week?.from === mondayIso() ? p.s.week : null);
const fmtH = s => { const m = Math.round((s || 0) / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const n0 = v => Math.round(v || 0).toLocaleString('it-IT');
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
const readyCol = v => (v >= 70 ? '#1f9d55' : v >= 50 ? '#d98a00' : '#d64545');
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
export function friendsCardHtml({ me, friends, incoming = 0 }) {
  setCols(friends);
  if (!friends.length) {
    return `<p class="fr-empty">Ancora nessun amico.</p>
      <button type="button" class="primary" data-fr-open>${ico('amici')} Invita o aggiungi${incoming ? ` · ${incoming} richiest${incoming === 1 ? 'a' : 'e'}` : ''}</button>`;
  }
  const all = ranked([me, ...friends], 'h'), pos = all.indexOf(me) + 1;
  return `<div class="fr-list">${all.map(p => `<div class="fr-row${p.me ? ' me' : ''}">${av(p)}<div class="fr-nm"><b>${esc(shortName(p))}</b><small>${fitLine(p)}</small></div>
      <span class="fr-num">${weekOf(p) ? fmtH(weekOf(p).h) : hid(p, 'week') ? ico('lucchetto') : '–'}</span>${pill(p)}</div>`).join('')}</div>
    <p class="hint fr-foot">Sei ${pos}° su ${all.length} questa settimana (ore)${incoming ? ` · <b>${incoming} richiest${incoming === 1 ? 'a' : 'e'} di amicizia</b>` : ''} · <button type="button" class="linkbtn" data-fr-open>Apri Amici</button></p>`;
}

// Fitness delle ultime 6 settimane: la mia linea e quella degli amici scelti
function fitSvg(people) {
  const W = 340, H = 120, L = 22, B = 16, now = new Date(isoDay(Date.now()) + 'T12:00').getTime(), from = now - 42 * 864e5;
  const series = people.map(p => {
    const f = p.s?.fit, to = p.s?.fitTo ? new Date(p.s.fitTo + 'T12:00').getTime() : null;
    if (!Array.isArray(f) || !to) return null;
    return { p, pts: f.map((v, i) => [to - (f.length - 1 - i) * 864e5, v]).filter(([t, v]) => t >= from && v != null) };
  }).filter(x => x?.pts.length > 1);
  if (!series.length) return '<p class="hint">Nessun dato di fitness ancora.</p>';
  const vals = series.flatMap(x => x.pts.map(q => q[1])), lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10), hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
  const X = t => L + (t - from) / (now - from) * (W - L - 4), Y = v => 6 + (hi - v) / (hi - lo || 1) * (H - B - 10);
  const grid = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/><text x="0" y="${Y(v) + 3}">${Math.round(v)}</text>`).join('');
  // date ogni 2 settimane: la prima allineata a sinistra, «oggi» a destra
  const mlab = [42, 28, 14, 0].map(k => { const t = now - k * 864e5; return `<text x="${X(t)}" y="${H - 2}" text-anchor="${k === 42 ? 'start' : k ? 'middle' : 'end'}">${k ? new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : 'oggi'}</text>`; }).join('');
  const lines = series.map(({ p, pts }) => `<polyline fill="none" stroke="${frColor(p)}" stroke-width="${p.me ? 2.8 : 2.4}" stroke-linejoin="round" points="${pts.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>
    <circle cx="${X(pts[pts.length - 1][0])}" cy="${Y(pts[pts.length - 1][1])}" r="3" fill="${frColor(p)}"/>`).join('');
  // un punto al giorno per la barretta: data e valore di ognuno
  const days = []; for (let t = from; t <= now + 1; t += 864e5) days.push(t);
  const byDay = series.map(({ pts }) => { const m = new Map(pts.map(([t, v]) => [isoDay(t), v])); return days.map(t => m.get(isoDay(t)) ?? null); });
  const meta = { W, top: 11, bot: H - B, x: days.map(t => +X(t).toFixed(1)), d: days.map(t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')),
    y: byDay.map(a => a.map(v => (v == null ? null : +Y(v).toFixed(1)))), s: byDay.map(a => a.map(v => (v == null ? '–' : String(Math.round(v))))) };
  return chartBox(meta, `<svg class="fr-fit" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Fitness delle ultime 6 settimane"><g class="fr-grid">${grid}${mlab}</g>${lines}${scrubSvg(series)}</svg>
    <div class="fr-leg">${series.map(({ p, pts }) => `<span><b style="color:${frColor(p)}">━</b> ${esc(shortName(p))} <i class="fr-v">${Math.round(pts[pts.length - 1][1])}</i></span>`).join('')}</div>`);
}

// Barretta: tieni premuto (o passa col mouse) sul grafico per leggere data e valori di tutti; lasciando torna a oggi
const scrubSvg = series => `<g class="fr-scrub" style="display:none"><line class="fr-vl"/><text class="fr-vt" y="8"></text>${series.map(({ p }) => `<circle class="fr-vd" r="4" fill="${frColor(p)}"/>`).join('')}</g>`;
const chartBox = (meta, html) => `<div class="fr-ch" data-ch="${esc(JSON.stringify(meta))}">${html}</div>`;
export function bindFrCharts(root) {
  root.querySelectorAll('.fr-ch').forEach(box => {
    const m = JSON.parse(box.dataset.ch), svg = box.querySelector('svg'), g = svg.querySelector('.fr-scrub');
    const vl = g.querySelector('.fr-vl'), vt = g.querySelector('.fr-vt'), dots = [...g.querySelectorAll('.fr-vd')], vs = [...box.querySelectorAll('.fr-v')], def = vs.map(v => v.textContent);
    vl.setAttribute('y1', m.top); vl.setAttribute('y2', m.bot);
    const show = i => {
      if (i == null) { g.style.display = 'none'; vs.forEach((v, k) => { v.textContent = def[k]; }); return; }
      const x = m.x[i]; g.style.display = ''; vl.setAttribute('x1', x); vl.setAttribute('x2', x);
      vt.textContent = m.d[i]; vt.setAttribute('x', x); vt.setAttribute('text-anchor', x < m.W * 0.2 ? 'start' : x > m.W * 0.8 ? 'end' : 'middle');
      dots.forEach((c, k) => { const y = m.y[k]?.[i]; c.style.display = y == null ? 'none' : ''; if (y != null) { c.setAttribute('cx', x); c.setAttribute('cy', y); } });
      vs.forEach((v, k) => { v.textContent = m.s[k]?.[i] ?? '–'; });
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

// Ultime 6 settimane (42 giorni, come il resto della pagina): ore o TSS di ogni settimana, una linea per atleta (le settimane allineate per data)
function weeksSvg(people, key) {
  const W = 340, H = 130, L = 26, B = 16, mon = new Date(mondayIso() + 'T12:00'), D7 = 7 * 864e5;
  const N = 6, weeks = Array.from({ length: N }, (_, i) => mon.getTime() - (N - 1 - i) * D7);
  const series = people.map(p => {
    const w = p.s?.wks; if (!w?.from || !Array.isArray(w[key])) return null;
    const f = new Date(w.from + 'T12:00').getTime();
    const pts = weeks.map(t => { const i = Math.round((t - f) / D7); const v = w[key][i]; return v == null || i < 0 ? null : key === 'h' ? v / 3600 : v; });
    return pts.some(v => v != null) ? { p, pts } : null;
  }).filter(Boolean);
  if (!series.length) return '<p class="hint">Ancora nessun dato: arriva quando gli amici aprono KAIROS.</p>';
  const all = series.flatMap(x => x.pts.filter(v => v != null)), step = key === 'h' ? 2 : 100, hi = Math.max(step, Math.ceil(Math.max(...all) / step) * step);
  const X = i => L + i / (N - 1) * (W - L - 16), Y = v => 6 + (1 - v / hi) * (H - B - 10);
  const fmt = v => (key === 'h' ? fmtH(v * 3600) : n0(v));
  const grid = [0, hi / 2, hi].map(v => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/><text x="0" y="${Y(v) + 3}">${key === 'h' ? `${Math.round(v)}h` : Math.round(v)}</text>`).join('');
  const lab = weeks.map((t, i) => `<text x="${i < N - 1 ? X(i) - 8 : X(i) + 4}" y="${H - 2}"${i < N - 1 ? '' : ' text-anchor="end"'}>${new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }).replace('.', '')}</text>`).join('');
  const lines = series.map(({ p, pts }) => {
    let d = '', pen = false; pts.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; });
    return `<path d="${d}" fill="none" stroke="${frColor(p)}" stroke-width="${p.me ? 2.8 : 2.4}" stroke-linejoin="round"/>${pts.map((v, i) => (v == null ? '' : `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.2" fill="${frColor(p)}"/>`)).join('')}`;
  }).join('');
  const leg = series.map(({ p, pts }) => { const ok = pts.slice(0, N - 1).filter(v => v != null), last = pts[N - 1];
    return `<span><b style="color:${frColor(p)}">━</b> ${esc(shortName(p))} <i class="fr-v">${last == null ? '–' : fmt(last)}</i> ${ok.length ? `· media ${fmt(ok.reduce((a, b) => a + b, 0) / ok.length)}` : ''}</span>`; }).join('');
  const meta = { W, top: 11, bot: H - B, x: weeks.map((t, i) => +X(i).toFixed(1)), d: weeks.map((t, i) => (i === N - 1 ? 'questa settimana' : `sett. del ${new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }).replace('.', '')}`)),
    y: series.map(({ pts }) => pts.map(v => (v == null ? null : +Y(v).toFixed(1)))), s: series.map(({ pts }) => pts.map(v => (v == null ? '–' : fmt(v)))) };
  return chartBox(meta, `<svg class="fr-fit" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Ultime 6 settimane"><g class="fr-grid">${grid}${lab}</g>${lines}${scrubSvg(series)}</svg><div class="fr-leg">${leg}</div>`) + '<p class="hint">Primo valore: settimana in corso · media delle 5 concluse.</p>';
}
// W/kg delle ultime 6 settimane: tutti (il migliore in verde) o tu e un amico, con la differenza
function wkgHtml(people) {
  const ok = people.filter(p => p.s?.kg > 0 && p.s?.pw && !hid(p, 'pw'));
  const v = (p, s) => (p.s.pw[s] ? p.s.pw[s] / p.s.kg : null);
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
  if (err) return `<p class="fr-err">${esc(err)}</p>`;
  if (letters < 3) {
    if (!list) return busy ? '<p class="hint">Carico gli utenti KAIROS…</p>' : '';
    if (!list.length) return '<p class="hint">Nessun altro utente KAIROS da invitare.</p>';
    return `<div class="fr-sub">Su KAIROS</div>${list.map(row).join('')}${more ? `<button type="button" class="fr-more" data-fr-more${busy ? ' disabled' : ''}>Mostra altri 10 ›</button>` : ''}`;
  }
  if (res && !all.length) return '<p class="hint">Nessun utente KAIROS con questo nome.</p>';
  return all.map(row).join('');
}
function findHtml(find) {
  if (!find?.open) return '';
  return `<div class="fr-find">
    <input id="frFindQ" type="search" placeholder="Nome e cognome, es. Luca Rossi" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(find.q || '')}">
    <div id="frFindRes">${findResHtml(find)}</div>
    <button type="button" class="fr-wa" data-fr-invite>Non lo trovi? Invia con WhatsApp ${ico('telefono')}</button></div>`;
}
export function friendsPageHtml({ me, code, friends, incoming, outgoing, metric = 'h', sel = null, wkm = 'h', pwu = 'w', ride = null, share, err, push, find, findable }) {
  setCols(friends);
  const people = [me, ...friends];
  const pick = sel ? friends.filter(f => sel.includes(f.id)).map(f => f.id) : friends.map(f => f.id), chosen = [me, ...friends.filter(f => pick.includes(f.id))];
  const reqs = incoming.map(p => `<div class="fr-req">${av(p)}<div class="fr-nm"><b>${esc(p.name || p.id)}</b><small>vuole essere tuo amico</small></div>
      <button type="button" data-fr-rej="${esc(p.id)}">Rifiuta</button><button type="button" class="primary" data-fr-acc="${esc(p.id)}">Accetta</button></div>`).join('');
  const outs = outgoing.length ? `<p class="hint">In attesa che accettino: ${outgoing.map(p => `${esc(p.name || p.id)} <button type="button" class="linkbtn" data-fr-del="${esc(p.id)}" data-fr-what="la richiesta a">annulla</button>`).join(' · ')}</p>` : '';
  const top = `<div class="card fr-card fr-wide">
    <div class="fr-code"><div><div class="hint">Il tuo codice amico</div><span class="fr-cd">${esc(code || '…')}</span></div>
      <button type="button" class="primary${find?.open ? ' on' : ''}" data-fr-find aria-expanded="${find?.open ? 'true' : 'false'}">Invita ${ico('amici')}</button></div>
    ${findHtml(find)}
    <form class="fr-add" data-fr-form><input id="frCode" placeholder="Codice amico, es. K7P-42X" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="7" inputmode="text" enterkeyhint="send"><button type="submit">Aggiungi</button></form>
    ${err ? `<p class="fr-err">${esc(err)}</p>` : ''}${outs}</div>`;
  const inbox = incoming.length ? `<div class="card fr-reqs fr-wide"><h3>${ico('busta')} Richieste di amicizia <span class="nav-bdg">${incoming.length}</span></h3>${reqs}</div>` : '';
  if (!friends.length) {
    return `${inbox}${top}<div class="card"><p class="hint">Ancora nessun amico: tocca <b>Invita</b> per trovarlo.</p></div>${shareHtml(share)}`;
  }
  const M = METRICS[metric] || METRICS.h, rk = ranked(people, metric), max = Math.max(1, ...rk.map(p => M.val(weekOf(p))));
  const week = `<div class="card"><div class="fr-head"><h3>${ico('coppa')} Settimana</h3><div class="seg mini">${Object.entries(METRICS).map(([k, x]) => `<button type="button" data-fr-metric="${k}" class="${k === metric ? 'on' : ''}">${x.lbl}</button>`).join('')}</div></div>
    ${rk.map((p, i) => { const w = weekOf(p), v = M.val(w); return `<div class="fr-lb${p.me ? ' me' : ''}"><b>${i + 1}</b>${av(p)}<div class="fr-bw"><span>${esc(shortName(p))}</span><i style="width:${Math.round(v / max * 100)}%;--c:${frColor(p)}"></i></div><span class="fr-num">${w ? M.fmt(v) : hid(p, 'week') ? ico('lucchetto') : '–'}</span></div>`; }).join('')}
    <p class="hint">Da lunedì a oggi. «–»: non ha ancora aperto KAIROS questa settimana${rk.some(p => hid(p, 'week')) ? `; ${ico('lucchetto')}: non la condivide` : ''}.</p></div>`;
  const fitLock = chosen.filter(p => hid(p, 'fit'));
  const bar = `<div class="card fr-bar fr-wide"><span class="fr-dt">Confronta</span>${pickHtml(friends, pick)}</div>`;
  const fit = `<div class="card"><div class="fr-head"><h3>${ico('trend')} Fitness · 42 gg</h3></div>
    ${fitSvg(chosen)}${fitLock.length ? `<p class="hint">${ico('lucchetto')} Non condividono la fitness: ${fitLock.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  // ultime 6 settimane (le persone scelte) e potenza delle ultime 6 settimane
  const wpeople = chosen;
  const weeks = `<div class="card"><div class="fr-head"><h3>${ico('barre')} Settimane · 42 gg</h3><div class="seg mini"><button type="button" data-fr-wkm="h" class="${wkm === 'h' ? 'on' : ''}">Ore</button><button type="button" data-fr-wkm="t" class="${wkm === 't' ? 'on' : ''}">TSS</button></div></div>
    ${weeksSvg(wpeople, wkm)}${wpeople.some(p => hid(p, 'week')) ? `<p class="hint">${ico('lucchetto')} Non condividono le settimane: ${wpeople.filter(p => hid(p, 'week')).map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  const kgOk = me.s?.kg > 0 && friends.some(f => f.s?.kg > 0 && f.s?.pw && !hid(f, 'pw')), unit = kgOk && pwu === 'kg' ? 'kg' : 'w';
  const best = Object.fromEntries(PW.map(([s]) => [s, Math.max(...chosen.map(p => (hid(p, 'pw') ? 0 : p.s?.pw?.[s] ?? 0)))]));
  const wTab = `<table class="fr-pw"><tr><th></th>${PW.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    ${chosen.map(p => `<tr><td>${p.me ? '<b>Tu</b>' : esc(shortName(p))}</td>${PW.map(([s]) => { if (hid(p, 'pw')) return `<td>${ico('lucchetto')}</td>`; const v = p.s?.pw?.[s]; return `<td${v && v === best[s] && chosen.length > 1 ? ' class="fr-best"' : ''}>${v ? Math.round(v) : '–'}</td>`; }).join('')}</tr>`).join('')}</table>`;
  const pw = `<div class="card"><div class="fr-head"><h3>${ico('fulmine')} Potenza migliore · 42 gg</h3>${kgOk ? `<div class="seg mini"><button type="button" data-fr-pwu="w" class="${unit === 'w' ? 'on' : ''}">W</button><button type="button" data-fr-pwu="kg" class="${unit === 'kg' ? 'on' : ''}">W/kg</button></div>` : ''}</div>
    ${unit === 'kg' ? wkgHtml(chosen) : wTab}<p class="hint">Migliori delle ultime 6 settimane · in verde il più alto.</p></div>`;
  const hs = people.filter(p => p.s?.ready != null || p.s?.hrv != null || p.s?.rhr != null), locked = people.filter(p => !hs.includes(p));
  const health = `<div class="card"><h3>${ico('cuore')} Come stanno oggi</h3>
    ${hs.map(p => `<div class="fr-row">${av(p)}<div class="fr-nm"><b>${esc(shortName(p))}</b><small>${[p.s.hrv ? `HRV ${Math.round(p.s.hrv)} ms` : '', p.s.rhr ? `FC a riposo ${Math.round(p.s.rhr)}` : ''].filter(Boolean).join(' · ') || '–'}</small></div>${pill(p)}</div>`).join('')}
    ${locked.length ? `<p class="hint">${ico('lucchetto')} Non condividono come stanno: ${locked.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  const today = new Date(isoDay(Date.now()) + 'T12:00').getTime();
  const goals = people.map(p => ({ p, g: p.s?.goal })).filter(x => x.g?.date && new Date(x.g.date + 'T12:00').getTime() >= today)
    .sort((a, b) => a.g.date.localeCompare(b.g.date));
  const gl = `<div class="card"><h3>${ico('bersaglio')} Obiettivi</h3>${goals.length ? goals.map(({ p, g }) => `<div class="fr-row${p.me ? ' me' : ''}">${av(p)}<div class="fr-nm"><b>${esc(g.name || 'Gara')}</b><small>${esc(shortName(p))} · ${new Date(g.date + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}</small></div>
      <span class="fr-num">${Math.round((new Date(g.date + 'T12:00').getTime() - today) / 864e5)} gg</span></div>`).join('') : '<p class="hint">Nessuna gara obiettivo in arrivo.</p>'}${friends.some(f => hid(f, 'goal')) ? `<p class="hint">${ico('lucchetto')} Non condividono la gara: ${friends.filter(f => hid(f, 'goal')).map(f => esc(shortName(f))).join(', ')}</p>` : ''}</div>`;
  const list = `<div class="card"><h3>${ico('amici')} I tuoi amici</h3>${friends.map(f => `<div class="fr-row">${av(f)}<div class="fr-nm"><b>${esc(f.name || f.id)}</b><small>${f.updated ? `dati del ${new Date(f.updated).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : 'nessun dato ancora'}</small></div>
      <button type="button" class="linkbtn danger-link" data-fr-del="${esc(f.id)}" data-fr-what="dagli amici">Togli</button></div>`).join('')}</div>`;
  // ultime uscite di tutti (o di uno solo), dalla più recente: niente mappa né percorso
  const rpeople = chosen.filter(p => !p.me); // solo le uscite degli amici: le tue sono già in Attività
  const rl = rpeople.flatMap(p => (p.s?.rides || []).map(r => ({ p, r }))).sort((a, b) => b.r.d.localeCompare(a.r.d)).slice(0, 15);
  const rlock = rpeople.filter(p => hid(p, 'rides'));
  const rides = `<div class="card"><div class="fr-head"><h3>${ico('bici')} Le uscite dei tuoi amici</h3></div><div class="fr-rides">
    ${rl.length ? rl.map(({ p, r }) => { const key = `${p.id}|${r.d}|${r.s}`, more = hasMore(r), open = more && ride === key;
      return `<div class="fr-ride${more ? ' more' : ''}${open ? ' open' : ''}"${more ? ` data-fr-ride="${esc(key)}" role="button" tabindex="0" aria-expanded="${open}"` : ''}>${av(p)}<div class="fr-nm"><div class="fr-rl"><b>${esc(r.n || (r.o ? 'All\'aperto' : 'Rulli'))}${more ? '<i class="fr-chev"></i>' : ''}</b><em>${fmtH(r.s)}</em></div>
      <small>${p.me ? 'Tu' : esc(shortName(p))} · ${new Date(r.d + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')} · ${ico(r.o ? 'albero' : 'casa')}</small>
      <div class="fr-chips">${[r.km ? `${String(r.km).replace('.', ',')} km` : '', r.o && r.up ? `${String(r.up).replace(/\B(?=(\d{3})+$)/g, '.')} m` : '', r.tss ? `TSS ${r.tss}` : '', r.np ? `NP ${r.np} W` : ''].filter(Boolean).map(c => `<span>${c}</span>`).join('')}</div>${open ? rideDet(p, r, me) : ''}</div></div>`; }).join('')
      : !rpeople.length ? '<p class="hint">Scegli almeno un amico in Confronta.</p>' : rlock.length === rpeople.length ? '' : '<p class="hint">Nessuna uscita negli ultimi 14 giorni.</p>'}</div>
    ${rlock.length ? `<p class="hint">${ico('lucchetto')} Non condividono le uscite: ${rlock.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  // ordine: chi sei e chi inviti, cosa confronti, poi a coppie dalla settimana alle uscite
  return inbox + top + bar + week + health + fit + weeks + pw + gl + totHtml(chosen) + rides + list + shareHtml(share);
}

// Statistiche a confronto: una colonna per persona (tu e gli amici scelti), solo bici
const tH = s => { const m = Math.round((s || 0) / 60); return `${n0(Math.floor(m / 60))}h${String(m % 60).padStart(2, '0')}`; };
const tKm = v => `${v >= 1000 ? n0(v) : it1(v)} km`;
function totHtml(people) {
  const yr = new Date().getFullYear(), T = p => (hid(p, 'tot') ? 'lock' : p.s?.tot || null);
  const avg = v => { const x = Math.round(v / 6 * 10) / 10; return Number.isInteger(x) ? String(x) : it1(x); };
  const row = (l, f) => `<tr><td>${l}</td>${people.map(p => { const t = T(p); return `<td>${t === 'lock' ? ico('lucchetto') : t ? f(t) ?? '–' : '–'}</td>`; }).join('')}</tr>`;
  const sec = l => `<tr class="sec"><td colspan="${people.length + 1}">${l}</td></tr>`;
  // l'anno: se i dati dell'amico sono ancora dell'anno scorso non valgono per quest'anno
  const per = (k, l) => { const g = t => (k === 'y' && t.yr !== yr ? null : t[k]);
    return sec(l) + row('Uscite', t => (g(t) ? n0(g(t).n) : null)) + row('Distanza', t => (g(t) ? tKm(g(t).km) : null)) + row('Dislivello', t => (g(t) ? `${n0(g(t).up)} m` : null)) + row('Tempo', t => (g(t) ? tH(g(t).s) : null)); };
  return `<div class="card"><h3>${ico('lista')} Statistiche a confronto</h3><div class="fr-totw"><table class="fr-tot"><tr><th></th>${people.map(p => `<th>${av(p)}<span style="color:${frColor(p)}">${esc(shortName(p))}</span></th>`).join('')}</tr>
    ${sec('42 gg · a settimana')}${row('Uscite', t => (t.w6 ? avg(t.w6.n) : null))}${row('Distanza', t => (t.w6 ? `${it1(t.w6.km / 6)} km` : null))}${row('Dislivello', t => (t.w6 ? `${n0(t.w6.up / 6)} m` : null))}${row('Tempo', t => (t.w6 ? fmtH(t.w6.s / 6) : null))}
    ${sec('Record · in un\'uscita')}${row('Distanza', t => (t.rec ? tKm(t.rec.km) : null))}${row('Dislivello', t => (t.rec ? `${n0(t.rec.up)} m` : null))}${row('Tempo', t => (t.rec ? fmtH(t.rec.s) : null))}
    ${per('y', String(yr))}${per('all', 'Da sempre')}</table></div>
    <p class="hint">Solo bici · dislivello all'aperto. «–»: l'amico deve ancora aggiornare KAIROS.</p></div>`;
}

// Uscita aperta: numeri, tempo nelle zone di potenza e sforzi migliori a confronto con i tuoi (ultime 6 settimane)
const hasMore = r => !!(r.ap || r.hr || r.z || r.b);
const ZCOL = ['#9aa3ad', '#2f6fde', '#1f9d55', '#d4a017', '#e0703a', '#d64545', '#7b3fbf'];
function rideDet(p, r, me) {
  const kmh = r.km && r.s ? r.km / (r.s / 3600) : null;
  const k = [r.ap && ['Potenza media', `${r.ap} W`], r.np && ['NP', `${r.np} W`], r.if && ['IF', String(r.if.toFixed(2)).replace('.', ',')],
    kmh && ['Velocità', `${it1(kmh)} km/h`], r.hr && ['FC media', `${r.hr} bpm`], r.cad && ['Cadenza', `${r.cad} rpm`], r.kj && ['Lavoro', `${n0(r.kj)} kJ`]].filter(Boolean);
  const z = Array.isArray(r.z) && r.z.some(x => x > 0) ? `<div class="fr-dt">Tempo nelle zone</div><div class="fr-zb">${r.z.map((v, i) => (v > 0 ? `<i style="flex:${v};background:${ZCOL[i]}"></i>` : '')).join('')}</div>
    <div class="fr-zl">${r.z.map((v, i) => (v > 0 ? `<span><b style="color:${ZCOL[i]}">●</b> Z${i + 1} ${v}%</span>` : '')).join('')}</div>` : '';
  const mine = !hid(me, 'pw') && me.s?.pw ? me.s.pw : null;
  const b = r.b && Object.keys(r.b).length ? `<div class="fr-dt">Sforzi migliori${p.me ? '' : ' · confronto con te'}</div><table class="fr-pw fr-rb"><tr><th></th>${PW.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    <tr><td>${p.me ? 'Questa uscita' : esc(shortName(p))}</td>${PW.map(([s]) => `<td>${r.b[s] ?? '–'}</td>`).join('')}</tr>
    ${mine ? `<tr><td><b>Tu</b> · 42 gg</td>${PW.map(([s]) => { const a = mine[s], o = r.b[s]; return `<td${!p.me && a && o ? ` class="${a >= o ? 'fr-up' : 'fr-down'}"` : ''}>${a ?? '–'}</td>`; }).join('')}</tr>` : ''}</table>` : '';
  return `<div class="fr-det">${k.length ? `<div class="fr-kv">${k.map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')}</div>` : ''}${z}${b}</div>`;
}

// Privacy: le scelte stanno in Kloud → Condivisione
function shareHtml(share) {
  const on = ['week', 'tot', 'fit', 'pw', 'goal', 'health', 'kg', 'rides'].filter(k => share?.[k]).length;
  return `<div class="card"><h3>${ico('occhio')} Cosa vedono gli amici</h3>
    <div class="cm-act"><div class="cm-nm"><b>${on} voci su 8 condivise</b><small>Scegli cosa e guarda l'anteprima</small></div><button type="button" class="cm-btn" data-fr-goshare>Gestisci ›</button></div></div>`;
}
