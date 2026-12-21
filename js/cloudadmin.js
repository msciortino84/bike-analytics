// KAIROS Cloud – vista dell'amministratore (in Impostazioni): utenti, accessi, impostazioni di KAIROS e uso dell'app.
// Solo lettura: niente si cambia negli account degli altri.
import { GOAL_TYPES, GOAL_STYLES } from './plan.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const D = 864e5;
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const hm = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
// «oggi 09:12», «ieri 21:40», «mar 15 dic», «3 mar 2025»
export function when(t) {
  if (!t) return '–';
  const d = Math.round((sod(Date.now()) - sod(t)) / D);
  if (d === 0) return `oggi ${hm(t)}`;
  if (d === 1) return `ieri ${hm(t)}`;
  const o = d < 300 ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
  return new Date(t).toLocaleDateString('it-IT', o).replace(/\./g, '');
}
const dIt = s => (s ? new Date(s + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const WD = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
const TAB = { dash: 'Dashboard', ana: 'Analisi', plan: 'Piano', cal: 'Calendario', acts: 'Attività', set: 'Impostazioni', detail: 'Dettaglio uscita' };

// Elenco utenti: una riga per utente, toccandola si apre il dettaglio
export function usersHtml(users, open = null) {
  if (!users.length) return '<p class="hint">Ancora nessun utente.</p>';
  const rows = users.map(u => { const sy = syncState(u.diag);
    return `<button type="button" class="ca-u${open === u.id ? ' on' : ''}" data-cu="${esc(u.id)}">
      <span class="ca-n"><b>${u.ready != null ? `<i class="ca-dot" style="--c:${readyCol(u.ready)}" title="Readiness">${Math.round(u.ready)}</i>` : ''}${esc(u.name || u.id)}</b><small>${esc(u.device || '')}${u.version ? ` · ${esc(u.version)}` : ''}</small></span>
      <span class="ca-w">${when(u.last_seen)}</span><span class="ca-s" style="--c:${sy.c}" title="${esc(sy.t)}">${sy.i}</span><span class="ca-c">${u.n30 || 0}</span></button><div class="ca-det" data-cd="${esc(u.id)}"${open === u.id ? '' : ' hidden'}></div>`; }).join('');
  return `<div class="ca-h"><span>utente</span><span>ultimo accesso</span><span>sinc.</span><span>accessi 30 gg</span></div>${rows}`;
}

const readyCol = s => (s >= 70 ? '#1f9d55' : s >= 50 ? '#d98a00' : '#d64545');
// Stato della sincronizzazione in breve: ✓ verde (oggi o ieri), ! arancio (2–6 giorni o errore dopo l'ultima riuscita),
// ✕ rosso (da una settimana o mai)
function syncState(d) {
  if (!d) return { i: '–', c: 'var(--muted)', t: 'nessun dato' };
  const age = d.lastSync ? (Date.now() - d.lastSync) / D : Infinity, errAfter = d.err && (!d.lastSync || d.err.at > d.lastSync);
  if (age >= 7) return { i: '✕', c: '#d64545', t: d.lastSync ? `ultima sincronizzazione ${when(d.lastSync)}` : 'mai sincronizzato' };
  if (age >= 2 || errAfter) return { i: '!', c: '#d98a00', t: errAfter ? `errore: ${d.err.msg}` : `ultima sincronizzazione ${when(d.lastSync)}` };
  return { i: '✓', c: '#1f9d55', t: `ultima sincronizzazione ${when(d.lastSync)}` };
}
const dShort = s => (s ? new Date(s + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }).replace('.', '') : '–');
// Sincronizzazione: quando è riuscita, l'ultimo errore, uscite e benessere che arrivano
function syncHtml(r) {
  const d = r.diag?.data;
  if (!d) return '<p class="hint">Ancora nessun dato (arriva dopo la prima sincronizzazione con la versione nuova).</p>';
  const sy = syncState(d), errAfter = d.err && (!d.lastSync || d.err.at > d.lastSync);
  const w = (lbl, x) => [lbl, x?.n ? `<span style="color:${x.n >= 20 ? '#1f9d55' : x.n >= 8 ? '#d98a00' : '#d64545'}">${x.n}/28 giorni</span> · ultimo ${dShort(x.last)}` : '<span style="color:#d64545">non arriva</span>'];
  const rows = [
    ['Ultima riuscita', `<span style="color:${sy.c}">${d.lastSync ? when(d.lastSync) : 'mai'}</span>`],
    d.err && [errAfter ? '⚠️ Errore dopo' : 'Ultimo errore (poi risolto)', `${when(d.err.at)} · ${esc(d.err.msg)}${d.err.net ? ' (rete o proxy)' : ''}`],
    ['Uscite', `${d.rides} · ultima ${dShort(d.lastRide)}`],
    w('Sonno', d.sleep), w('HRV', d.hrv), w('FC a riposo', d.rhr),
    ['Readiness', d.ready ? 'calcolata' : '<span style="color:#d64545">non calcolata (mancano dati)</span>'],
    ['Collegamento', `${d.login === 'oauth' ? 'Accedi con intervals' : d.login === 'chiave' ? 'chiave API' : '–'}${d.proxy ? ' · con proxy' : ''}`],
    ['Dispositivo', `${esc(d.device || '–')} · ${esc(d.version || '')} · inviato ${when(r.diag.updated)}`],
  ].filter(Boolean);
  return `<dl class="ca-dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
// Mini grafico di 28 giorni (punti mancanti = buchi), con l'ultimo valore. Il pallino finale è un tratto
// di lunghezza zero con le punte tonde: resta rotondo anche quando il grafico si allarga (PC)
function spark(vals, col, fmt) {
  const pts = vals.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (!pts.length) return '<span class="hint">–</span>';
  const lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), W = 120, H = 28, n = Math.max(1, vals.length - 1);
  const x = i => (i / n * W).toFixed(1), y = v => (hi === lo ? H / 2 : H - 3 - (v - lo) / (hi - lo) * (H - 6)).toFixed(1);
  let path = '', prev = -2;
  for (const [i, v] of pts) { path += `${i === prev + 1 ? 'L' : 'M'}${x(i)} ${y(v)}`; prev = i; }
  const [li, lv] = pts[pts.length - 1];
  return `<svg class="ca-sp" viewBox="-2 0 ${W + 4} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/><path d="M${x(li)} ${y(lv)}h0" stroke="${col}" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg><b>${fmt(lv)}</b>`;
}
// Come sta: ultimi 28 giorni di Readiness, sonno, HRV, FC a riposo (con il consenso) e Forma
function healthHtml(days) {
  const l = (days || []).slice(-28);
  if (!l.length) return '<p class="hint">Nessun valore.</p>';
  const col = k => l.map(d => d[k]), shared = l.some(d => d.ready != null || d.hrv != null || d.rhr != null || d.sleep != null);
  const tsb = l.map(d => (d.ctl != null && d.atl != null ? d.ctl - d.atl : null));
  const row = (lbl, vals, c, f) => `<div class="ca-hr"><span>${lbl}</span>${spark(vals, c, f)}</div>`;
  return (shared ? row('Readiness', col('ready'), '#2f6fde', v => Math.round(v)) + row('Sonno', col('sleep'), '#7a5cc7', v => `${Math.floor(v)}h${String(Math.round(v % 1 * 60)).padStart(2, '0')}`)
      + row('HRV', col('hrv'), '#1f9d55', v => `${Math.round(v)} ms`) + row('FC a riposo', col('rhr'), '#d64545', v => `${Math.round(v)} bpm`)
    : '<p class="hint">🔒 Readiness, sonno, HRV e FC a riposo: l\'atleta non li condivide.</p>')
    + row('Fitness', col('ctl'), '#2f6fde', v => Math.round(v)) + row('Forma', tsb, '#d98a00', v => Math.round(v));
}

// Obiettivo così com'è impostato nella scheda Obiettivo
function goalHtml(g) {
  if (!g) return '<p class="hint">Nessun obiettivo.</p>';
  const Y = g.season === 'year';
  const days = Array.isArray(g.days) && g.days.length
    ? WD.map((x, i) => { const on = g.days.includes(i), m = g.mode?.[i]; return `<i class="ca-d${on ? ` ${m === 'in' ? 'in' : m === 'out' ? 'out' : 'on'}` : ''}" title="${on ? (m === 'in' ? 'rulli' : m === 'out' ? 'fuori' : 'sì') : 'riposo'}">${x}</i>`; }).join('')
    : '<span class="hint">dalle abitudini</span>';
  const rows = [
    ['Stagione', Y ? 'Anno a periodi' : 'Dalla gara'],
    !Y && ['Gara', `${esc(g.name || '–')} · ${dIt(g.date)}`],
    Y && g.yGoal?.date && ['Gara obiettivo', `${esc(g.yGoal.name || '–')} · ${dIt(g.yGoal.date)}`],
    !Y && ['Tipo', esc(GOAL_TYPES[g.type || ''] || g.type || 'Generico')],
    ['Stile', esc(GOAL_STYLES[g.style || 'balanced'] || g.style)],
    !Y && g.ctl && ['Fitness voluta', g.ctl],
    ['Ore a settimana', g.hours > 0 ? `${String(g.hours).replace('.', ',')} h` : 'automatico'],
    g.hoursEnd > 0 && ['Ultimi 3 mesi', `fino a ${String(g.hoursEnd).replace('.', ',')} h`],
    ['Giorni', `<span class="ca-days">${days}</span>`],
    ['Mesociclo', g.cycle === 'auto' ? `automatico${g.autoNow ? ` (${g.autoNow})` : ''}` : esc(g.cycle || '3+1')],
    ['Corpo libero', g.strength === false ? 'no' : 'sì'],
    ['Scarico', g.dlEasy ? 'tutto facile' : 'con richiami leggeri'],
    ['Inizio', dIt(g.start)],
  ].filter(Boolean);
  return `<dl class="ca-dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}

// Uso dell'app: somma dei dispositivi (contatori dall'inizio di ognuno)
function usageHtml(list) {
  if (!list?.length) return '<p class="hint">Nessun dato d\'uso.</p>';
  const tot = {};
  for (const u of list) for (const [k, v] of Object.entries(u.data || {})) if (k !== 'since' && typeof v === 'number') tot[k] = (tot[k] || 0) + v;
  const since = Math.min(...list.map(u => u.data?.since || u.since || Date.now()));
  const tabs = Object.entries(TAB).map(([k, l]) => [l, tot[k === 'detail' ? 'detail' : 'tab_' + k] || 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...tabs.map(([, n]) => n));
  const bars = tabs.map(([l, n]) => `<div class="ca-bar"><span>${l}</span><i style="width:${Math.max(3, Math.round(n / max * 100))}%"></i><b>${n}</b></div>`).join('');
  const acts = [['Sincronizzazioni', tot.sync], ['Allenamenti confermati (OK)', tot.ok], ['Caricati su intervals', tot.upload], ['Modificati nel Piano', tot.edit],
    ['Workout in calendario modificati', tot.wkedit], ['🏠/🌳 scelti', tot.io], ['Scarichi anticipati', tot.deload]].filter(([, n]) => n > 0);
  return `<p class="hint">Dal ${when(since)} · ${list.length === 1 ? '1 dispositivo' : `${list.length} dispositivi`}: ${list.map(u => esc(u.device || '?')).join(', ')}</p>
    ${bars ? `<div class="ca-bars">${bars}</div>` : ''}
    ${acts.length ? `<dl class="ca-dl">${acts.map(([k, n]) => `<dt>${k}</dt><dd>${n}</dd>`).join('')}</dl>` : '<p class="hint">Nessuna azione nel Piano.</p>'}`;
}

// Dettaglio di un utente: obiettivo, Piano, uso, schede, ultimi accessi
export function userHtml(r) {
  const p = r.prefs?.data || {};
  const pl = p.plan || {};
  const planRows = [['Settimana: giorni modificati', pl.mod], ['Confermati (OK)', pl.ok], ['Già caricati', pl.sent], ['«Non posso»', pl.skip], ['🏠/🌳 scelti', pl.io],
    ['Scarichi anticipati (anno)', (p.deloads || []).length], ['Carichi al posto dello scarico', (p.noDeloads || []).length]].filter(([, n]) => n > 0);
  const acc = (r.access || []).map(a => `<li><b>${when(a.at)}</b> ${esc(a.device || '')}${a.version ? ` · ${esc(a.version)}` : ''}${a.country ? ` · ${esc(a.country)}` : ''}${a.kind === 'login' ? ' · <em>primo accesso</em>' : ''}</li>`).join('');
  return `<div class="ca-sec"><h4>🔄 Sincronizzazione</h4>${syncHtml(r)}</div>
    <div class="ca-sec"><h4>❤️ Come sta · 28 giorni</h4>${healthHtml(r.days)}</div>
    <div class="ca-sec"><h4>🎯 Obiettivo</h4>${goalHtml(p.goal)}</div>
    <div class="ca-sec"><h4>📅 Piano</h4>${planRows.length ? `<dl class="ca-dl">${planRows.map(([k, n]) => `<dt>${k}</dt><dd>${n}</dd>`).join('')}</dl>` : '<p class="hint">Nessuna modifica da oggi in poi.</p>'}</div>
    <div class="ca-sec"><h4>📊 Uso dell'app</h4>${usageHtml(r.usage)}</div>
    <div class="ca-sec"><h4>⚙️ Altro</h4><dl class="ca-dl">
      <dt>FTP</dt><dd>${p.ftp ? `${p.ftp} W` : '–'}</dd>
      <dt>Accesso a intervals</dt><dd>${p.login === 'oauth' ? 'Accedi con intervals' : p.login === 'chiave' ? 'chiave API' : '–'}</dd>
      <dt>Tema</dt><dd>${esc({ auto: 'automatico', light: 'chiaro', dark: 'scuro' }[p.theme] || 'automatico')}</dd>
      <dt>Schede in Dashboard</dt><dd>${Array.isArray(p.dashCards) ? p.dashCards.length : 'predefinite'}</dd>
      <dt>Impostazioni inviate</dt><dd>${when(r.prefs?.updated)}</dd>
      ${r.user?.first && r.user.first < r.user.created ? `<dt>Usa KAIROS da</dt><dd>${new Date(r.user.first).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })} (stima)</dd>` : ''}
      <dt>Primo accesso a Kloud</dt><dd>${when(r.user?.created)}</dd></dl></div>
    <div class="ca-sec"><h4>🕑 Ultimi accessi</h4>${acc ? `<ul class="ca-acc">${acc}</ul>` : '<p class="hint">Nessuno.</p>'}</div>`;
}
