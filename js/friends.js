// Amici: pagina e scheda della Dashboard. Solo disegno (HTML); dati e pulsanti li gestisce l'app.
// Ogni persona: { id, name, me?, s: valori riassunti, updated }. I valori riassunti (s) li manda ognuno dalla sua app:
//   week { from, h (secondi), km, up (m), load, n }, ctl, atl, form, fit [fitness degli ultimi 91 giorni], fitTo (giorno),
//   goal { name, date }, pw { 5, 60, 300, 1200 } (watt migliori a 90 giorni);
//   solo se la persona lo condivide: ready, hrv, rhr (come sta oggi) e kg (peso, per i W/kg).

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLS = ['#7b61c9', '#e0703a', '#2a9d8f', '#c2416b', '#3a86c8', '#8a6d1f', '#5f8f2f', '#b5487d'];
const ME_COL = '#2f6fde';
const hash = t => { let h = 0; for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
export const frColor = p => (p.me ? ME_COL : COLS[hash(p.id) % COLS.length]);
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
const pill = p => (p.s?.ready != null ? `<span class="fr-pill" style="--c:${readyCol(p.s.ready)}" title="Readiness">${Math.round(p.s.ready)}</span>` : '<span class="fr-lock" title="Non condivide come sta">🔒</span>');
export const METRICS = {
  h: { lbl: 'Ore', val: w => w?.h || 0, fmt: fmtH },
  km: { lbl: 'Km', val: w => w?.km || 0, fmt: v => n0(v) },
  up: { lbl: 'D+', val: w => w?.up || 0, fmt: v => `${n0(v)} m` },
  load: { lbl: 'Carico', val: w => w?.load || 0, fmt: v => n0(v) },
};
const fitLine = p => (p.s?.ctl != null ? `Fitness ${Math.round(p.s.ctl)} · Forma ${sgn(p.s.form ?? (p.s.ctl - (p.s.atl ?? p.s.ctl)))}` : 'Nessun dato ancora');
const ranked = (people, m) => [...people].sort((a, b) => METRICS[m].val(weekOf(b)) - METRICS[m].val(weekOf(a)));

// Scheda della Dashboard: tu e gli amici per ore della settimana, con fitness, forma e Readiness
export function friendsCardHtml({ me, friends, incoming = 0 }) {
  if (!friends.length) {
    return `<p class="fr-empty">Ancora nessun amico.</p>
      <button type="button" class="primary" data-fr-open>👥 Invita o aggiungi${incoming ? ` · ${incoming} richiest${incoming === 1 ? 'a' : 'e'}` : ''}</button>`;
  }
  const all = ranked([me, ...friends], 'h'), pos = all.indexOf(me) + 1;
  return `<div class="fr-list">${all.map(p => `<div class="fr-row${p.me ? ' me' : ''}">${av(p)}<div class="fr-nm"><b>${esc(shortName(p))}</b><small>${fitLine(p)}</small></div>
      <span class="fr-num">${weekOf(p) ? fmtH(weekOf(p).h) : '–'}</span>${pill(p)}</div>`).join('')}</div>
    <p class="hint fr-foot">Sei ${pos}° su ${all.length} questa settimana (ore)${incoming ? ` · <b>${incoming} richiest${incoming === 1 ? 'a' : 'e'} di amicizia</b>` : ''} · <button type="button" class="linkbtn" data-fr-open>Apri Amici</button></p>`;
}

// Fitness degli ultimi 90 giorni: la mia linea e quella di un amico
function fitSvg(people) {
  const W = 340, H = 120, L = 22, B = 16, now = new Date(isoDay(Date.now()) + 'T12:00').getTime(), from = now - 90 * 864e5;
  const series = people.map(p => {
    const f = p.s?.fit, to = p.s?.fitTo ? new Date(p.s.fitTo + 'T12:00').getTime() : null;
    if (!Array.isArray(f) || !to) return null;
    return { p, pts: f.map((v, i) => [to - (f.length - 1 - i) * 864e5, v]).filter(([t, v]) => t >= from && v != null) };
  }).filter(x => x?.pts.length > 1);
  if (!series.length) return '<p class="hint">Nessun dato di fitness ancora.</p>';
  const vals = series.flatMap(x => x.pts.map(q => q[1])), lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10), hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
  const X = t => L + (t - from) / (now - from) * (W - L - 4), Y = v => 6 + (hi - v) / (hi - lo || 1) * (H - B - 10);
  const grid = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/><text x="0" y="${Y(v) + 3}">${Math.round(v)}</text>`).join('');
  const months = []; for (let d = new Date(from); d.getTime() <= now; d.setDate(d.getDate() + 1)) if (d.getDate() === 1) months.push(d.getTime());
  const mlab = months.map(t => `<text x="${X(t)}" y="${H - 2}">${new Date(t).toLocaleDateString('it-IT', { month: 'short' })}</text>`).join('');
  const lines = series.map(({ p, pts }) => `<polyline fill="none" stroke="${frColor(p)}" stroke-width="${p.me ? 2.5 : 2}" points="${pts.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>
    <circle cx="${X(pts[pts.length - 1][0])}" cy="${Y(pts[pts.length - 1][1])}" r="3" fill="${frColor(p)}"/>`).join('');
  return `<svg class="fr-fit" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Fitness degli ultimi 90 giorni"><g class="fr-grid">${grid}${mlab}</g>${lines}</svg>
    <div class="fr-leg">${series.map(({ p, pts }) => `<span><b style="color:${frColor(p)}">━</b> ${esc(shortName(p))} ${Math.round(pts[pts.length - 1][1])}</span>`).join('')}</div>`;
}

const PW = [[5, '5″'], [60, '1′'], [300, '5′'], [1200, '20′']];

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
// «Invita»: gli atleti che segui su intervals (chi usa KAIROS in cima) più chi si fa trovare per nome.
// Chi usa KAIROS: Invita (o Accetta / già amici); gli altri: il link con WhatsApp.
const FIND_MAX = 30;
// stessa ricerca del cloud: senza accenti, tutto attaccato o iniziale+cognome («GMorana» → Giuseppe Morana)
const nmNorm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function nameMatch(name, q) {
  const w = nmNorm(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean), qw = nmNorm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), qc = qw.join('');
  if (!qc) return true;
  if (!w.length) return false;
  if (qw.every(x => w.some(y => y.startsWith(x)))) return true;
  const c = [w.join(''), [...w].reverse().join('')];
  w.forEach((a, i) => w.forEach((b, j) => { if (i !== j) c.push(a[0] + b); }));
  return c.some(x => x.includes(qc));
}
export function findResHtml({ q = '', res = null, icu = null, err = '', icuErr = '' } = {}) {
  const ql = q.trim().toLowerCase(), letters = ql.replace(/[^\p{L}\p{N}]/gu, '').length;
  const fromIcu = (icu || []).filter(p => nameMatch(p.name, ql));
  const seen = new Set(fromIcu.map(p => p.id));
  const all = [...fromIcu, ...(res || []).filter(p => !seen.has(p.id)).map(p => ({ ...p, kairos: true }))]
    .sort((a, b) => (b.kairos - a.kairos) || String(a.name || '').localeCompare(String(b.name || ''), 'it'));
  const btn = p => !p.kairos ? '<button type="button" class="fr-wa-s" data-fr-invite title="Non usa KAIROS: mandagli il link">📲 Invita</button>'
    : p.state === 'ok' ? '<span class="fr-st">Già amici</span>'
      : p.state === 'out' ? '<span class="fr-st">Richiesta inviata</span>'
        : p.state === 'in' ? `<button type="button" class="primary" data-fr-acc="${esc(p.id)}">Accetta</button>`
          : `<button type="button" class="primary" data-fr-ask="${esc(p.id)}">Invita</button>`;
  const row = p => `<div class="fr-row">${av(p)}<div class="fr-nm"><b>${esc(p.name || p.id)}</b><small>${p.kairos ? 'usa KAIROS' : 'non usa ancora KAIROS'}</small></div>${btn(p)}</div>`;
  const msg = [];
  if (err) msg.push(`<p class="fr-err">${esc(err)}</p>`);
  if (icu === null && !icuErr) msg.push('<p class="hint">Carico gli atleti che segui su intervals…</p>');
  if (icuErr) msg.push(`<p class="hint">${esc(icuErr)}</p>`);
  if (Array.isArray(icu) && !icu.length && !icuErr) msg.push('<p class="hint">intervals non mi passa nessun atleta che segui (lo fa solo per chi l\'ha permesso). Cercalo per nome o mandagli il link.</p>');
  if (!all.length && ql) msg.push(`<p class="hint">${letters < 3 ? 'Nessuno tra chi segui: scrivi almeno 3 lettere per cercare tra chi usa KAIROS.' : 'Nessuno con questo nome. Mandagli il link con WhatsApp qui sotto.'}</p>`);
  const head = all.length && !ql ? '<div class="fr-sub">Atleti che segui su intervals</div>' : '';
  const more = all.length > FIND_MAX ? `<p class="hint">…e altri ${all.length - FIND_MAX}: scrivi il nome.</p>` : '';
  return msg.join('') + head + all.slice(0, FIND_MAX).map(row).join('') + more;
}
function findHtml(find) {
  if (!find?.open) return '';
  return `<div class="fr-find">
    <input id="frFindQ" type="search" placeholder="Cerca per nome, es. Luca" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(find.q || '')}">
    <div id="frFindRes">${findResHtml(find)}</div>
    <button type="button" class="fr-wa" data-fr-invite>Non lo trovi? Invia con WhatsApp 📲</button>
    <p class="hint">Trovi chi segui su intervals e chi usa KAIROS (tranne chi ha spento «Fammi trovare per nome»).</p></div>`;
}
export function friendsPageHtml({ me, code, friends, incoming, outgoing, metric = 'h', cmp, unit = 'w', share, err, push, find, findable }) {
  const people = [me, ...friends];
  const reqs = incoming.map(p => `<div class="fr-req">${av(p)}<div class="fr-nm"><b>${esc(p.name || p.id)}</b><small>vuole essere tuo amico</small></div>
      <button type="button" data-fr-rej="${esc(p.id)}">Rifiuta</button><button type="button" class="primary" data-fr-acc="${esc(p.id)}">Accetta</button></div>`).join('');
  const outs = outgoing.length ? `<p class="hint">In attesa che accettino: ${outgoing.map(p => `${esc(p.name || p.id)} <button type="button" class="linkbtn" data-fr-del="${esc(p.id)}" data-fr-what="la richiesta a">annulla</button>`).join(' · ')}</p>` : '';
  const top = `<div class="card fr-card">
    <div class="fr-code"><div><div class="hint">Il tuo codice amico</div><span class="fr-cd">${esc(code || '…')}</span></div>
      <button type="button" class="primary${find?.open ? ' on' : ''}" data-fr-find aria-expanded="${find?.open ? 'true' : 'false'}">Invita 👥</button></div>
    <label class="fr-sw fr-findme"><input type="checkbox" data-fr-findable${findable ? ' checked' : ''}> Fammi trovare per nome</label>
    ${findHtml(find)}
    <form class="fr-add" data-fr-form><input id="frCode" placeholder="Codice amico, es. K7P-42X" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="7" inputmode="text" enterkeyhint="send"><button type="submit">Aggiungi</button></form>
    ${err ? `<p class="fr-err">${esc(err)}</p>` : ''}${outs}</div>`;
  const inbox = incoming.length ? `<div class="card fr-reqs"><h3>📨 Richieste di amicizia <span class="nav-bdg">${incoming.length}</span></h3>${reqs}</div>` : '';
  if (!friends.length) {
    return `${inbox}${top}<div class="card"><p class="hint">Ancora nessun amico: tocca <b>Invita</b> per trovarlo.</p></div>${pushHtml(push)}${shareHtml(share, findable)}`;
  }
  const M = METRICS[metric] || METRICS.h, rk = ranked(people, metric), max = Math.max(1, ...rk.map(p => M.val(weekOf(p))));
  const week = `<div class="card"><div class="fr-head"><h3>🏆 Settimana</h3><div class="seg mini">${Object.entries(METRICS).map(([k, x]) => `<button type="button" data-fr-metric="${k}" class="${k === metric ? 'on' : ''}">${x.lbl}</button>`).join('')}</div></div>
    ${rk.map((p, i) => { const w = weekOf(p), v = M.val(w); return `<div class="fr-lb${p.me ? ' me' : ''}"><b>${i + 1}</b>${av(p)}<div class="fr-bw"><span>${esc(shortName(p))}</span><i style="width:${Math.round(v / max * 100)}%;--c:${frColor(p)}"></i></div><span class="fr-num">${w ? M.fmt(v) : '–'}</span></div>`; }).join('')}
    <p class="hint">Da lunedì a oggi. «–»: non ha ancora aperto KAIROS questa settimana.</p></div>`;
  const other = friends.find(f => f.id === cmp) || friends[0];
  const fit = `<div class="card"><div class="fr-head"><h3>📈 Fitness · 90 giorni</h3><select data-fr-cmp aria-label="Confronta con">${friends.map(f => `<option value="${esc(f.id)}"${f === other ? ' selected' : ''}>Tu e ${esc(shortName(f))}</option>`).join('')}</select></div>
    ${fitSvg([me, other])}</div>`;
  const wkg = unit === 'wkg';
  const pv = (p, s) => { const w = p.s?.pw?.[s]; if (!w) return null; return wkg ? (p.s.kg ? w / p.s.kg : null) : w; };
  const best = Object.fromEntries(PW.map(([s]) => [s, Math.max(...people.map(p => pv(p, s) ?? 0))]));
  const pw = `<div class="card"><div class="fr-head"><h3>⚡ Potenza migliore · 90 gg</h3><div class="seg mini"><button type="button" data-fr-unit="w" class="${wkg ? '' : 'on'}">W</button><button type="button" data-fr-unit="wkg" class="${wkg ? 'on' : ''}">W/kg</button></div></div>
    <table class="fr-pw"><tr><th></th>${PW.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    ${people.map(p => `<tr><td>${p.me ? '<b>Tu</b>' : esc(shortName(p))}</td>${PW.map(([s]) => { const v = pv(p, s); return `<td${v && v === best[s] && people.length > 1 ? ' class="fr-best"' : ''}>${v == null ? (wkg && p.s?.pw?.[s] ? '🔒' : '–') : wkg ? v.toFixed(1).replace('.', ',') : Math.round(v)}</td>`; }).join('')}</tr>`).join('')}</table>
    <p class="hint">${wkg ? 'W/kg solo per chi condivide il peso (🔒 per gli altri).' : 'In verde il migliore di ogni durata.'}</p></div>`;
  const hs = people.filter(p => p.s?.ready != null || p.s?.hrv != null || p.s?.rhr != null), locked = people.filter(p => !hs.includes(p));
  const health = `<div class="card"><h3>❤️ Come stanno oggi</h3>
    ${hs.map(p => `<div class="fr-row">${av(p)}<div class="fr-nm"><b>${esc(shortName(p))}</b><small>${[p.s.hrv ? `HRV ${Math.round(p.s.hrv)} ms` : '', p.s.rhr ? `FC a riposo ${Math.round(p.s.rhr)}` : ''].filter(Boolean).join(' · ') || '–'}</small></div>${pill(p)}</div>`).join('')}
    ${locked.length ? `<p class="hint">🔒 Non condividono come stanno: ${locked.map(p => esc(shortName(p))).join(', ')}</p>` : ''}</div>`;
  const today = new Date(isoDay(Date.now()) + 'T12:00').getTime();
  const goals = people.map(p => ({ p, g: p.s?.goal })).filter(x => x.g?.date && new Date(x.g.date + 'T12:00').getTime() >= today)
    .sort((a, b) => a.g.date.localeCompare(b.g.date));
  const gl = `<div class="card"><h3>🎯 Obiettivi</h3>${goals.length ? goals.map(({ p, g }) => `<div class="fr-row${p.me ? ' me' : ''}">${av(p)}<div class="fr-nm"><b>${esc(g.name || 'Gara')}</b><small>${esc(shortName(p))} · ${new Date(g.date + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}</small></div>
      <span class="fr-num">${Math.round((new Date(g.date + 'T12:00').getTime() - today) / 864e5)} gg</span></div>`).join('') : '<p class="hint">Nessuna gara obiettivo in arrivo.</p>'}</div>`;
  const list = `<div class="card"><h3>👥 I tuoi amici</h3>${friends.map(f => `<div class="fr-row">${av(f)}<div class="fr-nm"><b>${esc(f.name || f.id)}</b><small>${f.updated ? `dati del ${new Date(f.updated).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : 'nessun dato ancora'}</small></div>
      <button type="button" class="linkbtn danger-link" data-fr-del="${esc(f.id)}" data-fr-what="dagli amici">Togli</button></div>`).join('')}</div>`;
  return inbox + top + week + fit + pw + health + gl + list + pushHtml(push) + shareHtml(share, findable);
}

// Notifiche su questo dispositivo: richieste ricevute e accettate
function pushHtml(p) {
  if (!p) return '';
  const body = !p.supported
    ? (p.ios ? '<p class="hint">Su iPhone e iPad arrivano solo con KAIROS sulla schermata Home: in Safari tocca Condividi → Aggiungi alla schermata Home, poi apri KAIROS da lì.</p>'
      : '<p class="hint">Questo browser non riceve notifiche.</p>')
    : `<label class="fr-sw"><input type="checkbox" data-fr-push${p.on ? ' checked' : ''}${p.busy ? ' disabled' : ''}> Avvisami quando qualcuno mi chiede l'amicizia o accetta la mia</label>
      ${p.denied ? '<p class="hint">Notifiche bloccate per KAIROS: riattivale nelle impostazioni del telefono o del browser.</p>' : ''}
      ${p.on ? '<button type="button" class="linkbtn" data-fr-ptest>Manda una prova</button>' : ''}
      ${p.test ? `<p class="fr-ptest"><b>Prova</b>: ${esc(p.test)}</p>` : ''}${p.diag ? `<p class="hint">Questo dispositivo: ${esc(p.diag)}</p>` : ''}
      <p class="hint">Vale per questo dispositivo: accendile su ognuno dove le vuoi.</p>`;
  return `<div class="card"><h3>🔔 Notifiche</h3>${body}</div>`;
}

function shareHtml(share, findable) {
  const sw = (attr, on, l) => `<label class="fr-sw"><input type="checkbox" ${attr}${on ? ' checked' : ''}> ${l}</label>`;
  return `<div class="card"><h3>🔐 Privacy</h3>
    ${sw('data-fr-share="health"', share.health, 'Mostra come sto oggi (Readiness, HRV, FC)')}
    ${sw('data-fr-share="kg"', share.kg, 'Mostra il peso (W/kg)')}
    <a class="fr-priv" href="privacy.html" target="_blank" rel="noopener">Cosa vedono gli amici ›</a></div>`;
}
