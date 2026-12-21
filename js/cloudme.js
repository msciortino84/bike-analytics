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
