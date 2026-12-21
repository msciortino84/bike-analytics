// KAIROS Cloud per ogni utente: i miei dispositivi, segnala un problema; per l'amministratore le segnalazioni di tutti.
import { when } from './cloudadmin.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const devIcon = d => (/iPhone|Android/.test(d || '') ? '📱' : /iPad/.test(d || '') ? '📲' : '💻');

// I miei dispositivi: questo in cima, poi dal più recente
export function devicesHtml(list) {
  if (!list?.length) return '<p class="hint">Nessun dispositivo collegato.</p>';
  const rows = [...list].sort((a, b) => (b.me - a.me) || (b.last_seen - a.last_seen)).map(d => `<div class="cm-row">
    <span class="cm-ic">${devIcon(d.device)}</span>
    <div class="cm-nm"><b>${esc(d.device || 'Dispositivo')}${d.me ? ' <span class="cm-tag">questo</span>' : ''}</b>
      <small>Ultimo uso ${when(d.last_seen)}${d.version ? ` · ${esc(d.version)}` : ''}${d.push ? ' · 🔔 notifiche' : ''}</small></div>
    ${d.me ? '' : `<button type="button" class="cm-btn" data-cm-drop="${esc(d.id)}">Disconnetti</button>`}</div>`).join('');
  return rows;
}

// I miei ultimi accessi: quando, da dove (dispositivo, versione, paese)
const country = c => { try { return new Intl.DisplayNames(['it'], { type: 'region' }).of(c); } catch { return c; } };
export function accessHtml(list) {
  if (!list?.length) return '<p class="hint">Nessun accesso registrato.</p>';
  return list.map(a => `<div class="cm-row"><span class="cm-ic">${devIcon(a.device)}</span>
    <div class="cm-nm"><b>${when(a.at)}${a.me ? ' <span class="cm-tag">questo</span>' : ''}</b>
      <small>${[esc(a.device || 'Dispositivo'), a.version && esc(a.version), a.country && esc(country(a.country)), a.login && 'primo accesso'].filter(Boolean).join(' · ')}</small></div></div>`).join('')
    + '<p class="hint" style="margin-top:8px">Un accesso che non riconosci? Disconnetti quel dispositivo qui sopra.</p>';
}

// Segnala un problema: il modulo e le mie segnalazioni con la risposta
export function bugHtml({ reports = null, err = '', sent = false } = {}) {
  const st = r => (r.done ? '<span class="cm-st ok">Risolta</span>' : '<span class="cm-st">Aperta</span>');
  const list = reports == null ? '<p class="hint">Caricamento…</p>' : !reports.length ? '' : `<h3 class="cm-h">Le tue segnalazioni</h3>${reports.map(r => `<div class="cm-rep${r.done ? ' done' : ''}">
      <div class="cm-rh"><small>${when(r.created)}</small>${st(r)}</div><p>${esc(r.text)}</p>
      ${r.reply ? `<div class="cm-reply"><small>Risposta · ${when(r.replied)}</small>${esc(r.reply)}</div>` : ''}</div>`).join('')}`;
  return `<div class="card"><h3>💬 Segnala un problema</h3>
    <form class="cm-form" data-cm-bug><textarea id="cmBugText" rows="4" maxlength="1000" placeholder="Cosa non funziona? Es. «la sincronizzazione si ferma»"></textarea>
    <div class="cm-fr"><small class="hint">Arriva all'amministratore insieme al dispositivo e alla versione dell'app.</small><button type="submit" class="primary">Invia</button></div></form>
    ${err ? `<p class="fr-err">${esc(err)}</p>` : ''}${sent ? '<p class="cm-ok">✓ Inviata: riceverai una notifica quando c\'è una risposta.</p>' : ''}</div>
    ${list ? `<div class="card">${list}</div>` : ''}`;
}

