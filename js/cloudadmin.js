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
  const rows = users.map(u => `<button type="button" class="ca-u${open === u.id ? ' on' : ''}" data-cu="${esc(u.id)}">
      <span class="ca-n"><b>${esc(u.name || u.id)}</b><small>${esc(u.device || '')}${u.version ? ` · ${esc(u.version)}` : ''}</small></span>
      <span class="ca-w">${when(u.last_seen)}</span><span class="ca-c">${u.n30 || 0}</span></button><div class="ca-det" data-cd="${esc(u.id)}"${open === u.id ? '' : ' hidden'}></div>`).join('');
  return `<div class="ca-h"><span>utente</span><span>ultimo accesso</span><span>accessi 30 gg</span></div>${rows}`;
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
  return `<div class="ca-sec"><h4>🎯 Obiettivo</h4>${goalHtml(p.goal)}</div>
    <div class="ca-sec"><h4>📅 Piano</h4>${planRows.length ? `<dl class="ca-dl">${planRows.map(([k, n]) => `<dt>${k}</dt><dd>${n}</dd>`).join('')}</dl>` : '<p class="hint">Nessuna modifica da oggi in poi.</p>'}</div>
    <div class="ca-sec"><h4>📊 Uso dell'app</h4>${usageHtml(r.usage)}</div>
    <div class="ca-sec"><h4>⚙️ Altro</h4><dl class="ca-dl">
      <dt>FTP</dt><dd>${p.ftp ? `${p.ftp} W` : '–'}</dd>
      <dt>Accesso a intervals</dt><dd>${p.login === 'oauth' ? 'Accedi con intervals' : p.login === 'chiave' ? 'chiave API' : '–'}</dd>
      <dt>Tema</dt><dd>${esc({ auto: 'automatico', light: 'chiaro', dark: 'scuro' }[p.theme] || 'automatico')}</dd>
      <dt>Schede in Dashboard</dt><dd>${Array.isArray(p.dashCards) ? p.dashCards.length : 'predefinite'}</dd>
      <dt>Impostazioni inviate</dt><dd>${when(r.prefs?.updated)}</dd>
      <dt>Primo accesso</dt><dd>${when(r.user?.created)}</dd></dl></div>
    <div class="ca-sec"><h4>🕑 Ultimi accessi</h4>${acc ? `<ul class="ca-acc">${acc}</ul>` : '<p class="hint">Nessuno.</p>'}</div>`;
}
