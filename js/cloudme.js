// KAIROS Cloud per ogni utente: i miei dispositivi, segnala un problema; per l'amministratore le segnalazioni di tutti.
import { when } from './cloudadmin.js';
import { ico } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Nuvola di Kloud a solo contorno, con il tratto e i colori dell'anello di KAIROS
let klN = 0;
export function kloudIco(cls = 'kl-ico') {
  const id = `kl${++klN}`;
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#1f9d55"/><stop offset=".25" stop-color="#2f6fde"/><stop offset=".5" stop-color="#7b3fbf"/><stop offset=".75" stop-color="#d64545"/><stop offset="1" stop-color="#d98a00"/></linearGradient></defs><path d="M28 76H74A17 17 0 0 0 74 42A25 25 0 0 0 27 40A18 18 0 0 0 28 76Z" fill="none" stroke="url(#${id})" stroke-width="9" stroke-linejoin="round"/></svg>`;
}
const devIcon = d => ico(/iPhone|Android/.test(d || '') ? 'telefono' : /iPad/.test(d || '') ? 'tablet' : 'pc');

// I miei dispositivi: questo in cima, poi dal più recente
export function devicesHtml(list) {
  if (!list?.length) return '<p class="hint">Nessun dispositivo collegato.</p>';
  const rows = [...list].sort((a, b) => (b.me - a.me) || (b.last_seen - a.last_seen)).map(d => `<div class="cm-row">
    <span class="cm-ic">${devIcon(d.device)}</span>
    <div class="cm-nm"><b>${esc(d.device || 'Dispositivo')}${d.me ? ' <span class="cm-tag">questo</span>' : ''}</b>
      <small>Ultimo uso ${when(d.last_seen)}${d.version ? ` · ${esc(d.version)}` : ''}${d.push ? ` · ${ico('campana')} notifiche` : ''}</small></div>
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
// miniatura dell'immagine allegata: si carica dopo (data-cm-img), si tocca per vederla grande
const repImg = r => (r.img ? `<button type="button" class="cm-thumb" data-cm-img="${r.id}" aria-label="Apri l'immagine"></button>` : '');
// La conversazione di una segnalazione: i messaggi in fila (dell'amministratore a sinistra con il bordo blu, dell'utente in grigio)
// adminView: true (amministratore), false (le mie), 'all' (di un altro utente, in sola lettura)
const thread = (r, adminView) => (r.msgs?.length ? r.msgs : r.reply ? [{ admin: true, at: r.replied, text: r.reply }] : [])
  .map(m => `<div class="cm-reply${m.admin ? '' : ' me'}"><small>${m.admin ? (adminView === true ? 'Tu' : 'Risposta') : (adminView === 'all' ? esc(nick(r.name, r.nk)) : adminView ? esc(r.name || 'Utente') : 'Tu')} · ${when(m.at)}</small>${esc(m.text || '')}${m.img && m.mid ? `<button type="button" class="cm-thumb" data-cm-img="m${+m.mid}" aria-label="Apri l'immagine"></button>` : ''}</div>`).join('');
// mimg: immagini scelte per un messaggio, per segnalazione ({ id: dataURL }); mbusy: la segnalazione la cui immagine si sta preparando
// nome e iniziale del cognome, come fra amici
const nick = (n, nk) => { if (nk) return String(n || 'Utente'); const w = String(n || 'Utente').trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : w[0]; };
// Le segnalazioni degli altri utenti, in sola lettura: prima le aperte, le risolte chiuse sotto
function allHtml(all) {
  if (all == null) return '';
  if (!all.length) return `<div class="card"><h3 class="cm-h">${ico('amici')} Segnalazioni degli altri</h3><p class="hint">Nessuna, per ora.</p></div>`;
  const one = r => `<div class="cm-rep ro${r.done ? ' done' : ''}">
      <div class="cm-rh"><b>${esc(nick(r.name, r.nk))}</b><small>${when(r.created)}</small>${r.done ? '<span class="cm-st ok">Risolta</span>' : '<span class="cm-st">Aperta</span>'}</div>
      <div class="cm-rb"><p>${esc(r.text)}</p>${repImg(r)}</div>${thread(r, 'all')}</div>`;
  const open = all.filter(r => !r.done), done = all.filter(r => r.done);
  return `<div class="card"><h3 class="cm-h">${ico('amici')} Segnalazioni degli altri</h3>
    ${open.map(one).join('')}${done.length ? `<details class="cm-arch"><summary>Risolte · ${done.length}</summary>${done.map(one).join('')}</details>` : ''}</div>`;
}
export function bugHtml({ reports = null, all = null, err = '', sent = false, img = '', busy = false, mimg = {}, mbusy = null, priv = false } = {}) {
  const st = r => (r.done ? '<span class="cm-st ok">Risolta</span>' : '<span class="cm-st">Aperta</span>');
  const act = (reports || []).filter(r => !r.arch), arch = (reports || []).filter(r => r.arch);
  const one = r => `<div class="cm-rep${r.done ? ' done' : ''}">
      <div class="cm-rh"><small>${when(r.created)}</small><button type="button" class="cm-pv${r.priv ? ' on' : ''}" data-cm-priv="${r.id}" data-v="${r.priv ? 0 : 1}" title="${r.priv ? 'La vede solo Matteo: tocca per renderla pubblica' : 'La vedono tutti gli utenti: tocca per renderla privata'}">${r.priv ? '🔒 Privata' : '👥 Pubblica'}</button>${st(r)}</div><div class="cm-rb"><p>${esc(r.text)}</p>${repImg(r)}</div>
      ${thread(r, false)}${ans(r)}</div>`;
  // sotto ogni segnalazione si scrive sempre (anche prima della risposta), con un'immagine se serve
  const ans = r => { const has = !!(r.msgs?.length || r.reply), mi = mimg[r.id];
    return `<form class="cm-ans" data-cm-msg="${r.id}"><input type="text" maxlength="1000" placeholder="${has ? 'Rispondi…' : 'Aggiungi qualcosa…'}" aria-label="${has ? 'Rispondi' : 'Aggiungi un messaggio'}">
        <button type="button" class="cm-btn cm-mpick" data-cm-mpick="${r.id}" title="Allega un'immagine" aria-label="Allega un'immagine"${mbusy === r.id ? ' disabled' : ''}>${ico('foto')}</button><button type="submit">Invia</button>
        ${has || r.done ? `<button type="button" class="cm-btn" data-cm-udone="${r.id}" data-v="${r.done ? 0 : 1}">${r.done ? 'Riapri' : '✓ Risolto'}</button>` : ''}${r.done ? `<button type="button" class="cm-btn" data-cm-arch="${r.id}" data-v="${r.arch ? 0 : 1}">${r.arch ? 'Ripristina' : 'Archivia'}</button>` : ''}</form>
      ${mbusy === r.id ? '<small class="hint cm-help">Preparo l\'immagine…</small>' : mi ? `<div class="cm-att"><span class="cm-prev"><img src="${mi}" alt="Immagine da inviare"><button type="button" class="cm-x" data-cm-mimgdel="${r.id}" aria-label="Togli l'immagine">✕</button></span></div>` : ''}
      ${r.done ? '' : has ? '<small class="hint cm-help">Se è a posto tocca <b>✓ Risolto</b>; altrimenti rispondi qui.</small>' : '<small class="hint cm-help">Vuoi aggiungere qualcosa? Scrivilo qui, anche con un\'immagine.</small>'}`; };
  const list = reports == null ? '<p class="hint">Caricamento…</p>' : !reports.length ? '' : `${act.length ? `<h3 class="cm-h">Le tue segnalazioni</h3>${act.map(one).join('')}` : ''}
    ${arch.length ? `<details class="cm-arch"><summary>Archiviate · ${arch.length}</summary>${arch.map(one).join('')}</details>` : ''}`;
  const left = reports?.left, few = left != null && left <= 3;
  return `<div class="card"><h3>${ico('fumetto')} Segnala un problema</h3>
    <form class="cm-form" data-cm-bug><textarea id="cmBugText" rows="4" maxlength="1000" placeholder="Cosa non funziona?"></textarea>
    <input type="file" id="cmBugFile" accept="image/*" hidden><input type="file" id="cmMsgFile" accept="image/*" hidden>
    ${img ? `<div class="cm-att"><span class="cm-prev"><img src="${img}" alt="Immagine allegata"><button type="button" class="cm-x" data-cm-imgdel aria-label="Togli l'immagine">✕</button></span></div>` : ''}
    <div class="cm-fr"><button type="button" class="cm-btn cm-ico" data-cm-imgpick title="Allega un'immagine" aria-label="Allega un'immagine"${busy ? ' disabled' : ''}>${ico('foto')}</button>
      <button type="button" class="cm-pv${priv ? ' on' : ''}" data-cm-fpriv aria-pressed="${priv}" title="${priv ? 'La vede solo Matteo' : 'La vedono tutti gli utenti'}">${priv ? '🔒 Privata' : '👥 Pubblica'}</button>
      <button type="submit" class="primary"${few && !left ? ' disabled' : ''}>Invia</button></div></form>
    ${few ? `<small class="hint cm-help">${left ? `Ancora <b>${left}</b> oggi.` : 'Per oggi basta: rispondi sotto una delle tue.'}</small>` : ''}
    ${err ? `<p class="fr-err">${esc(err)}</p>` : ''}${sent ? '<p class="cm-ok">✓ Inviata</p>' : ''}</div>
    ${list ? `<div class="card">${list}</div>` : ''}${allHtml(all)}`;
}

// Amministratore: tutte le segnalazioni, prima le aperte
export function reportsHtml(reports, err = '') {
  if (err) return `<div class="card"><p class="fr-err">${esc(err)}</p></div>`;
  if (!reports) return '<div class="card"><p class="hint">Caricamento…</p></div>';
  if (!reports.length) return '<div class="card"><p class="hint">Nessuna segnalazione.</p></div>';
  const open = reports.filter(r => !r.done), done = reports.filter(r => r.done);
  const one = r => `<div class="cm-rep${r.done ? ' done' : ''}">
      <div class="cm-rh"><b>${esc(r.name || r.user_id)}${r.priv ? ' <span class="cm-tag">🔒 privata</span>' : ''}${r.done ? '' : r.msgs?.length && r.last === 'user' ? ' <span class="cm-tag">nuovo messaggio</span>' : r.last === 'admin' ? ' <span class="cm-tag wait">risposto</span>' : ''}</b><small>${when(r.created)} · ${esc(r.device || '')}${r.version ? ` · ${esc(r.version)}` : ''}</small></div>
      <div class="cm-rb"><p>${esc(r.text)}</p>${repImg(r)}</div>
      ${thread(r, true)}
      <form class="cm-ans" data-cm-ans="${r.id}"><input type="text" maxlength="1000" placeholder="Rispondi…" aria-label="Risposta"><button type="submit">Invia</button>
        <button type="button" class="cm-btn" data-cm-done="${r.id}" data-v="${r.done ? 0 : 1}">${r.done ? 'Riapri' : '✓ Risolta'}</button></form></div>`;
  return `${open.length ? `<div class="card"><h3>Aperte · ${open.length}</h3>${open.map(one).join('')}</div>` : `<div class="card"><p class="hint">${ico('spunta')} Nessuna segnalazione aperta</p></div>`}
    ${done.length ? `<div class="card"><h3>Risolte</h3>${done.map(one).join('')}</div>` : ''}`;
}

// Notifiche su questo dispositivo: amicizie, risposte alle segnalazioni (all'amministratore: segnalazioni nuove)
export function pushHtml(p, admin = false) {
  if (!p) return '';
  const body = !p.supported
    ? (p.ios ? '<p class="hint">Su iPhone e iPad arrivano solo con KAIROS sulla schermata Home: in Safari tocca Condividi → Aggiungi alla schermata Home, poi apri KAIROS da lì.</p>'
      : '<p class="hint">Questo browser non riceve notifiche.</p>')
    : `<div class="fr-sw"><input type="checkbox" data-fr-push${p.on ? ' checked' : ''}${p.busy ? ' disabled' : ''} aria-label="Ricevi le notifiche"><span>Ricevi le notifiche<small>${admin ? 'Amicizie e nuove segnalazioni' : 'Amicizie e risposte alle tue segnalazioni'} · solo su questo dispositivo</small></span></div>
      ${p.denied && !p.on ? '<p class="hint">Notifiche bloccate per KAIROS: riattivale nelle impostazioni del telefono o del browser.</p>' : ''}
      ${p.on ? `<div class="pu-row">${!p.diag ? '<span class="pu-st">Controllo…</span>' : p.diag.issue ? `<span class="pu-st warn">${esc(p.diag.issue)}</span>` : '<span class="pu-st ok">Attive</span>'}
        <button type="button" class="pu-test" data-fr-ptest>Invia notifica test</button></div>
      ${p.test ? `<p class="pu-res ${p.test.ok ? 'ok' : 'warn'}">${p.test.ok ? '✓' : '✕'} ${esc(p.test.t)}</p>` : ''}
      ${p.diag ? `<details class="pu-diag"><summary>Dettagli</summary>${esc(p.diag.text)}</details>` : ''}` : ''}`;
  return `<div class="card"><h3>${ico('campana')} Notifiche</h3>${body}</div>`;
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

// Condivisione: cosa vedono gli amici (voce per voce), farsi trovare per nome, come stai all'amministratore.
// preview: i valori che partono davvero verso gli amici (o null finché l'app non li ha calcolati)
const SHARE = [
  ['week', `${ico('coppa')} Le mie settimane`, 'Ore, km, dislivello e TSS · settimane e mesi'],
  ['tot', `${ico('lista')} Totali e record`, '42 gg, 6 mesi, anno e da sempre'],
  ['fit', `${ico('trend')} Fitness e Forma`, 'Oggi, 6 mesi e mese per mese'],
  ['pw', `${ico('fulmine')} Potenza migliore`, '5″, 1′, 5′ e 20′ · 42 gg, 6 mesi e di sempre'],
  ['goal', `${ico('bersaglio')} Gara obiettivo`, 'Nome e data'],
  ['health', `${ico('cuore')} Come sto oggi`, 'Readiness, HRV e FC a riposo'],
  ['kg', `${ico('bilancia')} Peso`, 'Per il confronto in W/kg'],
  ['rides', `${ico('bici')} Le mie uscite`, 'Ultimi 14 giorni, senza mappa'],
];
// interruttore: si cambia solo toccando la casella, non il testo accanto
const sw = (attr, on, t, sm) => `<div class="fr-sw"><input type="checkbox" ${attr}${on ? ' checked' : ''} aria-label="${t.replace(/<[^>]*>/g, '').trim()}"><span>${t}<small>${sm}</small></span></div>`;
const hm = s => { const m = Math.round((s || 0) / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const it0 = v => Math.round(v || 0).toLocaleString('it-IT');
const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
function friendViewHtml(o) {
  if (!o) return '<p class="hint">Ancora niente da mostrare: arriva dopo la prima sincronizzazione.</p>';
  const lock = `<span class="cs-lock">${ico('lucchetto')} non visibile</span>`;
  const rows = [
    ['Settimana', o.week ? `${hm(o.week.h)} · ${it0(o.week.km)} km · ${it0(o.week.up)} m D+ · carico ${it0(o.week.load)}` : lock],
    ['6 settimane', o.wks ? `media ${hm(o.wks.h.reduce((a, b) => a + b, 0) / o.wks.h.length)} · TSS ${it0(o.wks.t.reduce((a, b) => a + b, 0) / o.wks.t.length)} a settimana` : lock],
    ['Totali', o.tot ? `${it0(o.tot.y.km)} km nel ${o.tot.yr} · ${it0(o.tot.all.km)} km da sempre · uscita più lunga ${String(o.tot.rec.km).replace('.', ',')} km` : lock],
    ['Fitness e Forma', o.ctl != null ? `Fitness ${Math.round(o.ctl)} · Forma ${sg(o.form ?? (o.ctl - (o.atl ?? o.ctl)))}` : lock],
    ['Potenza · 42 gg', o.pw ? [[5, '5″'], [60, '1′'], [300, '5′'], [1200, '20′']].filter(([s]) => o.pw[s]).map(([s, l]) => `${l} ${o.kg ? (o.pw[s] / o.kg).toFixed(1).replace('.', ',') + ' W/kg' : Math.round(o.pw[s]) + ' W'}`).join(' · ') || '–' : lock],
    ['Gara', o.goal ? (o.goal.date ? `${esc(o.goal.name || 'Gara')} · ${new Date(o.goal.date + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'nessuna') : lock],
    ['Come sto', o.ready != null || o.hrv != null || o.rhr != null ? [o.ready != null && `Readiness ${Math.round(o.ready)}`, o.hrv && `HRV ${Math.round(o.hrv)} ms`, o.rhr && `FC ${Math.round(o.rhr)}`].filter(Boolean).join(' · ') : lock],
    ['Uscite · 14 gg', o.rides ? (o.rides.length ? `${o.rides.length} · ultima ${esc(o.rides[0].n || (o.rides[0].o ? 'All\'aperto' : 'Rulli'))}` : 'nessuna') : lock],
    ['Peso', o.kg ? `${String(Math.round(o.kg * 10) / 10).replace('.', ',')} kg` : lock],
  ];
  return `<dl class="ca-dl cs-view">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
export function sharePageHtml({ share, findable, admin = false, hz = false, preview = null, open = false, nick = '', real = '' }) {
  return `<div class="card"><h3>${ico('utente')} Il tuo nome</h3><form class="cs-nick" data-sh-nick><input type="text" maxlength="20" value="${esc(nick)}" placeholder="${esc(real || 'Il tuo nome')}" aria-label="Il tuo nome per gli amici"><button type="submit">Salva</button></form>
      <small class="hint">Lo vedono gli amici. Vuoto: quello di intervals.icu.</small></div>
    <div class="card"><h3>${ico('amici')} Con gli amici</h3><p class="hint cs-intro">Vale per tutti i tuoi amici.</p>
      ${SHARE.map(([k, t, sm]) => sw(`data-sh="${k}"`, share[k], t, sm) + (k === 'rides' && share.rides ? `<div class="cs-sub">${sw('data-sh="rname"', share.rname, 'Mostra il nome delle uscite', 'Senza nome: «All\'aperto» o «Rulli»')}</div>` : '')).join('')}
      <button type="button" class="linkbtn cs-prev" data-sh-prev aria-expanded="${open}">${open ? 'Chiudi l\'anteprima' : 'Vedi come ti vede un amico ›'}</button>
      ${open ? `<div class="cs-box">${friendViewHtml(preview)}<p class="hint">Si aggiorna su ogni dispositivo dei tuoi amici alla loro prossima apertura di KAIROS.</p></div>` : ''}</div>
    <div class="card"><h3>${ico('lente')} Farsi trovare</h3>${sw('data-sh-find', findable, 'Fammi trovare per nome', 'Compari nell\'elenco degli utenti KAIROS')}</div>
    ${admin ? '' : `<div class="card"><h3>${kloudIco('kl-ico kl-in')} Con l'amministratore</h3>${sw('data-sh-hz', hz, 'Mostra come sto', 'Readiness, sonno, HRV e FC · 28 giorni')}
      <a class="fr-priv" href="privacy.html" target="_blank" rel="noopener">Cosa vede l'amministratore ›</a></div>`}
    <a class="fr-priv cs-priv" href="privacy.html" target="_blank" rel="noopener">Privacy: tutto quello che il cloud registra ›</a>`;
}