// Amministratore: tutte le segnalazioni, prima le aperte
export function reportsHtml(reports, err = '') {
  if (err) return `<div class="card"><p class="fr-err">${esc(err)}</p></div>`;
  if (!reports) return '<div class="card"><p class="hint">Caricamento…</p></div>';
  if (!reports.length) return '<div class="card"><p class="hint">Nessuna segnalazione.</p></div>';
  const open = reports.filter(r => !r.done), done = reports.filter(r => r.done);
  const one = r => `<div class="cm-rep${r.done ? ' done' : ''}">
      <div class="cm-rh"><b>${esc(r.name || r.user_id)}</b><small>${when(r.created)} · ${esc(r.device || '')}${r.version ? ` · ${esc(r.version)}` : ''}</small></div>
      <p>${esc(r.text)}</p>
      ${r.reply ? `<div class="cm-reply"><small>Tua risposta · ${when(r.replied)}</small>${esc(r.reply)}</div>` : ''}
      <form class="cm-ans" data-cm-ans="${r.id}"><input type="text" maxlength="1000" placeholder="${r.reply ? 'Nuova risposta' : 'Rispondi'}…" aria-label="Risposta"><button type="submit">Invia</button>
        <button type="button" class="cm-btn" data-cm-done="${r.id}" data-v="${r.done ? 0 : 1}">${r.done ? 'Riapri' : '✓ Risolta'}</button></form></div>`;
  return `${open.length ? `<div class="card"><h3>Aperte · ${open.length}</h3>${open.map(one).join('')}</div>` : '<div class="card"><p class="hint">Nessuna segnalazione aperta 👍</p></div>'}
    ${done.length ? `<div class="card"><h3>Risolte</h3>${done.map(one).join('')}</div>` : ''}`;
}

// Notifiche su questo dispositivo: amicizie, risposte alle segnalazioni (all'amministratore: segnalazioni nuove)
export function pushHtml(p, admin = false) {
  if (!p) return '';
  const body = !p.supported
    ? (p.ios ? '<p class="hint">Su iPhone e iPad arrivano solo con KAIROS sulla schermata Home: in Safari tocca Condividi → Aggiungi alla schermata Home, poi apri KAIROS da lì.</p>'
      : '<p class="hint">Questo browser non riceve notifiche.</p>')
    : `<label class="fr-sw"><input type="checkbox" data-fr-push${p.on ? ' checked' : ''}${p.busy ? ' disabled' : ''}><span>Ricevi le notifiche<small>${admin ? 'Amicizie e nuove segnalazioni' : 'Amicizie e risposte alle tue segnalazioni'} · solo su questo dispositivo</small></span></label>
      ${p.denied && !p.on ? '<p class="hint">Notifiche bloccate per KAIROS: riattivale nelle impostazioni del telefono o del browser.</p>' : ''}
      ${p.on ? `<div class="pu-row">${!p.diag ? '<span class="pu-st">Controllo…</span>' : p.diag.issue ? `<span class="pu-st warn">${esc(p.diag.issue)}</span>` : '<span class="pu-st ok">Attive</span>'}
        <button type="button" class="pu-test" data-fr-ptest>Invia notifica test</button></div>
      ${p.test ? `<p class="pu-res ${p.test.ok ? 'ok' : 'warn'}">${p.test.ok ? '✓' : '✕'} ${esc(p.test.t)}</p>` : ''}
      ${p.diag ? `<details class="pu-diag"><summary>Dettagli</summary>${esc(p.diag.text)}</details>` : ''}` : ''}`;
  return `<div class="card"><h3>Notifiche</h3>${body}</div>`;
}

// Sincronizzazione con intervals di questo dispositivo: quando è riuscita, l'errore se dopo, uscite e benessere
const dShort = s => (s ? new Date(s + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }).replace('.', '') : '–');
export function syncMeHtml(d) {
  const errAfter = d.err && (!d.lastSync || d.err.at > d.lastSync);
  const age = d.lastSync ? (Date.now() - d.lastSync) / 864e5 : Infinity;
  const c = age >= 7 ? '#d64545' : age >= 2 || errAfter ? '#d98a00' : '#1f9d55';
  const n = (l, x) => x && `${l} <span style="color:${x.n >= 20 ? '#1f9d55' : x.n >= 8 ? '#d98a00' : '#d64545'}">${x.n}</span>`;
  const rows = [
    ['Ultima riuscita', `<span style="color:${c}">${d.lastSync ? when(d.lastSync) : 'mai'}</span>`],
    errAfter && ['Ultimo tentativo', `<span style="color:#c2410c">${when(d.err.at)} · ${esc(d.err.msg)}${d.err.net ? ' (rete)' : ''}</span>`],
    d.rides != null && ['Uscite', d.rides ? `${d.rides} · ultima ${dShort(d.lastRide)}` : 'nessuna'],
    d.sleep && ['Giorni con dati · 28', [n('Sonno', d.sleep), n('HRV', d.hrv), n('FC', d.rhr)].filter(Boolean).join(' · ')],
  ].filter(Boolean);
  return `<dl class="ca-dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
