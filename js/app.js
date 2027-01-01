import { parseFit } from './fit.js';
import { analyzeRecords, pmc, POWER_ZONES, startOfDay, bestEfforts, normalizedPower, powerZones, decEval, hrPowerBins, HRP_V, weightAt } from './metrics.js';
import { SPORT, putActivityRpe, deleteActivity, fetchAthlete, fetchActivities, fetchActivitiesRange, fetchEvents, fetchPowerCurve, fetchWellness, fetchStreams, fetchWatts, createWorkout, renameEvent, icuAuth, createRace, moveEventDate, putWellness, deleteEvent, eventFit, activityFit, updateWorkout, oauthUrl, oauthToken } from './intervals.js';
import { initPrefSync } from './prefsync.js';
import { workoutOptions, stats as wkStats, wkName } from './wkedit.js';
import { guidedEditor, draftGet, draftSet, draftDrop } from './wkguide.js';
import { showNews, watchUpdates } from './news.js';
import { wellnessStatus, suggestWorkout } from './advice.js';
import { structuredAdvice } from './coach.js';
import { computeReadiness, readinessHistory, PILLARS, FEEL, feelIco, todayTss, markRhr, LEVELS } from './readiness.js';
import { renderCalendar, renderEventDetail, detailCols, linkSteps, barCursor, setCursorFtp, mondayOf, addWeeks, workoutSvg, workoutBlocks, stepsBlock, movingWatts, movingClock, rideBlocks, rideSvg, blkSimplify, blkSeries, BLK_V } from './calendar.js';
import { fuelPlan, fuelHtml, setStartHabits } from './fuel.js';
import { renderAnalysis, goalCard, powerCurveCard, fitCP } from './analysis.js';
import { drawRideAnalysis } from './rideana.js';
import { roadFactor } from './road.js';
import { cloudDevice, cloudCountMany, cloudReady, cloudOn, cloudUser, cloudHello, cloudForget, cloudSetOff, cloudDeleteMe, cloudCount, cloudAdminUsers, cloudAdminUser, cloudDaily, cloudHealth, setCloudHealth,
  friendsCached, cloudFriends, cloudFriendAdd, cloudFriendAddId, cloudPeople, cloudPeopleList, cloudFindable, cloudNick, cloudFriendAccept, cloudFriendRemove, frShare, setFrShare, cloudStats,
  pushSupported, pushOn, cloudPushOn, cloudPushOff, cloudPushTest, cloudPushCheck,
  cloudDevices, cloudDeviceRemove, cloudReport, cloudAllReports, cloudReportPriv, cloudReportImg, cloudReportMsg, safeData, cloudReportDone, cloudReportArch, cloudMyReports, cloudSeen, cloudSeenAdd, cloudAdminReports, cloudAdminReport, cloudAgentKey, cloudAgentKeySet } from './cloud.js';
import { setFrChartW, friendsOffHtml, friendsCardHtml, friendsPageHtml, rideKey, oldRideKey, rideList, findResHtml, mondayIso, frCodeFormat, bindFrCharts, frOrder, frFolded } from './friends.js';
import { usersHtml, userHtml } from './cloudadmin.js';
import { devicesHtml, accessHtml, sharePageHtml, bugHtml, reportsHtml, pushHtml, syncMeHtml, kloudIco } from './cloudme.js';
import { initGuide, guideGo } from './guide.js';
import { barretta } from './barretta.js';
import { habits, renderHabits, buildPlan, tssRate, setRoad, renderPlan, dayKey, KIND_NAME, dayTssCap, guessKind, deloadSignals, setDeloads, setNoDeloads, autoCycle, setAutoCycle, autoCycleInfo, noteCycleChange, blockWindow } from './plan.js';
import { ico } from './icons.js';
// Versione dell'app (uguale a VERSION in sw.js): scritta piccolissima in fondo alla pagina, per vedere se l'aggiornamento è arrivato
const APP_VERSION = 'v406.04';
document.getElementById('appVer').textContent = APP_VERSION;
let calOthers = []; // altri sport per il calendario
let planWeek = 0; // piano: 0 = settimana in corso, ±n = settimane avanti/indietro
// carico di ogni settimana disegnata nel Piano (lunedì → totale e obiettivo), per ↑ Aumenta sugli allenamenti in calendario
const wkLoad = new Map();
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() + n); return sod(d.getTime()); };

// ---------- Archivio locale (IndexedDB) ----------
const db = await new Promise((res, rej) => {
  const r = indexedDB.open('bike-analytics', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('activities', { keyPath: 'id' });
    r.result.createObjectStore('kv');
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = (store, mode = 'readonly') => db.transaction(store, mode).objectStore(store);
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
// L'elenco delle attività resta in memoria tra un disegno e l'altro: si rilegge dal database solo dopo una modifica
let actsCache = null;
const getAll = async () => (actsCache ??= await req(tx('activities').getAll())).slice();
const putAct = a => { actsCache = null; return req(tx('activities', 'readwrite').put(a)); };
const delAct = id => { actsCache = null; return req(tx('activities', 'readwrite').delete(id)); };
const kvGet = k => req(tx('kv').get(k));
const kvSet = (k, v) => req(tx('kv', 'readwrite').put(v, k));

function loadSettings() {
  try { return JSON.parse(localStorage.getItem('settings')) || {}; } catch { return {}; }
}
// Le impostazioni vengono salvate in due posti (localStorage e IndexedDB):
// se il browser ne svuota uno, si recuperano dall'altro.
function saveSettings(s) {
  try { localStorage.setItem('settings', JSON.stringify(s)); } catch {}
  kvSet('settings', s).catch(() => {});
}
let settings = loadSettings();
// Collegato a intervals: con "Accedi con intervals.icu" (token) o con la vecchia chiave API già salvata
const loggedIn = () => !!(settings.token || settings.apiKey);
if (!settings.apiKey && !settings.token) {
  const saved = await kvGet('settings').catch(() => null);
  if (saved?.apiKey || saved?.token) { settings = { ...saved, ...settings, apiKey: saved.apiKey, token: saved.token, athleteId: settings.athleteId || saved.athleteId }; saveSettings(settings); }
}
// Chiede al browser di non cancellare i dati dell'app quando serve spazio.
navigator.storage?.persist?.().catch(() => {});

// ---------- Utility ----------
const $ = id => document.getElementById(id);
// I messaggi di conferma restano qualche secondo, poi torna «Ultima sincronizzazione»; errori e lavori in corso («…») restano
let statusT = 0;
const STATUS_KEEP = /…$|Non riesco|Errore|errore|interrott|non riuscit|⚠|Ultima sincronizzazione/;
const status = msg => {
  $('status').textContent = msg || '';
  clearTimeout(statusT);
  if (msg && !STATUS_KEEP.test(msg)) statusT = setTimeout(async () => { const t = await kvGet('lastSync'); if ($('status').textContent === msg) $('status').textContent = t ? 'Ultima sincronizzazione: ' + new Date(t).toLocaleString('it-IT') : ''; }, 6000);
};
const fmtDur = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}'`; };
const fmtDate = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' });
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const charts = {};
// Animazione d'entrata: solo la prima volta che un grafico compare (non a ogni filtro o sync),
// e solo quando entra davvero nello schermo. Linee: si disegnano da sinistra a destra;
// barre: salgono dall'asse; radar: si compongono ruotando.
const seenCharts = new Set(), pendingCharts = new Map();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = p => 1 - Math.pow(1 - p, 3);
function revealPlugin(ms = 1200) {
  let start = null, p = 0;
  return {
    id: 'reveal',
    beforeDatasetsDraw(c) {
      start ??= performance.now();
      p = Math.min(1, (performance.now() - start) / ms);
      const a = c.chartArea;
      c.ctx.save(); c.ctx.beginPath();
      c.ctx.rect(0, 0, a.left + (a.right - a.left) * ease(p) + 2, c.height); c.ctx.clip();
    },
    afterDatasetsDraw(c) {
      c.ctx.restore();
      if (p < 1) requestAnimationFrame(() => c.ctx && c.draw());
    },
  };
}
// Radar: le aree si scoprono girando in senso orario dall'alto (come una lancetta) mentre crescono dal centro.
// Gli archi colorati esterni si scoprono insieme; etichette e percentuale al centro restano ferme.
// Radar in tre tempi: 1) gli archi esterni si scoprono girando in senso orario; 2) l'area di riferimento
// ("Di sempre" / "Periodo precedente") cresce dal centro; 3) a grafico completo cresce l'area del periodo.
// Etichette, griglia e percentuale al centro restano ferme (la percentuale sale insieme al periodo).
// La prima volta il radar entra completo; quando cambi periodo si anima solo l'area del periodo
// (archi e "Di sempre"/"Periodo precedente" compaiono subito).
const radarRefShown = new Set();
function radarIntro(id) {
  const again = radarRefShown.has(id);
  radarRefShown.add(id);
  const T = again ? { arcs: [-1, 0], ref: [-1, 0], per: [0, 700] } : { arcs: [0, 900], ref: [150, 1000], per: [1000, 1700] };
  let start = null, now = 0, orig = null;
  const prog = ([a, b]) => { const p = Math.min(1, Math.max(0, (now - a) / (b - a))); return 1 - Math.pow(1 - p, 3); };
  const isRef = ds => /sempre|precedente/i.test(ds.label || '');
  return [{
    id: 'radarIntro',
    // I valori stessi crescono da zero: così area colorata, bordo e puntini si muovono insieme
    beforeUpdate(c) {
      orig ??= c.data.datasets.map(ds => [...ds.data]);
      start ??= performance.now();
      now = performance.now() - start;
      c.$sweep = now < T.per[0] ? 0 : prog(T.per);
      c.data.datasets.forEach((ds, i) => { const e = prog(isRef(ds) ? T.ref : T.per); ds.data = orig[i].map(v => v * e); });
    },
    afterDatasetsDraw(c) { // prima degli archi: ritaglio a spicchio che gira
      const sc = c.scales.r, e = prog(T.arcs), a0 = -Math.PI / 2 - Math.PI / (c.data.labels.length || 12);
      c.ctx.save(); c.ctx.beginPath(); c.ctx.moveTo(sc.xCenter, sc.yCenter);
      c.ctx.arc(sc.xCenter, sc.yCenter, sc.drawingArea + 60, a0, a0 + Math.PI * 2 * e); c.ctx.closePath(); c.ctx.clip();
    },
  }, {
    id: 'radarIntroEnd',
    afterDatasetsDraw(c) { // dopo gli archi, prima della percentuale
      c.ctx.restore();
      if (now < T.per[1]) requestAnimationFrame(() => c.ctx && c.update('none'));
    },
  }];
}
// Tempo nelle zone: il tempo scritto su ogni barra (dentro, in fondo; fuori se la barra è troppo corta), senza contorno:
// dentro nero sulle barre chiare e bianco su quelle scure (viola), fuori col colore del testo. secs: secondi per zona
const lumOf = hex => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || ''); if (!m) return 1; const [r, g, b] = m.slice(1).map(x => { const v = parseInt(x, 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const zoneLabels = secs => ({ id: 'zoneLbl', afterDatasetsDraw(c) {
  const g = c.ctx, els = c.getDatasetMeta(0).data, css = getComputedStyle(c.canvas), bg = c.data.datasets[0].backgroundColor;
  g.save(); g.font = `700 12px ${css.fontFamily}`; g.textBaseline = 'middle';
  els.forEach((el, i) => {
    const s = secs[i] || 0; if (s < 1) return;
    const r = Math.round(s), h = Math.floor(r / 3600), m = Math.floor(r % 3600 / 60), sc = r % 60, p2 = v => String(v).padStart(2, '0');
    const txt = h ? `${h}h${p2(m)}′` : `${m}′${p2(sc)}″`; // da un'ora in su senza secondi
    const w = g.measureText(txt).width, inside = el.x - el.base > w + 12;
    g.textAlign = inside ? 'right' : 'left';
    const x = inside ? el.x - 6 : el.x + 5;
    g.fillStyle = inside ? (lumOf(Array.isArray(bg) ? bg[i] : bg) > .12 ? '#111' : '#fff') : css.getPropertyValue('--text').trim() || '#111';
    g.fillText(txt, x, el.y);
  });
  g.restore();
} });
function chart(id, cfg) {
  charts[id]?.destroy(); charts[id] = null;
  pendingCharts.get(id)?.disconnect();
  const first = !reduceMotion && (!seenCharts.has(id) || pendingCharts.has(id));
  pendingCharts.delete(id); seenCharts.add(id);
  // Senza asse esplicito Chart.js può mettere le serie sull'asse destro (y2): forziamo 'y'.
  cfg.data.datasets.forEach(d => { d.yAxisID ??= 'y'; });
  Chart.defaults.color = css('--muted');
  Chart.defaults.borderColor = css('--line');
  Chart.defaults.elements.line.borderWidth = 1.5; // linee sottili (Chart.js di suo le fa da 3)
  const make = animate => {
    const plugins = [...(cfg.plugins || [])];
    let animation = false;
    if (animate) {
      if (cfg.type === 'line') plugins.push(revealPlugin());
      else if (cfg.type === 'radar') {
        const [intro, introEnd] = radarIntro(id), at = plugins.findIndex(pl => pl.id === 'radarArcs');
        if (at < 0) plugins.push(intro, introEnd);
        else {
          plugins.splice(at, 0, intro); // prima degli archi
          plugins.splice(at + 2, 0, introEnd); // dopo gli archi, prima della percentuale
        }
      }
      else animation = { duration: 900, easing: 'easeOutQuart' }; // barre: crescono dall'asse
    }
    charts[id] = new Chart($(id), { ...cfg, plugins, options: { responsive: true, maintainAspectRatio: false,
      // Fumetto che segue il dito: basta scorrere sul grafico, non serve centrare il punto
      // barre orizzontali (zone): la riga si sceglie in verticale, altrimenti il fumetto andava alla barra più vicina in orizzontale
      interaction: { mode: 'index', intersect: false, axis: cfg.options?.indexAxis === 'y' ? 'y' : 'x' }, ...cfg.options, animation } });
  };
  if (!first) return make(false);
  // Aspetta che il grafico sia visibile (anche dopo uno scroll o aprendo una scheda chiusa)
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    io.disconnect(); pendingCharts.delete(id); make(true);
  }, { threshold: 0.35 });
  pendingCharts.set(id, io);
  io.observe($(id));
}

// ---------- Navigazione ----------
// schede: i pulsanti del menu e l'ingranaggio delle impostazioni nell'intestazione
const TAB_BTNS = 'nav button[data-tab]';
// nome della pagina nell'intestazione, accanto al ☰
const PAGE_TITLES = { more: 'Altro', dash: 'Dashboard', ana: 'Analisi', plan: 'Piano', cal: 'Calendario', acts: 'Attività', friends: 'Amici', cme: 'Il mio cloud', cshare: 'Condivisione', cdev: 'Dispositivi', cbug: 'Segnala un problema', creports: 'Segnalazioni', cusers: 'Utenti', set: 'Impostazioni', guide: 'Guida', detail: 'Dettaglio' };
function setPageTitle(tab) {
  document.body.dataset.tab = tab; const t = PAGE_TITLES[tab] || ''; $('pageTitle').textContent = t; document.title = t ? `Kairos · ${t}` : 'Kairos';
  // barra in basso: acceso il pulsante della pagina, «Altro» per tutte le altre; il dettaglio uscita lascia quello da cui arrivi
  if (tab !== 'detail') $('tabBar').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === (BAR_TABS.includes(tab) ? tab : 'more')));
}
// Telefono e tablet stretto: barra in basso con le quattro pagine principali; «Altro» apre una pagina con tutto il resto del menu.
// Le icone sono quelle del menu, con i propri colori (id rinominati): non dipendono dal menu, che può essere chiuso o nascosto.
const BAR_TABS = ['dash', 'friends', 'cal', 'acts'];
const ownIds = (html, k) => html.replace(/ id="([^"]+)"/g, ` id="$1_${k}"`).replace(/url\(#([^)]+)\)/g, (m, id) => (/^kiG$/.test(id) ? m : `url(#${id}_${k})`));
const navIco = (t, k = 'tb') => ownIds(document.querySelector(`#mainNav [data-tab=${t}] .nav-i`)?.innerHTML || '', k);
{
  const lab = { dash: 'Dashboard', friends: 'Amici', cal: 'Calendario', acts: 'Attività' };
  const dots = '<svg class="kl-ico" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="url(#kiG)" stroke-width="7"><circle cx="18" cy="50" r="10"/><circle cx="50" cy="50" r="10"/><circle cx="82" cy="50" r="10"/></g></svg>';
  const btn = (t, ico, l) => `<button type="button" data-tab="${t}"><span class="tb-i">${ico}<i class="tb-bdg" hidden></i></span><span class="tb-l">${l}</span></button>`;
  $('tabBar').innerHTML = BAR_TABS.map(t => btn(t, navIco(t), lab[t])).join('') + btn('more', dots, 'Altro');
  $('tabBar').querySelector('[data-tab=dash]').classList.add('on'); // all'avvio si apre la Dashboard
}
// iPhone: a volte Safari sposta la parte visibile della pagina rispetto a quella «di riferimento» (dopo uno scorrimento
// automatico o un cambio di altezza) e barra in basso e intestazione restano a metà schermo o spariscono in alto.
// Qui le si riaggancia alla parte visibile: se le due coincidono (quasi sempre, e sempre sul PC) non cambia niente.
const vv = window.visualViewport;
function glueBars() {
  if (!vv) return;
  // solo lo spostamento della parte visibile (offsetTop): le altezze su iPhone non coincidono mai del tutto e spingerebbero giù la barra
  const zoom = Math.abs(vv.scale - 1) > 0.01, top = zoom || vv.offsetTop < 2 ? 0 : vv.offsetTop, dy = top;
  const set = (el, y) => { if (el) el.style.transform = Math.abs(y) > 1 ? `translate3d(0, ${Math.round(y)}px, 0)` : ''; };
  document.querySelectorAll('.tab-bar, .tab-fade').forEach(el => set(el, dy));
  set(document.querySelector('header'), top);
}
if (vv) { vv.addEventListener('resize', glueBars); vv.addEventListener('scroll', glueBars); addEventListener('scroll', glueBars, { passive: true }); }
if (window.ResizeObserver) { let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(glueBars); }).observe(document.body); }
const tbBadge = (t, n) => { const b = $('tabBar').querySelector(`:scope > [data-tab=${t}] .tb-bdg`); if (b) { b.hidden = !n; b.textContent = n || ''; } }; // :scope: anche <body> ha data-tab
// Pagina «Altro»: le voci del menu che non sono nella barra, con la stessa visibilità (Kloud, amministratore) e gli stessi numeri
function drawMore() {
  const nb = t => document.querySelector(`#mainNav [data-tab=${t}]`);
  const row = t => { const b = nb(t); if (!b || b.hidden) return '';
    const bd = b.querySelector('.nav-bdg:not([hidden])');
    return `<button type="button" class="mp-r" data-go="${t}"><span class="nav-i">${navIco(t, 'mp')}</span><span class="mp-l">${esc(b.querySelector('.nav-l')?.textContent || '')}</span>${bd ? `<span class="nav-bdg">${esc(bd.textContent)}</span>` : ''}<span class="mp-ch" aria-hidden="true">›</span></button>`; };
  const grp = rows => rows.join('') ? `<div class="mp-g">${rows.join('')}</div>` : '';
  const kl = $('navCloud').hidden ? '' : `<p class="mp-t"><span><span class="kk">K</span>loud</span>${$('newKl').hidden ? '' : '<span class="nav-new">NEW</span>'}</p>${grp(['cme', 'cshare', 'cdev', 'cbug', 'creports', 'cusers'].map(row))}`;
  const dark = $('themeBtn').classList.contains('on');
  $('morePage').innerHTML = grp(['ana', 'plan'].map(row)) + kl
    + `<div class="mp-g">${row('set')}${row('guide')}<button type="button" class="mp-r theme-toggle${dark ? ' on' : ''}" data-go-theme role="switch" aria-checked="${dark}"><span class="nav-i">${ownIds($('themeBtn').querySelector('.nav-i')?.innerHTML || '', 'mp')}</span><span class="mp-l">Tema scuro</span>${$('themeBtn').querySelector('.tt-track')?.outerHTML || ''}</button></div>`
    + `<p class="mp-ver"><img src="icon.svg" alt="" width="18" height="18"> Kairos ${esc($('appVer').textContent || '')}</p>`;
}
$('morePage').onclick = e => {
  if (e.target.closest('[data-go-theme]')) { $('themeBtn').click(); return drawMore(); }
  const r = e.target.closest('[data-go]'); if (r) document.querySelector(`#mainNav [data-tab=${r.dataset.go}]`)?.click();
};
// Menu laterale. Schermo largo: sempre visibile, la freccia lo riduce a sole icone (scelta salvata sul dispositivo).
// Telefono e tablet stretto: si apre col ☰ sopra la pagina e si chiude toccando una voce, fuori dal menu o con Esc.
const NAV_WIDE = matchMedia('(min-width: 900px)');
const navMini = () => { try { return localStorage.getItem('navMini') === '1'; } catch { return false; } };
// Menu compatto sul PC: passando col mouse le icone vicine si ingrandiscono, come nel Dock del Mac
{ const nav = $('mainNav'), MAX = 0.55, R = 80; let y = null, raf = 0;
  const icons = () => [...nav.querySelectorAll('.nav-i')].filter(i => i.offsetParent);
  const paint = () => { raf = 0;
    icons().forEach(i => { const b = i.getBoundingClientRect(), d = y == null ? R : Math.abs(b.top + b.height / 2 - y);
      const k = d >= R ? 1 : 1 + MAX * (Math.cos(Math.PI * d / R) + 1) / 2; i.style.transform = k > 1.001 ? `scale(${k.toFixed(3)})` : ''; }); };
  const on = () => document.body.classList.contains('nav-mini') && matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches;
  nav.addEventListener('mousemove', e => { if (!on()) return; y = e.clientY; raf ||= requestAnimationFrame(paint); });
  nav.addEventListener('mouseleave', () => { y = null; raf ||= requestAnimationFrame(paint); });
}
function placeSideNav() {
  document.body.classList.toggle('side-nav', NAV_WIDE.matches);
  document.body.classList.toggle('nav-mini', NAV_WIDE.matches && navMini());
  const m = NAV_WIDE.matches && navMini();
  ['title', 'aria-label'].forEach(a => $('navMini').setAttribute(a, m ? 'Allarga il menu' : 'Riduci il menu'));
  if (NAV_WIDE.matches) closeNav();
  moveRangeBar();
}
// Schermo largo: la barra delle date sta nell'intestazione, sulla stessa riga del nome della pagina e di Sincronizza
function moveRangeBar() {
  const bar = $('rangeBar'), head = document.querySelector('header');
  if (!bar || !head) return;
  if (NAV_WIDE.matches && bar.parentNode !== head) { bar.classList.remove('stuck', 'open'); head.insertBefore(bar, head.querySelector('.head-actions')); }
  else if (!NAV_WIDE.matches && bar.parentNode === head) $('rangeSentinel').after(bar);
}
function openNav() {
  document.body.classList.add('nav-open'); $('navScrim').hidden = false; $('menuBtn').setAttribute('aria-expanded', 'true');
}
function closeNav() {
  if (!document.body.classList.contains('nav-open')) return;
  document.body.classList.remove('nav-open'); $('navScrim').hidden = true; $('menuBtn').setAttribute('aria-expanded', 'false');
}
$('menuBtn').onclick = () => (document.body.classList.contains('nav-open') ? closeNav() : openNav());
$('navScrim').onclick = closeNav;
addEventListener('keydown', e => { if (e.key === 'Escape') closeNav(); });
$('navMini').onclick = () => {
  try { localStorage.setItem('navMini', navMini() ? '0' : '1'); } catch { /* ok */ }
  placeSideNav();
  setTimeout(() => dispatchEvent(new Event('resize')), 220); // i grafici si adattano alla nuova larghezza
};
NAV_WIDE.addEventListener('change', placeSideNav);
placeSideNav();
document.querySelectorAll(TAB_BTNS).forEach(b => b.onclick = () => {
  leaveDetailHist();
  document.querySelectorAll(TAB_BTNS).forEach(x => x.classList.toggle('active', x.dataset.tab === b.dataset.tab));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  placeRangeBar(b.dataset.tab); setPageTitle(b.dataset.tab); closeNav();
  window.scrollTo(0, 0); // il menu resta fisso: una scheda nuova si apre sempre dall'inizio
  cloudCount('tab_' + b.dataset.tab); // uso dell'app (per l'amministratore)
  if (b.dataset.tab === 'more') drawMore();
  if (b.dataset.tab === 'set') drawCloud();
  if (b.dataset.tab === 'cusers') drawCloudUsers();
  if (b.dataset.tab === 'cme') { drawCloud(); if (pushSupported() && pushOn()) pushDiag().then(d => { frUi.pdiag = d; drawCmPush(); }); }
  if (b.dataset.tab === 'cdev') drawDevs();
  if (b.dataset.tab === 'cshare') { shUi.open = false; drawShare(); }
  if (b.dataset.tab === 'cbug') { bugUi.sent = false; bugUi.err = ''; drawBug(); }
  if (b.dataset.tab === 'creports') drawReports();
  if (b.dataset.tab === 'friends') { markSeen('fr'); frUi.fresh = new Set(); frUi.openAt = Date.now(); drawFriends(); refreshFriends(true); }
  if (/^c(me|share|dev|bug|reports|users)$/.test(b.dataset.tab)) markSeen('kl');
});
// Guida dentro l'app (resta il menu laterale): si carica la prima volta che la apri, con i gruppi chiusi.
// Ogni link a guida.html nell'app (il «?» del Piano, Apri la guida) apre questa pagina al punto giusto.
let guideLoad = null;
const guideOffset = () => (headEl?.offsetHeight || 0) + 8;
function loadGuide() {
  return guideLoad ||= (async () => {
    const doc = new DOMParser().parseFromString(await (await fetch('guida.html')).text(), 'text/html');
    const css = doc.querySelector('head style'), g = doc.querySelector('.guide');
    if (!g) throw new Error('guida vuota');
    if (css && !$('guideCss')) { css.id = 'guideCss'; document.head.append(document.importNode(css, true)); }
    g.classList.add('in-app');
    $('guidePage').replaceChildren(document.importNode(g, true));
    initGuide($('guidePage').firstElementChild, { offset: guideOffset });
  })().catch(e => { guideLoad = null; $('guidePage').innerHTML = `<p class="hint">Non riesco ad aprire la guida (${esc(e.message)}). <a href="guida.html">Apri la pagina</a></p>`; });
}
async function openGuide(id = '') {
  document.querySelector('nav button[data-tab="guide"]')?.click();
  await loadGuide();
  if (id) guideGo($('guidePage').firstElementChild, id, guideOffset);
}
document.querySelector('nav button[data-tab="guide"]')?.addEventListener('click', () => loadGuide());
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="guida.html"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.closest('#guidePage')) return;
  e.preventDefault();
  openGuide(decodeURIComponent((a.getAttribute('href').split('#')[1] || '')));
});
// Il logo riporta alla Dashboard, dall'inizio
{ const br = document.querySelector('h1.brand'), go = () => document.querySelector('nav button[data-tab="dash"]')?.click();
  br.setAttribute('role', 'button'); br.tabIndex = 0; br.title = 'Dashboard';
  br.onclick = go; br.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; }
// I filtri di periodo valgono per Dashboard, Analisi e Attività (record): la barra sta in testa solo lì
const RANGE_TABS = ['dash', 'ana', 'acts'];
function placeRangeBar(tab) {
  const show = RANGE_TABS.includes(tab);
  document.getElementById('rangeBar').hidden = !show;
  document.getElementById('rangeSentinel').hidden = !show;
}

// ---------- Impostazioni ----------
function fillSettings() {
  for (const k of ['ftp', 'lthr', 'weight']) $(k).value = settings[k] ?? '';
}

// ---------- Accedi con intervals.icu (OAuth) ----------
// Unico accesso: OAuth. Il Client ID è pubblico (è nell'indirizzo di accesso).
// Chi era già collegato con la vecchia chiave API continua a funzionare finché non accede qui.
const OAUTH_ID = '2245';
const OAUTH_SCOPE = 'ACTIVITY:WRITE,WELLNESS:WRITE,CALENDAR:WRITE,SETTINGS:WRITE';
// chi ha fatto l'accesso prima della v396 ha solo ACTIVITY:READ: deve rinnovarlo per scrivere lo sforzo (RPE) su intervals
const canWriteAct = () => (settings.token ? /ACTIVITY:WRITE/.test(settings.oauthScope || '') : !!settings.apiKey);
const needReauth = () => !!settings.token && !canWriteAct();
// indirizzo di ritorno registrato su intervals: la cartella dell'app, senza index.html
const OAUTH_BACK = location.origin + location.pathname.replace(/index\.html$/, '');
function drawLogin() {
  const tok = !!settings.token;
  $('oauthOut').hidden = tok; $('oauthIn').hidden = !tok;
  $('oauthOld').hidden = tok || !settings.apiKey;
  $('oauthName').textContent = settings.athleteName || 'il tuo account';
  // in Il mio cloud: come sei collegato a intervals; «Esci» solo con l'accesso nuovo (la vecchia chiave si cambia in Impostazioni)
  $('cmIcu').hidden = !loggedIn();
  $('cmIcuName').textContent = tok ? `✓ Collegato come ${settings.athleteName || 'il tuo account'}` : '✓ Collegato con la chiave API';
  $('cmIcuHow').textContent = tok ? 'Accedi con intervals · su questo dispositivo' : 'Vecchio collegamento: passa al nuovo accesso in Impostazioni';
  $('oauthLogout').hidden = !tok;
  drawReauth();
}
$('setToCloud').onclick = () => document.querySelector('#mainNav [data-tab="cme"]')?.click();
const oauthGo = async () => {
  const o = await oauthUrl({ clientId: OAUTH_ID, redirect: OAUTH_BACK, scope: OAUTH_SCOPE });
  try { localStorage.setItem('oauthPending', JSON.stringify({ verifier: o.verifier, state: o.state, at: Date.now() })); } catch { /* ok */ }
  location.href = o.url;
};
$('oauthLogin').onclick = oauthGo;
// Avviso in Dashboard: accesso con i permessi vecchi → un tocco per rinnovarlo (i dati restano)
function drawReauth() {
  const box = $('reauth'); box.hidden = !needReauth();
  if (!box.hidden) box.innerHTML = `<p><b>Rinnova l'accesso a intervals</b> Serve un permesso in più per salvare su intervals lo sforzo della palestra (RPE). Un tocco, i tuoi dati restano.</p>
    <div class="cloud-btns"><button type="button" class="primary" data-reauth>Rinnova</button></div>`;
}
$('reauth').onclick = e => { if (e.target.closest('[data-reauth]')) oauthGo(); };
// "Esci" dimentica il collegamento solo su questo dispositivo: gli altri restano collegati.
// Per togliere l'accesso a KAIROS ovunque: intervals.icu → Impostazioni → App.
$('oauthLogout').onclick = () => {
  if (!confirm('Scollegare intervals da questo dispositivo?')) return; // i dati salvati e gli altri dispositivi restano
  settings = { ...settings, token: null, athleteName: null };
  if (!settings.apiKey) settings.athleteId = '';
  saveSettings(settings); prefs.forget(); cloudForget(); fillSettings(); drawLogin(); drawPrefState(); drawCloud(); status('Scollegato da intervals.');
};
// Ritorno da intervals con il codice di autorizzazione
async function oauthReturn() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return false;
  history.replaceState(null, '', OAUTH_BACK + location.hash);
  let p = null; try { p = JSON.parse(localStorage.getItem('oauthPending')); localStorage.removeItem('oauthPending'); } catch { /* ok */ }
  if (q.has('error')) { status('Accesso a intervals annullato.'); return false; }
  if (!p || p.state !== q.get('state')) { status('Accesso a intervals non riuscito: riprova da Impostazioni.'); return false; }
  try {
    status('Collegamento a intervals…');
    const r = await oauthToken({ clientId: OAUTH_ID, code: q.get('code'), verifier: p.verifier });
    settings = { ...settings, apiKey: null, token: r.token, athleteId: r.athleteId || '0', athleteName: r.name, oauthScope: r.scope };
    saveSettings(settings);
    status(`Collegato a intervals come ${r.name || 'atleta'}.`);
    return true;
  } catch (e) { status(e.message); return false; }
}

// ---------- KAIROS Cloud: accessi, impostazioni e uso; l'amministratore vede gli utenti ----------
// Le impostazioni di KAIROS che vede l'amministratore: obiettivo, scarichi, schede e un riassunto del Piano (niente uscite)
function cloudPrefs() {
  const j = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const ed = Object.values(planEdits());
  return { goal: j('goal'), deloads: j('deloads'), noDeloads: j('noDeloads'), dashCards: j('dashCards'), theme: localStorage.getItem('theme') || 'auto',
    plan: { mod: ed.filter(e => e?.mod).length, ok: ed.filter(e => e?.ok).length, sent: ed.filter(e => e?.sent).length, skip: ed.filter(e => e?.skip).length, io: Object.keys(planIO()).length },
    ftp: settings.ftp || null, login: settings.token ? 'oauth' : settings.apiKey ? 'chiave' : null };
}
// Valori degli ultimi 28 giorni (fitness e fatica; Readiness, HRV, FC a riposo e sonno li tiene il cloud solo con il
// consenso) e lo stato della sincronizzazione: quando è riuscita, l'ultimo errore, quanti giorni hanno HRV/FC/sonno
let cloudLast = null;
// Da quando usi KAIROS (stima): la data più lontana tra le sensazioni indicate e le impostazioni cambiate
// (anche quelle arrivate da intervals dagli altri dispositivi)
function firstUse() {
  const ts = Object.keys(localFeel()).map(d => new Date(d + 'T12:00').getTime());
  try { ts.push(...Object.values(JSON.parse(localStorage.getItem('syncMeta'))?.t || {})); } catch { /* ok */ }
  const ok = ts.filter(t => t > Date.UTC(2026, 10, 1) && t <= Date.now());
  return ok.length ? Math.min(...ok) : null;
}
async function cloudData({ p, wellRaw, rHist, acts }) {
  if (!cloudReady()) return;
  const k = t => dayKey(t), from = sod(Date.now()) - 27 * 864e5;
  const wl = new Map(wellRaw.filter(w => w.date >= from).map(w => [k(w.date), w])), rd = new Map(rHist.map(r => [k(r.date), r.score]));
  const days = p.filter(x => x.date >= from && x.date <= Date.now()).map(x => { const w = wl.get(k(x.date)) || {};
    return { day: k(x.date), ctl: x.ctl ?? null, atl: x.atl ?? null, ready: rd.get(k(x.date)) ?? null, hrv: w.hrv ?? null, rhr: w.restingHR ?? null, sleep: w.sleepSecs ? w.sleepSecs / 3600 : null }; });
  const has = f => { const l = [...wl.values()].filter(f); return { n: l.length, last: l.length ? k(Math.max(...l.map(w => w.date))) : null }; };
  let err = null; try { err = JSON.parse(localStorage.getItem('syncErr')); } catch { /* ok */ }
  const rides = acts.filter(a => !a.planned);
  const diag = { lastSync: (await kvGet('lastSync')) || null, err, device: cloudDevice(), version: APP_VERSION, proxy: !!settings.proxyUrl, login: settings.token ? 'oauth' : settings.apiKey ? 'chiave' : null,
    rides: rides.length, lastRide: rides.length ? k(Math.max(...rides.map(a => a.date))) : null, wellDays: wl.size,
    hrv: has(w => w.hrv > 0), rhr: has(w => w.restingHR > 0), sleep: has(w => w.sleepSecs > 0), ready: rHist.length > 0 };
  cloudLast = { days, diag };
  drawCmSync();
  try { await cloudDaily(cloudLast); } catch (e) { console.warn('cloud', e.message); }
  drawCloudAsk();
  // Amici: i miei valori riassunti (li vedono solo gli amici che ho accettato)
  frMe = await myFriendStats({ p, wellRaw, rd, acts: rides });
  drawFriends();
  if (cloudUser()) { try { await cloudStats(frSend(frMe)); } catch (e) { console.warn('cloud', e.message); } refreshFriends(); }
}
// Valori riassunti per gli amici: settimana in corso (uscite in bici, da lunedì), fitness e forma, fitness degli ultimi
// 91 giorni, gara obiettivo, watt migliori a 90 giorni (5″, 1′, 5′, 20′). Come sto e peso partono solo se scelgo di condividerli (frSend).
let frMe = null, frSim = [];
async function myFriendStats({ p, wellRaw, rd, acts }) {
  const mon = mondayIso(), monT = new Date(mon + 'T00:00').getTime();
  const wk = acts.filter(a => a.date >= monT && a.date <= Date.now());
  const week = { from: mon, n: wk.length, h: wk.reduce((x, a) => x + (a.movingTime || 0), 0), km: Math.round(wk.reduce((x, a) => x + (a.distance || 0), 0) / 100) / 10,
    up: Math.round(wk.reduce((x, a) => x + upOut(a), 0)), load: Math.round(wk.reduce((x, a) => x + (a.tss || 0), 0)) };
  const today = sod(Date.now()), pt = p.filter(x => x.date <= today), last = pt[pt.length - 1] || {};
  const fit = pt.slice(-184).map(x => (x.ctl == null ? null : Math.round(x.ctl * 10) / 10));
  let goal = null; try { const g = JSON.parse(localStorage.getItem('goal')); const x = g?.season === 'year' ? g.yGoal : g; if (x?.date) goal = { name: String(x.name || '').slice(0, 60), date: x.date }; } catch { /* nessuno */ }
  // watt migliori: 42 giorni, 6 mesi e di sempre
  const best = c => { const o = {}; for (const sec of [5, 60, 300, 1200]) if (c?.[sec] > 0) o[sec] = Math.round(c[sec]); return o; };
  const pw = best(await kvGet('curve42')), cf = (await kvGet('curveFr')) || {}, pw6 = best(cf.c6), pwA = best(cf.ca);
  // fitness di fine mese per tutta la storia e ore (decimi) e TSS di ogni mese
  const mk = t => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); }, mIso = m => `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`;
  const fm = new Map(); for (const x of pt) if (x.ctl != null) fm.set(mk(x.date), Math.round(x.ctl));
  const f0 = fm.size ? Math.min(...fm.keys()) : null, nowM = mk(Date.now());
  const fitM = f0 == null ? null : { from: mIso(f0), v: Array.from({ length: nowM - f0 + 1 }, (_, i) => fm.get(f0 + i) ?? null) };
  const past = acts.filter(a => a.date <= Date.now()), m0 = past.length ? Math.min(...past.map(a => mk(a.date))) : null;
  let mtot = null;
  if (m0 != null) { const z = () => Array(nowM - m0 + 1).fill(0); mtot = { from: mIso(m0), h: z(), t: z(), km: z(), up: z() };
    for (const a of past) { const i = mk(a.date) - m0; mtot.h[i] += (a.movingTime || 0) / 360; mtot.t[i] += a.tss || 0;
      if (!a.sport && !a.dupOf) { mtot.km[i] += (a.distance || 0) / 1000; mtot.up[i] += upOut(a); } } // km e dislivello: solo bici
    for (const k of ['h', 't', 'km', 'up']) mtot[k] = mtot[k].map(Math.round); } // h in decimi d'ora
  // ultime 26 settimane (6 mesi; 42 gg = le ultime 6): ore (secondi) e TSS di ogni settimana, dalla più vecchia a questa
  const w0 = new Date(mon + 'T00:00'); w0.setDate(w0.getDate() - 175);
  const wks = { from: dayKey(w0.getTime()), h: Array(26).fill(0), t: Array(26).fill(0) };
  for (const a of acts) { const i = Math.floor((a.date - w0.getTime()) / (7 * 864e5)); if (i >= 0 && i < 26 && a.date <= Date.now()) { wks.h[i] += a.movingTime || 0; wks.t[i] += a.tss || 0; } }
  wks.h = wks.h.map(x => Math.round(x / 60) * 60); wks.t = wks.t.map(Math.round);
  // ultime uscite (14 giorni, al massimo 10): solo i valori riassunti, mai mappa né percorso
  const r0 = today - 13 * 864e5;
  const rides = acts.filter(a => a.date >= r0 && a.date <= Date.now()).sort((a, b) => b.date - a.date).slice(0, 10)
    .map(a => ({ d: dayKey(a.date), n: cleanName(a.name).slice(0, 40), o: a.indoor ? 0 : 1, s: Math.round((a.movingTime || 0) / 60) * 60,
      km: Math.round((a.distance || 0) / 100) / 10, up: Math.round(upOut(a)), tss: Math.round(a.tss || 0), np: a.np ? Math.round(a.np) : null, ...rideMore(a) }));
  // totali e record, solo bici (dislivello all'aperto): ultimi 42 giorni, 6 mesi, anno in corso, da sempre
  const bk = acts.filter(a => !a.sport && !a.dupOf && a.date <= Date.now()), y0 = new Date(new Date().getFullYear(), 0, 1).getTime();
  const agg = l => ({ n: l.length, km: Math.round(l.reduce((x, a) => x + (a.distance || 0), 0) / 100) / 10, up: Math.round(l.reduce((x, a) => x + upOut(a), 0)), s: Math.round(l.reduce((x, a) => x + (a.movingTime || 0), 0) / 60) * 60 });
  const mx = f => bk.reduce((x, a) => Math.max(x, f(a) || 0), 0);
  const tot = { w6: agg(bk.filter(a => a.date >= today - 41 * 864e5)), m6: agg(bk.filter(a => a.date >= today - 181 * 864e5)), from: bk.length ? dayKey(Math.min(...bk.map(a => a.date))) : null, yr: new Date().getFullYear(), y: agg(bk.filter(a => a.date >= y0)), all: agg(bk),
    rec: { km: Math.round(mx(a => a.distance) / 100) / 10, up: Math.round(mx(upOut)), s: Math.round(mx(a => a.movingTime) / 60) * 60 } };
  // le mie uscite degli ultimi 3 mesi, per confrontare un'uscita di un amico con una mia simile: restano sul telefono, non partono
  frSim = bk.filter(a => a.date >= today - 90 * 864e5).map(a => ({ d: dayKey(a.date), n: cleanName(a.name).slice(0, 40), o: a.indoor ? 0 : 1, s: a.movingTime || 0, tss: a.tss || 0, ...rideMore(a) })).filter(r => r.b && r.s > 0);
  const k = dayKey(today), w = wellRaw.find(x => dayKey(x.date) === k) || {};
  return { v: 1, week, wks, mon: mtot, rides, tot, fitM, pw6, pwA, ctl: last.ctl != null ? Math.round(last.ctl) : null, atl: last.atl != null ? Math.round(last.atl) : null,
    form: last.ctl != null && last.atl != null ? Math.round(last.ctl - last.atl) : null, fit, fitTo: pt.length ? dayKey(pt[pt.length - 1].date) : null, goal, pw,
    ready: rd.get(k) ?? null, hrv: w.hrv ?? null, rhr: w.restingHR ?? null, kg: settings.weight || null };
}
// Uscita aperta dagli amici: potenza media, IF, FC, cadenza, lavoro, % nelle zone di potenza e sforzi migliori (solo numeri)
function rideMore(a) {
  const o = {}, t = (a.zones || []).reduce((x, y) => x + y, 0), r = Math.round;
  if (a.avgPower > 0) { o.ap = r(a.avgPower); o.kj = r(a.avgPower * (a.movingTime || 0) / 1000); }
  const IF = a.ifactor || (a.np && settings.ftp ? a.np / settings.ftp : null); if (IF) o.if = +IF.toFixed(2);
  if (a.avgHr > 0) o.hr = r(a.avgHr);
  if (a.be?.cad) o.cad = a.be.cad;
  if (t > 0) o.z = a.zones.map(s => r(s / t * 100));
  if (a.be && [5, 60, 300, 1200].some(s => a.be[s])) o.b = Object.fromEntries([5, 60, 300, 1200].filter(s => a.be[s]).map(s => [s, a.be[s]]));
  return o;
}
// agli amici solo quello che scelgo di condividere (io nella mia app vedo sempre tutto)
// Ogni voce spenta in Condivisione non parte; «hide» dice agli amici cosa non condividi (lì compare 🔒)
const frSend = s => { if (!s) return s; const sh = frShare(), o = { ...s }, hide = [];
  if (!sh.week) { delete o.week; delete o.wks; delete o.mon; hide.push('week'); }
  if (!sh.fit) { ['ctl', 'atl', 'form', 'fit', 'fitTo', 'fitM'].forEach(k => delete o[k]); hide.push('fit'); }
  if (!sh.pw) { delete o.pw; delete o.pw6; delete o.pwA; hide.push('pw'); }
  if (!sh.tot) { delete o.tot; hide.push('tot'); }
  if (!sh.goal) { delete o.goal; hide.push('goal'); }
  if (!sh.health) { delete o.ready; delete o.hrv; delete o.rhr; hide.push('health'); }
  if (!sh.kg || !o.kg) delete o.kg;
  if (!sh.rides) { delete o.rides; hide.push('rides'); } else if (!sh.rname && o.rides) o.rides = o.rides.map(({ n, ...r }) => r);
  if (hide.length) o.hide = hide;
  while (o.rides?.length && JSON.stringify(o).length > 15000) o.rides = o.rides.slice(0, -1); // resta sotto il limite del cloud
  return o; };
// Pagina Condivisione (Kloud)
const shUi = { open: false };
function drawShare() {
  if (!document.querySelector('#tab-cshare.active')) return;
  if (!friendsCached() && cloudUser()) refreshFriends(true).then(() => { if (friendsCached()) drawShare(); });
  $('cShare').innerHTML = sharePageHtml({ share: frShare(), findable: friendsCached() ? !!friendsCached().findable : true, admin: !!cloudUser()?.admin, hz: cloudHealth() === '1', preview: frMe ? frSend(frMe) : null, open: shUi.open, nick: friendsCached()?.nick || '', real: cloudUser()?.name || '' });
}
$('cShare').onclick = e => { if (e.target.closest('[data-sh-prev]')) { shUi.open = !shUi.open; drawShare(); } };
$('cShare').addEventListener('submit', async e => { // il nome per gli amici
  if (!e.target.matches('[data-sh-nick]')) return;
  e.preventDefault(); const i = e.target.querySelector('input'), b = e.target.querySelector('button'); b.disabled = true;
  try { const n = await cloudNick(i.value); status(n ? `Gli amici ora ti vedono come «${n}».` : 'Gli amici ti vedono col nome di intervals.icu.'); drawShare(); refreshFriends(true); }
  catch (er) { status(`Nome non salvato: ${er.message}`); b.disabled = false; }
});
$('cShare').addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.sh) {
    setFrShare({ [t.dataset.sh]: t.checked });
    status(t.checked ? 'Gli amici lo vedranno dal prossimo aggiornamento.' : 'Non è più visibile agli amici.');
    drawShare(); render(); // ricalcola e rimanda i valori riassunti
  } else if (t.matches('[data-sh-find]')) {
    const on = t.checked;
    try { await cloudFindable(on); status(on ? 'Ora chi usa KAIROS ti trova cercando il tuo nome.' : 'Non ti trovano più per nome: solo con il tuo codice.'); }
    catch (er) { t.checked = !on; status(`Non riesco a cambiarlo: ${er.message}`); }
  } else if (t.matches('[data-sh-hz]')) {
    setCloudHealth(t.checked); drawCloudAsk();
    status(t.checked ? 'L\'amministratore vedrà come stai.' : 'Come stai resta privato.');
    if (cloudLast) try { await cloudDaily(cloudLast); } catch { /* ok */ }
  }
});
// Una volta: «l'amministratore può vedere come stai?» (in Dashboard, finché non rispondi; poi in Impostazioni)
function drawCloudAsk() {
  const box = $('cloudAsk');
  box.hidden = !(cloudOn() && cloudUser() && cloudHealth() == null);
  if (box.hidden) return;
  box.innerHTML = `<p><b>${kloudIco('kl-ico kl-in')} Come stai, visibile all'amministratore?</b> Readiness, sonno, HRV e FC a riposo degli ultimi 28 giorni: servono a capire se i dati arrivano e a darti una mano. Puoi cambiare idea in ${kloudIco('kl-ico kl-in')} Kloud → Condivisione.</p>
    <div class="cloud-btns"><button type="button" class="primary" data-ch="1">Sì</button><button type="button" data-ch="0">No</button></div>`;
}
$('cloudAsk').onclick = async e => {
  const b = e.target.closest('[data-ch]'); if (!b) return;
  const yes = b.dataset.ch === '1';
  // al primo «Sì» si accendono anche le notifiche (risposte dell'amministratore, amicizie): il permesso si chiede subito, col tocco
  const pu = yes && pushSupported() && !pushOn() && Notification.permission !== 'denied' ? cloudPushOn().then(() => true, () => false) : null;
  setCloudHealth(yes); drawCloudAsk(); drawCloud();
  status(yes ? 'L\'amministratore vedrà come stai.' : 'Come stai resta privato.');
  if (pu && await pu) { status('L\'amministratore vedrà come stai · notifiche accese su questo dispositivo.'); frUi.pdiag = await pushDiag().catch(() => ''); drawCmPush(); }
  if (cloudLast) try { await cloudDaily(cloudLast); } catch { /* ok */ }
};
async function cloudGo(force = false) {
  if (cloudReady() && loggedIn()) {
    try { await cloudHello({ icuAuth: icuAuth(settings), athleteId: settings.athleteId, version: APP_VERSION, prefs: cloudPrefs, first: firstUse, force }); }
    catch (e) { console.warn('cloud', e.message); }
    if (cloudLast) try { await cloudDaily(cloudLast); } catch { /* ok */ }
    if (frMe && cloudUser()) try { await cloudStats(frSend(frMe)); } catch { /* ok */ }
    refreshFriends();
    cloudPushCheck().catch(e => console.warn('notifiche', e.message));
  }
  drawCloud(); drawCloudAsk(); drawFriends(); frInviteOpen(); refreshRepBadge();
}
let cloudOpen = null; // utente aperto nella vista admin
// Menu dell'amministratore: «KAIROS Cloud» si apre e si chiude (scelta ricordata sul dispositivo)
const navCloudOpen = () => { try { return localStorage.getItem('navCloud') !== '0'; } catch { return true; } };
// visibile a chi è collegato a intervals; scollegato dal cloud resta solo «Il mio cloud» (per ricollegarsi)
function drawNavCloud() {
  const vis = cloudReady() && loggedIn(), con = vis && cloudOn() && !!cloudUser(), adm = con && !!cloudUser()?.admin;
  const open = navCloudOpen() || /^c(me|share|dev|bug|reports|users)$/.test(document.body.dataset.tab || '');
  $('navCloud').hidden = !vis; $('navCloudSub').hidden = !vis || !open;
  $('navCloud').setAttribute('aria-expanded', String(open));
  $('navCloudSub').querySelectorAll('.cl-on').forEach(b => { b.hidden = !con || (b.classList.contains('cl-admin') && !adm) || (b.classList.contains('cl-user') && adm); });
}
// Puntino sul ☰: richieste di amicizia o (per l'amministratore) segnalazioni aperte
const dot = { fr: 0, rep: 0 };
const drawDot = () => { $('frDot').hidden = !(dot.fr || dot.rep); tbBadge('friends', dot.fr); tbBadge('more', dot.rep); if (document.body.dataset.tab === 'more') drawMore(); };
// Utente: le risposte dell'amministratore non ancora lette (ultimo messaggio suo, più recente di quando hai aperto le tue segnalazioni)
const REP_SEEN = 'repSeen';
const repSeen = () => { try { return JSON.parse(localStorage.getItem(REP_SEEN)); } catch { return null; } };
const lastAdminAt = r => (r.last === 'admin' ? r.msgs?.[r.msgs.length - 1]?.at || r.replied || 0 : 0);
function markRepSeen(list) { // aprendo «Segnala un problema» le risposte sono lette (anche sugli altri dispositivi)
  const m = repSeen() || {}, add = {}; (list || []).forEach(r => { const at = lastAdminAt(r); if (at && at > (m[r.id] || 0)) m[r.id] = add[r.id] = at; });
  try { localStorage.setItem(REP_SEEN, JSON.stringify(m)); } catch { /* ok */ }
  if (Object.keys(add).length) seenPush({ rep: add });
}
// Avvisi visti su un altro dispositivo dello stesso account: si prendono dal cloud (al massimo ogni 30 secondi)
// e si uniscono a quelli di qui; quello che vedi qui si manda al cloud
let seenAt = 0, seenP = null;
function seenPush(o) { if (cloudOn() && cloudUser()) cloudSeenAdd(o).catch(() => {}); }
function pullSeen() {
  if (!cloudOn() || !cloudUser()) return Promise.resolve(false);
  if (seenP) return seenP;
  if (Date.now() - seenAt < 30e3) return Promise.resolve(false);
  seenP = cloudSeen().then(c => {
    seenAt = Date.now(); let ch = false;
    const m = repSeen();
    if (m && c.rep) { for (const [k, v] of Object.entries(c.rep)) if (v > (m[k] || 0)) { m[k] = v; ch = true; } if (ch) try { localStorage.setItem(REP_SEEN, JSON.stringify(m)); } catch { /* ok */ } }
    let f; try { f = JSON.parse(localStorage.getItem(FR_SEEN)); } catch { f = null; }
    if (Array.isArray(f) && Array.isArray(c.fr)) { const set = new Set(f), add = c.fr.filter(k => !set.has(k)); if (add.length) { ch = true; try { localStorage.setItem(FR_SEEN, JSON.stringify([...f, ...add])); } catch { /* ok */ } } }
    return ch;
  }).catch(() => false).finally(() => { seenP = null; });
  return seenP;
}
async function refreshRepBadge(list = null) {
  if (cloudOn() && cloudUser() && !cloudUser().admin) {
    try { [list] = await Promise.all([list || cloudMyReports(), pullSeen()]); } catch { return; }
    let m = repSeen();
    if (!m) { m = {}; list.forEach(r => { const at = lastAdminAt(r); if (at && at < Date.now() - 864e5) m[r.id] = at; }); try { localStorage.setItem(REP_SEEN, JSON.stringify(m)); } catch { /* ok */ } } // la prima volta valgono solo le risposte dell'ultimo giorno
    dot.rep = document.body.dataset.tab === 'cbug' ? 0 : list.filter(r => lastAdminAt(r) > (m[r.id] || 0)).length;
    $('bugBadge').hidden = !dot.rep; $('bugBadge').textContent = dot.rep; $('repBadge').hidden = true; return drawDot();
  }
  $('bugBadge').hidden = true;
  if (!(cloudOn() && cloudUser()?.admin)) { dot.rep = 0; $('repBadge').hidden = true; return drawDot(); }
  try { list ||= await cloudAdminReports(); } catch { return; }
  dot.rep = list.filter(r => !r.done && r.last !== 'admin').length; // solo quelle che aspettano una risposta: le altre le chiude l'utente
  $('repBadge').hidden = !dot.rep; $('repBadge').textContent = dot.rep; drawDot();
}
// I miei dispositivi
async function drawDevs() {
  try { const r = await cloudDevices(); $('cDevs').innerHTML = devicesHtml(r.devices); $('cAcc').innerHTML = accessHtml(r.access); } catch (e) { $('cDevs').innerHTML = `<p class="fr-err">${esc(e.message)}</p>`; $('cAcc').innerHTML = ''; }
}
$('cDevs').onclick = async e => {
  const b = e.target.closest('[data-cm-drop]'); if (!b) return;
  if (!confirm('Disconnettere questo dispositivo? Smette di ricevere le notifiche; se lo riapri si ricollega da solo.')) return;
  b.disabled = true;
  try { await cloudDeviceRemove(b.dataset.cmDrop); status('Dispositivo disconnesso.'); } catch (er) { status(er.message); }
  drawDevs();
};
// Segnalazioni aperte sullo schermo: si rileggono dal cloud quando torni nell'app, dopo una sincronizzazione e ogni minuto
// (così una risposta arrivata mentre la pagina era aperta compare senza riaprirla dal menu)
function refreshRepTabs() {
  const t = document.querySelector('.tab.active')?.id, box = t && $(t);
  // mentre scrivi (testo o risposta) non si ridisegna nulla
  if (!box || box.contains(document.activeElement) && document.activeElement.matches('input, textarea')) return;
  if (t === 'tab-cbug' && !bugUi.busy && !bugUi.mbusy && !Object.keys(bugUi.mimg).length && ![...box.querySelectorAll('.cm-ans input')].some(i => i.value)) drawBug();
  if (t === 'tab-creports' && ![...box.querySelectorAll('.cm-ans input')].some(i => i.value)) drawReports();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refreshRepTabs(); refreshRepBadge(); } });
setInterval(() => { if (document.visibilityState === 'visible') refreshRepBadge(); }, 5 * 60e3); // il numero delle risposte nuove resta aggiornato
setInterval(() => { if (document.visibilityState === 'visible') refreshRepTabs(); }, 60e3);
// Segnala un problema
const bugUi = { reports: null, all: null, priv: false, err: '', sent: false, img: '', busy: false, mimg: {}, mbusy: null, mfor: null };
async function drawBug(load = true) {
  const keep = $('cmBugText')?.value || '', ans = new Map([...$('cBug').querySelectorAll('[data-cm-msg] input')].map(i => [i.closest('[data-cm-msg]').dataset.cmMsg, i.value]));
  $('cBug').innerHTML = bugHtml(bugUi); if (keep) $('cmBugText').value = keep; // dopo l'invio il testo è già vuoto
  $('cBug').querySelectorAll('[data-cm-msg] input').forEach(i => { const v = ans.get(i.closest('[data-cm-msg]').dataset.cmMsg); if (v) i.value = v; }); // i messaggi a metà restano
  fillThumbs($('cBug'));
  if (!load) return;
  const all = cloudAllReports().catch(() => bugUi.all); // quelle degli altri: se non arrivano resta l'elenco di prima
  try { bugUi.reports = await cloudMyReports(); } catch (e) { bugUi.reports = []; bugUi.err = e.message; }
  bugUi.all = await all;
  if (document.body.dataset.tab === 'cbug') { markRepSeen(bugUi.reports); refreshRepBadge(bugUi.reports); } // le risposte ora sono lette: via il numero
  drawBug(false);
}
$('cBug').addEventListener('submit', async e => {
  const m = e.target.closest('[data-cm-msg]');
  if (m) { // risposta dell'utente nella sua segnalazione: torna aperta e l'amministratore riceve la notifica
    e.preventDefault();
    const id = m.dataset.cmMsg, inp = m.querySelector('input'), v = inp.value.trim(), im = bugUi.mimg[id] || ''; if (!v && !im) return;
    const sb = m.querySelector('button[type=submit]'); sb.disabled = true;
    try { await cloudReportMsg(+id, v, im); inp.value = ''; delete bugUi.mimg[id]; status('Messaggio inviato.'); } catch (er) { status(er.message); sb.disabled = false; return; }
    drawBug(); return;
  }
  if (!e.target.matches('[data-cm-bug]')) return;
  e.preventDefault();
  const t = $('cmBugText').value.trim(); if (!t) return;
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  bugUi.err = ''; bugUi.sent = false;
  try { await cloudReport(t, APP_VERSION, bugUi.img, bugUi.priv); bugUi.sent = true; bugUi.img = ''; bugUi.priv = false; $('cmBugText').value = ''; } catch (er) { bugUi.err = er.message; }
  drawBug();
});
// Immagine allegata: il telefono la rimpicciolisce (lato lungo 1600 px, JPEG) prima di inviarla
function shrinkImg(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Immagine non leggibile: prova con uno screenshot o una foto JPEG.')); };
    im.onload = () => {
      URL.revokeObjectURL(url);
      let side = 1600, q = 0.82, out = '';
      for (let k = 0; k < 6; k++) {
        const r = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * r)); c.height = Math.max(1, Math.round(im.naturalHeight * r));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q);
        if (out.length < 600e3) break;
        side = Math.round(side * 0.8); q = Math.max(0.6, q - 0.06);
      }
      ok(out);
    };
    im.src = url;
  });
}
$('cBug').addEventListener('click', e => {
  if (e.target.closest('[data-cm-imgpick]')) $('cmBugFile').click();
  else if (e.target.closest('[data-cm-imgdel]')) { bugUi.img = ''; drawBug(false); }
  else if (e.target.closest('[data-cm-fpriv]')) { bugUi.priv = !bugUi.priv; drawBug(false); } // la prossima segnalazione: pubblica o privata
  else if (e.target.closest('[data-cm-mpick]')) { bugUi.mfor = e.target.closest('[data-cm-mpick]').dataset.cmMpick; $('cmMsgFile').click(); } // immagine per un messaggio
  else if (e.target.closest('[data-cm-mimgdel]')) { delete bugUi.mimg[e.target.closest('[data-cm-mimgdel]').dataset.cmMimgdel]; drawBug(false); }
  else if (e.target.closest('[data-cm-arch]')) { // l'utente archivia (o ripristina) una segnalazione risolta
    const b = e.target.closest('[data-cm-arch]'); b.disabled = true;
    cloudReportArch(+b.dataset.cmArch, b.dataset.v === '1').then(() => drawBug(), er => { status(er.message); b.disabled = false; });
  } else if (e.target.closest('[data-cm-priv]')) { // la sua segnalazione: «Solo per Matteo» o visibile a tutti
    const b = e.target.closest('[data-cm-priv]'); b.disabled = true;
    cloudReportPriv(+b.dataset.cmPriv, b.dataset.v === '1').then(() => drawBug(), er => { status(er.message); b.disabled = false; });
  } else if (e.target.closest('[data-cm-udone]')) { // l'utente segna risolta (o riapre) la sua segnalazione
    const b = e.target.closest('[data-cm-udone]'); b.disabled = true;
    cloudReportDone(+b.dataset.cmUdone, b.dataset.v === '1').then(() => drawBug(), er => { status(er.message); b.disabled = false; });
  }
});
$('cBug').addEventListener('change', async e => {
  if (e.target.id === 'cmMsgFile' && e.target.files[0] && bugUi.mfor) {
    const id = bugUi.mfor; bugUi.mbusy = id; drawBug(false);
    try { bugUi.mimg[id] = await shrinkImg(e.target.files[0]); } catch (er) { status(er.message); }
    bugUi.mbusy = null; drawBug(false); return;
  }
  if (e.target.id !== 'cmBugFile' || !e.target.files[0]) return;
  bugUi.busy = true; bugUi.err = ''; bugUi.sent = false; drawBug(false);
  try { bugUi.img = await shrinkImg(e.target.files[0]); } catch (er) { bugUi.err = er.message; }
  bugUi.busy = false; drawBug(false);
});
// Miniature delle immagini allegate (scaricate una volta) e immagine a tutto schermo al tocco
const repImgs = new Map();
function fillThumbs(root) {
  root.querySelectorAll('[data-cm-img]').forEach(b => {
    const id = b.dataset.cmImg;
    if (!repImgs.has(id)) repImgs.set(id, cloudReportImg(id).catch(() => { repImgs.delete(id); return ''; }));
    repImgs.get(id).then(src => { if (src && !b.firstChild) { const im = new Image(); im.alt = ''; im.src = src; b.append(im); } });
  });
}
function showImg(src) {
  const ov = document.createElement('div'); ov.className = 'img-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Immagine');
  const im = new Image(); im.src = src; im.alt = 'Immagine allegata'; ov.append(im);
  const close = () => { ov.remove(); removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') close(); };
  ov.onclick = close; addEventListener('keydown', esc); document.body.append(ov);
}
for (const box of ['cBug', 'cReports']) $(box).addEventListener('click', e => {
  const b = e.target.closest('[data-cm-img]'); if (!b) return;
  const src = b.querySelector('img')?.src; if (src) showImg(src);
});
// Amministratore: segnalazioni
let repList = null, repErr = '';
// Accesso di Claude alle segnalazioni: una chiave creata qui, mostrata una sola volta, da incollare solo nel modulo
// sicuro dell'ambiente di Claude. Il cloud ne tiene solo l'impronta; «Revoca» la cancella.
let agentOn = null, agentNew = '';
const agentHtml = () => agentOn == null ? '' : `<div class="card ag-card"><h3>Claude · accesso alle segnalazioni</h3>
  ${agentNew ? `<p class="hint">Copia la chiave e incollala <b>solo</b> nel modulo sicuro che ti apre Claude, mai in chat. Non verrà più mostrata.</p>
    <div class="ag-key"><code>${esc(agentNew)}</code><button class="cm-btn" data-ag="copy">Copia</button></div>` : ''}
  <p class="hint">${agentOn ? 'Attivo: Claude può leggere le segnalazioni, segnarle risolte e rispondere. Nient\'altro.' : 'Spento.'}</p>
  <div class="ag-btns">${agentOn ? `<button class="cm-btn" data-ag="new">Nuova chiave</button><button class="cm-btn" data-ag="off">Revoca</button>` : `<button class="cm-btn" data-ag="new">Attiva</button>`}</div></div>`;
function drawRepAll() { $('cReports').innerHTML = reportsHtml(repList, repErr) + agentHtml(); }
async function drawReports(load = true) {
  drawRepAll();
  if (!load) return;
  try { repList = await cloudAdminReports(); repErr = ''; } catch (e) { repErr = e.message; }
  try { agentOn = await cloudAgentKey(); } catch { /* resta com'era */ }
  drawRepAll(); refreshRepBadge(repList); fillThumbs($('cReports'));
}
$('cReports').addEventListener('click', async e => {
  const b = e.target.closest('[data-ag]'); if (!b) return;
  const act = b.dataset.ag;
  if (act === 'copy') { try { await navigator.clipboard.writeText(agentNew); status('Chiave copiata.'); } catch { status('Selezionala e copiala a mano.'); } return; }
  b.disabled = true;
  try {
    if (act === 'off') { agentOn = await cloudAgentKeySet({ off: true }); agentNew = ''; status('Accesso di Claude revocato.'); }
    else {
      const u8 = crypto.getRandomValues(new Uint8Array(32));
      const key = btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      agentOn = await cloudAgentKeySet({ key }); agentNew = key;
    }
  } catch (er) { status(er.message); }
  drawRepAll(); fillThumbs($('cReports'));
});
$('cReports').addEventListener('submit', async e => {
  const f = e.target.closest('[data-cm-ans]'); if (!f) return;
  e.preventDefault();
  const v = f.querySelector('input').value.trim(); if (!v) return;
  f.querySelector('button[type=submit]').disabled = true;
  try { await cloudAdminReport(+f.dataset.cmAns, { reply: v }); status('Risposta inviata.'); } catch (er) { status(er.message); }
  drawReports();
});
$('cReports').addEventListener('click', async e => {
  const b = e.target.closest('[data-cm-done]'); if (!b) return;
  b.disabled = true;
  try { await cloudAdminReport(+b.dataset.cmDone, { done: b.dataset.v === '1' }); } catch (er) { status(er.message); }
  drawReports();
});
// «NEW» su Amici e Kloud nel menu finché non li apri (su questo dispositivo; chi li aveva già usati non lo vede)
const NEW_K = { fr: 'seenFriends', kl: 'seenKloud' };
const isSeen = k => { try { if (localStorage.getItem(NEW_K[k])) return true; const u = JSON.parse(localStorage.getItem('cloudUse')) || {};
  return k === 'fr' ? u.tab_friends > 0 : Object.keys(u).some(x => /^tab_c(me|share|dev|bug|reports|users)$/.test(x)); } catch { return false; } };
const markSeen = k => { try { localStorage.setItem(NEW_K[k], '1'); } catch { /* ok */ } drawNew(); };
function drawNew() { $('newFr').hidden = isSeen('fr'); $('newKl').hidden = isSeen('kl'); }
drawNew();
$('navCloud').onclick = () => {
  markSeen('kl');
  const open = $('navCloudSub').hidden;
  try { localStorage.setItem('navCloud', open ? '1' : '0'); } catch { /* ok */ }
  $('navCloudSub').hidden = !open; $('navCloud').setAttribute('aria-expanded', String(open));
};
function drawCloud() {
  drawNavCloud();
  const card = $('cloudCard'), show = cloudReady() && loggedIn();
  card.hidden = $('cmDevCard').hidden = $('cmSync').hidden = !show;
  if (!show) { $('cmPush').innerHTML = ''; return; }
  const u = cloudUser(), on = cloudOn(), con = on && !!u;
  const ini = String(u?.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  if (con && ini) $('cmAv').textContent = ini; else $('cmAv').innerHTML = kloudIco('kl-ico kl-av'); $('cmAv').classList.toggle('on', con);
  $('cmName').textContent = con ? (u.name || u.id) : 'Kloud';
  const since = u?.since ? new Date(u.since).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : '';
  $('cloudState').textContent = !on ? 'Su questo dispositivo il cloud non registra nulla.' : u ? [u.admin ? 'Amministratore' : 'Utente KAIROS', since && `Da ${since}`, u.n > 1 && `${u.n} accessi`].filter(Boolean).join('\n') : 'Collegamento in corso…';
  $('cmPill').textContent = con ? 'Collegato' : on ? '…' : 'Scollegato'; $('cmPill').classList.toggle('on', con);
  // «come sto» all'amministratore: non serve all'amministratore stesso
  $('cmDev').textContent = cloudDevice();
  $('cmDevSub').textContent = on ? 'Registra accessi, impostazioni e sincronizzazione' : 'Scollegato dal cloud';
  $('cloudToggle').textContent = on ? 'Scollega' : 'Collega';
  $('cloudToggle').classList.toggle('primary', !on);
  $('cmDelRow').hidden = !u;
  drawCmPush(); drawCmSync();
  if (con && u.admin && document.querySelector('#tab-cusers.active')) drawCloudUsers();
}
// Notifiche (solo con il cloud collegato) e sincronizzazione di questo dispositivo, in «Il mio cloud»
function drawCmPush() {
  const u = cloudUser(), con = cloudReady() && loggedIn() && cloudOn() && !!u;
  $('cmPush').innerHTML = con ? pushHtml(frPushState(), !!u.admin) : '';
}
async function drawCmSync() {
  if ($('cmSync').hidden) return;
  let err = null; try { err = JSON.parse(localStorage.getItem('syncErr')); } catch { /* ok */ }
  $('cmSyncBody').innerHTML = syncMeHtml({ ...(cloudLast?.diag || {}), lastSync: (await kvGet('lastSync')) || null, err });
}
$('cmSyncNow').onclick = async () => { $('cmSyncNow').disabled = true; try { await sync(); } finally { $('cmSyncNow').disabled = false; drawCmSync(); } };
async function drawCloudUsers() {
  const box = $('cloudUsers');
  try { box.innerHTML = usersHtml(safeData(await cloudAdminUsers()), cloudOpen); if (cloudOpen) openCloudUser(cloudOpen); }
  catch (e) { box.innerHTML = `<p class="hint">Non riesco a leggere gli utenti: ${esc(e.message)}</p>`; }
}
async function openCloudUser(id) {
  const det = $('cloudUsers').querySelector(`[data-cd="${CSS.escape(id)}"]`);
  if (!det) return;
  det.hidden = false; det.innerHTML = '<p class="hint">Caricamento…</p>';
  try { det.innerHTML = userHtml(safeData(await cloudAdminUser(id)), cardNames()); } catch (e) { det.innerHTML = `<p class="hint">Errore: ${esc(e.message)}</p>`; }
}
$('cloudUsers').onclick = e => {
  const b = e.target.closest('[data-cu]'); if (!b) return;
  const id = b.dataset.cu, was = cloudOpen === id;
  $('cloudUsers').querySelectorAll('.ca-u.on').forEach(x => x.classList.remove('on'));
  $('cloudUsers').querySelectorAll('.ca-det').forEach(x => { x.hidden = true; });
  cloudOpen = was ? null : id;
  if (!was) { b.classList.add('on'); openCloudUser(id); }
};
$('cloudReload').onclick = () => drawCloudUsers();
$('cloudToggle').onclick = async () => {
  if (cloudOn()) { if (!confirm('Scollegare questo dispositivo dal cloud di KAIROS?')) return; await cloudSetOff(true); status('Scollegato dal cloud.'); drawCloud(); }
  else { await cloudSetOff(false); status('Collegamento al cloud…'); await cloudGo(true); status(cloudUser() ? 'Collegato al cloud.' : 'Non riesco a collegarmi al cloud: riprova più tardi.'); }
};
$('cloudDel').onclick = async () => {
  if (!confirm('Eliminare dal cloud tutti i tuoi dati (accessi, impostazioni, uso)? Il cloud resta scollegato finché non lo ricolleghi.')) return;
  try { await cloudDeleteMe(); status('Dati eliminati dal cloud.'); } catch (e) { status(`Non riesco a eliminarli: ${e.message}`); }
  drawCloud();
};
// La scheda «Oggi» con il giorno del Piano: fatto, in calendario o gara → nascosta; riposo → una riga; seduta → quella del Piano
function todayFromPlan(td) {
  const box = $('workout');
  if (td.state !== 'free') { box.hidden = true; return; }
  const openPlan = '<button type="button" class="linkbtn" data-wo-plan>Apri nel Piano</button>'; // solo nei dettagli della seduta
  if (!td.kind || td.kind === 'rest') {
    // tutta la riga porta al Piano, con oggi selezionato
    box.innerHTML = `<div class="wo-rest" data-wo-plan role="button" tabindex="0" title="Apri il giorno nel Piano"><span class="wo-k">Oggi</span><span>Riposo, come da Piano${td.why ? ` · <small>${esc(td.why)}</small>` : ''}</span><span class="wo-go" aria-hidden="true">›</span></div>`;
  } else {
    const body = td.kind === 'strength'
      ? `<ul class="pl-ex">${(td.exercises || []).map(e => `<li>${esc(e.name)} <b>${esc(e.reps)}</b></li>`).join('')}</ul>`
      : td.description ? stepsBlock({ description: td.description }, settings.ftp) : '';
    box.innerHTML = `<details class="wo-box"><summary><span class="wo-k">Oggi</span>
        <span class="wo-n">${esc(td.name || KIND_NAME[td.kind] || '')}${td.secs ? ` <span class="tag">${fmtDur(td.secs)}</span>` : ''}</span>
        <span class="wo-why"><span class="wo-sug" title="Proposta del Piano, non ancora in calendario">Consigliato</span> ${esc([td.short, td.tss ? `${td.tss} TSS` : '', td.why].filter(Boolean).join(' · '))}</span>
        <span class="kb-more">Dettagli</span></summary>
      <div class="wo-body">${body}${openPlan}</div></details>`;
  }
  const go = e => { e.preventDefault(); openPlanDay(dayKey(td.date)); };
  const el = box.querySelector('[data-wo-plan]');
  el.onclick = go;
  el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') go(e); };
}
// Apre il Piano sulla settimana in corso con quel giorno selezionato (e lo porta in vista)
let drawPlanNow = null;
function openPlanDay(key) {
  planWeek = 0;
  const pb = $('planBody'); pb._sel = key; pb._open = {};
  document.querySelector('#mainNav [data-tab=plan]')?.click();
  drawPlanNow?.();
  requestAnimationFrame(() => pb.querySelector('.pl-day.sel')?.scrollIntoView({ block: 'center' }));
}

// ---------- Amici ----------
// La pagina e la scheda si disegnano subito con l'ultima risposta salvata; poi si chiede al cloud (al massimo ogni 2 minuti,
// subito aprendo la pagina). Se il cloud non conosce ancora gli amici (Worker da aggiornare) la pagina lo dice.
const frUi = { fresh: new Set(), openAt: 0, goRides: false, metric: 'h', sel: null, wkm: 'h', pwu: 'w', ykm: 'km', yr: new Date().getFullYear(), per: (() => { try { return localStorage.getItem('frPer') || '42'; } catch { return '42'; } })(), err: '', at: 0, busy: false, pushBusy: false, ptest: '', pdiag: '', find: { open: false, q: '', res: null, err: '', list: null, more: false, busy: false } };
// Uscite nuove degli amici: si sommano nel numero su Amici finché non apri la pagina, che porta subito alle uscite.
// La prima volta valgono tutte come già viste; si ricordano le uscite degli ultimi 15 giorni.
const FR_SEEN = 'frRideSeen';
const rideKeys = P => [...new Set(P.ok.flatMap(p => (p.s?.rides || []).map(r => rideKey(p, r))))];
function frRideSeen(P) {
  let s; try { s = JSON.parse(localStorage.getItem(FR_SEEN)); } catch { s = null; }
  if (!Array.isArray(s)) { s = rideKeys(P); if (P.ok.length) try { localStorage.setItem(FR_SEEN, JSON.stringify(s)); } catch { /* ok */ } }
  const set = new Set(s);
  // già viste quando si riconoscevano dalla durata: valgono viste anche col nome
  const n0 = set.size;
  for (const p of P.ok) for (const r of p.s?.rides || []) if (set.has(oldRideKey(p, r))) set.add(rideKey(p, r));
  if (set.size > n0) try { localStorage.setItem(FR_SEEN, JSON.stringify([...set])); } catch { /* ok */ } // si ricordano col nome, anche se poi cambia la durata
  return set;
}
function markRidesSeen(P) {
  const d0 = dayKey(Date.now() - 15 * 864e5), keep = [...frRideSeen(P)].filter(k => k.split('|')[1] >= d0);
  try { localStorage.setItem(FR_SEEN, JSON.stringify([...new Set([...keep, ...rideKeys(P)])])); } catch { /* ok */ }
  seenPush({ fr: rideKeys(P) }); // viste anche sugli altri dispositivi
}
function frPeople() {
  const c = friendsCached();
  const fr = c?.friends || [];
  // i dati degli amici sono di altri: solo numeri e testi puliti, uscite con la data giusta (anche quelli già salvati qui)
  const clean = d => { const x = safeData(d); if (x && Array.isArray(x.rides)) x.rides = x.rides.filter(r => r && typeof r.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.d)); return x; };
  const ok = fr.filter(f => f.state === 'ok').map(f => ({ id: f.id, name: f.name, s: clean(f.stats?.data) || null, updated: f.stats?.updated || null }));
  return { code: c?.code || null, ok, incoming: fr.filter(f => f.state === 'in'), outgoing: fr.filter(f => f.state === 'out'), me: { id: 'me', me: true, name: 'Tu', s: frMe, sim: frSim } };
}
let frChartPx = 0, frChartBox = 0; // larghezza della pagina e del grafico Amici all'ultimo disegno
function drawFriends() {
  const on = cloudReady() && loggedIn() && cloudOn() && !!cloudUser();
  const card = $('friendsCard'), wasHidden = card.hidden;
  card.hidden = !on;
  if (wasHidden !== card.hidden) pairHalves();
  if (!on) { $('friendsPage').innerHTML = friendsOffHtml({ logged: cloudReady() && loggedIn() }); return; } // Amici resta nel menu: senza cloud invita a collegarlo
  const P = frPeople();
  const nIn = P.incoming.length, seen = frRideSeen(P);
  let fresh = rideList(P.ok).map(x => x.key).filter(k => !seen.has(k)); // solo quelle che poi vedi in elenco con «Nuova»
  if (fresh.length && document.querySelector('#tab-friends.active')) { // pagina aperta: le uscite nuove si segnano viste e si mostrano
    fresh.forEach(k => frUi.fresh.add(k)); markRidesSeen(P);
    if (Array.isArray(frUi.sel)) fresh.forEach(k => { const id = k.split('|')[0]; if (!frUi.sel.includes(id)) frUi.sel.push(id); }); // chi ha uscite nuove entra nel confronto
    try { const f = JSON.parse(localStorage.getItem('frFold') || '[]'); if (f.includes('rides')) localStorage.setItem('frFold', JSON.stringify(f.filter(k => k !== 'rides'))); } catch { /* ok */ }
    if (Date.now() - frUi.openAt < 8000) frUi.goRides = true; // solo appena aperta: dopo non si salta da nessuna parte
    fresh = [];
  }
  const nBdg = nIn + fresh.length;
  $('frBadge').hidden = !nBdg; $('frBadge').textContent = nBdg; dot.fr = nBdg; drawDot();
  // numero anche sull'icona di KAIROS (dove il telefono lo permette)
  try { if (nBdg) navigator.setAppBadge?.(nBdg)?.catch?.(() => {}); else navigator.clearAppBadge?.()?.catch?.(() => {}); } catch { }
  card.querySelector('.fr-sub').hidden = !P.ok.length; // «ore della settimana» solo se c'è una classifica
  $('friendsMini').innerHTML = friendsCardHtml({ me: P.me, friends: P.ok, incoming: P.incoming.length });
  if (document.querySelector('#tab-friends.active') && !$('friendsPage').contains(document.activeElement?.closest?.('input:not([type=checkbox]), select') || null)) {
    const keep = $('frCode')?.value || '', pickX = $('friendsPage').querySelector('.fr-bar .fr-pick')?.scrollLeft || 0;
    { const pg = $('friendsPage').clientWidth || innerWidth, two = matchMedia('(min-width: 900px)').matches; setFrChartW(frChartBox || (two ? (pg - 14) / 2 : pg) - 30); frChartPx = pg; }
    $('friendsPage').innerHTML = friendsPageHtml({ me: P.me, code: P.code, friends: P.ok, incoming: P.incoming, outgoing: P.outgoing, metric: frUi.metric, sel: frUi.sel, wkm: frUi.wkm, pwu: frUi.pwu, ykm: frUi.ykm, yr: frUi.yr, per: frUi.per, ride: frUi.ride, fresh: frUi.fresh, share: frShare(), err: frUi.err, push: frPushState(), find: frUi.find, findable: !!friendsCached()?.findable });
    if (keep && $('frCode')) $('frCode').value = keep;
    const pick = $('friendsPage').querySelector('.fr-bar .fr-pick'); if (pick) { // la fila degli amici resta dov'era; sfuma a destra solo se ce ne sono altri da scorrere
      pick.scrollLeft = pickX;
      const more = () => pick.classList.toggle('more', pick.scrollLeft + pick.clientWidth < pick.scrollWidth - 2);
      more(); pick.addEventListener('scroll', more, { passive: true });
    }
    bindFrCharts($('friendsPage'));
    frStick();
    if (frUi.goRides) { frUi.goRides = false; setTimeout(frGoRides, 150); } // dopo l'ultimo ridisegno
    // la prima volta la larghezza è stimata: se il grafico vero è diverso, si ridisegna una volta con quella giusta
    const box = $('friendsPage').querySelector('.fr-ch')?.clientWidth || 0;
    if (box && Math.abs(box - frChartBox) > 8) { frChartBox = box; drawFriends(); }
  }
}
// Se la pagina cambia larghezza (finestra del PC, iPad girato) i grafici degli amici si ridisegnano
let frRsz = 0;
addEventListener('resize', () => { clearTimeout(frRsz); frRsz = setTimeout(() => { if (document.querySelector('#tab-friends.active') && Math.abs(($('friendsPage').clientWidth || 0) - frChartPx) > 40) { frChartBox = 0; drawFriends(); } }, 250); });
// La barra Confronta/Periodo resta ferma sotto l'intestazione: quando è attaccata prende l'ombra
// Porta la scheda «Le uscite dei tuoi amici» subito sotto l'intestazione e la barra Confronta (che resta fissa in alto);
// a fine scorrimento si ricontrolla e si corregge, perché la pagina può cambiare altezza mentre si scorre
function frGoRides(fix = 2) {
  const c = $('friendsPage').querySelector('[data-fk=rides]'); if (!c) return;
  const top = () => { const h = document.querySelector('header')?.getBoundingClientRect().bottom || 0, bar = document.querySelector('#tab-friends.active .fr-bar');
    return Math.max(h, bar ? bar.getBoundingClientRect().height + h : h) + 10; };
  const d = c.getBoundingClientRect().top - top();
  if (Math.abs(d) < 4) return;
  scrollTo({ top: scrollY + d, behavior: fix === 2 ? 'smooth' : 'auto' });
  if (fix) setTimeout(() => frGoRides(fix - 1), fix === 2 ? 700 : 200);
}
function frStick() {
  const bar = document.querySelector('#tab-friends.active .fr-bar');
  if (bar) bar.classList.toggle('stuck', scrollY > 0 && bar.getBoundingClientRect().top <= document.querySelector('header').getBoundingClientRect().height + 1);
}
addEventListener('scroll', frStick, { passive: true });
async function refreshFriends(force = false) {
  if (!cloudOn() || !cloudUser() || frUi.busy || (!force && Date.now() - frUi.at < 30e3)) return; // al ritorno sull'app si ricontrolla presto se ci sono richieste nuove
  frUi.busy = true;
  try { await Promise.all([cloudFriends(), pullSeen()]); frUi.at = Date.now(); if (/aggiornato/.test(frUi.err)) frUi.err = ''; }
  catch (e) { if (e.status === 404) frUi.err = 'Gli amici non sono ancora attivi: il cloud va aggiornato dall\'amministratore.'; console.warn('cloud', e.message); }
  finally { frUi.busy = false; }
  drawFriends();
}
// notifiche di questo dispositivo: su iPhone/iPad solo con KAIROS aperta dalla schermata Home
// stato di questo dispositivo, per capire dove si ferma una notifica che non arriva
async function pushDiag() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    const ver = await new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data?.version || '?'); reg?.active?.postMessage({ ask: 'version' }, [c.port2]); setTimeout(() => ok('?'), 1500); });
    const perm = Notification.permission, home = !IOS || !!navigator.standalone;
    const svc = sub ? (/apple/.test(sub.endpoint) ? 'Apple' : /google/.test(sub.endpoint) ? 'Google' : new URL(sub.endpoint).hostname) : '';
    // il primo problema che trova, in parole semplici (vuoto = tutto a posto)
    const issue = perm === 'denied' ? 'notifiche bloccate nelle impostazioni del telefono' : perm !== 'granted' ? 'manca il permesso: spegni e riaccendi'
      : !home ? 'apri KAIROS dalla schermata Home' : !reg?.active ? 'app non pronta: chiudila e riaprila' : !sub ? 'dispositivo non iscritto: spegni e riaccendi' : '';
    return { issue, text: [`Permesso ${perm === 'granted' ? 'sì' : perm === 'denied' ? 'bloccato' : 'da chiedere'}`, reg?.active ? `servizio ${ver}` : 'servizio non attivo', svc ? `iscritto (${svc})` : 'non iscritto', IOS ? (navigator.standalone ? 'aperta dalla Home' : 'aperta da Safari') : ''].filter(Boolean).join(' · ') };
  } catch (e) { return { issue: 'controllo non riuscito', text: e.message }; }
}
function frPushState() {
  const supported = pushSupported();
  return { supported, ios: IOS, on: supported && pushOn(), busy: frUi.pushBusy, denied: supported && Notification.permission === 'denied', test: frUi.ptest || null, diag: frUi.pdiag || null };
}
async function frAct(fn, okMsg) {
  try { await fn(); frUi.err = ''; if (okMsg) status(okMsg); } catch (e) { frUi.err = e.message; }
  await refreshFriends(true);
}
// invito: il link apre KAIROS con il codice già scritto nella pagina Amici
async function frInvite() {
  const code = friendsCached()?.code; if (!code) return;
  const url = `${location.origin}${location.pathname}?amico=${encodeURIComponent(code)}`;
  const text = `Confrontiamoci su KAIROS! Il mio codice amico è ${code}`;
  try { if (navigator.share) { await navigator.share({ title: 'KAIROS', text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text}: ${url}`); status('Invito copiato: incollalo in un messaggio.'); } catch { prompt('Copia l\'invito:', `${text}: ${url}`); }
}
$('friendsPage').onclick = async e => {
  const rr = e.target.closest('[data-fr-ride]'); // uscita di un amico: si apre e si chiude toccandola
  const nw = e.target.closest('[data-fr-key]'); // toccata un'uscita nuova: via la scritta «Nuova»
  if (nw) { frUi.fresh.delete(nw.dataset.frKey); nw.removeAttribute('data-fr-key'); nw.querySelector('.fr-new')?.remove(); }
  if (rr && !e.target.closest('button, a, select')) { frUi.ride = frUi.ride === rr.dataset.frRide ? null : rr.dataset.frRide; return drawFriends(); }
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.frFold) { // chiude o apre la scheda senza ridisegnare la pagina
    const k = t.dataset.frFold, f = frFolded(), card = t.closest('.card'), shut = !card.classList.contains('collapsed');
    shut ? f.add(k) : f.delete(k); try { localStorage.setItem('frFold', JSON.stringify([...f])); } catch { /* ok */ }
    card.classList.toggle('collapsed', shut); t.textContent = shut ? '+' : '−'; t.title = shut ? 'Apri' : 'Chiudi'; t.setAttribute('aria-expanded', String(!shut));
    if (shut && k === 'list' && frUi.find.open) { frUi.find.open = false; drawFriends(); } // chiudendo «I tuoi amici» si chiude anche Invita: resta solo la riga del codice
    return;
  }
  if (t.matches('[data-fr-ordreset]')) { try { localStorage.removeItem('frOrder'); } catch { /* ok */ } return drawFriends(); }
  if (t.matches('[data-fr-invite]')) return frInvite();
  if (t.matches('[data-fr-login]')) return document.querySelector('#mainNav [data-tab=set]')?.click();
  if (t.matches('[data-fr-connect]')) { // senza cloud: lo collega da qui, come «Collega» in Il mio cloud
    t.disabled = true; t.textContent = 'Collegamento…';
    await cloudSetOff(false); await cloudGo(true);
    status(cloudUser() ? 'Collegato al cloud.' : 'Non riesco a collegarmi al cloud: riprova più tardi.');
    drawNavCloud(); drawFriends(); if (cloudUser()) refreshFriends(true);
    return;
  }
  if (t.matches('[data-fr-goshare]')) return document.querySelector('#mainNav [data-tab="cshare"]')?.click();
  if (t.matches('[data-fr-find]')) {
    const f = frUi.find; f.open = !f.open;
    if (f.open) { f.list = null; f.more = false; }
    drawFriends(); if (!f.open) return;
    if (matchMedia('(hover: hover)').matches) $('frFindQ')?.focus();
    return frListMore();
  }
  if (t.matches('[data-fr-more]')) return frListMore();
  if (t.dataset.frAsk) {
    t.disabled = true;
    try {
      const r = await cloudFriendAddId(t.dataset.frAsk); frUi.err = '';
      const p = frUi.find.list?.find(x => x.id === t.dataset.frAsk); if (p) p.state = r.state === 'ok' ? 'ok' : 'out'; status(r.state === 'ok' ? `Ora tu e ${r.friend?.name || 'il tuo amico'} siete amici.` : `Richiesta inviata a ${r.friend?.name || 'il tuo amico'}: quando accetta, lo vedi qui.`);
    } catch (er) { frUi.find.err = er.message; }
    await frFindRun(); return refreshFriends(true);
  }
  if (t.dataset.frAddcode) { // codice amico scritto nel campo di ricerca
    const code = t.dataset.frAddcode; t.disabled = true;
    return frAct(async () => {
      const r = await cloudFriendAdd(code); frUi.find.q = ''; frUi.find.res = null; if ($('frFindQ')) $('frFindQ').value = '';
      status(r.state === 'ok' ? `Ora tu e ${r.friend?.name || 'il tuo amico'} siete amici.` : `Richiesta inviata a ${r.friend?.name || 'il tuo amico'}: quando accetta, lo vedi qui.`);
    });
  }
  if (t.dataset.frPick) { // confronto: tu più gli amici scelti, uguale in tutte le schede
    const all = (friendsCached()?.friends || []).filter(f => f.state === 'ok').map(f => f.id), cur = frUi.sel || all, id = t.dataset.frPick;
    frUi.sel = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
    return drawFriends();
  }
  if (t.dataset.frMetric) { frUi.metric = t.dataset.frMetric; return drawFriends(); }
  if (t.dataset.frWkm) { frUi.wkm = t.dataset.frWkm; return drawFriends(); }
  if (t.dataset.frYkm) { frUi.ykm = t.dataset.frYkm; return drawFriends(); }
  if (t.dataset.frYr) { frUi.yr = +t.dataset.frYr; return drawFriends(); }
  if (t.dataset.frPwu) { frUi.pwu = t.dataset.frPwu; return drawFriends(); }
  if (t.dataset.frPer) { frUi.per = t.dataset.frPer; try { localStorage.setItem('frPer', frUi.per); } catch { /* ok */ } return drawFriends(); }
  if (t.dataset.frAcc) return frAct(() => cloudFriendAccept(t.dataset.frAcc), 'Amicizia accettata.');
  if (t.dataset.frRej) return frAct(() => cloudFriendRemove(t.dataset.frRej), 'Richiesta rifiutata.');
  if (t.dataset.frDel) {
    const f = (friendsCached()?.friends || []).find(x => x.id === t.dataset.frDel);
    if (!confirm(t.dataset.frWhat === 'dagli amici' ? `Togliere ${f?.name || 'questo amico'} dagli amici? Non riceve avvisi.` : `Annullare la richiesta a ${f?.name || 'questa persona'}?`)) return;
    return frAct(() => cloudFriendRemove(t.dataset.frDel), t.dataset.frWhat === 'dagli amici' ? 'Amico tolto.' : 'Richiesta annullata.');
  }
};
// Amici: le schede si spostano tenendo premuto il titolo (col mouse: trascinando)
cardDrag({ box: $('friendsPage'), sel: '[data-fk]', key: c => c.dataset.fk, order: () => frOrder(),
  layout: o => { const box = $('friendsPage'), cs = new Map([...box.querySelectorAll('[data-fk]')].map(c => [c.dataset.fk, c])); let ref = box.querySelector('.fr-bar'); for (const k of o) { const c = cs.get(k); if (c && ref) { ref.after(c); ref = c; } } },
  save: o => { try { localStorage.setItem('frOrder', JSON.stringify(o)); } catch { /* ok */ } drawFriends(); } });
$('friendsPage').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-fr-ride]')) { e.preventDefault(); e.target.click(); } });
// Notifiche in «Il mio cloud»: interruttore e notifica test
$('cmPush').onclick = async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.matches('[data-fr-ptest]')) {
    t.disabled = true;
    try {
      const r = await cloudPushTest();
      const res = r.results || [], bad = res.filter(x => !(x.status >= 200 && x.status < 300));
      frUi.ptest = !r.devices ? { ok: false, t: 'Nessun dispositivo registrato: spegni e riaccendi l\'interruttore.' }
        : res.length && !bad.length ? { ok: true, t: res.length > 1 ? `Notifica test consegnata a ${res.length} dispositivi` : 'Notifica test consegnata' }
          : res.length ? { ok: false, t: `Non consegnata a ${bad.map(x => `${x.svc}${x.device ? ` (${x.device})` : ''}: ${`${x.status || ''} ${x.reason || ''}`.trim()}`).join(' · ')}` }
            : { ok: !!r.sent, t: r.sent ? 'Notifica test inviata' : 'Nessun dispositivo raggiungibile' };
    } catch (er) { frUi.ptest = { ok: false, t: `Invio non riuscito: ${er.message}` }; }
    frUi.pdiag = await pushDiag();
    return drawCmPush();
  }
};
$('cmPush').addEventListener('change', async e => {
  if (e.target.matches('[data-fr-push]')) {
    const want = e.target.checked;
    frUi.pushBusy = true;
    try {
      if (want) { await cloudPushOn(); status('Notifiche accese su questo dispositivo.'); } else { await cloudPushOff(); status('Notifiche spente su questo dispositivo.'); }
    } catch (er) { status(`Notifiche: ${er.message}`); }
    frUi.pushBusy = false;
    frUi.pdiag = frUi.ptest = ''; drawCmPush();
    if (pushOn()) { frUi.pdiag = await pushDiag(); drawCmPush(); }
    return;
  }
});
// Cerca per nome (dopo «Invita»): si cerca mentre scrivi, da 3 lettere, e si aggiornano solo i risultati
let frFindT = 0;
async function frFindRun() {
  const f = frUi.find, q = f.q.trim();
  f.err = '';
  if (q.replace(/[^\p{L}\p{N}]/gu, '').length < 3) f.res = null;
  else try { const r = await cloudPeople(q); if (q === f.q.trim()) f.res = r; } catch (e) { f.err = e.message; f.res = null; }
  frFindDraw();
}
// Elenco degli utenti KAIROS che si fanno trovare: 10 alla volta, prima chi ha usato l'app più di recente
async function frListMore() {
  const f = frUi.find; if (f.busy) return;
  f.busy = true; frFindDraw();
  try { const r = await cloudPeopleList(f.list?.length || 0); f.list = [...(f.list || []), ...r.people.filter(p => !f.list?.some(x => x.id === p.id))]; f.more = r.more; }
  catch (e) { if (!f.list) f.err = e.message; f.more = false; }
  f.busy = false; frFindDraw();
}
const frFindDraw = () => { if ($('frFindRes')) $('frFindRes').innerHTML = findResHtml(frUi.find); };
$('friendsPage').addEventListener('input', e => {
  if (e.target.id !== 'frFindQ') return;
  frUi.find.q = e.target.value.slice(0, 40);
  clearTimeout(frFindT); frFindT = setTimeout(frFindRun, 350);
});
// codice amico: trattino automatico dopo la terza lettera; cancellando non si rimette, incollando si sistema
$('friendsPage').addEventListener('input', e => {
  if (e.target.id !== 'frCode') return;
  const v = frCodeFormat(e.target.value, { typing: !/^delete/.test(e.inputType || '') });
  if (v !== e.target.value) { e.target.value = v; e.target.setSelectionRange(v.length, v.length); }
});
$('friendsPage').addEventListener('paste', e => {
  if (e.target.id !== 'frCode') return;
  const t = e.clipboardData?.getData('text'); if (!t) return;
  e.preventDefault(); e.target.value = frCodeFormat(t);
});
$('friendsPage').addEventListener('submit', e => {
  if (!e.target.matches('[data-fr-form]')) return;
  e.preventDefault();
  const code = $('frCode').value.trim(); if (!code) return;
  $('frCode').blur();
  frAct(async () => {
    const r = await cloudFriendAdd(code); $('frCode').value = '';
    status(r.state === 'ok' ? `Ora tu e ${r.friend?.name || 'il tuo amico'} siete amici.` : `Richiesta inviata a ${r.friend?.name || 'il tuo amico'}: quando accetta, lo vedi qui.`);
  });
});
$('friendsPage').addEventListener('change', async e => {
});
// un amico nella scheda: Amici con il confronto solo tra te e lui (poi lo cambi da Confronta); tu o «Apri Amici»: tutti
const frOpen = b => { if (!b) return; const id = b.dataset.frOpen; if (id) frUi.sel = [id]; else if (b.classList.contains('fr-tap')) frUi.sel = null;
  document.querySelector('#mainNav [data-tab=friends]')?.click(); scrollTo(0, 0); };
$('friendsMini').onclick = e => frOpen(e.target.closest('[data-fr-open]'));
$('friendsMini').onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.fr-tap')) { e.preventDefault(); frOpen(e.target); } };
// link d'invito (?amico=CODICE): il codice va nella pagina Amici appena il cloud è collegato
{ const q = new URLSearchParams(location.search), c = q.get('amico');
  if (c) { try { localStorage.setItem('frInvite', c.slice(0, 12)); } catch { /* ok */ } q.delete('amico'); history.replaceState(history.state, '', location.pathname + (q.size ? `?${q}` : '') + location.hash); } }
// notifica toccata: ?apri=amici|segnala|segnalazioni (app chiusa) o messaggio dal service worker (app già aperta)
const OPEN_TAB = { amici: 'friends', segnala: 'cbug', segnalazioni: 'creports' };
const openFromPush = k => document.querySelector(`#mainNav [data-tab=${Object.hasOwn(OPEN_TAB, k) ? OPEN_TAB[k] : 'friends'}]`)?.click();
{ const q = new URLSearchParams(location.search);
  if (Object.hasOwn(OPEN_TAB, q.get('apri') || '')) { try { localStorage.setItem('frOpen', q.get('apri')); } catch { /* ok */ } q.delete('apri'); history.replaceState(history.state, '', location.pathname + (q.size ? `?${q}` : '') + location.hash); } }
navigator.serviceWorker?.addEventListener('message', e => {
  if (Object.hasOwn(OPEN_TAB, e.data?.open || '')) { drawNavCloud(); openFromPush(e.data.open); if (e.data.open === 'amici') refreshFriends(true); }
  else if (e.data?.fr === 'report') refreshRepBadge(); else if (e.data?.fr === 'reply') { refreshRepBadge(); if (document.body.dataset.tab === 'cbug') drawBug(); } else if (e.data?.fr) refreshFriends(true);
});
function frInviteOpen() {
  let c = null, open = null; try { c = localStorage.getItem('frInvite'); open = localStorage.getItem('frOpen'); } catch { /* ok */ }
  if (open && cloudOn() && cloudUser()) { try { localStorage.removeItem('frOpen'); } catch { /* ok */ } if (!c) { drawNavCloud(); openFromPush(open === '1' ? 'amici' : open); return; } }
  if (!c || !cloudOn() || !cloudUser()) return;
  try { localStorage.removeItem('frInvite'); } catch { /* ok */ }
  document.querySelector('#mainNav [data-tab=friends]')?.click();
  // il campo del codice sta nella riga di Invita della scheda «I tuoi amici» (visibile anche a scheda chiusa): la apro e ci porto lo sguardo
  frUi.find.open = true;
  drawFriends();
  frUi.find.q = frCodeFormat(c); frUi.find.res = null; drawFriends();
  setTimeout(() => { $('frFindQ')?.scrollIntoView({ block: 'center' }); if ($('frFindQ')) { status('Codice amico ricevuto: tocca Aggiungi per mandare la richiesta.'); } }, 50);
}

// tornando sull'app dopo un po' conta come un nuovo accesso
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cloudGo(); });
// aprendo KAIROS si tolgono le sue notifiche già lette dalla tendina: su Android il pallino sull'icona resta finché ce ne sono
function clearShownNotifs() {
  if (document.visibilityState !== 'visible' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistration().then(r => r?.getNotifications?.()).then(ns => ns?.forEach(n => n.close())).catch(() => {});
}
document.addEventListener('visibilitychange', clearShownNotifs);
clearShownNotifs();

// ---------- Personalizzazioni uguali su tutti i dispositivi ----------
let prefState = null;
function drawPrefState() {
  const el = $('prefSyncState');
  if (!loggedIn()) { el.textContent = ''; return; }
  el.textContent = !prefState ? 'Schede, obiettivo, sensazioni e tema, salvati in intervals'
    : prefState.ok ? `Salvate in intervals · aggiornate alle ${new Date(prefState.at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`
    : `Non sincronizzate: ${prefState.error}`;
}
const prefs = initPrefSync({
  getSettings: () => settings,
  setSettings: patch => { settings = { ...settings, ...patch }; saveSettings(settings); },
  onState: st => { prefState = st; drawPrefState(); },
  // Arrivano scelte fatte su un altro dispositivo: si aggiorna quello che l'app tiene in memoria e si ridisegna
  onApply: keys => {
    if (keys.includes('theme')) { const t = localStorage.getItem('theme') || 'auto'; applyTheme(t); document.querySelectorAll('input[name=theme]').forEach(r => { r.checked = r.value === t; }); }
    if (keys.includes('range')) { try { range = JSON.parse(localStorage.getItem('range')) || { preset: '3m' }; } catch { range = { preset: '3m' }; } syncRangeUi(); }
    if (keys.includes('collapsed')) { collapsedSet.clear(); try { (JSON.parse(localStorage.getItem('collapsed')) || []).forEach(k => collapsedSet.add(k)); } catch { /* ok */ } document.querySelectorAll('.card.collapsed').forEach(c => c.classList.remove('collapsed')); }
    if (keys.some(k => ['dashCards', 'cardOrder', 'cardWidth'].includes(k))) { applyLayout(); if (BETA) fillLayoutList(); }
    if (keys.includes('detailOrder')) detailLayout();
    if (keys.includes('settings.calOrder')) document.querySelectorAll('input[name=calOrder]').forEach(r => { r.checked = r.value === (settings.calOrder || 'asc'); });
    document.querySelectorAll('canvas').forEach(c => seenCharts.add(c.id)); // niente animazioni d'entrata per un aggiornamento
    render();
  },
});
$('saveThresholds').onclick = () => {
  settings = { ...settings, ftp: +$('ftp').value || null, lthr: +$('lthr').value || null, weight: +$('weight').value || null };
  saveSettings(settings); status('Soglie salvate.'); render();
};
$('exportBtn').onclick = async () => {
  const blob = new Blob([JSON.stringify(await getAll())], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `bike-storico-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
};
// ---------- Import CSV dal comando rapido Salute ----------
// Righe: data;hrv;fc_riposo;sonno_ore;peso  (peso facoltativo; accetta ; o , come separatore e la virgola decimale;
// la data può essere 2026-11-27 o 27/11/2026). Una riga per giorno: l'ultima vince.
function parseHealthCsv(text) {
  const days = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
    const [d, ...vals] = line.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    let m = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), date = null;
    if (m) date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    else if ((m = d.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/))) date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (!date) continue; // intestazione o riga non valida
    const num = x => { const n = parseFloat((x || '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
    const [hrv, rhr, sleepH, kg] = vals.map(num);
    const rec = {};
    if (hrv) rec.hrv = Math.round(hrv * 10) / 10;
    if (rhr && rhr >= 30 && rhr <= 90) rec.restingHR = Math.round(rhr);
    if (sleepH && sleepH >= 2 && sleepH <= 14) rec.sleepSecs = Math.round(sleepH * 3600);
    if (kg && kg >= 30 && kg <= 200) rec.weight = Math.round(kg * 10) / 10;
    if (Object.keys(rec).length) days.set(date, { ...(days.get(date) || {}), ...rec });
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}
$('healthCsv').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (!loggedIn()) return status('Prima accedi a intervals in Impostazioni.');
  const rows = parseHealthCsv(await f.text());
  if (!rows.length) return status('Nel file non ho trovato righe valide (data;hrv;fc_riposo;sonno_ore;peso).');
  const fmt = ([d, r]) => `${d.split('-').reverse().join('/')}: ${[r.hrv && `HRV ${r.hrv}`, r.restingHR && `FC ${r.restingHR}`, r.sleepSecs && `sonno ${(r.sleepSecs / 3600).toFixed(1)} h`, r.weight && `peso ${r.weight} kg`].filter(Boolean).join(', ')}`;
  const preview = rows.slice(-8).map(fmt).join('\n') + (rows.length > 8 ? `\n… e altri ${rows.length - 8} giorni` : '');
  if (!confirm(`Inviare ${rows.length} giorni a intervals?\n\n${preview}`)) return;
  let n = 0;
  try {
    for (const [d, r] of rows) { await putWellness(settings, d, r); status(`Invio dati Salute… ${++n}/${rows.length}`); }
  } catch (err) { return status(`Invio interrotto dopo ${n} giorni: ${err.message}`); }
  status(`${n} giorni inviati a intervals.`);
  sync();
};

$('clearBtn').onclick = async () => {
  if (!confirm('Cancellare le attività salvate su questo dispositivo?')) return; // alla sincronizzazione si riscaricano da intervals
  actsCache = null;
  await req(tx('activities', 'readwrite').clear());
  await kvSet('history', null); // così lo storico vecchio si riscarica davvero
  await kvSet('others', null);
  render();
};

// ---------- Sincronizzazione intervals.icu ----------
let syncing = false;
const SYNC_DAYS = 1100; // la sincronizzazione normale scarica gli ultimi ~3 anni
$('syncBtn').onclick = () => sync();
async function sync({ auto = false } = {}) {
  if (syncing) return;
  if (!loggedIn()) {
    if (!auto) { status('Accedi a intervals in Impostazioni.'); document.querySelector('[data-tab=set]').click(); }
    return;
  }
  syncing = true;
  $('syncBtn').disabled = true;
  $('syncBtn').classList.add('spin');
  try {
    status(auto ? 'Aggiornamento automatico da intervals…' : 'Sincronizzazione in corso…');
    curveCache.clear();
    const ath = await fetchAthlete(settings);
    // l'ID atleta lasciato vuoto si prende da intervals: così tutti i dispositivi puntano allo stesso account
    if (!settings.athleteId && !settings.token && ath.id) settings.athleteId = ath.id;
    settings = { ...settings, ftp: ath.ftp || settings.ftp, lthr: ath.lthr || settings.lthr, weight: ath.weight || settings.weight,
      hrZoneNames: ath.hrZoneNames || settings.hrZoneNames, hrZones: ath.hrZones || settings.hrZones };
    saveSettings(settings); fillSettings();
    const [acts, events, curve] = await Promise.all([fetchActivities(settings, SYNC_DAYS), fetchEvents(settings), fetchPowerCurve(settings)]);
    // Mantiene gli stream già scaricati per il dettaglio e i blocchi già ricostruiti, così non vanno rifatti.
    const prev = new Map((await getAll()).map(a => [a.id, a]));
    for (const a of acts) await putAct(keepLocal(a, prev.get(a.id)));
    // Uscite cancellate su intervals: si tolgono anche da qui (solo quelle venute da intervals, nel periodo scaricato;
    // i file caricati a mano restano). Se intervals risponde con zero uscite non si cancella nulla, per prudenza.
    if (acts.length) {
      const got = new Set(acts.map(a => a.id)), from = Date.now() - SYNC_DAYS * 864e5;
      for (const a of prev.values()) if (a.source === 'intervals' && a.date >= from && !got.has(a.id)) await delAct(a.id);
    }
    const renamed = await fixFondoNames(events);
    await kvSet('events', events);
    await kvSet('dayLoads', acts.dayLoads);
    await kvSet('others', acts.others || []);
    if (curve && Object.keys(curve).length) await kvSet('curve', curve); // se intervals non risponde si tiene quella salvata
    { // watt migliori delle ultime 6 settimane, per il confronto con gli amici (se non risponde si tiene quella salvata)
      const t = sod(Date.now()), c42 = await fetchPowerCurve(settings, `r.${dayKey(t - 41 * 864e5)}.${dayKey(t)}`).catch(() => null);
      if (c42 && Object.keys(c42).length) await kvSet('curve42', c42);
      // 6 mesi e di sempre: una volta al giorno basta
      const fr = (await kvGet('curveFr')) || {};
      if (!fr.at || Date.now() - fr.at > 864e5) {
        const [c6, ca] = await Promise.all([fetchPowerCurve(settings, `r.${dayKey(t - 181 * 864e5)}.${dayKey(t)}`).catch(() => null), fetchPowerCurve(settings, 'all').catch(() => null)]);
        if (c6 && Object.keys(c6).length && ca && Object.keys(ca).length) await kvSet('curveFr', { at: Date.now(), c6, ca });
      }
    }
    const well = await fetchWellness(settings, SYNC_DAYS).catch(() => null);
    if (well) await kvSet('wellness', well);
    await kvSet('lastSync', Date.now());
    cloudCount('sync');
    status(`Aggiornato alle ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} · ${acts.length} uscite, ${events.length} eventi.${renamed ? ` Nome corretto: ${renamed === 1 ? '1 allenamento' : `${renamed} allenamenti`}.` : ''}`);
    render();
    if (await fillBlocks()) render();
    if (await backfillHistory()) render();
  } catch (e) {
    try { localStorage.setItem('syncErr', JSON.stringify({ at: Date.now(), msg: String(e.message || e).slice(0, 160), net: e instanceof TypeError })); } catch { /* ok */ }
    status(e instanceof TypeError
      ? (auto ? 'Offline: mostro i dati salvati.' : 'Connessione bloccata dal browser (CORS) o rete assente. Serve il proxy: vedi README.')
      : e.message);
  } finally {
    prefs.sync();
    refreshRepTabs();
    syncing = false;
    $('syncBtn').disabled = false;
    $('syncBtn').classList.remove('spin');
  }
}

// L'uscita riscaricata da intervals tiene quello che c'era solo qui: gli stream del dettaglio, i blocchi, la FC per potenza
const keepLocal = (a, p) => (p?.streams || p?.blk || p?.hrp || p?.be ? { ...a, ...(p.streams ? { streams: p.streams } : {}), ...(p.blk ? { blk: p.blk } : {}), ...(p.hrp ? { hrp: p.hrp } : {}), ...(p.be ? { be: p.be } : {}) } : a);
// Blocchi (calendario, piano, dettaglio) e FC a potenza di riferimento (scheda Efficienza) delle uscite fatte, calcolati
// una volta per uscita e salvati con l'uscita. Ultime 8 settimane: si scaricano subito (tempo e watt, più battito,
// cadenza e temperatura se manca la FC). Fino a 12 mesi indietro: solo per la FC, al massimo 20 uscite per
// sincronizzazione, dalle più recenti. Quelle con gli stream già salvati (aperte prima o da file) si calcolano senza rete.
const HRP_DAYS = 365, HRP_BATCH = 20;
async function fillBlocks() {
  const now = Date.now(), from = now - 56 * 864e5, old = now - HRP_DAYS * 864e5;
  let n = 0, net = 0;
  for (const a of (await getAll()).sort((x, y) => y.date - x.date)) {
    if (a.sport || a.planned || a.dupOf) continue;
    const ftp = a.ftp || settings.ftp;
    const needB = !!ftp && a.blk?.v !== BLK_V;
    const needH = a.hrp?.v !== HRP_V && a.avgHr > 0 && a.avgPower > 0 && (a.movingTime || 0) >= 1500;
    const needE = a.be?.v !== 1 && a.avgPower > 0 && a.date >= now - 14 * 864e5; // ultime 2 settimane: sforzi migliori e cadenza (per gli amici)
    if (!needB && !needH && !needE) continue;
    const st = a.streams?.time?.length ? a.streams : null;
    const stH = !!st && (a.source !== 'intervals' || 'temp' in st); // stream salvati prima della temperatura: si riscaricano
    const icu = a.source === 'intervals' && a.avgPower > 0;
    let s = null, withH = stH;
    try {
      if (needH && !stH && icu && (a.date >= from || (a.date >= old && net < HRP_BATCH))) { net++; s = await fetchWatts(settings, a.id, true); withH = true; }
      else if (st) s = st;
      else if ((needB || needE) && icu && a.date >= from) { s = await fetchWatts(settings, a.id, needE); withH = needE; }
    } catch (e) { if (e.status === 404) continue; break; } // rete o accesso: si riprova alla prossima sincronizzazione
    if (!s?.time) continue;
    const upd = {};
    if (needB) upd.blk = rideBlocks(movingWatts(s.time, s.power || []), ftp, !!a.indoor);
    if (needH && withH) upd.hrp = hrPowerBins(s);
    if (needE) { const b = bestEfforts(s.power || []), cads = (s.cad || []).filter(c => c > 0);
      upd.be = { v: 1, 5: b[5] || null, 60: b[60] || null, 300: b[300] || null, 1200: b[1200] || null, cad: cads.length ? Math.round(cads.reduce((x, y) => x + y, 0) / cads.length) : null }; }
    if (!upd.blk && !upd.hrp && !upd.be) continue;
    await putAct({ ...a, ...upd }); n++;
  }
  return n > 0;
}

// Storico completo: la prima volta (per ogni atleta) si scaricano anche le uscite più vecchie dei 3 anni
// della sincronizzazione normale, un anno alla volta all'indietro, finché si trovano 3 anni vuoti di fila.
// Se si interrompe (rete, app chiusa) riprende dal punto raggiunto alla sincronizzazione successiva.
async function backfillHistory() {
  const who = settings.athleteId || '0';
  let h = (await kvGet('history')) || {};
  if (h.athlete !== who) h = { athlete: who, to: Date.now() - SYNC_DAYS * 864e5, empty: 0, n: 0 };
  if (h.done) return false;
  const stop = new Date(1995, 0, 1).getTime();
  const withStreams = new Map((await getAll()).filter(a => a.streams || a.blk || a.hrp).map(a => [a.id, a]));
  while (h.empty < 3 && h.to > stop) {
    const from = h.to - 365 * 864e5;
    status(`Scarico lo storico completo: ${new Date(from).getFullYear()}–${new Date(h.to).getFullYear()} · ${h.n} uscite finora…`);
    const list = await fetchActivitiesRange(settings, from, h.to);
    for (const a of list) await putAct(keepLocal(a, withStreams.get(a.id)));
    // un anno con altri sport ma senza bici non conta come vuoto
    h = { ...h, to: from, n: h.n + list.length, empty: list.length || Object.keys(list.dayLoads).length ? 0 : h.empty + 1 };
    await kvSet('history', h);
  }
  h.done = true;
  await kvSet('history', h);
  status(h.n ? `Storico completo scaricato: ${h.n} uscite più vecchie di 3 anni.` : 'Storico completo: nessuna uscita più vecchia di 3 anni.');
  return true;
}
$('reloadHistory').onclick = async () => {
  if (!loggedIn()) return status('Accedi prima a intervals in Impostazioni.');
  if (!confirm('Riscaricare tutto lo storico?')) return;
  await kvSet('history', null);
  sync();
};

// Sincronizzazione automatica: all'apertura e quando l'app torna in primo piano (es. iPhone),
// se l'ultimo aggiornamento ha più di 10 minuti.
async function autoSync() {
  const lastSync = (await kvGet('lastSync')) || 0;
  if (navigator.onLine !== false && Date.now() - lastSync > 10 * 60 * 1000) sync({ auto: true });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });

// ---------- Caricamento file ----------
async function importFiles(files) {
  let ok = 0;
  for (const f of files) {
    try {
      if (/\.fit$/i.test(f.name)) {
        const { records, session } = parseFit(await f.arrayBuffer());
        const a = analyzeRecords(records, session, settings);
        const t0 = records.find(r => r.t)?.t ?? 0;
        const rs = records.filter(r => r.t);
        const streams = {
          time: rs.map(r => Math.round((r.t - t0) / 1000)), power: rs.map(r => r.power), hr: rs.map(r => r.hr),
          alt: rs.map(r => r.alt), dist: rs.map(r => r.dist), cad: rs.map(r => r.cad),
          lat: rs.map(r => r.lat), lng: rs.map(r => r.lng), temp: rs.map(r => r.temp), v: 2,
        };
        const tl = rs.map(r => r.temp).filter(x => x != null);
        await putAct({ ...a, id: 'fit-' + a.date, source: 'fit', name: f.name.replace(/\.fit$/i, ''), streams,
          ...(tl.length ? { temp: Math.round(tl.reduce((x, y) => x + y, 0) / tl.length * 10) / 10 } : {}) });
        ok++;
      } else if (/\.json$/i.test(f.name)) {
        const data = JSON.parse(await f.text());
        for (const a of Array.isArray(data) ? data : [data]) { const n = normalizeJson(a); if (!Number.isFinite(n.date)) continue; await putAct(n); ok++; } // senza data valida si salta
      }
    } catch (e) { status(`Errore in ${f.name}: ${e.message}`); }
  }
  if (ok) status(`Importate ${ok} attività.`);
  render();
}
// Accetta sia l'export di questa app sia oggetti stile Strava/intervals.
function normalizeJson(a) {
  if (a.id && a.date && 'tss' in a) return a;
  const date = new Date(a.start_date_local || a.start_date || a.date).getTime();
  const np = a.weighted_average_watts ?? a.icu_weighted_avg_watts ?? null;
  const movingTime = a.moving_time ?? a.elapsed_time ?? 0;
  let tss = a.icu_training_load ?? a.tss ?? null;
  if (tss == null && np && settings.ftp) tss = Math.round(movingTime * np * (np / settings.ftp) / (settings.ftp * 36));
  return {
    id: 'json-' + (a.id ?? date), source: 'json', name: a.name || 'Uscita', date, movingTime,
    distance: a.distance ?? 0, ascent: a.total_elevation_gain ?? 0, indoor: a.trainer === true || /Virtual/i.test(a.type || ''),
    avgPower: a.average_watts ?? a.icu_average_watts ?? null, np, avgHr: a.average_heartrate ?? null,
    tss, ifactor: np && settings.ftp ? +(np / settings.ftp).toFixed(2) : null, curve: {}, zones: [],
  };
}
$('fileInput').onchange = e => importFiles([...e.target.files]);
const drop = $('drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); };

// ---------- Schede richiudibili (stato ricordato tra un'apertura e l'altra) ----------
// Statistiche d'uso delle schede (Dashboard, Analisi, dettaglio uscita), solo numeri, per l'amministratore:
// aperture, tocchi (al massimo uno ogni 10 secondi per scheda) e secondi a schermo (visibile almeno per metà, app in primo piano)
const CARD_SEL = '[data-card], [data-dk]';
const cardId = c => (c?.dataset.card ? c.dataset.card : c?.dataset.dk ? 'd-' + c.dataset.dk : '');
const cardSeen = new WeakSet(), cardVis = new Set(), cardTap = new Map();
const cardIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  const on = e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= innerHeight * 0.4);
  on ? cardVis.add(e.target) : cardVis.delete(e.target);
}), { threshold: [0, 0.25, 0.5, 0.75, 1] }) : null;
setInterval(() => {
  if (!cardIO) return;
  document.querySelectorAll(CARD_SEL).forEach(c => { if (!cardSeen.has(c)) { cardSeen.add(c); cardIO.observe(c); } });
  if (document.visibilityState !== 'visible' || !cloudOn()) return;
  const add = {};
  for (const c of cardVis) if (c.isConnected && !c.hidden && !c.classList.contains('collapsed') && c.offsetParent && cardId(c)) add['cs_' + cardId(c)] = 5;
  cloudCountMany(add);
}, 5000);
document.addEventListener('pointerdown', e => {
  const c = e.target.closest?.(CARD_SEL); if (!c || e.target.closest('.card-toggle')) return;
  const id = cardId(c), now = Date.now(); if (!id || now - (cardTap.get(id) || 0) < 10e3) return;
  cardTap.set(id, now); cloudCount('ct_' + id);
}, { capture: true, passive: true });
// nomi delle schede per l'amministratore (dal titolo che hanno nell'app)
function cardNames() {
  const n = {};
  document.querySelectorAll(CARD_SEL).forEach(c => { const id = cardId(c); if (id) n[id] = (c.dataset.title || c.querySelector('h2')?.textContent || id).replace(/^[^\p{L}\p{N}]+/u, '').trim(); });
  return n;
}
const collapsedSet = new Set((() => { try { return JSON.parse(localStorage.getItem('collapsed')) || []; } catch { return []; } })());
function cardKey(card, head) {
  return card.id || card.querySelector('canvas')?.id || card.querySelector('[id]')?.id
    || head.textContent.replace(/[\d·.,%]/g, '').trim().slice(0, 24);
}
function setupCollapsibles() {
  document.querySelectorAll('main .card').forEach(card => {
    if (card.tagName === 'DETAILS' || card.classList.contains('workout') || card.classList.contains('cal-card')) return;
    const head = card.querySelector(':scope > h2, :scope > .card-head, :scope > .yp-head, :scope > .acts-head');
    if (!head) return;
    head.classList.add('card-title');
    const key = cardKey(card, head);
    card.classList.toggle('collapsed', collapsedSet.has(key));
    let btn = card.querySelector(':scope > .card-toggle');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'card-toggle';
      card.prepend(btn);
    }
    const sync = () => {
      const c = card.classList.contains('collapsed');
      btn.textContent = c ? '+' : '−';
      btn.title = c ? 'Apri' : 'Chiudi';
      btn.setAttribute('aria-expanded', String(!c));
    };
    sync();
    btn.onclick = e => {
      e.stopPropagation();
      card.classList.toggle('collapsed');
      card.classList.contains('collapsed') ? collapsedSet.add(key) : collapsedSet.delete(key);
      if (!card.classList.contains('collapsed') && cardId(card)) cloudCount('co_' + cardId(card)); // aperture (statistiche d'uso)
      try { localStorage.setItem('collapsed', JSON.stringify([...collapsedSet])); } catch {}
      sync();
      if (!card.classList.contains('collapsed')) card.querySelectorAll('canvas').forEach(cv => Chart.getChart(cv)?.resize());
    };
  });
}

// ---------- Sensazione (anteprima: ?beta=sensazione) ----------
// Livello 1 scarsa … 5 ottima. Si salva sul dispositivo e su intervals nel campo "Umore" del benessere,
// che ha 4 livelli (1 ottimo … 4 pessimo): 5→1, 4→2, 3→3, 2 e 1→4. Tornando da intervals l'umore 4 vale "così così".
const MOOD_OF = { 5: 1, 4: 2, 3: 3, 2: 4, 1: 4 }, FEEL_OF = { 1: 5, 2: 4, 3: 3, 4: 2 };
const FEEL_BETA = true; // Sensazione: pubblicata per tutti
const dayIso = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function localFeel() { try { return JSON.parse(localStorage.getItem('feel')) || {}; } catch { return {}; } }
// Sensazioni: quelle di intervals (convertite) e sopra quelle indicate qui
function feelMap(wellness) {
  const m = {};
  for (const w of wellness) if (FEEL_OF[w.mood]) m[dayIso(w.date)] = FEEL_OF[w.mood];
  return Object.assign(m, localFeel());
}
const feelToday = () => localFeel()[dayIso(Date.now())] ?? null;
async function setFeel(level) {
  const all = localFeel(), k = dayIso(Date.now());
  all[k] = level;
  try { localStorage.setItem('feel', JSON.stringify(all)); } catch { /* ok */ }
  render();
  status(`Sensazione di oggi: ${FEEL[level].t} ${FEEL[level].f}`);
  if (loggedIn()) {
    try { await putWellness(settings, k, { mood: MOOD_OF[level] }); status(`Sensazione di oggi: ${FEEL[level].t} ${FEEL[level].f} · salvata anche su intervals`); }
    catch (e) { status(`Sensazione salvata qui; intervals: ${e.message}`); }
  }
}

// ---------- Prontezza: anello in cima alla dashboard ----------
// Riempimento dell'anello all'apertura: numero e arco salgono veloci e rallentano fino al valore.
// Se la scheda viene ridisegnata durante l'animazione (es. dopo la sync) l'animazione prosegue.
let readyAnim = null;
let wellCache = []; // benessere salvato (per precompilare l'inserimento a mano)
let wellOpen = null; // pilastro con il pannello di inserimento aperto ('sleep' | 'body')
// Grafici da scorrere col dito: lasciando tornano a oggi. Su iPhone, dopo il dito arrivano anche mouse e clic
// simulati che riattiverebbero il giorno toccato: per un attimo si ignorano.
let touchAt = 0;
const fakeMouse = e => /^(mouse|click)/.test(e?.native?.type || e?.type || '') && Date.now() - touchAt < 800;
function scrubOut(cv, id, back) {
  const out = () => { const c = charts[id]; if (c) { c.setActiveElements([]); c.tooltip?.setActiveElements([], { x: 0, y: 0 }); c.update('none'); } back(); };
  cv.onmouseleave = () => { if (!fakeMouse({ type: 'mouseleave' })) out(); };
  cv.ontouchstart = () => { touchAt = Date.now(); };
  cv.ontouchend = cv.ontouchcancel = () => { touchAt = Date.now(); out(); setTimeout(() => { if (Date.now() - touchAt >= 300) out(); }, 350); };
}
let readyScrub = false;
function animateReadiness(card, target, C) {
  const DUR = 1800;
  const num = card.querySelector('.ready-num'), prog = card.querySelector('.ready-prog');
  const bars = [...card.querySelectorAll('.rp-bar i')];
  if (reduceMotion || (readyAnim && readyAnim.done)) return;
  readyAnim ??= { start: performance.now(), done: false };
  const widths = bars.map(b => b.style.width);
  const step = () => {
    if (!num.isConnected) return; // sostituita da un nuovo disegno, che riparte da qui
    if (readyScrub) { readyAnim.done = true; bars.forEach((b, i) => { b.style.width = widths[i]; }); return; } // stai scorrendo lo storico
    const p = Math.min(1, (performance.now() - readyAnim.start) / DUR);
    const e = 1 - Math.pow(1 - p, 4); // veloce all'inizio, poi rallenta
    num.textContent = Math.round(target * e);
    prog.setAttribute('stroke-dasharray', `${target / 100 * C * e} ${C}`);
    bars.forEach((b, i) => { b.style.width = `${parseFloat(widths[i]) * e}%`; });
    if (p < 1) requestAnimationFrame(step); else readyAnim.done = true;
  };
  step();
}
// ---------- Caselline-legenda dei grafici ----------
// Ogni casellina accende/spegne le sue serie (almeno una resta visibile); la scelta resta salvata.
// Restituisce la funzione che applica lo stato (da chiamare prima di creare il grafico).
function wireBoxes(leg, chartId, cfg, groups, key) {
  let hide = [];
  try { hide = (JSON.parse(localStorage.getItem(key)) || []).filter(k => k < groups.length); } catch { /* ok */ }
  if (hide.length >= groups.length) hide = [];
  const apply = () => {
    groups.forEach((g, k) => g.forEach(di => { const on = !hide.includes(k); cfg.data.datasets[di].hidden = !on; charts[chartId]?.setDatasetVisibility(di, on); }));
    leg.querySelectorAll('[data-k]').forEach(b => { const off = hide.includes(+b.dataset.k); b.classList.toggle('off', off); b.setAttribute('aria-pressed', String(!off)); });
    charts[chartId]?.update('none');
  };
  leg.onclick = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = +b.dataset.k;
    if (hide.includes(k)) hide = hide.filter(x => x !== k);
    else if (hide.length < groups.length - 1) hide.push(k);
    else { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; } // l'ultima resta accesa
    try { localStorage.setItem(key, JSON.stringify(hide)); } catch { /* ok */ }
    apply();
  };
  return apply;
}
// linea verticale tratteggiata sul giorno toccato
const vLinePlugin = { id: 'vLine', afterDatasetsDraw(c) {
  const act = c.getActiveElements(); if (!act.length) return;
  const x = act[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
  ctx.save(); ctx.strokeStyle = css('--muted'); ctx.globalAlpha = .5; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
} };

// ---------- Inserimento a mano: sonno, HRV, FC a riposo → intervals ----------
const wellOf = day => wellCache.find(w => dayIso(w.date) === day) || {};
const QUAL = [[1, 'Ottima'], [2, 'Buona'], [3, 'Media'], [4, 'Scarsa']]; // qualità del sonno come su intervals
function wellForm(kind, day = dayIso(Date.now())) {
  const w = wellOf(day), today = dayIso(Date.now()), yest = dayIso(Date.now() - 864e5);
  const dayBtns = `<div class="wf-days">${[[today, 'Oggi'], [yest, 'Ieri']].map(([d, l]) => `<button type="button" class="wf-day${d === day ? ' on' : ''}" data-day="${d}">${l}</button>`).join('')}<small>${kind === 'sleep' ? 'la notte che finisce quel giorno' : 'la misura del mattino'}</small></div>`;
  let body;
  if (kind === 'sleep') {
    const mins = w.sleepSecs ? Math.round(w.sleepSecs / 900) * 15 : 0, h = mins ? Math.floor(mins / 60) : '', mm = mins ? mins % 60 : 0;
    body = `<div class="wf-row"><label>Ore di sonno</label><span class="wf-sleep"><select id="wfH" aria-label="Ore"><option value="">–</option>${Array.from({ length: 13 }, (_, i) => i + 2).map(i => `<option${i === h ? ' selected' : ''}>${i}</option>`).join('')}</select> h
        <select id="wfM" aria-label="Minuti">${[0, 15, 30, 45].map(x => `<option value="${x}"${x === mm ? ' selected' : ''}>${String(x).padStart(2, '0')}</option>`).join('')}</select> min</span></div>
      <div class="wf-row"><label>Qualità <small>(facoltativa)</small></label><span class="wf-q">${QUAL.map(([v, l]) => `<button type="button" class="wf-qb${w.sleepQuality === v ? ' on' : ''}" data-q="${v}">${l}</button>`).join('')}</span></div>`;
  } else {
    body = `<div class="wf-row"><label for="wfHrv">HRV <small>ms</small></label><input id="wfHrv" type="text" inputmode="decimal" autocomplete="off" value="${w.hrv != null ? String(w.hrv).replace('.', ',') : ''}" placeholder="es. 65"></div>
      <div class="wf-row"><label for="wfRhr">FC a riposo <small>bpm</small></label><input id="wfRhr" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="${w.restingHR ?? ''}" placeholder="es. 48"></div>`;
  }
  return `<div class="well-form" data-kind="${kind}" data-day="${day}">${dayBtns}${body}<div class="wf-act"><span class="wf-msg"></span><button type="button" class="wf-save">Salva</button></div></div>`;
}
function wellFormWire(wf) {
  const kind = wf.dataset.kind, day = wf.dataset.day, msg = t => { wf.querySelector('.wf-msg').textContent = t; };
  wf.onclick = e => e.stopPropagation();
  wf.querySelectorAll('.wf-qb').forEach(b => b.onclick = () => { const on = !b.classList.contains('on'); wf.querySelectorAll('.wf-qb').forEach(x => x.classList.remove('on')); b.classList.toggle('on', on); });
  // cambiando giorno il pannello si ridisegna con i valori di quel giorno
  const reday = d => { const f = wellForm(kind, d); const tmp = document.createElement('div'); tmp.innerHTML = f; const nf = tmp.firstElementChild; wf.replaceWith(nf); wellFormWire(nf); };
  wf.querySelectorAll('.wf-day').forEach(b => b.onclick = () => reday(b.dataset.day));
  wf.querySelector('.wf-save').onclick = async () => {
    const rec = {}, old = wellOf(day);
    if (kind === 'sleep') {
      const h = +wf.querySelector('#wfH').value, mm = +wf.querySelector('#wfM').value;
      if (!h) return msg('Scegli le ore di sonno.');
      rec.sleepSecs = (h * 60 + mm) * 60;
      const q = wf.querySelector('.wf-qb.on'); if (q) rec.sleepQuality = +q.dataset.q;
    } else {
      const hrv = parseFloat(String(wf.querySelector('#wfHrv').value).replace(',', '.')), rhr = parseFloat(wf.querySelector('#wfRhr').value);
      if (wf.querySelector('#wfHrv').value !== '') { if (!(hrv >= 10 && hrv <= 200)) return msg('HRV tra 10 e 200 ms.'); rec.hrv = Math.round(hrv * 10) / 10; }
      if (wf.querySelector('#wfRhr').value !== '') { if (!(rhr >= 30 && rhr <= 90)) return msg('FC a riposo tra 30 e 90 bpm.'); rec.restingHR = Math.round(rhr); }
      if (!Object.keys(rec).length) return msg('Inserisci HRV o FC a riposo.');
    }
    const changed = Object.keys(rec).filter(k => old[k] != null && old[k] !== rec[k]);
    if (changed.length && !confirm('Su intervals c’è già un valore per questo giorno: lo sostituisco?')) return;
    if (!loggedIn()) return msg('Accedi con intervals per salvare.');
    msg('Salvo…'); wf.querySelector('.wf-save').disabled = true;
    try { await putWellness(settings, day, rec); }
    catch (e) { wf.querySelector('.wf-save').disabled = false; return msg(`Non salvato: ${e.message}`); }
    // aggiorna subito i dati salvati: la Readiness si ricalcola senza aspettare la sincronizzazione
    const all = (await kvGet('wellness')) || [], t = new Date(day + 'T00:00:00').getTime(), i = all.findIndex(w => dayIso(w.date) === day);
    if (i >= 0) all[i] = { ...all[i], ...rec }; else all.push({ date: t, ...rec });
    await kvSet('wellness', all);
    wellOpen = null;
    const what = kind === 'sleep' ? `sonno ${Math.floor(rec.sleepSecs / 3600)}h${String(rec.sleepSecs / 60 % 60).padStart(2, '0')}` : [rec.hrv && `HRV ${rec.hrv}`, rec.restingHR && `FC ${rec.restingHR}`].filter(Boolean).join(', ');
    status(`${what} (${day === dayIso(Date.now()) ? 'oggi' : 'ieri'}) · salvato anche su intervals`);
    render();
  };
}
// ---------- Scheda Peso: pesate da intervals (wellness), grafico del periodo, pesata a mano ----------
const WT_C = '#0d8f8a';
const kgTxt = v => v == null ? '–' : v.toFixed(1).replace('.', ',');
let wtOpen = false;
function drawWeight(wellRaw, R) {
  const card = $('weightCard'); if (!card) return;
  const all = wellRaw.filter(w => w.weight >= 30 && w.weight <= 200).sort((a, b) => a.date - b.date);
  const D = 864e5, t0 = startOfDay(R.from), t1 = Math.min(startOfDay(R.to), startOfDay(Date.now()));
  const inR = all.filter(w => w.date >= t0 && w.date < t1 + D);
  const byDay = new Map(all.map(w => [dayIso(w.date), w.weight]));
  const avg7 = t => { const v = all.filter(w => w.date > t + D - 7 * D && w.date < t + D).map(w => w.weight); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const days = []; for (const d = new Date(t0); d.getTime() <= t1; d.setDate(d.getDate() + 1)) days.push(d.getTime()); // giorno per giorno anche col cambio d'ora
  // la media 7 gg si disegna solo nei giorni di pesata, unita da una curva morbida (senza gradini fra una pesata e l'altra)
  const pts = days.map(t => byDay.get(dayIso(t)) ?? null), m7 = days.map((t, i) => (pts[i] != null ? avg7(t) : null));
  const last = all[all.length - 1];
  const delta = inR.length >= 2 ? avg7(startOfDay(inR[inR.length - 1].date)) - avg7(startOfDay(inR[0].date)) : null;
  const kgNow = last?.weight || settings.weight, wkg = settings.ftp && kgNow ? (settings.ftp / kgNow).toFixed(2).replace('.', ',') : '–';
  const lbl = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const sgn = v => v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${kgTxt(Math.abs(v))}`;
  const B = [
    { l: 'Peso', c: WT_C, u: !!last, v: last ? kgTxt(last.weight) : '–', s: last ? (dayIso(last.date) === dayIso(Date.now()) ? 'oggi' : lbl(last.date)) : 'nessuna pesata' },
    { l: 'Nel periodo', c: delta == null ? 'var(--muted)' : delta <= 0 ? '#1f9d55' : '#e08a00', u: delta != null, v: sgn(delta), s: 'media 7 gg' },
    { l: 'W/kg FTP', c: '#2563eb', v: wkg, s: settings.ftp ? `${settings.ftp} W` : 'FTP mancante' },
  ];
  $('wtLeg').innerHTML = B.map(x => `<div class="pmc-box" style="--c:${x.c}"><span>${x.l}</span><b>${x.v}${x.u ? '<i> kg</i>' : ''}</b><small>${x.s}</small></div>`).join('');
  $('wtForm').innerHTML = wtOpen ? weightForm() : '';
  if (wtOpen) weightFormWire($('wtForm').firstElementChild);
  $('wtAdd').classList.toggle('on', wtOpen); $('wtAdd').setAttribute('aria-expanded', wtOpen);
  $('wtAdd').onclick = () => { wtOpen = !wtOpen; drawWeight(wellCache, R); };
  const box = card.querySelector('.chart');
  box.hidden = !inR.length;
  $('wtEmpty').hidden = !!inR.length;
  $('wtEmpty').textContent = all.length ? 'Nessuna pesata in questo periodo.' : 'Nessuna pesata: aggiungila con + Pesata (va anche su intervals).';
  if (!inR.length) { charts.wtChart?.destroy(); delete charts.wtChart; return; }
  const kb = $('wtLeg').querySelector('.pmc-box b'), ks = $('wtLeg').querySelector('.pmc-box small');
  const show = i => { const v = pts[i] ?? m7[i]; if (v == null) return; kb.innerHTML = `${kgTxt(v)}<i> kg</i>`; ks.textContent = pts[i] != null ? lbl(days[i]) : `${lbl(days[i])} · media`; };
  const out = () => { kb.innerHTML = B[0].v + (B[0].u ? '<i> kg</i>' : ''); ks.textContent = B[0].s; const c = charts.wtChart; if (c) { c.setActiveElements([]); c.update('none'); } };
  const vals = inR.map(w => w.weight), lo = Math.min(...vals), hi = Math.max(...vals);
  chart('wtChart', {
    type: 'line',
    data: { labels: days.map(lbl), datasets: [
      { label: 'Pesata', data: pts, borderColor: 'transparent', backgroundColor: WT_C + '88', showLine: false, pointRadius: 3, pointHoverRadius: 5 },
      { label: 'Media 7 gg', data: m7, borderColor: WT_C, spanGaps: true, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: WT_C, cubicInterpolationMode: 'monotone', borderWidth: 1.5 },
    ] },
    plugins: [vLinePlugin],
    options: { scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { suggestedMin: Math.floor(lo - 1), suggestedMax: Math.ceil(hi + 1), ticks: { callback: v => (v % 1 ? kgTxt(v) : String(v)) } } },
      onHover: (e, els) => { if (els.length) show(els[0].index); },
      plugins: { legend: { display: false }, tooltip: { enabled: false } } },
  });
  const cv = $('wtChart'); cv.onmouseleave = out; cv.ontouchend = out; cv.ontouchcancel = out;
}
function weightForm(day = dayIso(Date.now())) {
  const w = wellOf(day), today = dayIso(Date.now()), yest = dayIso(Date.now() - 864e5);
  return `<div class="well-form" data-day="${day}"><div class="wf-days">${[[today, 'Oggi'], [yest, 'Ieri']].map(([d, l]) => `<button type="button" class="wf-day${d === day ? ' on' : ''}" data-day="${d}">${l}</button>`).join('')}<small>meglio al mattino, a digiuno</small></div>
    <div class="wf-row wt-row"><label for="wfKg">Peso <small>kg</small></label><input id="wfKg" type="text" inputmode="decimal" autocomplete="off" value="${w.weight ? kgTxt(w.weight) : ''}" placeholder="es. 72,5"><button type="button" class="wf-save">Salva</button><span class="wf-msg"></span></div></div>`;
}
function weightFormWire(wf) {
  const day = wf.dataset.day, msg = t => { wf.querySelector('.wf-msg').textContent = t; };
  wf.querySelectorAll('.wf-day').forEach(b => b.onclick = () => { const tmp = document.createElement('div'); tmp.innerHTML = weightForm(b.dataset.day); const nf = tmp.firstElementChild; wf.replaceWith(nf); weightFormWire(nf); });
  wf.querySelector('.wf-save').onclick = async () => {
    const kg = parseFloat(String(wf.querySelector('#wfKg').value).replace(',', '.'));
    if (!(kg >= 30 && kg <= 200)) return msg('Peso tra 30 e 200 kg.');
    const rec = { weight: Math.round(kg * 10) / 10 }, old = wellOf(day);
    if (old.weight && old.weight !== rec.weight && !confirm(`Per questo giorno c’è già ${kgTxt(old.weight)} kg: lo sostituisco?`)) return;
    if (!loggedIn()) return msg('Accedi con intervals per salvare.');
    msg('Salvo…'); wf.querySelector('.wf-save').disabled = true;
    try { await putWellness(settings, day, rec); }
    catch (e) { wf.querySelector('.wf-save').disabled = false; return msg(`Non salvato: ${e.message}`); }
    const all = (await kvGet('wellness')) || [], t = new Date(day + 'T00:00:00').getTime(), i = all.findIndex(w => dayIso(w.date) === day);
    if (i >= 0) all[i] = { ...all[i], ...rec }; else all.push({ date: t, ...rec });
    await kvSet('wellness', all);
    wtOpen = false;
    status(`Peso ${kgTxt(rec.weight)} kg (${day === dayIso(Date.now()) ? 'oggi' : 'ieri'}) · salvato anche su intervals`);
    render();
  };
}
// Barre ai lati dell'anello. Sinistra: il TSS che puoi fare oggi (giornata piena ≈ 3,5 × fitness, usata in base
// alla Readiness), su una scala che arriva alla giornata piena alla fitness voluta. Destra: la fitness raggiunta
// sulla scala dell'obiettivo. Così due "Pronto" con fitness diverse si vedono diversi.
// past: un giorno passato (scorrendo lo storico): fitness e TSS di quel giorno, sulla stessa scala di oggi
function resaBars(r, past = false) {
  const now = aiCtx?.p?.[aiCtx.p.length - 1]?.ctl;
  const ctl = past ? aiCtx?.p?.find(x => dayKey(x.date) === dayKey(r.date))?.ctl : now;
  if (!(ctl > 0) || !(now > 0)) return null;
  let goalCtl = null;
  try { goalCtl = JSON.parse(localStorage.getItem('goal'))?.ctl || null; } catch { /* nessun obiettivo */ }
  const top = Math.max(goalCtl || 0, now * 1.25);
  const { tss, full, f, easy } = todayTss(r.score, r.layoff, ctl);
  const tssTop = Math.round(Math.max(60, 3.5 * top) / 5) * 5;
  // scala di calore del TSS: chiaro con poco carico, sempre più intenso salendo (come il gradiente della barra)
  const HEAT = [[255, 214, 102], [245, 158, 11], [229, 83, 45], [179, 38, 30]];
  const heat = x => { const t = Math.max(0, Math.min(1, x)) * 3, i = Math.min(2, Math.floor(t)), u = t - i, a = HEAT[i], b2 = HEAT[i + 1];
    return `rgb(${a.map((v, k) => Math.round(v + (b2[k] - v) * u)).join(',')})`; };
  // lbl = etichetta in cima alla scala (es. "🎯 70"), max = valore della scala
  const bar = (side, val, lbl, color, num, cap, mark, max = lbl) => `<div class="rb rb-${side}" title="${cap}: ${num}">
      <small class="rb-max">${lbl}</small>
      <span class="rb-track">${mark != null ? `<i class="rb-mark" style="bottom:${Math.min(100, mark / max * 100)}%"></i>` : ''}<i class="rb-fill" style="height:${Math.min(100, val / max * 100)}%"></i></span>
      <b style="color:${color}">${num}</b><small>${cap}</small></div>`;
  return {
    left: bar('l', tss, tssTop, heat(tss / tssTop), tss, past ? (easy ? 'TSS facili' : 'TSS') : easy ? 'TSS facili' : 'TSS oggi', f < 1 ? full : null),
    right: bar('r', ctl, Math.round(top), '#2f6fde', Math.round(ctl), 'fitness'),
  };
}
// dettagli dei pilastri: chiusi all'inizio (si vedono anello, frase e curva), la scelta resta salvata;
// si aprono da soli se stai inserendo sonno o HRV
const readyDetOpen = () => { if (wellOpen) return true; try { return localStorage.getItem('readyDet') === '1'; } catch { return false; } };
function drawReadiness(r, hist) {
  const card = $('readyCard');
  card.hidden = !r;
  if (!r) return;
  card.dataset.rday = 'oggi'; readyScrub = false; readyNow = r;
  const R = 62, C = 2 * Math.PI * R, gap = 4;
  // Anello esterno: un arco per pilastro, lungo quanto il suo peso, colorato in base al suo punteggio
  const tot = r.pillars.reduce((s, x) => s + x.weight, 0);
  let off = 0;
  // Un solo criterio di colore ovunque: il colore dice COME sta il pilastro (stessa scala dell'indice)
  const pcol = sc => (sc == null ? 'var(--line)' : sc >= 80 ? '#1f9d55' : sc >= 60 ? '#2f6fde' : sc >= 40 ? '#d98a00' : '#d64545');
  const RO = 76, CO = 2 * Math.PI * RO;
  // Nome del pilastro scritto lungo la curva, leggermente staccato, nello stesso verso della ruota
  const RT = 90, ringName = { load: 'Carico', feel: 'Sensazione' };
  let tdefs = '';
  const segs = r.pillars.map((pl, i) => {
    const len = pl.weight / tot * CO;
    const a0 = off / CO * 2 * Math.PI - Math.PI / 2, a1 = (off + len - gap) / CO * 2 * Math.PI - Math.PI / 2;
    const p0 = [115 + RT * Math.cos(a0), 115 + RT * Math.sin(a0)], p1 = [115 + RT * Math.cos(a1), 115 + RT * Math.sin(a1)];
    tdefs += `<path id="rpath${i}" d="M ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A ${RT} ${RT} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}"/>`;
    // numero del pilastro (scorrendo lo storico): su un arco appena fuori dal nome
    const RN = RT + 11, n0 = [115 + RN * Math.cos(a0), 115 + RN * Math.sin(a0)], n1 = [115 + RN * Math.cos(a1), 115 + RN * Math.sin(a1)];
    tdefs += `<path id="rnum${i}" d="M ${n0[0].toFixed(1)} ${n0[1].toFixed(1)} A ${RN} ${RN} 0 0 1 ${n1[0].toFixed(1)} ${n1[1].toFixed(1)}"/>`;
    const el = `<circle class="rp-seg" cx="115" cy="115" r="${RO}" fill="none" stroke="${pcol(pl.score)}" stroke-width="7" stroke-dasharray="${len - gap} ${CO}" stroke-dashoffset="${-off}" transform="rotate(-90 115 115)"><title>${pl.name}: ${pl.score ?? 'n.d.'}</title></circle>
      <text class="ready-plabel" fill="${pl.color}"${pl.score == null ? ' opacity=".45"' : ''}><textPath href="#rpath${i}" startOffset="50%" text-anchor="middle">${ringName[pl.key] || pl.name}</textPath></text>
      <text class="ready-pnum" fill="${pl.color}"><textPath href="#rnum${i}" startOffset="50%" text-anchor="middle"></textPath></text>`;
    off += len;
    return el;
  }).join('');
  const prog = r.score / 100 * C;
  const rb = resaBars(r);
  card.innerHTML = `
    <h2><span class="ready-mark">✦</span> Readiness</h2>
    <div class="ready-body">
      <div class="ready-ring" style="--lc:${r.level.color}"><div class="ready-day" aria-live="polite"></div>${rb ? rb.left : ''}
        <svg viewBox="0 0 230 230" aria-label="Readiness ${r.score} su 100">
          <defs>${tdefs}<filter id="rglow"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
          ${segs}
          <circle cx="115" cy="115" r="${R}" fill="none" stroke="var(--line)" stroke-width="13"/>
          <circle cx="115" cy="115" r="${R}" fill="none" stroke="${r.level.color}" stroke-width="13" stroke-linecap="round"
            stroke-dasharray="${prog} ${C}" transform="rotate(-90 115 115)" filter="url(#rglow)" class="ready-prog"/>
          <text x="115" y="117" text-anchor="middle" class="ready-num">${r.score}</text>
          <text x="115" y="139" text-anchor="middle" class="ready-lvl" fill="${r.level.color}">${r.level.name.toUpperCase()}</text>
        </svg>${rb ? rb.right : ''}
      </div>
      <div class="ready-side">
        <div class="ready-msgbox">${readyMsg(r, true)}</div>
        ${FEEL_BETA ? `<div class="feel-row"><span>Come ti senti oggi?</span><div class="feel-btns">${[1, 2, 3, 4, 5].map(l => `<button data-feel="${l}" class="${feelToday() === l ? 'on' : ''}" title="${l} · ${FEEL[l].t}" aria-label="${FEEL[l].t}">${feelIco(l)}</button>`).join('')}</div></div>` : ''}
        <details class="ready-det" id="readyDet"${readyDetOpen() ? ' open' : ''}><summary>Dettagli dei pilastri <span class="rd-dots">${r.pillars.filter(pl => pl.score != null).map(pl => `<i style="background:${pcol(pl.score)}" title="${esc(pl.name)} ${pl.score}"></i>`).join('')}</span></summary>
        <div class="ready-pillars">${r.pillars.map(pl => { const ed = ['sleep', 'body'].includes(pl.key); return `
          <div class="rp${pl.score == null ? ' na' : ''}${ed ? ' rp-edit' : ''}${ed && wellOpen === pl.key ? ' open' : ''}" ${ed ? `data-well="${pl.key}" role="button" tabindex="0" aria-expanded="${wellOpen === pl.key}"` : ''} title="${esc(pl.note)}">
            <span class="rp-n"><span><i class="rp-dot" style="background:${pl.color}"></i>${pl.name}${ed ? `<em class="rp-add">${pl.score == null ? '＋ inserisci' : '✎'}</em>` : ''}</span><small>${esc(pl.note).split(' · ').map(x => `<span>${x}</span>`).join('<i class="rp-sep"> · </i>')}</small></span>
            <span class="rp-bar"><i style="width:${pl.score ?? 0}%;background:${pcol(pl.score)}"></i></span><b style="color:${pcol(pl.score)}">${pl.score ?? '–'}</b>
          </div>${ed && wellOpen === pl.key ? wellForm(pl.key) : ''}`; }).join('')}</div>
        <div class="ready-foot">Basato su ${r.coverage} pilastri su ${r.pillars.length}${r.coverage < r.pillars.length ? ' · i mancanti non contano' : ''}</div></details>
        <div class="chart spark"><canvas id="readySpark"></canvas></div>
      </div>
    </div>`;
  animateReadiness(card, r.score, C);
  card.querySelectorAll('[data-feel]').forEach(b => b.onclick = () => setFeel(+b.dataset.feel));
  const det = card.querySelector('#readyDet');
  det.ontoggle = () => { try { localStorage.setItem('readyDet', det.open ? '1' : '0'); } catch { /* ok */ } };
  // Sonno e Recupero: tocca per inserire a mano ore di sonno, HRV e FC a riposo (vanno anche su intervals)
  // Telefono in verticale: toccando un pilastro si aprono i suoi dati; il modulo di Sonno e Recupero solo dalla ✎ (o «＋ inserisci»)
  const portrait = () => matchMedia('(max-width: 700px) and (orientation: portrait)').matches;
  // un dato che va a capo non lascia il « · » in fondo alla riga sopra
  const seps = el => el.querySelectorAll('.rp-n small').forEach(sm => {
    const sp = [...sm.querySelectorAll('span')];
    sm.querySelectorAll('.rp-sep').forEach(x => x.classList.remove('off'));
    sp.forEach((x, i) => { if (i && x.offsetTop !== sp[i - 1].offsetTop) x.previousElementSibling?.classList.add('off'); });
  });
  const tog = el => { el.classList.toggle('det'); seps(el); };
  card.querySelectorAll('.rp:not([data-well])').forEach(el => { el.onclick = () => tog(el); });
  card.querySelectorAll('.rp.open').forEach(seps);
  card.querySelectorAll('[data-well]').forEach(el => {
    const toggle = () => { wellOpen = wellOpen === el.dataset.well ? null : el.dataset.well; drawReadiness(r, hist); };
    el.onclick = e => { if (portrait() && !e.target.closest('.rp-add')) tog(el); else toggle(); }; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  });
  const wf = card.querySelector('.well-form');
  if (wf) wellFormWire(wf);
  // colore a fasce: rosso sotto 40, arancio 40–59, blu 60–79, verde da 80 (bordi netti)
  const readyStroke = c => {
    const { chart: ch } = c, a = ch.chartArea, y = ch.scales?.y;
    if (!a || !y || !(a.bottom - a.top > 0)) return r.level.color;
    const g = ch.ctx.createLinearGradient(0, a.bottom, 0, a.top), H = a.bottom - a.top;
    const off = v => Math.min(1, Math.max(0, (a.bottom - y.getPixelForValue(v)) / H));
    const L = [...LEVELS].sort((x, z) => x.min - z.min);
    L.forEach((l, i) => { const lo = i ? off(l.min) : 0, hi = i < L.length - 1 ? off(L[i + 1].min) : 1; g.addColorStop(lo, l.color); g.addColorStop(hi, l.color); });
    return g;
  };
  chart('readySpark', {
    type: 'line',
    data: { labels: hist.map(h => new Date(h.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })), datasets: [
      // solo la linea della Readiness, colorata come il livello di ogni giorno (come la linea della Forma)
      { label: 'Readiness', data: hist.map(h => h.score), borderColor: readyStroke, fill: false,
        pointRadius: 0, borderWidth: 1.5, tension: .35 }] },
    // scorrendo: una linea verticale sola, senza fumetto (il giorno compare sopra l'anello)
    plugins: [{ id: 'rLine', afterDatasetsDraw(c) {
      const act = c.getActiveElements(); if (!act.length) return;
      const x = act[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
      ctx.save(); ctx.strokeStyle = css('--muted'); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
    } }],
    options: { plugins: { legend: { display: false }, tooltip: { enabled: false } }, interaction: { mode: 'index', intersect: false },
      scales: { x: { grid: { display: false }, border: { display: false },
          // qualche data sotto la linea come riferimento del periodo
          ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 5, padding: 2, font: { size: 10 } } },
        y: { min: 0, max: 100, ticks: { stepSize: 20, font: { size: 10 } }, grid: { color: css('--line') } } },
      onHover: (e, els) => { if (els.length && !fakeMouse(e)) readyDay(hist[els[0].index]); } },
  });
  // Scorrendo la linea l'anello mostra quel giorno, con il numero di ogni pilastro lungo l'arco; lasciando torna a oggi
  const svg = card.querySelector('.ready-ring svg'), segEls = [...svg.querySelectorAll('.rp-seg')], nums = [...svg.querySelectorAll('.ready-pnum textPath')];
  const dayEl = card.querySelector('.ready-day'), rNum = svg.querySelector('.ready-num'), rProg = svg.querySelector('.ready-prog'), rLvl = svg.querySelector('.ready-lvl');
  function readyDay(h) {
    const today = !h || h.date === r.date;
    readyScrub = !today;
    const sc = today ? r.score : h.score, lv = today ? r.level : h.level, ps = today ? r.pillars.map(p => p.score) : h.pl;
    rNum.textContent = sc;
    dayEl.textContent = today ? '' : new Date(h.date).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
    rProg.setAttribute('stroke-dasharray', `${sc / 100 * C} ${C}`); rProg.setAttribute('stroke', lv.color);
    rLvl.textContent = lv.name.toUpperCase(); rLvl.setAttribute('fill', lv.color);
    segEls.forEach((el, i) => el.setAttribute('stroke', pcol(ps?.[i] ?? null)));
    nums.forEach((t, i) => { t.textContent = today || ps?.[i] == null ? '' : ps[i]; });
    // frase e barre laterali di quel giorno
    const rr = today ? r : h.full, key = today ? 'oggi' : h.date;
    if (rr && card.dataset.rday !== String(key)) {
      card.dataset.rday = key;
      if (msgBox) msgBox.innerHTML = readyMsg(rr, today); // il riquadro ha già l'altezza della frase più lunga: niente salti
      const bb = resaBars(rr, !today), ring = card.querySelector('.ready-ring');
      if (bb) { ring.querySelector('.rb-l')?.remove(); ring.querySelector('.rb-r')?.remove(); ring.insertAdjacentHTML('afterbegin', bb.left); ring.insertAdjacentHTML('beforeend', bb.right); }
    }
  }
  scrubOut($('readySpark'), 'readySpark', () => readyDay(null));
  // La frase cambia da un giorno all'altro (una o due righe, con o senza dettaglio): il riquadro tiene
  // l'altezza della più lunga degli ultimi 30 giorni, così scorrendo non si sposta niente
  const msgBox = card.querySelector('.ready-msgbox');
  if (msgBox && hist.length) {
    const m = document.createElement('div');
    m.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${msgBox.clientWidth}px`;
    msgBox.parentNode.append(m);
    let hi = msgBox.offsetHeight;
    for (const h of hist) if (h.full) { m.innerHTML = readyMsg(h.full); hi = Math.max(hi, m.offsetHeight); }
    m.remove();
    msgBox.style.minHeight = hi + 'px';
  }
}

// ---------- Tema chiaro / scuro / automatico ----------
function applyTheme(t) {
  setTimeout(syncThemeBtn, 0);
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#111418' : '#f4f5f7');
  setAppIcon(dark);
}
// Icona sulla schermata Home: come il tema oppure scelta (chiara/scura). Il telefono la prende quando salvi KAIROS
// (chi l'ha già salvata la rimuove e la risalva)
const appIconPref = () => { try { return localStorage.getItem('appIcon') || 'auto'; } catch { return 'auto'; } };
function setAppIcon(dark = isDark()) {
  const p = appIconPref(), d = p === 'auto' ? dark : p === 'dark';
  $('touchIcon')?.setAttribute('href', d ? 'icon-180.png' : 'icon-light-180.png');
  $('manifestLink')?.setAttribute('href', d ? 'manifest.json' : 'manifest-light.json');
}
// Interruttore scuro sì/no accanto a Sincronizza: forza chiaro o scuro (Automatico resta in Impostazioni)
const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};
function syncThemeBtn() {
  const b = $('themeBtn'); if (!b) return;
  b.classList.toggle('on', isDark());
  b.setAttribute('aria-checked', String(isDark()));
  document.querySelectorAll('input[name=theme]').forEach(r => { r.checked = r.value === ((() => { try { return localStorage.getItem('theme'); } catch { return null; } })() || 'auto'); });
}
$('themeBtn').onclick = () => {
  const t = isDark() ? 'light' : 'dark';
  try { localStorage.setItem('theme', t); } catch {}
  applyTheme(t);
  render();
};
const savedTheme = (() => { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } })();
applyTheme(savedTheme);
// arrivo da «Apri in Safari» (?icon=…): Safari ha una memoria sua, la scelta viaggia nell'indirizzo
{ const q = new URLSearchParams(location.search).get('icon');
  if (['auto', 'light', 'dark'].includes(q)) { try { localStorage.setItem('appIcon', q); } catch { /* ok */ } setAppIcon(); history.replaceState(null, '', location.pathname + location.hash); } }
// iPhone, app aperta dalla schermata Home: un link riapre KAIROS in Safari con l'icona scelta, per salvarla di nuovo
const iconSafari = () => { $('iconSafari').href = 'x-safari-' + location.origin + location.pathname + '?icon=' + appIconPref(); };
if (navigator.standalone === true) {
  $('iconSafariRow').hidden = false; iconSafari();
  $('iconHint').textContent = 'Per cambiarla: apri KAIROS in Safari, tocca Condividi → Aggiungi alla schermata Home, poi togli la vecchia icona.';
}
document.querySelectorAll('input[name=appIcon]').forEach(r => {
  r.checked = r.value === appIconPref();
  r.onchange = () => { try { localStorage.setItem('appIcon', r.value); } catch { /* ok */ } setAppIcon(); if (navigator.standalone === true) iconSafari(); };
});
document.querySelectorAll('input[name=theme]').forEach(r => {
  r.checked = r.value === savedTheme;
  r.onchange = () => {
    try { localStorage.setItem('theme', r.value); } catch {}
    applyTheme(r.value);
    render(); // i grafici prendono i colori del tema al momento del disegno
  };
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  applyTheme((() => { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } })());
  render();
});

// Ordine del calendario (Impostazioni)
document.querySelectorAll('input[name=calOrder]').forEach(r => {
  r.checked = r.value === (settings.calOrder || 'asc');
  r.onchange = () => { settings = { ...settings, calOrder: r.value }; saveSettings(settings); render(); };
});

// ---------- Schede attività ----------
const ZONE_COLORS = ['#8891a0', '#2f6fde', '#1f9d55', '#d98a00', '#e0662b', '#d64545', '#7b3fbf'];
// Avviso doppione: la stessa uscita arrivata su intervals anche da un'altra fonte
const dupText = ds => `⚠︎ Doppione: ${ds.map(x => `«${cleanName(x.name) || 'Uscita'}»${x.device && !cleanName(x.name).includes(x.device) ? ` (${x.device})` : ''}`).join(', ')} è la stessa uscita, contata una volta sola. Cancellalo su intervals.`;
const cleanName = n => String(n || '').replace(/^(MyWhoosh\s*-\s*)?\d{4}-\d{2}-\d{2}\s*-?\s*/, (m, p) => (p ? 'MyWhoosh · ' : ''));

// Mesi dello storico: chiusi all'apertura dell'app (si vedono solo i totali), tranne il mese corrente
const monthKey = t => new Date(t).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
// solo le scelte dell'utente (mese → aperto sì/no); senza scelta è aperto solo il mese corrente, calcolato a ogni disegno
const actMonthChoice = new Map();
const actMonthOpen = m => actMonthChoice.get(m) ?? m === monthKey(Date.now());
// migliaia sempre col punto (in italiano il browser non separa i numeri di 4 cifre: 8372 ma 11.112)
const thous = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
// nome breve del periodo scelto in alto
const perName = () => ({ mtd: new Date().toLocaleDateString('it-IT', { month: 'long' }), '6w': '6 sett', '3m': '3 mesi', '6m': '6 mesi', '1y': '12 mesi', ytd: String(new Date().getFullYear()), all: 'di sempre' }[range.preset] || 'periodo');
// Fonte dell'uscita su intervals: nome corto e colore («File» = caricata a mano su intervals, «KAIROS» = caricata solo in quest'app)
const SRC_NAME = { GARMIN_CONNECT: 'Garmin', STRAVA: 'Strava', UPLOAD: 'File', MANUAL: 'A mano', ZWIFT: 'Zwift', WAHOO: 'Wahoo', POLAR: 'Polar', SUUNTO: 'Suunto', COROS: 'Coros', DROPBOX: 'Dropbox', ZEPP: 'Zepp', HUAWEI: 'Huawei', CONCEPT2: 'Concept2' };
const SRC_COL = { Garmin: '#2f6fde', Strava: '#e0662b', File: '#8891a0', KAIROS: '#5a6372', Zwift: '#d98a00', MyWhoosh: '#1f9d55' };
const srcOf = a => (a.source !== 'intervals' ? 'KAIROS' : a.src === 'OAUTH_CLIENT' ? (a.app || 'App') : SRC_NAME[a.src] || (a.src ? a.src[0] + a.src.slice(1).toLowerCase() : null));
const srcCol = n => SRC_COL[n] || '#7b3fbf';
// Dislivello: conta solo all'aperto; quello dei rulli (salite virtuali di MyWhoosh, Zwift…) è a parte
const upOut = a => (a.indoor ? 0 : a.ascent || 0), upVirt = a => (a.indoor ? a.ascent || 0 : 0);
function activityCards(list, all, R) {
  // Media delle 20 uscite precedenti: base per le frecce ▲▼
  const asc = [...all].sort((a, b) => a.date - b.date);
  const base = new Map();
  const KEYS = ['movingTime', 'distance', 'ascent', 'tss', 'np', 'avgHr'];
  for (let i = 0; i < asc.length; i++) {
    const prev = asc.slice(Math.max(0, i - 20), i);
    const avg = {};
    for (const k of KEYS) { const v = prev.map(a => a[k]).filter(x => x > 0); avg[k] = v.length >= 5 ? v.reduce((s, x) => s + x, 0) / v.length : null; }
    base.set(asc[i].id, avg);
  }
  // Record: il migliore dell'anno solare e degli ultimi 90 giorni
  const badges = new Map();
  const award = (pool, key, text) => {
    const top = pool.filter(a => a[key] > 0).reduce((m, a) => (!m || a[key] > m[key] ? a : m), null);
    if (top) (badges.get(top.id) || badges.set(top.id, []).get(top.id)).push(text);
  };
  // I record seguono il periodo scelto nella dashboard (Dal/Al)
  const pool = all.filter(a => a.date >= R.from && a.date < R.to + 864e5);
  const per = perName();
  if (pool.length > 1) {
    award(pool, 'distance', ['distanza', 'km', `Uscita più lunga · ${per}`]);
    award(pool.filter(a => !a.indoor), 'ascent', ['monte', 'D+', `Più dislivello · ${per}`]);
    award(pool, 'movingTime', ['crono', 'ore', `Più tempo in sella · ${per}`]);
    award(pool, 'tss', ['fiamma', 'TSS', `Carico più alto · ${per}`]);
    award(pool, 'np', ['fulmine', 'NP', `NP più alta · ${per}`]);
  }

  const arrow = (v, b, unit = '') => {
    if (!v || !b) return '';
    const d = (v - b) / b;
    if (Math.abs(d) < 0.15) return '';
    return `<i class="${d > 0 ? 'up' : 'down'}" title="${d > 0 ? '+' : ''}${Math.round(d * 100)}% rispetto alla media delle ultime 20 uscite${unit}">${d > 0 ? '▲' : '▼'}</i>`;
  };
  let html = '', curMonth = '', curYear = null;
  const monthStats = {};
  for (const a of all) { // totali del mese su tutte le uscite, anche quelle non ancora mostrate
    const k = monthKey(a.date);
    (monthStats[k] ||= { n: 0, km: 0, h: 0, up: 0, yr: new Date(a.date).getFullYear() }); monthStats[k].n++; monthStats[k].km += (a.distance || 0) / 1000; monthStats[k].h += a.movingTime || 0; monthStats[k].up += upOut(a);
  }
  // per ogni anno: il valore più alto di ogni colonna e il mese migliore = quello con più primati
  // (lo stesso che ha lo sfondo più intenso); a parità di primati, la media più alta dei quattro totali
  // ciascuno rispetto al massimo dell'anno
  const MK = ['n', 'km', 'up', 'h'], yearTop = {};
  for (const st of Object.values(monthStats)) { const y = (yearTop[st.yr] ||= { n: 0, km: 0, up: 0, h: 0, best: null, recs: -1, score: -1 }); MK.forEach(k => { y[k] = Math.max(y[k], st[k]); }); }
  for (const [k, st] of Object.entries(monthStats)) {
    const y = yearTop[st.yr], recs = MK.filter(x => st[x] && st[x] === y[x]).length;
    const sc = MK.reduce((s, x) => s + (y[x] ? st[x] / y[x] : 0), 0) / MK.length;
    if (recs > y.recs || (recs === y.recs && sc > y.score)) { y.recs = recs; y.score = sc; y.best = k; }
  }
  for (const a of list) {
    const m = monthKey(a.date);
    if (m !== curMonth) {
      if (curMonth) html += '</div>';
      const st = monthStats[m], open = actMonthOpen(m), yr = st.yr, top = yearTop[yr];
      const col = (k, txt) => `<i class="${st[k] && st[k] === top[k] ? 'top' : ''}">${txt}</i>`;
      const multi = Object.values(monthStats).filter(x => x.yr === yr).length > 1; // con un solo mese nell'anno non si evidenzia nulla
      // l'anno va in un'intestazione a parte: così nome del mese e totali stanno su una riga sola
      if (yr !== curYear) { html += `<div class="act-year"><b>${yr}</b><span><i>uscite</i><i>km</i><i>m D+</i><i>ore</i></span></div>`; curYear = yr; }
      const recs = multi ? MK.filter(k => st[k] && st[k] === top[k]).length : 0; // quanti primati dell'anno ha il mese (sfondo graduale)
      html += `<button type="button" class="act-month${open ? '' : ' closed'}${recs ? ` rec${recs}` : ''}" data-month="${m}" aria-expanded="${open}"><b>${new Date(a.date).toLocaleDateString('it-IT', { month: 'short' }).replace('.', '')}${multi && top.best === m ? `<em title="Mese migliore dell’anno">${ico('coppa')}</em>` : ''}</b><span class="${multi ? '' : 'one'}">${col('n', st.n)}${col('km', thous(st.km))}${col('up', st.up ? thous(st.up) : '–')}${col('h', fmtDur(st.h))}</span></button><div class="act-grid">`;
      curMonth = m;
    }
    const b = base.get(a.id) || {};
    const zt = (a.zones || []).reduce((s, x) => s + x, 0);
    const big = (label, val, key) => val ? `<div class="am"><b>${val}${arrow(a[key], b[key])}</b><span>${label}</span></div>` : '';
    const sec = (val, key) => val ? `<span>${val}${arrow(a[key], b[key])}</span>` : '';
    const bd = badges.get(a.id) || [];
    const d = new Date(a.date), src = srcOf(a);
    // tempo per intensità: facile Z1–Z2, medio Z3–Z4, intenso Z5+
    const zs = a.zones || [], zb = zt ? [[0, 2, '#2f6fde', 'facile'], [2, 4, '#d98a00', 'medio'], [4, 9, '#d64545', 'intenso']].map(([i, j, c, l]) => [zs.slice(i, j).reduce((s, x) => s + (x || 0), 0) / zt, c, l]) : [];
    html += `<div class="act-card click${bd.length ? ' star' : ''}" data-open="${a.id}">
      <div class="ac-dcol"><div class="ac-date"><b>${d.getDate()}</b><span>${d.toLocaleDateString('it-IT', { weekday: 'short' })}</span></div>${src ? `<span class="ac-src" style="--c:${srcCol(src)}"${a.dev ? ` title="${esc(a.dev)}"` : ''}>${esc(src)}</span>` : ''}</div>
      <div class="ac-body">
        <div class="ac-title"><span>${esc(cleanName(a.name))}</span></div>
        ${bd.length ? `<div class="ac-badges">${ico('coppa')}${bd.map(([ic, w, t]) => `<span class="tip" data-tip="${t}">${ico(ic)} ${w}</span>`).join('')}</div>` : ''}
        <div class="ac-metrics ac-main">
          ${big('durata', fmtDur(a.movingTime), 'movingTime')}
          ${big('km', (a.distance / 1000).toFixed(1).replace('.', ','), 'distance')}
          ${big('TSS', a.tss, 'tss')}
        </div>
        <div class="ac-sec">${sec(a.np ? a.np + ' W' : '', 'np')}${sec(a.avgHr ? a.avgHr + ' bpm' : '', 'avgHr')}${sec(a.ascent ? thous(Math.round(a.ascent)) + ' m D+' + (a.indoor ? ' virt.' : '') : '', 'ascent')}</div>
        ${zt ? `<div class="ac-int" title="Tempo per intensità: facile Z1–Z2 · medio Z3–Z4 · intenso Z5+">${zb.map(([f, c, l]) => f > 0.005 ? `<i style="flex:${f};background:${c}">${f >= 0.26 ? `${Math.round(f * 100)}% ${l}` : f >= 0.08 ? `${Math.round(f * 100)}%` : ''}</i>` : '').join('')}</div>` : ''}
      </div>
    </div>`;
  }
  return html + '</div>';
}

// Dashboard › Ultima attività: l'uscita (o l'altro sport) più recente, in breve; toccandola si apre in Attività
let lastOpen = null, lastActs = [];
function lastWhen(t) {
  const d = new Date(t), days = Math.round((startOfDay(Date.now()) - startOfDay(t)) / 864e5);
  const day = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  return (days === 0 ? 'Oggi' : days === 1 ? 'Ieri' : d.toLocaleDateString('it-IT', { weekday: 'short' })) + ' ' + day + ' · ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}
function drawLast(acts, others = []) {
  const card = $('lastCard'); if (!card) return;
  const ride = acts.filter(a => !a.planned).reduce((m, a) => (!m || a.date > m.date ? a : m), null);
  const oth = others.reduce((m, a) => (!m || a.date > m.date ? a : m), null);
  const a = oth && (!ride || oth.date > ride.date) ? oth : ride;
  card.hidden = !a; lastOpen = a ? { id: a.id, other: a === oth } : null; lastActs = acts;
  if (!a) return;
  const am = (cls, val, lbl) => (val ? `<div class="am ${cls}"><b>${val}</b><span>${lbl}</span></div>` : '');
  const src = a === ride ? srcOf(a) : null;
  // compatta: una sola riga di valori (la scheda completa è in Attività)
  const t = a === ride ? Math.round(a.tss || 0) : a.ans ? a.full : Math.round(a.tss || 0);
  const body = `<div class="ac-metrics lc-m">${am('c-time', fmtDur(a.movingTime), 'durata')}${am('c-time', a.distance >= 500 ? (a.distance / 1000).toFixed(1).replace('.', ',') : '', 'km')}${am('c-load', t ? (a === ride ? t : `≈${t}`) : '', 'TSS')}${a === ride && (a.np || a.avgPower) ? am('c-power', `${a.np || a.avgPower} W`, a.np ? 'NP' : 'media') : am('c-hr', a.avgHr ? `${Math.round(a.avgHr)} bpm` : '', 'FC')}</div>`;
  const sp = a === ride ? null : SPORT[a.sport] || SPORT.other;
  $('lastBody').innerHTML = `<button type="button" class="lc-open" id="lastOpen" aria-label="Apri in Attività">
    <span class="lc-when">${lastWhen(a.date)}${src ? `<span class="ac-src" style="--c:${srcCol(src)}">${esc(src)}</span>` : ''}</span>
    <span class="lc-name">${sp ? ico(sp.icon) || sp.icon : ico('bici')} <b>${esc(cleanName(a.name) || (sp ? sp.name : 'Uscita'))}</b><i>›</i></span>${body}</button>`;
}
// apre l'ultima attività: l'uscita in bici nel suo dettaglio; un altro sport in Attività › Altri sport, con battito e dati aperti.
// «Tutte ›» apre la pagina Attività
async function openLast(all) {
  const L = lastOpen;
  if (!all && L && !L.other) return openDetail(lastActs.find(a => a.id === L.id));
  try { localStorage.setItem('actKind', L?.other ? 'other' : 'bike'); } catch { /* ok */ }
  showTab('acts');
  if (all || !L) { await render(); return; }
  const t = othOpen.has(L.id) ? null : othToggle(L.id); // apre battito e dati (li scarica da intervals)
  await render();
  const card = () => $('actList').querySelector(`[data-oid="${CSS.escape(String(L.id))}"]`);
  card()?.scrollIntoView({ block: 'center' });
  if (t) { await t; await render(); } // i dati arrivati ridisegnano la scheda: si evidenzia dopo
  const c = card();
  if (c) { c.scrollIntoView({ block: 'center' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600); }
}
$('lastBody').addEventListener('click', e => { if (e.target.closest('#lastOpen')) openLast(false); });
$('lastAll').addEventListener('click', () => openLast(true));

// ---------- Grafici a disco ----------
const HR_COLORS = ['#8891a0', '#2f6fde', '#1f9d55', '#e2b008', '#e0662b', '#d64545', '#7b3fbf'];
const RADAR_SECS = [15, 30, 60, 120, 180, 300, 600, 900, 1200, 1800, 2700, 3600];
const RADAR_GROUPS = [ // archi colorati esterni, come i "livelli di potenza"
  { from: 0, to: 2, color: '#1f6fd6', name: 'Sprint' },
  { from: 3, to: 6, color: '#4ea52a', name: 'VO2max' },
  { from: 7, to: 11, color: '#f07a2d', name: 'Soglia' },
];
const secLbl = s => (s < 60 ? `${s}s` : `${s / 60} m`);
// Zona di potenza di un valore in watt (rispetto alla FTP) e il suo colore
const zoneOf = w => {
  const i = settings.ftp ? POWER_ZONES.findIndex(z => w / settings.ftp <= z.max) : 1;
  return { i, color: ZONE_COLORS[Math.max(0, i)] };
};
const tint = (hex, k) => { // k = 1 colore pieno, k < 1 schiarito verso il bianco
  const n = parseInt(hex.slice(1), 16), f = v => Math.round(v * k + 255 * (1 - k));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
};
// Riempimento a spicchi sfumati: ogni asse prende il colore della zona in cui cade il suo valore
function zoneConic(ctx, watts, k) {
  const c = ctx.chart, sc = c.scales.r;
  // Prima del calcolo delle misure il centro non esiste ancora: colore di ripiego
  if (!sc || !c.ctx.createConicGradient || !Number.isFinite(sc.xCenter) || !Number.isFinite(sc.yCenter)) return tint(ZONE_COLORS[3], k);
  const n = watts.length, g = c.ctx.createConicGradient(-Math.PI / 2, sc.xCenter, sc.yCenter);
  watts.forEach((w, i) => g.addColorStop(i / n, tint(zoneOf(w).color, k)));
  g.addColorStop(1, tint(zoneOf(watts[0]).color, k));
  return g;
}
// Testo al centro del disco
const radarCenter = {
  id: 'radarCenter',
  afterDatasetsDraw(c) {
    const o = c.options.plugins.radarCenter, sc = c.scales.r;
    if (!o || !sc) return;
    const { ctx } = c, show = c.$sweep ?? 1; // durante l'entrata compare insieme al periodo
    if (show <= 0) return;
    ctx.save();
    ctx.globalAlpha = show;
    ctx.beginPath(); ctx.arc(sc.xCenter, sc.yCenter, 30, 0, Math.PI * 2);
    ctx.fillStyle = css('--card'); ctx.globalAlpha = .92 * show; ctx.fill(); ctx.globalAlpha = show;
    ctx.textAlign = 'center'; ctx.fillStyle = css('--text');
    ctx.font = '700 18px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic'; const p = c.$sweep ?? 1, m = /^(\d+)%$/.exec(o.text); // durante l'entrata la percentuale sale
    ctx.fillText(m && p < 1 ? `${Math.round(+m[1] * (1 - Math.pow(1 - p, 3)))}%` : o.text, sc.xCenter, sc.yCenter + 3);
    ctx.font = '600 9.5px system-ui, sans-serif'; ctx.fillStyle = css('--muted'); ctx.fillText(o.sub, sc.xCenter, sc.yCenter + 15);
    ctx.restore();
  },
};
// Modalità di interazione per i dischi: la voce scelta è quella dello spicchio in cui si trova il puntatore
// (angolo rispetto al centro), così il fumetto non salta tra punti lontani.
Chart.Interaction.modes.angle = (chart, e) => {
  const sc = chart.scales.r;
  if (!sc) return [];
  const pos = Chart.helpers.getRelativePosition(e, chart);
  const dx = pos.x - sc.xCenter, dy = pos.y - sc.yCenter;
  if (Math.hypot(dx, dy) > sc.drawingArea + 20) return []; // fuori dal disco: nessun fumetto
  const n = chart.data.labels.length;
  let a = Math.atan2(dy, dx) + Math.PI / 2; // 0 = in alto, senso orario come gli assi
  if (a < 0) a += Math.PI * 2;
  const i = Math.round(a / (Math.PI * 2 / n)) % n;
  return chart.data.datasets.map((_, di) => ({ element: chart.getDatasetMeta(di).data[i], datasetIndex: di, index: i }))
    .filter(x => x.element && !chart.getDatasetMeta(x.datasetIndex).hidden);
};
const radarArcs = {
  id: 'radarArcs',
  afterDatasetsDraw(c) { // prima del tooltip, così il fumetto resta sopra gli archi
    const sc = c.scales.r, n = c.data.labels.length;
    if (!sc || !c.options.plugins.radarArcs?.groups) return;
    const { ctx } = c, step = (Math.PI * 2) / n, r = sc.drawingArea + 14;
    for (const g of c.options.plugins.radarArcs.groups) {
      const a0 = sc.getIndexAngle(g.from) - Math.PI / 2 - step / 2 + 0.02;
      const a1 = sc.getIndexAngle(g.to) - Math.PI / 2 + step / 2 - 0.02;
      ctx.save(); ctx.beginPath(); ctx.arc(sc.xCenter, sc.yCenter, r, a0, a1);
      ctx.strokeStyle = g.color; ctx.lineWidth = 12; ctx.lineCap = 'butt'; ctx.stroke(); ctx.restore();
    }
  },
};

async function drawRadars(R, ra, acts, seq) {
  // Potenza: periodo vs di sempre, ogni asse in % del tuo record assoluto per quella durata
  let allC = null, perC = null;
  if (loggedIn()) {
    if (!curveCache.has('all')) curveCache.set('all', curveFetch('all'));
    [allC, perC] = await Promise.all([curveCache.get('all'), curveForRange(R)]);
    if (seq != null && seq !== renderSeq) return;
  }
  const best = (c, s) => (c?.[s] || 0);
  const allV = RADAR_SECS.map(s => Math.max(best(allC, s), ...acts.map(a => a.curve?.[s] || 0)));
  const perV = RADAR_SECS.map(s => Math.max(best(perC, s), ...ra.map(a => a.curve?.[s] || 0)));
  const pct = (v, i) => (allV[i] ? Math.round(v / allV[i] * 100) : 0);
  chart('radarPower', {
    type: 'radar',
    data: { labels: RADAR_SECS.map(secLbl), datasets: [
      { label: 'Di sempre', data: allV.map(pct), backgroundColor: c => zoneConic(c, allV, 0.95), borderColor: '#5b4a8a', borderWidth: 1, pointRadius: 0, pointHitRadius: 18, order: 2 },
      { label: 'Periodo', data: perV.map(pct), backgroundColor: c => zoneConic(c, perV, 0.45), borderColor: '#ffffff', borderWidth: 1.5, pointRadius: 2.5, pointHitRadius: 18,
        pointBackgroundColor: perV.map(w => zoneOf(w).color), pointBorderColor: '#fff', order: 1 }, // order basso = disegnato sopra
    ] },
    options: {
      layout: { padding: innerWidth < 700 ? { top: 16, bottom: 12, left: 2, right: 2 } : 6 },
      interaction: { mode: 'angle', intersect: false }, animation: false,
      scales: { r: { min: 0, max: 100, ticks: { display: false, stepCount: 5 }, angleLines: { color: css('--line') }, grid: { color: css('--line') },
        pointLabels: { padding: 22, font: { size: innerWidth < 700 ? 10 : 11, weight: '600' }, color: css('--text'),
          callback: (l, i) => [l, perV[i] ? `${perV[i]} W` : '–'] } } },
      plugins: {
        radarArcs: { groups: RADAR_GROUPS },
        radarCenter: { text: `${Math.round(perV.reduce((t, v, i) => t + pct(v, i), 0) / RADAR_SECS.length)}%`, sub: 'del record' },
        tooltip: { callbacks: { label: t => `${t.dataset.label}: ${t.datasetIndex ? perV[t.dataIndex] : allV[t.dataIndex]} W (${t.raw}% del record)` } },
      },
    },
    plugins: [radarArcs, radarCenter],
  });

  // Cuore: ore per zona nel periodo vs il periodo precedente della stessa durata
  const len = R.to - R.from + 864e5;
  const prev = acts.filter(a => a.date >= R.from - len && a.date < R.from);
  const zoneHours = list => {
    const z = [];
    list.forEach(a => (a.hrZones || []).forEach((s, i) => (z[i] = (z[i] || 0) + s)));
    return z.map(x => +(x / 3600).toFixed(1));
  };
  const zc = zoneHours(ra), zp = zoneHours(prev);
  const nZ = Math.max(zc.length, zp.length, 5);
  const names = settings.hrZoneNames || [];
  const lims = settings.hrZones || [];
  const IT = { Recovery: 'Recupero', Aerobic: 'Aerobico', Tempo: 'Tempo', SubThreshold: 'Sotto soglia', SuperThreshold: 'Sopra soglia', 'Aerobic Capacity': 'Cap. aerobica', Anaerobic: 'Anaerobico' };
  const tot = zc.reduce((s, x) => s + (x || 0), 0) || 1;
  chart('radarHr', {
    type: 'radar',
    data: { labels: Array.from({ length: nZ }, (_, i) => `Z${i + 1} ${IT[names[i]] || names[i] || ''}`.trim()), datasets: [
      { order: 2, label: 'Periodo precedente', data: Array.from({ length: nZ }, (_, i) => Math.sqrt(zp[i] || 0)), backgroundColor: '#8891a044', borderColor: '#8891a0', borderWidth: 1, borderDash: [4, 3], pointRadius: 0, pointHitRadius: 18 },
      { label: 'Periodo', data: Array.from({ length: nZ }, (_, i) => Math.sqrt(zc[i] || 0)), backgroundColor: '#ef6b6b99', borderColor: '#d64545', borderWidth: 1.5,
        pointRadius: 5, pointBorderColor: '#fff', pointBorderWidth: 1.5, pointBackgroundColor: HR_COLORS.slice(0, nZ) },
    ] },
    options: {
      layout: { padding: innerWidth < 700 ? { top: 16, bottom: 12, left: 2, right: 2 } : 6 },
      interaction: { mode: 'angle', intersect: false }, animation: false,
      scales: { r: { min: 0, ticks: { display: false }, angleLines: { color: css('--line') }, grid: { color: css('--line') },
        pointLabels: { padding: 24, font: { size: innerWidth < 700 ? 10 : 11, weight: '700' }, color: c => HR_COLORS[c.index] || css('--text'),
          // Su telefono solo sigla e ore, il nome della fascia resta nel fumetto
          callback: (l, i) => (innerWidth < 700 ? [`Z${i + 1}`, `${zc[i] || 0} h`] : [l, `${zc[i] || 0} h · ${Math.round((zc[i] || 0) / tot * 100)}%`]) } } },
      // Raggio = radice delle ore: la Z1 (molte ore) non schiaccia le zone alte
      plugins: {
        // Un arco colorato per ogni fascia cardiaca
        radarArcs: { groups: Array.from({ length: nZ }, (_, i) => ({ from: i, to: i, color: HR_COLORS[i] })) },
        tooltip: { callbacks: { title: t => t[0].label, label: t => `${t.dataset.label}: ${(t.datasetIndex ? zc : zp)[t.dataIndex] || 0} h${lims[t.dataIndex] ? ` (fino a ${lims[t.dataIndex]} bpm)` : ''}` } },
      },
    },
    plugins: [radarArcs],
  });
}

// ---------- Progresso annuale ----------
function yearProgress(acts) {
  const now = new Date(), y = now.getFullYear();
  const startY = new Date(y, 0, 1).getTime(), startPrev = new Date(y - 1, 0, 1).getTime();
  const dayOfYear = Math.round((startOfDay(now.getTime()) - startY) / 864e5) + 1;
  const sameDayPrev = new Date(y - 1, 0, dayOfYear + 1).getTime(); // stessa data dell'anno scorso (fine giornata)
  const tot = list => ({ km: list.reduce((s, a) => s + (a.distance || 0), 0) / 1000, h: list.reduce((s, a) => s + (a.movingTime || 0), 0),
    up: list.reduce((s, a) => s + upOut(a), 0), vup: list.reduce((s, a) => s + upVirt(a), 0), n: list.length, tss: list.reduce((s, a) => s + (a.tss || 0), 0) });
  const cur = tot(acts.filter(a => a.date >= startY));
  const prevYtd = tot(acts.filter(a => a.date >= startPrev && a.date < sameDayPrev));
  const prevAll = tot(acts.filter(a => a.date >= startPrev && a.date < startY));
  const g0 = Number(settings.yearGoal); // un valore non valido (es. arrivato scambiato) non vale come obiettivo
  const goal = g0 > 0 ? Math.round(g0) : Math.round(prevAll.km / 100) * 100 || 5000;
  const daysInYear = (new Date(y + 1, 0, 1) - startY) / 864e5;
  const pace = goal * dayOfYear / daysInYear;
  const diff = cur.km - pace;
  const pct = x => Math.min(100, (x / goal) * 100);
  const delta = (a, b, fmt) => {
    if (!b) return '';
    const d = (a - b) / b;
    return `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}%</span><small>${y - 1}: ${fmt(b)}</small>`;
  };
  const fmtKm = v => `${Math.round(v).toLocaleString('it-IT')} km`;
  const fmtUp = v => `${Math.round(v).toLocaleString('it-IT')} m`;
  $('yearCard').innerHTML = `
    <div class="yp-head"><h2>${ico('bersaglio')} Quest'anno · ${y}</h2>
      <button class="yp-goal" id="ypGoal" title="Cambia obiettivo">${ico('bersaglio')} obiettivo ${goal.toLocaleString('it-IT')} km</button></div>
    <div class="yp-main"><b>${cur.km.toLocaleString('it-IT', { maximumFractionDigits: 1 })} km</b><span>/ ${goal.toLocaleString('it-IT')} km</span></div>
    <div class="yp-bar">
      <div class="yp-prev" style="width:${pct(prevYtd.km)}%" title="${y - 1} alla stessa data: ${fmtKm(prevYtd.km)}"></div>
      <div class="yp-fill" style="width:${pct(cur.km)}%"></div>
      <div class="yp-today" style="left:${pct(pace)}%"><span>OGGI</span></div>
    </div>
    <div class="yp-pace ${diff >= 0 ? 'pos' : 'neg'}">${Math.abs(diff).toLocaleString('it-IT', { maximumFractionDigits: 1 })} km ${diff >= 0 ? 'in più' : 'in meno'} rispetto al passo</div>
    <div class="yp-cmp">
      <div><span>Km</span><b>${fmtKm(cur.km)}</b>${delta(cur.km, prevYtd.km, fmtKm)}</div>
      <div><span>Ore</span><b>${fmtDur(cur.h)}</b>${delta(cur.h, prevYtd.h, fmtDur)}</div>
      <div><span>Dislivello</span><b>${fmtUp(cur.up)}</b>${delta(cur.up, prevYtd.up, fmtUp)}${cur.vup >= 1 ? `<small class="yp-virt">+ ${fmtUp(cur.vup)} virtuali</small>` : ''}</div>
      <div><span>Uscite</span><b>${cur.n}</b>${delta(cur.n, prevYtd.n, v => v)}</div>
    </div>
    <div class="hint">Confronto con il ${y - 1} alla stessa data (${new Date(sameDayPrev - 864e5).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}). La barra chiara è dove eri l'anno scorso.</div>
    <div class="pmc-leg" id="ypLeg"></div><div class="chart small"><span class="pmc-day" id="ypDay"></span><canvas id="ypChart"></canvas></div>`;
  $('ypGoal').onclick = () => {
    const v = prompt('Obiettivo km per quest\'anno:', goal);
    if (v && +v > 0) { settings = { ...settings, yearGoal: Math.round(+v) }; saveSettings(settings); render(); }
  };
  // Km progressivi giorno per giorno: quest'anno vs anno scorso
  const cum = (from, days) => {
    const byDay = new Array(days).fill(0);
    for (const a of acts) { const i = Math.round((startOfDay(a.date) - from) / 864e5); if (i >= 0 && i < days) byDay[i] += (a.distance || 0) / 1000; }
    let s = 0; return byDay.map(v => Math.round((s += v)));
  };
  const prevDays = Math.round((startY - startPrev) / 864e5);
  const labels = Array.from({ length: prevDays }, (_, i) => new Date(startY + i * 864e5).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }));
  const curCum = cum(startY, dayOfYear);
  const prevCum = cum(startPrev, prevDays), paceCum = labels.map((_, i) => Math.round(goal * (i + 1) / daysInYear));
  // Come Fitness · Fatica · Forma: niente fumetto, i km del giorno toccato nelle caselline (che accendono e spengono le linee)
  const YB = [
    { l: String(y), c: '#2bb5c4', d: curCum }, { l: String(y - 1), c: '#8891a0', d: prevCum }, { l: 'Passo', c: '#d98a00', d: paceCum },
  ];
  $('ypLeg').innerHTML = YB.map((x, k) => `<button type="button" class="pmc-box" data-k="${k}" style="--c:${x.c}"><span>${x.l}</span><b>–</b></button>`).join('');
  let yIdx = -1;
  const today = dayOfYear - 1;
  const yShow = i => {
    if (i === yIdx) return; yIdx = i;
    $('ypLeg').querySelectorAll('.pmc-box b').forEach((el, k) => { const v = YB[k].d[i]; el.textContent = v != null ? thous(v) : '–'; });
    $('ypDay').textContent = i === today ? 'oggi' : labels[i];
  };
  yShow(today);
  const cfg = {
    type: 'line',
    data: { labels, datasets: [
      { label: String(y), data: curCum, borderColor: '#2bb5c4', backgroundColor: '#2bb5c422', fill: true, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: '#2bb5c4', borderWidth: 2 },
      { label: String(y - 1), data: prevCum, borderColor: '#8891a0', borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: '#8891a0', borderWidth: 1.5 },
      { label: 'Passo obiettivo', data: paceCum, borderColor: '#d98a0088', pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: '#d98a00', borderWidth: 1 },
    ] },
    plugins: [vLinePlugin],
    options: { layout: { padding: { top: 22 } }, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 12 } } },
      onHover: (e, els) => { if (els.length && !fakeMouse(e)) yShow(els[0].index); },
      plugins: { legend: { display: false }, tooltip: { enabled: false } } },
  };
  wireBoxes($('ypLeg'), 'ypChart', cfg, YB.map((_, k) => [k]), 'ypHide')();
  chart('ypChart', cfg);
  scrubOut($('ypChart'), 'ypChart', () => yShow(today));
}

// ---------- Intervallo di date della dashboard ----------
const PRESETS = { mtd: 'mtd', '6w': 42, '3m': 91, '6m': 182, '1y': 365, ytd: 'ytd', all: 'all' }; // ytd: niente più pulsante, resta per chi l'aveva scelto
const isoDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let range = (() => { try { return JSON.parse(localStorage.getItem('range')) || { preset: '3m' }; } catch { return { preset: '3m' }; } })();
if (range.preset === '4w') range = { preset: '6w' }; // «4 sett» tolto: chi l'aveva passa a 6 settimane
let firstActDate = null;

function getRange() {
  const today = startOfDay(Date.now());
  const pr = PRESETS[range.preset];
  if (pr === 'mtd') { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth(), 1).getTime(), to: today }; } // dal 1° del mese a oggi
  if (pr === 'ytd') return { from: new Date(new Date().getFullYear(), 0, 1).getTime(), to: today };
  if (pr === 'all') return { from: firstActDate ?? today - 365 * 864e5, to: today };
  if (pr) { const f = new Date(today); f.setDate(f.getDate() - (pr - 1)); return { from: startOfDay(f.getTime()), to: today }; }
  const from = startOfDay(new Date(range.from + 'T12:00').getTime()), to = startOfDay(new Date(range.to + 'T12:00').getTime());
  // periodo salvato non valido (es. un anno a 5 cifre scritto a mano): si torna a 3 mesi invece di bloccare la dashboard
  if (!Number.isFinite(from) || !Number.isFinite(to) || new Date(from).getFullYear() < 1990 || to > today + 366 * 864e5) { range = { preset: '3m' }; try { localStorage.setItem('range', JSON.stringify(range)); } catch { /* ok */ } return getRange(); }
  return from <= to ? { from, to } : { from: to, to: from };
}
function setRange(r) {
  range = r;
  try { localStorage.setItem('range', JSON.stringify(r)); } catch {}
  syncRangeUi();
  // Nuovo periodo: i grafici della dashboard si ridisegnano con l'animazione d'entrata
  document.querySelectorAll('#tab-dash canvas, #tab-ana canvas').forEach(c => { if (c.id !== 'readySpark') seenCharts.delete(c.id); });
  render();
}
function syncRangeUi() {
  const R = getRange();
  $('rangeFrom').value = isoDay(R.from);
  $('rangeTo').value = isoDay(R.to);
  document.querySelectorAll('[data-range]').forEach(b => b.classList.toggle('on', b.dataset.range === range.preset));
}
document.querySelectorAll('[data-range]').forEach(b => b.onclick = () => setRange({ preset: b.dataset.range }));
// Date scritte a mano: valgono solo se complete e sensate (mentre scrivi l'anno il browser passa da 0002, 0020…: si ignorano);
// una data cancellata o a metà, uscendo dalla casella, torna quella del periodo in uso
const okDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '1990-01-01' && v <= isoDay(Date.now() + 366 * 864e5);
// mentre scrivi non si ricalcola nulla: il periodo nuovo vale dopo una pausa di un secondo, con Invio o uscendo dalla casella
let rangeT = 0;
const applyRange = () => { clearTimeout(rangeT); const f = $('rangeFrom').value, t = $('rangeTo').value, R = getRange();
  if (okDay(f) && okDay(t) && (f !== isoDay(R.from) || t !== isoDay(R.to) || range.preset)) setRange({ preset: null, from: f, to: t }); };
for (const id of ['rangeFrom', 'rangeTo']) {
  $(id).addEventListener('change', () => { clearTimeout(rangeT); rangeT = setTimeout(applyRange, 1000); });
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') applyRange(); });
  $(id).addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.id === 'rangeFrom' || document.activeElement?.id === 'rangeTo') return; applyRange(); if (!okDay($('rangeFrom').value) || !okDay($('rangeTo').value)) syncRangeUi(); }, 0));
}

// Menu e barra date restano attaccati in alto mentre si scorre. Il menu, quando è attaccato, si sposta sotto
// la barra di stato dell'iPhone; la barra date si ferma sotto il menu e diventa compatta (solo telefono, via CSS)
const headEl = document.querySelector('header');
// L'intestazione (☰, nome della pagina, Sincronizza) resta fissa in alto; la barra date si ferma sotto di lei
const navH = () => headEl.getBoundingClientRect().height;
const setNavH = () => document.documentElement.style.setProperty('--nav-h', navH() + 'px');
setNavH();
// border-box: conta anche i margini interni (la barra di stato dell'iPhone), non solo il contenuto
new ResizeObserver(setNavH).observe(headEl, { box: 'border-box' });
function onStick() {
  const stuck = !$('rangeBar').hidden && $('rangeBar').parentNode !== headEl && $('rangeSentinel').getBoundingClientRect().top < navH();
  if ($('rangeBar').classList.contains('stuck') !== stuck) {
    $('rangeBar').classList.toggle('stuck', stuck);
    if (!stuck) $('rangeBar').classList.remove('open');
  }
}
addEventListener('scroll', onStick, { passive: true });
addEventListener('resize', onStick);
onStick();
// Telefono: scorrendo in giù la barra date (e Confronta in Amici) si nasconde sotto la testata, così resta fissa
// solo la testata; appena torni un po' su riappare. Sul PC resta sempre visibile
const PHONE = matchMedia('(max-width: 899.98px)');
let barY = scrollY, barDir = 0, barAt = scrollY;
function barAway() {
  const y = scrollY, d = y > barY ? 1 : y < barY ? -1 : 0; barY = y;
  if (d && d !== barDir) { barDir = d; barAt = y; }
  const bars = [$('rangeBar'), document.querySelector('#tab-friends.active .fr-bar')].filter(Boolean);
  for (const b of bars) {
    const stuck = b.classList.contains('stuck');
    const away = PHONE.matches && stuck && !b.classList.contains('open') && !b.contains(document.activeElement)
      && (b.classList.contains('away') ? !(barDir < 0 && barAt - y > 12) : barDir > 0 && y - barAt > 24);
    b.classList.toggle('away', away);
  }
}
addEventListener('scroll', barAway, { passive: true });
$('rangeInfo').onclick = () => { if ($('rangeBar').classList.contains('stuck')) $('rangeBar').classList.toggle('open'); };

// Curva di potenza di intervals per l'intervallo scelto (in memoria per la sessione)
const curveCache = new Map();
// Curve di potenza per periodo: i mesi passati non cambiano, si salvano sul dispositivo
// Al massimo 6 curve scaricate insieme (con "Tutto" i mesi possono essere decine); i salvataggi uno alla volta,
// così due mesi arrivati insieme non si cancellano a vicenda
let curveRun = 0, curveSave = Promise.resolve();
const curveWait = [];
async function curveFetch(key) {
  while (curveRun >= 6) await new Promise(r => curveWait.push(r));
  curveRun++;
  try { return await fetchPowerCurve(settings, key); } catch { return {}; } finally { curveRun--; curveWait.shift()?.(); }
}
async function getCurve(key, persist) {
  if (!loggedIn()) return null;
  if (persist) { const all = (await kvGet('curves')) || {}; if (all[key]?._act) return all[key]; } // senza _act: salvata prima delle date, si riscarica una volta
  if (!curveCache.has(key)) curveCache.set(key, curveFetch(key));
  const c = await curveCache.get(key);
  if (persist && c && Object.keys(c).length) {
    curveSave = curveSave.then(async () => { const all = (await kvGet('curves')) || {}; all[key] = c; await kvSet('curves', all); }).catch(() => {});
    await curveSave;
  }
  return c;
}
async function curveForRange(R) {
  if (!loggedIn()) return null;
  const key = `r.${isoDay(R.from)}.${isoDay(R.to)}`;
  if (!curveCache.has(key)) curveCache.set(key, curveFetch(key));
  return curveCache.get(key);
}

// ---------- Rendering ----------
let renderSeq = 0;
let actsShown = 300; // uscite mostrate in Attività ("Mostra altre" ne aggiunge 300)
// Scarichi anticipati dall'atleta (lunedì delle settimane): valgono per Piano, scheda Obiettivo e calendario
const readDeloads = () => { try { const v = JSON.parse(localStorage.getItem('deloads')); return Array.isArray(v) ? v : []; } catch { return []; } };
const readNoDeloads = () => { try { const v = JSON.parse(localStorage.getItem('noDeloads')); return Array.isArray(v) ? v : []; } catch { return []; } };
let wkBooted = false;
// Palestra: sforzo percepito (1–10) e muscoli allenati. Il carico dal battito sottostima pesi e corpo libero
// (il cuore sale poco): carico = max(battito, ore × (sforzo/10)² × 100). Su Fatica, Forma e Piano conta la parte
// che stanca le gambe: tutto, 70% o 40%. Le risposte stanno sul dispositivo e si sincronizzano (gymRpe).
const GYM_Z = { l: ['Gambe', 1], b: ['Tutto il corpo', 0.7], u: ['Parte alta', 0.4] };
const GYM_ASK_DAYS = 14;
let gymEdit = null;
const gymAns = () => { try { return JSON.parse(localStorage.getItem('gymRpe')) || {}; } catch { return {}; } };
function gymSet(id, patch) {
  const all = gymAns(); all[id] = { ...all[id], ...patch };
  try { localStorage.setItem('gymRpe', JSON.stringify(all)); } catch { /* ok */ }
  return all[id];
}
function gymFix(o, ans) {
  if (!ans?.r && o.rpe >= 1 && o.rpe <= 10) ans = { ...ans, r: o.rpe }; // RPE già su intervals
  const gym = o.sport === 'gym';
  if (!o.sport || !ans?.r || (gym && !GYM_Z[ans.z])) return o;
  // carico = il più alto tra quello di intervals (dal battito) e quello dallo sforzo; in palestra conta la parte allenata,
  // negli altri sport (camminata, corsa, nuoto…) conta tutto
  const hr = o.tss || 0, full = Math.max(hr, (o.movingTime || 0) / 3600 * (ans.r / 10) ** 2 * 100);
  return { ...o, hrTss: hr, full: Math.round(full), tss: Math.round(full * (gym ? GYM_Z[ans.z][1] : 1)), ans };
}
// domande (o riepilogo) sotto la scheda di un allenamento di palestra
function gymQHtml(a) {
  if (!a.sport) return '';
  const gym = a.sport === 'gym', id = esc(a.id), raw = { ...(a.rpe >= 1 && a.rpe <= 10 ? { r: a.rpe } : {}), ...gymAns()[a.id] };
  if (gymEdit !== a.id) {
    if (gym && a.ans) return `<div class="gym-d"><span>Sforzo <b>${a.ans.r}/10</b> · <b>${GYM_Z[a.ans.z][0]}</b> · sulle gambe <b>${a.tss}</b></span><button class="gym-ed" data-gym-ed="${id}">Modifica</button></div>`;
    if (!gym && raw.r) return `<div class="gym-d"><span>Sforzo <b>${raw.r}/10</b></span><button class="gym-ed" data-gym-ed="${id}">Modifica</button></div>`;
    if (Date.now() - a.date > GYM_ASK_DAYS * 864e5) return `<div class="gym-v"><span>Sforzo non indicato</span><button class="gym-ed" data-gym-ed="${id}">Valuta</button></div>`;
  }
  // palestra: sforzo e muscoli (correggono il carico); gli altri sport: solo lo sforzo (va su intervals, il carico non cambia)
  return `<div class="gym-q"><p>Quanto è stata dura?</p><div class="gym-r">${Array.from({ length: 10 }, (_, i) => `<button data-gym-r="${i + 1}" data-gid="${id}"${gym ? '' : ' data-one'} class="${raw.r === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('')}</div>
    ${gym ? `<p>Cosa hai allenato?</p><div class="gym-z">${Object.entries(GYM_Z).map(([k, [l]]) => `<button data-gym-z="${k}" data-gid="${id}" class="${raw.z === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}</div>`;
}
// Altri sport: toccando la scheda si aprono battito e dati registrati (stream da intervals, tenuti in memoria)
const othOpen = new Set(), othStreams = new Map();
function othDetHtml(a) {
  if (!othOpen.has(a.id)) return `<button class="oth-more" data-oth="${esc(a.id)}">${ico('battito')} Battito e dati <span>▾</span></button>`;
  const st = othStreams.get(a.id);
  let body;
  if (!st) body = '<p class="hint">Caricamento…</p>';
  else if (st.err) body = `<p class="hint">${esc(st.err)}</p>`;
  else {
    const hr = st.hr.filter(v => v > 0), max = hr.length ? Math.max(...hr) : null, km = (st.dist.at(-1) || a.distance || 0) / 1000;
    const pace = (a.sport === 'run' || a.sport === 'walk') && km > 0.2 ? (a.movingTime / 60) / km : null;
    const kv = [['Durata', fmtDur(a.movingTime)], ['FC media', a.avgHr ? `${Math.round(a.avgHr)} bpm` : '—'], ['FC max', max ? `${max} bpm` : '—'],
      ...(km > 0.2 ? [['Distanza', `${km.toFixed(2).replace('.', ',')} km`]] : []), ...(pace ? [['Passo', `${Math.floor(pace)}:${String(Math.round(pace % 1 * 60)).padStart(2, '0')} /km`]] : []),
      ...(a.cal ? [['Calorie', `${Math.round(a.cal)} kcal`]] : [])];
    body = `${hr.length > 10 ? `<div class="oth-hrbox" data-hr="${esc(a.id)}">${hrSvg(st.time, st.hr)}</div>` : '<p class="hint">Nessun dato del battito registrato.</p>'}<div class="oth-kv">${kv.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
  }
  return `<div class="oth-det">${body}</div><div class="oth-foot"><button class="oth-more open" data-oth="${esc(a.id)}">▴ Chiudi</button><button class="oth-del" data-othdel="${esc(a.id)}">${ico('cestino')} Elimina</button></div>`;
}
// battito nel tempo: linea come nei grafici della Dashboard, con griglia e minuti
function hrSvg(time, hr, w = 600) {
  const W = Math.round(w), H = W < 450 ? 130 : 150, L = 30, R = 8, T = 8, B = 20, n = Math.min(240, hr.length), step = hr.length / n, pts = [];
  for (let i = 0; i < n; i++) { const sl = hr.slice(Math.floor(i * step), Math.floor((i + 1) * step)).filter(v => v > 0); if (sl.length) pts.push([time[Math.floor((i + 0.5) * step)] ?? i, sl.reduce((x, y) => x + y, 0) / sl.length]); }
  const t1 = pts.at(-1)[0] || 1, lo = Math.floor((Math.min(...pts.map(p => p[1])) - 5) / 10) * 10, hi = Math.ceil((Math.max(...pts.map(p => p[1])) + 5) / 10) * 10;
  const X = t => L + (t / t1) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = pts.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const gy = [0, 1, 2, 3].map(k => lo + (hi - lo) * k / 3), mins = Math.max(1, Math.round(t1 / 60)), xs = [0, 0.25, 0.5, 0.75, 1].map(f => f * t1);
  return `<svg class="oth-hr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Battito durante l'attività">
    ${gy.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L - 4}" y="${Y(v) + 3.5}" text-anchor="end">${Math.round(v)}</text>`).join('')}
    ${xs.map((t, i) => `<text x="${X(t)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}">${t1 < 600 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${Math.round(t / 60)}′`}</text>`).join('')}
    <path d="${line}L${X(t1)} ${H - B}L${L} ${H - B}Z" class="a"/><path d="${line}" class="l"/></svg>`;
}
const redrawHr = box => box.querySelectorAll('[data-hr]').forEach(el => { const st = othStreams.get(el.dataset.hr), w = el.clientWidth; if (st?.hr && w > 100) el.innerHTML = hrSvg(st.time, st.hr, w); });
let hrRsz = 0; addEventListener('resize', () => { clearTimeout(hrRsz); hrRsz = setTimeout(() => redrawHr($('actList')), 150); });
// Elimina un'attività degli altri sport: su intervals e qui (elenco, carico del giorno, sforzo indicato)
async function othDelete(id) {
  const o = ((await kvGet('others')) || []).find(x => x.id === id); if (!o) return;
  const day = new Date(o.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  if (!canWriteAct()) { status(needReauth() ? 'Per eliminarla serve rinnovare l\'accesso: tocca «Rinnova» in Dashboard.' : 'Collegati a intervals per eliminarla.'); return; }
  if (!confirm(`Eliminare «${cleanName(o.name)}» del ${day}? Si cancella anche da intervals.`)) return;
  try { await deleteActivity(settings, id); } catch (e) { if (e.status !== 404) { status(`Non riesco a eliminarla: ${e.message}`); return; } }
  await kvSet('others', ((await kvGet('others')) || []).filter(x => x.id !== id));
  const dl = await kvGet('dayLoads'), k = dayKey(o.date);
  if (dl && o.tss && dl[k] != null) { dl[k] = Math.max(0, dl[k] - o.tss); await kvSet('dayLoads', dl); }
  const g = gymAns(); if (g[id]) { delete g[id]; try { localStorage.setItem('gymRpe', JSON.stringify(g)); } catch { /* ok */ } }
  othOpen.delete(id); othStreams.delete(id);
  status('Attività eliminata.'); render();
}
function bindOth(box) {
  box.querySelectorAll('[data-othdel]').forEach(b => b.onclick = e => { e.stopPropagation(); othDelete(b.dataset.othdel); });
  // il grafico si ridisegna alla larghezza vera della scheda: scritte e linee della stessa misura su telefono e PC
  redrawHr(box);
  box.querySelectorAll('[data-oth]').forEach(b => b.onclick = e => { e.stopPropagation(); othToggle(b.dataset.oth); });
  box.querySelectorAll('.act-card.other').forEach(c => c.onclick = e => { if (!e.target.closest('button, .gym-q, .gym-d, .gym-v, .oth-det, .oth-foot')) othToggle(c.dataset.oid); });
}
async function othToggle(id) {
  if (othOpen.has(id)) { othOpen.delete(id); render(); return; }
  othOpen.add(id); render();
  if (othStreams.has(id) && !othStreams.get(id).err) return;
  try {
    if (!/^icu-/.test(id) || !loggedIn()) throw new Error('Dati non disponibili.');
    const st = await fetchStreams(settings, id);
    othStreams.set(id, st.time.length ? st : { err: 'intervals non ha i dati registrati di questa attività.' });
  } catch (er) { othStreams.set(id, { err: er.status === 404 ? 'intervals non ha i dati registrati di questa attività.' : er.message }); }
  render();
}
function bindGym(box) {
  const stop = e => { e.preventDefault(); e.stopPropagation(); };
  // un tocco nel riquadro delle domande (anche tra i pulsanti o sul bordo) non apre intervals
  box.querySelectorAll('.gym-q, .gym-d, .gym-v').forEach(q => q.onclick = e => e.preventDefault());
  box.querySelectorAll('[data-gym-ed]').forEach(b => b.onclick = e => { stop(e); gymEdit = b.dataset.gymEd; render(); });
  box.querySelectorAll('[data-gym-r], [data-gym-z]').forEach(b => b.onclick = e => {
    stop(e);
    let v = gymSet(b.dataset.gid, b.dataset.gymR ? { r: +b.dataset.gymR } : { z: b.dataset.gymZ });
    // sforzo già scelto (anche quello arrivato da intervals, evidenziato): si salva insieme ai muscoli, così le domande si chiudono
    if (!v.r) { const on = b.closest('.gym-q')?.querySelector('.gym-r .on'); if (on) v = gymSet(b.dataset.gid, { r: +on.dataset.gymR }); }
    // lo sforzo va anche su intervals (campo RPE), se l'accesso lo permette
    if (b.dataset.gymR && /^icu-/.test(b.dataset.gid)) {
      if (canWriteAct()) putActivityRpe(settings, b.dataset.gid.slice(4), v.r).then(() => status(`Sforzo ${v.r}/10 salvato anche su intervals.`), er => status('Sforzo non salvato su intervals: ' + er.message));
      else if (needReauth()) status('Sforzo salvato in KAIROS. Per averlo anche su intervals tocca «Rinnova» in Dashboard.');
    }
    if (v.r && (v.z || b.dataset.one != null) && gymEdit === b.dataset.gid) gymEdit = null;
    render();
  });
}

async function render() {
  setDeloads(readDeloads()); setNoDeloads(readNoDeloads());
  if (wkBooted && !document.querySelector('#tab-cal .wk-ed, #tab-plan .wk-ed, #tab-plan .wk-ta')) draftDrop();
  wkBooted = true;
  const seq = ++renderSeq;
  const all0 = await getAll();
  const icuTimes = all0.filter(a => a.source === 'intervals').map(a => a.date).sort((x, y) => x - y);
  const dupOfIcu = a => { if (a.source === 'intervals' || !icuTimes.length) return false; // binaria: uscita intervals entro 2 minuti
    let lo = 0, hi = icuTimes.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (icuTimes[mid] < a.date) lo = mid + 1; else hi = mid; }
    return [icuTimes[lo], icuTimes[lo - 1]].some(t => t != null && Math.abs(t - a.date) <= 120e3); };
  const acts = all0.filter(a => Number.isFinite(a.date) && !a.dupOf && !dupOfIcu(a)).sort((a, b) => b.date - a.date); // dupOf: la stessa uscita arrivata due volte su intervals
  firstActDate = acts.length ? startOfDay(acts[acts.length - 1].date) : null;
  syncRangeUi();
  const lastSyncAt = (await kvGet('lastSync')) || 0;
  const events = withRaces((await kvGet('events')) || [], lastSyncAt);
  const icuCurve = (await kvGet('curve')) || {};
  // Se ci sono i valori ufficiali di intervals (che includono tutti gli sport) usiamo quelli,
  // altrimenti li calcoliamo dalle uscite salvate.
  const wellRaw = (await kvGet('wellness')) || [], wellness = markRhr(wellRaw); // FC a riposo anomala fuori dai calcoli
  let p = pmc(acts, Infinity);
  const dayLoads = await kvGet('dayLoads');
  // palestra, corsa, camminata. Un'attività che si sovrappone a un'uscita in bici (partita da mezz'ora prima a fine giro)
  // è quasi sempre lo stesso giro registrato da un altro dispositivo: non si mostra
  const dupRide = o => acts.some(r => o.date >= r.date - 1800e3 && o.date <= r.date + Math.max(r.movingTime * 1.25, r.movingTime + 1800) * 1000);
  const gA = gymAns();
  const others = ((await kvGet('others')) || []).filter(o => !o.dupOf && !dupRide(o)).map(o => gymFix(o, gA[o.id])); calOthers = others;
  // palestra valutata: nel carico del giorno conta quello corretto (sforzo e muscoli) al posto di quello dal battito
  if (dayLoads) for (const o of others) if (o.ans) { const k = dayKey(o.date); dayLoads[k] = Math.max(0, (dayLoads[k] || 0) + o.tss - o.hrTss); }
  if (wellness.length) {
    // Come intervals: carico giornaliero di tutti gli sport, decadimento esponenziale 42/7 giorni,
    // partendo da un valore ufficiale di intervals di ~120 giorni fa (lo scarto iniziale si azzera nel tempo).
    // Senza carichi di tutti gli sport (sync vecchia) usa i valori di intervals giorno per giorno.
    const ofDay = new Map(wellness.map(w => [startOfDay(w.date), w]));
    const kc = 1 - Math.exp(-1 / 42), ka = 1 - Math.exp(-1 / 7);
    // si parte dal primo giorno coperto dai carichi di tutti gli sport (~3 anni), così la curva non ha salti a metà
    const dlFirst = dayLoads && Object.keys(dayLoads).sort()[0];
    const seedFrom = dlFirst ? startOfDay(new Date(dlFirst + 'T12:00').getTime()) : startOfDay(Date.now()) - 120 * 864e5;
    const key = t => { const x = new Date(t); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    let prev = null;
    p = p.map(d => {
      const w = ofDay.get(d.date);
      const hasW = w?.ctl != null && w.atl != null;
      if (!dayLoads && hasW) { prev = { ctl: w.ctl, atl: w.atl }; return { ...d, ...prev, tsb: w.ctl - w.atl }; }
      if (dayLoads && !prev && hasW && d.date >= seedFrom) prev = { ctl: w.ctl, atl: w.atl };
      if (!prev) return d;
      const load = dayLoads ? (dayLoads[key(d.date)] || 0) : d.load;
      prev = { ctl: prev.ctl + (load - prev.ctl) * kc, atl: prev.atl + (load - prev.atl) * ka };
      return { ...d, load, ...prev, tsb: prev.ctl - prev.atl };
    });
  }
  const last = p[p.length - 1] || { ctl: 0, atl: 0 };
  const wstat = wellnessStatus(wellness);

  // Allenamento del giorno
  // Indice di Prontezza (oggi) e andamento degli ultimi 30 giorni
  let goalNow = null; try { goalNow = JSON.parse(localStorage.getItem('goal')); } catch { /* nessuno */ }
  wellCache = wellRaw; // il dato com'è, per l'inserimento a mano
  // l'ultima pesata è il peso attuale di KAIROS (W/kg alla FTP, integrazione); il profilo di intervals non si tocca
  const wNow = weightAt(wellRaw, Date.now(), null);
  if (wNow && wNow.kg !== settings.weight) { settings = { ...settings, weight: wNow.kg }; saveSettings(settings); fillSettings(); }
  const rArgs = { pmc: p, wellness, activities: acts, feel: FEEL_BETA ? feelMap(wellness) : undefined, goal: goalNow };
  const ready = acts.length ? computeReadiness(rArgs) : null;
  aiCtx = { p, ready, wellness, events, acts };
  // segnali di fatica per lo scarico anticipato (nota nel Piano, solo per la settimana di oggi)
  const dlSignals = deloadSignals({ pmc: p, wellness, feel: FEEL_BETA ? feelMap(wellness) : {} });
  // mesociclo automatico (se l'hai scelto nell'obiettivo): dal recupero negli scarichi (FC a riposo, HRV, sensazioni) e dagli scarichi anticipati
  setAutoCycle(autoCycle({ pmc: p, deloads: readDeloads(), wellness, feel: FEEL_BETA ? feelMap(wellness) : {} }));
  const rHist = ready ? readinessHistory(rArgs, 30) : [];
  drawReadiness(ready, rHist);
  cloudData({ p, wellRaw, rHist, acts }); // KAIROS Cloud: valori del giorno e stato della sincronizzazione (per l'amministratore)
  const wo = suggestWorkout(p, acts, events, wstat, ready);
  const plannedToday = events.find(e => e.category === 'WORKOUT' && startOfDay(e.date) === startOfDay(Date.now()));
  // Se oggi c'è già un allenamento in calendario la scheda non serve: si nasconde
  $('workout').hidden = !!plannedToday && acts.length > 0;
  if (!acts.length) {
    $('workout').innerHTML = `<h2>Benvenuto</h2>
      <div>Per iniziare vai in <b>Impostazioni</b> e premi <b>Accedi con intervals.icu</b>.
      In alternativa carica i tuoi file .fit nella scheda Attività.</div>
      <button class="primary" id="goSettings">Vai alle impostazioni</button>`;
    $('goSettings').onclick = () => document.querySelector('[data-tab=set]').click(); // niente onclick nell'HTML: la protezione CSP lo bloccherebbe
  } else $('workout').innerHTML = `
    <details class="wo-box">
      <summary>
        <span class="wo-k">Oggi</span>
        <span class="wo-n">${esc(wo.name)}${wo.minutes ? ` <span class="tag">${wo.minutes}'</span>` : ''}</span>
        <span class="wo-why">${esc(wo.reasons.join(', '))}</span>
        <span class="kb-more">Dettagli</span>
      </summary>
      <div class="wo-body">
        <div>${esc(wo.text)}</div>
        ${plannedToday ? `<div class="hint">In calendario oggi hai già: <b>${esc(cleanName(plannedToday.name))}</b>.</div>` : ''}
        ${wo.description ? stepsBlock({ description: wo.description }, settings.ftp) : ''}
        ${wo.description && loggedIn() ? `<button id="addWo" class="primary">Aggiungi al calendario di oggi su intervals</button>` : ''}
      </div>
    </details>`;
  if ($('addWo')) $('addWo').onclick = async () => {
    if (!confirm(`Aggiungere "${wo.name}" a oggi?`)) return;
    try {
      await createWorkout(settings, { date: Date.now(), name: wo.name, description: wo.description });
      status(`"${wo.name}" aggiunto al calendario intervals. Si sincronizza su Garmin come allenamento strutturato.`);
      $('addWo').disabled = true;
    } catch (e) { status(e.message); }
  };

  // ---- Da qui in giù tutto segue l'intervallo Dal/Al scelto ----
  const R = getRange();
  const inR = t => t >= R.from && t < R.to + 864e5;
  const ra = acts.filter(a => inR(a.date));
  const pR = p.filter(d => inR(d.date));
  const end = pR[pR.length - 1] || { ctl: 0, atl: 0 };
  $('rangeInfo').textContent = `${ra.length} uscite · ${fmtDate(R.from)} → ${fmtDate(R.to)}`;

  // Wellness
  const wl = wellness.filter(w => inR(w.date)).sort((a, b) => a.date - b.date);
  $('wellCard').hidden = !wl.some(w => w.hrv || w.sleepSecs || w.restingHR || w.rhrOdd);
  if (!$('wellCard').hidden) {
    // Come Fitness · Fatica · Forma: niente fumetto, i valori del giorno toccato nelle caselline (che accendono
    // e spengono le serie), la data nell'angolo; la fascia normale si accende/spegne col pulsante (accesa all'inizio)
    const wLbl = wl.map(w => new Date(w.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }));
    const hrv7 = wl.map(w => { const v = wellness.filter(x => x.hrv > 0 && x.date > w.date - 7 * 864e5 && x.date <= w.date).map(x => Math.log(x.hrv)); return v.length >= 3 ? +Math.exp(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null; });
    const rhr = wl.map(w => (w.restingHR >= 30 && w.restingHR <= 90 ? w.restingHR : null));
    const odd = wl.map(w => w.rhrOdd ?? null);
    const band = !!wstat.hrvBand;
    const ds = [
      { label: 'HRV notte', data: wl.map(w => w.hrv), borderColor: 'transparent', backgroundColor: '#1f9d5577', showLine: false, pointRadius: 2.5, pointHoverRadius: 4 },
      { label: 'HRV media 7 gg', data: hrv7, borderColor: '#1f9d55', spanGaps: true, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: '#1f9d55', tension: .3, borderWidth: 1.5 },
      ...(band ? [
        { label: 'Fascia normale', data: wl.map(() => +wstat.hrvBand[1].toFixed(1)), borderColor: '#1f9d5533', borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, borderWidth: 1, fill: '+1', backgroundColor: '#1f9d5514' },
        { label: '', data: wl.map(() => +wstat.hrvBand[0].toFixed(1)), borderColor: '#1f9d5533', borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, borderWidth: 1 },
      ] : []),
      { label: 'Sonno (h)', type: 'bar', data: wl.map(w => w.sleepSecs ? +(w.sleepSecs / 3600).toFixed(1) : null), backgroundColor: '#5b8ff055', yAxisID: 'y2', order: 1 },
      { label: 'FC riposo', data: rhr, borderColor: '#d64545', spanGaps: true, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: '#d64545', tension: .3, borderWidth: 1.5 },
      { label: 'FC anomala', data: odd, borderColor: '#d64545', backgroundColor: 'transparent', showLine: false, pointRadius: 3.5, pointHoverRadius: 5, borderWidth: 1.5 }, // lettura sbagliata: un cerchio vuoto, fuori dai calcoli
    ];
    const iS = band ? 4 : 2, iF = iS + 1;
    const hm = s2 => s2 ? `${Math.floor(s2 / 3600)}h${String(Math.round(s2 / 60) % 60).padStart(2, '0')}` : '–';
    const WB = [
      { l: 'HRV notte', c: '#1f9d55', ds: [0], v: i => wl[i].hrv ? Math.round(wl[i].hrv) : '–' },
      { l: 'HRV 7 gg', c: '#1f9d55', ds: [1], v: i => hrv7[i] ? Math.round(hrv7[i]) : '–' },
      { l: 'Sonno', c: '#5b8ff0', ds: [iS], v: i => hm(wl[i].sleepSecs) },
      { l: 'FC riposo', c: '#d64545', ds: [iF, iF + 1], v: i => rhr[i] ?? (odd[i] ? `${odd[i]}?` : '–') },
    ];
    $('wellLeg').innerHTML = WB.map((x, k) => `<button type="button" class="pmc-box" data-k="${k}" style="--c:${x.c}"><span>${x.l}</span><b>–</b></button>`).join('');
    let wIdx = -1;
    const wShow = i => {
      if (i === wIdx || !wl.length) return; wIdx = i;
      $('wellLeg').querySelectorAll('.pmc-box b').forEach((el, k) => { el.textContent = WB[k].v(i); });
      $('wellDay').textContent = i === wl.length - 1 && dayIso(wl[i].date) === dayIso(Date.now()) ? 'oggi' : wLbl[i];
    };
    const wLast = () => wShow(wl.length - 1);
    wLast();
    const cfg = {
      type: 'line',
      data: { labels: wLbl, datasets: ds },
      plugins: [vLinePlugin],
      options: { layout: { padding: { top: 26 } }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y2: { position: 'right', grid: { display: false }, min: 0, max: 12 } },
        onHover: (e, els) => { if (els.length) wShow(els[0].index); },
        plugins: { legend: { display: false }, tooltip: { enabled: false } } },
    };
    const applyW = wireBoxes($('wellLeg'), 'wellChart', cfg, WB.map(x => x.ds), 'wellHide');
    // fascia normale: pulsante, accesa all'inizio
    const bandBtn = $('wellBand');
    bandBtn.hidden = !band;
    let bandOn = true;
    try { bandOn = localStorage.getItem('wellBand') !== '0'; } catch { /* ok */ }
    const applyBand = () => {
      bandBtn.classList.toggle('on', bandOn); bandBtn.setAttribute('aria-pressed', bandOn);
      if (!band) return;
      [2, 3].forEach(di => { ds[di].hidden = !bandOn; charts.wellChart?.setDatasetVisibility(di, bandOn); });
      charts.wellChart?.update('none');
    };
    bandBtn.onclick = () => { bandOn = !bandOn; try { localStorage.setItem('wellBand', bandOn ? '1' : '0'); } catch { /* ok */ } applyBand(); };
    applyW(); applyBand();
    chart('wellChart', cfg);
    const wCv = $('wellChart');
    const wOut = () => { const c = charts.wellChart; if (c) { c.setActiveElements([]); c.update('none'); } wLast(); };
    wCv.onmouseleave = wOut; wCv.ontouchend = wOut; wCv.ontouchcancel = wOut;
  }

  drawWeight(wellRaw, R);

  // Zone della forma (come intervals.icu): la linea cambia colore secondo dove cade il valore
  const FORM_Z = [[-Infinity, '#d64545', 'Alto rischio'], [-30, '#3fae49', 'Ottimale'], [-10, '#9aa0a8', 'Zona grigia'], [5, '#4a9fe0', 'Fresco'], [20, '#e0b020', 'Transizione']];
  const formZone = v => FORM_Z.reduce((z, x) => (v >= x[0] ? x : z), FORM_Z[0]);
  // KPI: fitness/fatica/forma alla fine del periodo, totali del periodo
  const sum = (arr, k) => arr.reduce((s, a) => s + (a[k] || 0), 0);
  // etichette corte: i totali sono del periodo scelto sopra
  // Fitness, Fatica e Forma stanno nelle caselline del loro grafico; FTP e W/kg nella scheda Peso
  const K = [
    ['TSS', sum(ra, 'tss'), thous, 'load'],
    ['Ore', sum(ra, 'movingTime'), fmtDur, 'time'], ['Km', sum(ra, 'distance') / 1000, thous, 'time'],
    ['m D+', ra.reduce((x, a) => x + upOut(a), 0), thous, 'time', ra.some(a => a.indoor && a.ascent) ? `Solo all'aperto. Più ${Math.round(ra.reduce((x, a) => x + upVirt(a), 0)).toLocaleString('it-IT')} m virtuali sui rulli.` : ''],
  ];
  $('kpis').innerHTML = K.map(([l, n, f, c, t]) => kpi([l, f(n), c, t])).join('');
  kpiCount(K);
  const weekStart = startOfDay(R.to) - ((new Date(R.to).getDay() + 6) % 7) * 864e5;

  // Consigli
  // Raggruppati per area; i primi due gruppi aperti, gli altri richiudibili
  // (si ridisegnano appena il Piano sa la fase della settimana in corso: il consiglio sull'intensità la segue)
  let advFase;
  const drawAdvice = fase => {
    if (advFase !== undefined && JSON.stringify(fase) === JSON.stringify(advFase)) return;
    advFase = fase;
    const open = [...$('advice').querySelectorAll('details')].map(x => x.open); // gruppi aperti o chiusi restano come li hai lasciati
    $('advice').innerHTML = structuredAdvice(acts.length ? p : [], acts, events, wstat, fase).map((g, gi) => `
    <details class="adv-group"${(open.length ? open[gi] : gi < 2) ? ' open' : ''}><summary>${ico(g.icon)} ${g.title}
      <span class="adv-dots">${g.items.map(t => `<i class="${t.level}"></i>`).join('')}</span></summary>
      <ul class="advice">${g.items.map(t => `<li class="${t.level}">${t.html || t.text}</li>`).join('')}</ul></details>`).join('');
  };
  drawAdvice(null);

  // PMC: niente fumetto. I valori scorrono nei tre riquadri sopra il grafico seguendo il dito,
  // la data e il TSS del giorno nell'angolo; senza tocco si vede l'ultimo giorno
  const pmcLbl = pR.map(d => new Date(d.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(R.to - R.from > 300 * 864e5 ? { year: '2-digit' } : {}) }));
  const PMC_S = [['Fitness', 'ctl', '#2f6fde'], ['Fatica', 'atl', '#c2185b'], ['Forma', 'tsb', '#d98a00']];
  const formStroke = c => {
    const { chart } = c, a = chart.chartArea, y = chart.scales?.y;
    if (!a || !y) return '#d98a00';
    const H = a.bottom - a.top;
    if (!(H > 0) || !Number.isFinite(y.getPixelForValue(0))) return '#d98a00'; // grafico nascosto o non ancora misurato
    const g = chart.ctx.createLinearGradient(0, a.bottom, 0, a.top);
    const off = v => { const r = (a.bottom - y.getPixelForValue(v)) / H; return Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0; };
    FORM_Z.forEach(([from, col], i) => {
      const lo = i ? off(from) : 0, hi = i < FORM_Z.length - 1 ? off(FORM_Z[i + 1][0]) : 1;
      g.addColorStop(lo, col); g.addColorStop(hi, col); // bordi netti tra una zona e l'altra
    });
    return g;
  };
  $('pmcLeg').innerHTML = PMC_S.map(([l, , c], k) => `<button type="button" class="pmc-box" data-k="${k}" style="--c:${c}"><span>${l}</span><b>–</b></button>`).join('');
  // TSS settimanale sfumato dietro le linee (lunedì–domenica, tutti gli sport): spento all'inizio, si accende col pulsante
  const monOf = t => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return startOfDay(d.getTime()); };
  const wkTot = new Map();
  for (const d of p) { const k = monOf(d.date); wkTot.set(k, (wkTot.get(k) || 0) + (d.load || 0)); }
  const wkOfIdx = pR.map(d => monOf(d.date));
  let pmcWk = false;
  try { pmcWk = localStorage.getItem('pmcWk') === '1'; } catch { /* ok */ }
  let pmcIdx = -1;
  const pmcShow = (i, force) => {
    if ((i === pmcIdx && !force) || !pR.length) return;
    pmcIdx = i; const d = pR[i] || {};
    $('pmcLeg').querySelectorAll('.pmc-box b').forEach((el, k) => { const v = k === 2 && d.ctl != null && d.atl != null ? Math.round(d.ctl) - Math.round(d.atl) : d[PMC_S[k][1]]; el.textContent = v == null ? '–' : (k === 2 && v > 0 ? '+' : '') + Math.round(v); }); // forma = fitness − fatica mostrate
    // Forma: la casellina prende il colore della zona (senza nome: basta il colore)
    const fb = $('pmcLeg').querySelector('.pmc-box[data-k="2"]'), fv = d.ctl != null && d.atl != null ? Math.round(d.ctl) - Math.round(d.atl) : d.tsb;
    if (fb && fv != null) { const z = formZone(Math.round(fv)); fb.style.setProperty('--c', z[1]); fb.querySelector('span').textContent = 'Forma'; }
    $('pmcDay').innerHTML = `${i === pR.length - 1 ? 'oggi' : pmcLbl[i]} · <b>${Math.round(d.load || 0)}</b> TSS${pmcWk ? ` · settimana <b class="wk">${Math.round(wkTot.get(wkOfIdx[i]) || 0)}</b>` : ''}`;
  };
  const pmcLast = () => pmcShow(pR.length - 1);
  pmcIdx = -1; pmcLast();
  // linea verticale sul giorno toccato
  const pmcLine = { id: 'pmcLine', afterDatasetsDraw(c) {
    const act = c.getActiveElements(); if (!act.length) return;
    const x = act[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
    ctx.save(); ctx.strokeStyle = css('--muted'); ctx.globalAlpha = .5; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
  } };
  const pmcWeeks = { id: 'pmcWeeks', beforeDatasetsDraw(c) {
    if (!pmcWk || pR.length < 2) return;
    const pts = c.getDatasetMeta(0).data, { top, bottom } = c.chartArea, ctx = c.ctx;
    const step = (pts[pts.length - 1].x - pts[0].x) / (pts.length - 1), H = (bottom - top) * 0.85;
    const groups = []; let g0 = 0;
    for (let i = 1; i <= pR.length; i++) if (i === pR.length || wkOfIdx[i] !== wkOfIdx[g0]) { groups.push([g0, i - 1]); g0 = i; }
    const max = Math.max(1, ...groups.map(([a]) => wkTot.get(wkOfIdx[a]) || 0));
    ctx.save();
    for (const [a, b] of groups) {
      const tot = wkTot.get(wkOfIdx[a]) || 0; if (!tot) continue;
      const x0 = Math.max(c.chartArea.left, pts[a].x - step / 2) + 1, x1 = Math.min(c.chartArea.right, pts[b].x + step / 2) - 1, h = tot / max * H;
      const gr = ctx.createLinearGradient(0, bottom - h, 0, bottom);
      gr.addColorStop(0, 'rgba(136,145,160,.42)'); gr.addColorStop(1, 'rgba(136,145,160,.04)');
      ctx.fillStyle = gr; ctx.fillRect(x0, bottom - h, Math.max(1, x1 - x0), h);
    }
    ctx.restore();
  } };
  const pmcCfg = {
    type: 'line',
    data: {
      labels: pmcLbl,
      datasets: PMC_S.map(([label, k, c], j) => ({ label, data: pR.map(d => d[k]), borderColor: j === 2 ? formStroke : c, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: j === 2 ? (x => formZone(x.raw ?? 0)[1]) : c, tension: .3,
        ...(j ? { borderWidth: 1.5 } : { backgroundColor: '#2f6fde22', fill: true }) })),
    },
    plugins: [pmcWeeks, pmcLine],
    options: { layout: { padding: { top: 26 } }, scales: { x: { ticks: { maxTicksLimit: 8 } } },
      onHover: (e, els) => { if (els.length) pmcShow(els[0].index); },
      plugins: { legend: { display: false }, tooltip: { enabled: false } } },
  };
  wireBoxes($('pmcLeg'), 'pmcChart', pmcCfg, PMC_S.map((_, k) => [k]), 'pmcHide')();
  chart('pmcChart', pmcCfg);
  // dito o mouse fuori dal grafico: torna all'ultimo giorno
  const pmcCv = $('pmcChart');
  const pmcOut = () => { const c = charts.pmcChart; if (c) { c.setActiveElements([]); c.update('none'); } pmcLast(); };
  pmcCv.onmouseleave = pmcOut; pmcCv.ontouchend = pmcOut; pmcCv.ontouchcancel = pmcOut;
  const wkBtn = $('pmcWk');
  const wkSet = () => { wkBtn.classList.toggle('on', pmcWk); wkBtn.setAttribute('aria-pressed', pmcWk); };
  wkSet();
  wkBtn.onclick = () => {
    pmcWk = !pmcWk; wkSet();
    try { localStorage.setItem('pmcWk', pmcWk ? '1' : '0'); } catch { /* ok */ }
    charts.pmcChart?.update('none'); pmcShow(pmcIdx, true);
  };

  // Settimanale: tutte le settimane del periodo
  const weeks = [];
  const nWeeks = Math.max(1, Math.ceil((weekStart - startOfDay(R.from)) / (7 * 864e5)) + 1);
  for (let i = nWeeks - 1; i >= 0; i--) {
    const s = weekStart - i * 7 * 864e5, e = s + 7 * 864e5;
    const w = ra.filter(a => a.date >= s && a.date < e);
    weeks.push({ label: new Date(s).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }), tss: sum(w, 'tss'), h: sum(w, 'movingTime') / 3600 });
  }
  // barretta: senza tocco la settimana in corso
  chart('weekChart', barretta({
    type: 'bar',
    data: { labels: weeks.map(w => w.label), datasets: [
      { label: 'TSS', data: weeks.map(w => Math.round(w.tss)), backgroundColor: '#2f6fde', order: 2 },
      { label: 'Ore', type: 'line', data: weeks.map(w => +w.h.toFixed(1)), borderColor: '#d98a00', yAxisID: 'y2', order: 1 },
    ] },
    options: { scales: { y2: { position: 'right', grid: { display: false } } } },
  }, 'weekChart', i => { const k = i < 0 ? weeks.length - 1 : i, w = weeks[k];
    return { day: k === weeks.length - 1 ? 'settimana in corso' : `settimana del <b>${w.label}</b>`, boxes: [['TSS', Math.round(w.tss), '#2f6fde'], ['Ore', fmtDur(w.h * 3600), '#d98a00']] }; }));

  // Mensile: ogni mese dell'anno dell'Al confrontato con lo stesso mese dell'anno prima (barre sovrapposte)
  const yC = new Date(R.to).getFullYear(), yP = yC - 1;
  const monthKm = y => Array.from({ length: 12 }, (_, mi) => {
    const s0 = new Date(y, mi, 1).getTime(), e0 = new Date(y, mi + 1, 1).getTime();
    const m = acts.filter(a => a.date >= s0 && a.date < e0);
    return { km: sum(m, 'distance') / 1000, up: m.reduce((x, a) => x + upOut(a), 0), vup: m.reduce((x, a) => x + upVirt(a), 0), h: sum(m, 'movingTime') / 3600 };
  });
  const mC = monthKm(yC), mP = monthKm(yP);
  const nowM = new Date().getFullYear() === yC ? new Date().getMonth() : 11;
  $('monthTitle').innerHTML = `${ico('blocchi')} Volume mensile`; // gli anni sono nella legenda
  // Unità scelta direttamente nella scheda: km, ore o dislivello
  const mu = (() => { try { return localStorage.getItem('monthUnit') || 'km'; } catch { return 'km'; } })();
  document.querySelectorAll('#monthUnit button').forEach(b => {
    b.classList.toggle('on', b.dataset.u === mu);
    b.onclick = () => { try { localStorage.setItem('monthUnit', b.dataset.u); } catch {} render(); };
  });
  const mFmt = v => (v == null ? '–' : `${Math.round(v).toLocaleString('it-IT')} ${{ km: 'km', h: 'h', up: 'm' }[mu]}`);
  const mName = i => new Date(2000, i, 1).toLocaleDateString('it-IT', { month: 'long' });
  // barretta: senza tocco il mese in corso, con i due anni e la differenza
  chart('monthChart', barretta({
    type: 'bar',
    data: { labels: Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString('it-IT', { month: 'short' })), datasets: [
      { label: String(yP), data: mP.map(m => Math.round(m[mu])), backgroundColor: '#8891a055', borderColor: '#8891a0', borderWidth: 1, barPercentage: .9, categoryPercentage: .9, order: 2 },
      { label: String(yC), data: mC.map((m, i) => (i <= nowM ? Math.round(m[mu]) : null)), backgroundColor: '#1f9d55', barPercentage: .55, categoryPercentage: .9, order: 1 },
    ] },
    options: {
      scales: { x: { stacked: false }, y: { title: { display: true, text: { km: 'km', h: 'ore', up: 'metri D+' }[mu] } } },
      // Barre una sopra l'altra invece che affiancate
      datasets: { bar: { grouped: false } },
    },
  }, 'monthChart', i => { const k = i < 0 ? nowM : i, c = k <= nowM ? mC[k][mu] : null, q = mP[k][mu];
    const d = c != null && q ? Math.round((c - q) / q * 100) : null, vr = m => (m.vup >= 1 ? ` (+${Math.round(m.vup).toLocaleString('it-IT')} virtuali)` : '');
    return { day: `<b>${mName(k)}</b>${k <= nowM ? ` · ${yC}: ${Math.round(mC[k].h)} h · ${Math.round(mC[k].up).toLocaleString('it-IT')} m D+${vr(mC[k])}` : ''}`,
      boxes: [[String(yC), mFmt(c), '#1f9d55'], [String(yP), mFmt(q || null), '#8891a0'], ['Diff.', d == null ? '–' : `${d >= 0 ? '+' : ''}${d}%`, d == null ? '#8891a0' : d >= 0 ? '#1f9d55' : '#d64545']] }; }));

  // Curva di potenza del periodo a confronto (scheda in analysis.js): non blocca il resto del disegno
  powerCurveCard({ R, acts, settings, wellness, getCurve, chart, openDetail, stale: () => seq !== renderSeq }).catch(e => console.error('powerCurveCard', e));

  // Zone
  const z = new Array(POWER_ZONES.length).fill(0);
  ra.forEach(a => (a.zones || []).forEach((s, i) => (z[i] += s)));
  chart('zoneChart', {
    type: 'bar', plugins: [zoneLabels(z)],
    data: { labels: POWER_ZONES.map(x => x.name), datasets: [{ label: 'Ore', data: z.map(s => +(s / 3600).toFixed(1)),
      backgroundColor: ['#8891a0', '#2f6fde', '#1f9d55', '#d98a00', '#e0662b', '#d64545', '#7b3fbf'] }] },
    options: { indexAxis: 'y', events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { y: { reverse: true } } } // Z1 in basso, Z7 in alto; niente fumetto: il tempo è già sulla barra
  });

  // Grafici a disco: livelli di potenza e zone cardiache del periodo
  drawRadars(R, ra, acts, seq);

  // Progresso annuale (sempre sull'anno solare, indipendente dal periodo)
  $('yearCard').hidden = !acts.length;
  if (acts.length) yearProgress(acts);

  // Storico
  let actKind = 'bike';
  try { actKind = localStorage.getItem('actKind') || 'bike'; } catch { /* ok */ }
  const kindBar = others.length ? `<div class="seg mini act-kind">${[['bike', `${ico('bici')} Bici`], ['other', `${ico('manubrio')} Altri sport (${others.length})`]].map(([k, l]) => `<button data-ak="${k}" class="${actKind === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : '';
  if (actKind === 'other' && others.length) {
    const list = [...others].sort((a, b) => b.date - a.date).slice(0, actsShown);
    $('actList').innerHTML = kindBar + `<div class="act-grid">${list.map(a => { const d = new Date(a.date), sp = SPORT[a.sport] || { icon: '•' };
      // corsa o camminata oltre 20 km/h: quasi certamente un'uscita in bici salvata con il tipo sbagliato
      const kmh = a.movingTime && a.distance ? a.distance / a.movingTime * 3.6 : 0, wrong = (a.sport === 'run' || a.sport === 'walk') && kmh > 20;
      // le schede degli altri sport non aprono intervals
      const nm = cleanName(a.name);
      return `<div class="act-card other" data-oid="${esc(a.id)}"><div class="ac-date"><b>${d.getDate()}</b><span>${d.toLocaleDateString('it-IT', { weekday: 'short', month: 'short' })}</span></div><div class="ac-body"><div class="ac-title"><span>${(ico(sp.icon) || sp.icon)} ${esc(nm)}</span><span class="ac-tr">${a.type && a.type.toLowerCase() !== nm.toLowerCase() ? `<span class="ac-src" style="--c:#8891a0">${esc(a.type)}</span>` : ''}</span></div>${wrong ? `<div class="ac-warn">⚠︎ ${kmh.toFixed(1).replace('.', ',')} km/h: sembra un'uscita in bici salvata come ${a.sport === 'run' ? 'corsa' : 'camminata'}. Cambia il tipo su intervals (o su Garmin) e sincronizza: così conta come bici.</div>` : ''}<div class="ac-metrics">
        <div class="am c-time"><b>${fmtDur(a.movingTime)}</b><span>durata</span></div>${a.distance >= 500 ? `<div class="am c-time"><b>${(a.distance / 1000).toFixed(1)}</b><span>km</span></div>` : ''}${(a.ans ? a.full : Math.round(a.tss || 0)) ? `<div class="am c-load"><b>≈${a.ans ? a.full : Math.round(a.tss)}</b><span>TSS</span></div>` : ''}${a.avgHr ? `<div class="am c-hr"><b>${Math.round(a.avgHr)} bpm</b><span>FC</span></div>` : ''}</div></div>${gymQHtml(a)}${othDetHtml(a)}</div>`; }).join('')}</div>`
      + (others.length > actsShown ? `<button class="act-more" id="actMore">Mostra altre</button>` : '');
  } else {
    // Fonti del periodo, anno per anno: una riga per fonte (uscite, km, m D+ all'aperto) e il totale generale.
    // Toccando una fonte si vedono solo le sue uscite; toccando «virt.» solo le sue uscite sui rulli con salite virtuali.
    let actSrc = null;
    try { actSrc = localStorage.getItem('actSrc') || null; } catch { /* ok */ }
    const srcKey = a => srcOf(a) || 'Senza fonte';
    const [fSrc, fV] = (actSrc || '').split('|');
    const match = a => (fSrc === '*' || srcKey(a) === fSrc) && (!fV || (a.indoor && a.ascent > 0));
    if (actSrc && !acts.some(match)) actSrc = null;
    const add = (t, a) => { t.n++; t.km += (a.distance || 0) / 1000; t.up += upOut(a); t.vup += upVirt(a); return t; };
    const T0 = () => ({ n: 0, km: 0, up: 0, vup: 0 });
    const years = new Map(), all = T0();
    for (const a of ra) {
      const y = new Date(a.date).getFullYear(), Y = years.get(y) || { t: T0(), by: new Map() };
      add(Y.t, a); add(Y.by.get(srcKey(a)) || Y.by.set(srcKey(a), T0()).get(srcKey(a)), a); add(all, a); years.set(y, Y);
    }
    // salite virtuali: sotto il dislivello all'aperto; senza dislivello all'aperto (es. solo rulli) al suo posto, sulla stessa riga
    const vEl = (t, key, solo) => { const txt = `${solo ? '' : '+'}${thous(t.vup)} virt.`;
      return key == null ? `<small${solo ? ' class="solo"' : ''}>${txt}</small>` : `<button type="button" class="src-v${solo ? ' solo' : ''}${actSrc === key + '|v' ? ' on' : ''}" data-src="${esc(key)}|v" title="Mostra le uscite sui rulli con salite virtuali">${txt}</button>`; };
    const nums = (t, key) => `<i>${t.n}</i><i>${thous(t.km)}</i><i>${t.up >= 1 ? thous(t.up) + (t.vup >= 1 ? vEl(t, key, false) : '') : t.vup >= 1 ? vEl(t, key, true) : '–'}</i>`;
    const srcBox = ra.length ? `<div class="src-box"><div class="src-h"><span>Fonte · ${perName()}</span><i>uscite</i><i>km</i><i>m D+</i></div>${[...years].sort((x, y) => y[0] - x[0]).map(([y, Y]) =>
      `<div class="src-y"><span>${y}</span>${nums(Y.t, null)}</div>` + [...Y.by].sort((x, z) => z[1].n - x[1].n).map(([n, t]) =>
      `<div role="button" tabindex="0" class="src-r${actSrc === n ? ' on' : ''}" data-src="${esc(n)}" style="--c:${n === 'Senza fonte' ? '#8891a0' : srcCol(n)}" aria-pressed="${actSrc === n}"><span>${esc(n)}</span>${nums(t, n)}</div>`).join('')).join('')}
      ${years.size > 1 ? `<div class="src-t"><span>Totale</span>${nums(all, '*')}</div>` : ''}${actSrc ? `<button type="button" class="src-all" data-src="">✕ Mostra tutte le fonti</button>` : ''}</div>` : '';
    const shown = actSrc ? acts.filter(match) : acts;
    $('actList').innerHTML = kindBar + srcBox + (shown.length ? activityCards(shown.slice(0, actsShown), shown, R)
      + (shown.length > actsShown ? `<button class="act-more" id="actMore">Mostra altre ${Math.min(300, shown.length - actsShown)} uscite (${shown.length - actsShown} più vecchie)</button>` : '')
      : '<p class="hint">Nessuna attività. Sincronizza da intervals.icu o carica un file.</p>');
    $('actList').querySelectorAll('[data-src]').forEach(b => b.onclick = e => { e.stopPropagation(); const v = b.dataset.src; try { v && v !== actSrc ? localStorage.setItem('actSrc', v) : localStorage.removeItem('actSrc'); } catch { /* ok */ } actsShown = 300; render(); });
  }
  bindGym($('actList')); bindOth($('actList'));
  $('actList').querySelectorAll('[data-ak]').forEach(b => b.onclick = () => { try { localStorage.setItem('actKind', b.dataset.ak); } catch { /* ok */ } actsShown = 300; render(); });
  if ($('actMore')) $('actMore').onclick = () => { actsShown += 300; render(); };
  document.querySelectorAll('[data-open]').forEach(r => r.onclick = () => openDetail(acts.find(a => a.id === r.dataset.open)));
  // apri / chiudi un mese dello storico (senza ridisegnare la pagina)
  $('actList').querySelectorAll('.act-month[data-month]').forEach(h => h.onclick = () => {
    const open = h.classList.toggle('closed') === false;
    h.setAttribute('aria-expanded', open);
    actMonthChoice.set(h.dataset.month, open);
  });
  document.querySelectorAll('.ac-badges .tip').forEach(b => b.onclick = e => {
    e.stopPropagation();
    document.querySelectorAll('.tip.tip-on').forEach(x => x !== b && x.classList.remove('tip-on'));
    b.classList.toggle('tip-on');
  });

  // Piano: obiettivo e abitudini
  const hab = habits(acts);
  // fattore strada: quanto rendi fuori rispetto alla stima del Piano (TSS all'ora), dalle uscite all'aperto
  let road = null;
  try { road = roadFactor({ acts, events, ftp: settings.ftp, hab, ratePct: tssRate(hab).pct }); } catch (e) { console.error('roadFactor', e); }
  setRoad(road); // anche la scheda Obiettivo conta i TSS all'ora in più delle uscite fuori
  setStartHabits(acts); // orario abituale di partenza, per il consiglio di integrazione «prima»
  // Scheda «Oggi»: chi ha un obiettivo segue il Piano (la sua seduta di oggi, o riposo), non la proposta automatica
  let goalToday = null; try { goalToday = JSON.parse(localStorage.getItem('goal')); } catch { /* nessun obiettivo */ }
  if (goalToday && acts.length && !$('workout').hidden) {
    try {
      const td = buildPlan({ habits: hab, pmc: p, events, acts, others, goal: goalToday, ftp: settings.ftp, edits: planEdits(), signals: dlSignals, road, io: planIO(), ready })
        .days.find(d => dayKey(d.date) === dayKey(Date.now()));
      if (td) todayFromPlan(td);
    } catch (e) { console.error('oggi dal Piano', e); }
  }
  // Settimane con giorni tolti nel Piano ("Non posso"): quanto carico manca al previsto (lunedì → TSS).
  // La scheda Obiettivo lo usa nella linea della fitness; le settimane dopo possono recuperarlo.
  const weekCuts = () => {
    const cuts = new Map(), edits = planEdits();
    let goal = null;
    try { goal = JSON.parse(localStorage.getItem('goal')); } catch { /* nessun obiettivo */ }
    const mons = new Set(Object.entries(edits).filter(([, e]) => e?.skip || e?.kind === 'rest').map(([k]) => mondayOf(new Date(k + 'T12:00:00').getTime())));
    if (!goal || !mons.size) return cuts;
    const last = Math.max(...mons);
    const base = { habits: hab, pmc: p, events, acts, others, goal, ftp: settings.ftp, edits, road, io: planIO() };
    let plan = buildPlan({ ...base, ready });
    for (let k = 0, ext = p, extActs = acts; k < 14 && plan.wkStart <= last; k++) {
      if (mons.has(plan.wkStart) && plan.target > plan.total) cuts.set(plan.wkStart, plan.target - plan.total);
      // la settimana dopo parte dalla forma prevista seguendo il piano (come le frecce del Piano)
      ext = ext.concat(plan.days.filter(d => d.date >= sod(Date.now())).map(d => ({ date: d.date, ctl: d.ctl, atl: d.ctl - d.tsb, load: d.tss || 0 })));
      extActs = extActs.concat(plan.days.filter(d => d.state === 'free' && d.date >= sod(Date.now()) && d.secs > 0 && !['rest', 'strength'].includes(d.kind))
        .map(d => ({ date: d.date + 9 * 3600e3, movingTime: d.secs, tss: d.tss || 0, ifactor: d.IF || 0, name: d.name, planned: true })));
      const ws = addDays(plan.wkStart, 7);
      plan = buildPlan({ ...base, acts: extActs, pmc: ext, now: ws, weekStart: ws });
    }
    return cuts;
  };
  const drawGoal = () => { try { goalCard({ p, events, acts, chart, habits: hab, onChange: drawPlan, wkCut: weekCuts(), ftp: settings.ftp, races: { add: addRace, del: delRace } }); } catch (e) { console.error('goalCard', e); } };
  const drawPlan = () => {
    const off = planWeek;
    let goal = null;
    try { goal = JSON.parse(localStorage.getItem('goal')); } catch { /* nessun obiettivo */ }
    // obiettivo salvato prima del ciclo 3+1 in avanti: il ciclo parte da questa settimana
    if (goal && !goal.start) { goal.start = dayKey(addDays(sod(Date.now()), -((new Date().getDay() + 6) % 7))); try { localStorage.setItem('goal', JSON.stringify(goal)); } catch { /* ok */ } }
    // mesociclo automatico cambiato (es. dopo due scarichi anticipati): il nuovo vale da questa settimana, le passate restano
    if (goal?.date && goal.cycle === 'auto' && goal.autoNow !== autoCycleInfo().cycle) {
      const before = { ...goal, cycle: goal.autoNow || autoCycleInfo().cycle }, h = noteCycleChange(before, goal);
      if (h.length) goal.cycleHist = h; else delete goal.cycleHist;
      goal.autoNow = autoCycleInfo().cycle;
      try { localStorage.setItem('goal', JSON.stringify(goal)); } catch { /* ok */ }
    }
    const edits = planEdits();
    // un allenamento caricato e poi cancellato direttamente su intervals torna una proposta modificabile
    // (solo se dopo il caricamento c'è stata una sincronizzazione riuscita, che l'avrebbe riportato)
    let changed = false;
    for (const [k, e] of Object.entries(edits)) {
      if (!e?.sent || !(lastSyncAt > (e.sentAt || 0))) continue;
      if (!events.some(ev => dayKey(ev.date) === k && (ev.category === 'WORKOUT' || /RACE/.test(ev.category || '')))) { delete edits[k]; changed = true; }
    }
    if (changed) savePlanEdits(edits);
    try {
      // settimane successive: si parte dalla forma prevista seguendo il piano settimana dopo settimana
      // ov: eventi e modifiche al posto di quelli salvati (per ricalcolare una settimana senza gli allenamenti già caricati)
      // «Tipo di lavoro»: quanta Z3–Z4 prevedevano gli allenamenti in calendario nei giorni del blocco già passati (oggi compreso)
      const planMix = bw => {
        if (!bw) return bw;
        const end = Math.min(bw.to, sod(Date.now()) + 864e5);
        let tot = 0, mid = 0;
        for (const e of events) {
          if (e.category !== 'WORKOUT' || /weight|strength/i.test(e.type || '') || e.date < bw.from || e.date >= end) continue;
          for (const b of workoutBlocks(e)) { const pc = (b.from + b.to) / 2 / 100; tot += b.secs; if (pc > 0.75 && pc <= 1.05) mid += b.secs; }
        }
        return tot >= 3600 ? { ...bw, planMid: +(mid / tot).toFixed(3) } : bw; // almeno un'ora prevista, se no vale la regola del 40%
      };
      const weekPlan = (off, ov = {}) => {
        let goal2 = goal; try { goal2 = JSON.parse(localStorage.getItem('goal')) || goal; } catch { /* ok */ }
        const base = { habits: hab, pmc: p, events, acts, others, goal: goal2, ftp: settings.ftp, edits, signals: dlSignals, road, io: planIO(), ...ov };
        let plan = buildPlan({ ...base, ready }), src = p; // src: fitness giorno per giorno fino al lunedì (reale, poi prevista)
        if (off < 0) plan = buildPlan({ ...base, weekStart: addDays(plan.wkStart, 7 * off) });
        else for (let k = 1, ext = p, extActs = acts; k <= off; k++) {
          src = ext = ext.concat(plan.days.filter(d => d.date >= sod(Date.now())).map(d => ({ date: d.date, ctl: d.ctl, atl: d.ctl - d.tsb, load: d.tss || 0 })));
          // le uscite proposte contano come fatte: la lunga e i giri all'aperto crescono settimana dopo settimana
          extActs = extActs.concat(plan.days.filter(d => d.state === 'free' && d.date >= sod(Date.now()) && d.secs > 0 && !['rest', 'strength'].includes(d.kind))
            .map(d => ({ date: d.date + 9 * 3600e3, movingTime: d.secs, tss: d.tss || 0, ifactor: d.IF || 0, name: d.name, planned: true })));
          const ws = addDays(plan.wkStart, 7);
          plan = buildPlan({ ...base, acts: extActs, pmc: ext, now: ws, weekStart: ws });
        }
        return { plan, src };
      };
      // di KAIROS: caricato dal Piano (anche se poi spostato con ↑ ↓, che non tiene il segno) o con il nome che dà KAIROS
      const oursOf = all => {
        const KN = [...Object.values(KIND_NAME), 'Richiamo leggero', ...Object.values(all).map(x => x?.tname).filter(Boolean)]; // anche i nomi scritti da te
        return d => all[dayKey(d.date)]?.sent || KN.some(n => String(d.event.name || '').startsWith(n + ' · '));
      };
      // ↺ Ricalcola: gli allenamenti della settimana già su intervals (da oggi) si tolgono tutti insieme (anche da Garmin);
      // i giorni tornano proposte del Piano, da confermare con OK e caricare di nuovo
      const unpinWeek = async off => {
        const today = sod(Date.now()), all = planEdits(), ours = oursOf(all);
        const fixed = weekPlan(off).plan.days.filter(d => d.state === 'fixed' && d.date >= today && d.event?.category === 'WORKOUT' && !d.event.local);
        if (!fixed.length) return;
        const wd = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short' }).replace('.', '');
        const line = d => `• ${wd(d.date)} ${cleanName(d.event.name || 'allenamento')} (${Math.round(d.tss || 0)} TSS)`;
        const pick = await askSwap(fixed.filter(ours), fixed.filter(d => !ours(d)), '', line,
          { sub: 'Li tolgo da intervals (e da Garmin): i giorni tornano proposte da confermare con <b>OK</b>.', ok: 'Togli' });
        if (!pick.length) return;
        let n = 0, err = '';
        for (const d of pick) {
          try { await deleteEvent(settings, d.event.id); n++; } catch (e) { err = e.message; continue; }
          delete all[dayKey(d.date)]; // niente segno «caricato»: il giorno torna una proposta nuova
        }
        const ids = new Set(pick.map(d => String(d.event.id)));
        await kvSet('events', ((await kvGet('events')) || []).filter(x => !ids.has(String(x.id))));
        savePlanEdits(all);
        render();
        const msg = err ? `Tolti ${n} su ${pick.length}: ${err}` : `${n === 1 ? '1 allenamento tolto' : `${n} allenamenti tolti`} da intervals: conferma con OK i giorni da caricare.`;
        status(msg);
        sync().finally(() => status(msg));
      };
      // Scarico o carico deciso da te: gli allenamenti della settimana già su intervals (da oggi, non fatti) si
      // sostituiscono con la nuova proposta, aggiornando gli stessi eventi (arrivano cambiati anche a Garmin).
      // Quelli caricati da KAIROS con una conferma; quelli creati fuori da KAIROS solo con una seconda conferma.
      const swapWeek = async (off, label) => {
        if (!loggedIn()) return 'none';
        const today = sod(Date.now()), all = planEdits();
        const fixed = weekPlan(off).plan.days.filter(d => d.state === 'fixed' && d.date >= today && d.event?.category === 'WORKOUT' && !d.event.local);
        if (!fixed.length) return 'none';
        const wd = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short' }).replace('.', '');
        const line = d => `• ${wd(d.date)} ${cleanName(d.event.name || 'allenamento')} (${Math.round(d.tss || 0)} TSS)`;
        // di KAIROS: caricato dal Piano (anche se poi spostato con ↑ ↓, che non tiene il segno) o con il nome che dà KAIROS
        const ours = oursOf(all);
        const mine = fixed.filter(ours), other = fixed.filter(d => !ours(d));
        const pick = await askSwap(mine, other, label === 'scarico' ? 'scarico' : 'carico', line);
        if (!pick.length) return 'cancel';
        status(`Aggiorno ${pick.length === 1 ? "l'allenamento" : `${pick.length} allenamenti`} su intervals…`);
        const ids = new Set(pick.map(d => String(d.event.id))), keys = new Set(pick.map(d => dayKey(d.date)));
        const ed2 = Object.fromEntries(Object.entries(all).filter(([k]) => !keys.has(k)));
        let n = 0, tssOld = 0, tssNew = 0, msg = '';
        try {
          const np = weekPlan(off, { events: events.filter(e => !ids.has(String(e.id))), edits: ed2 }).plan;
          for (const d of pick) {
            const k = dayKey(d.date), nd = np.days.find(x => dayKey(x.date) === k), ev = d.event;
            tssOld += d.tss || 0;
            const ride = nd && nd.state === 'free' && nd.secs > 0 && nd.kind !== 'rest';
            if (!ride) { await deleteEvent(settings, ev.id); delete ed2[k]; n++; continue; }
            const str = nd.kind === 'strength', name = str ? `${nd.name} · ${Math.round(nd.secs / 60)}′` : `${nd.name} · ${nd.short}`;
            if (str !== /weight|strength/i.test(ev.type || '')) { // cambia il tipo (bici ↔ corpo libero): evento nuovo
              await deleteEvent(settings, ev.id);
              await createWorkout(settings, str ? { date: nd.date, name, description: nd.description, type: 'WeightTraining', secs: nd.secs, load: nd.tss } : { date: nd.date, name, description: nd.description });
            } else await updateWorkout(settings, ev.id, { name, description: nd.description });
            ed2[k] = { kind: nd.kind, secs: nd.secs, ...nd.params, sent: true, sentAt: Date.now() };
            tssNew += nd.tss || 0; n++;
          }
          msg = `${n === 1 ? '1 allenamento aggiornato' : `${n} allenamenti aggiornati`} su intervals per ${label === 'scarico' ? 'lo scarico' : 'la settimana di carico'}: circa ${Math.round(tssOld)} → ${Math.round(tssNew)} TSS.`;
        } catch (e) { msg = `Aggiornati ${n} su ${pick.length}: ${e.message}`; }
        savePlanEdits(ed2);
        status(msg);
        sync().finally(() => status(msg)); // tornano dal calendario come eventi aggiornati
        return 'done';
      };
      let { plan, src } = weekPlan(off);
      // fase della settimana in corso per i consigli della Dashboard (senza obiettivo: nessuna fase)
      if (off === 0 || advFase === null) try { const cur = off === 0 ? plan : weekPlan(0).plan; drawAdvice(goal && cur.phase !== 'keep' ? { phase: cur.phase, deload: !!cur.deload, block: planMix(blockWindow(goal)) } : null); } catch (e) { console.error('fase', e); }
      if (off === 0) try { const cur = plan, td = cur.days?.find(d => d.date === sod(Date.now()));
        setPlanNow(goal && cur.phase !== 'keep' ? { deload: !!cur.deload, easy: !!cur.dlEasy, rest: !!td && td.state === 'free' && (!td.kind || td.kind === 'rest') } : null); } catch (e) { console.error('piano oggi', e); }
      wkLoad.set(dayKey(plan.wkStart), { total: plan.total, target: plan.target }); // per ↑ Aumenta sugli allenamenti in calendario
      if (off < 0) plan.notes = [];
      const dr = draftGet();
      if (dr?.kind === 'ev' && dr.tab === 'plan' && $('planBody')._sel !== dr.day) { if ($('planBody')._restored) draftDrop(); else $('planBody')._sel = dr.day; }
      renderPlan($('planBody'), plan, {
        onDeload: on => { // anticipa lo scarico questa settimana (o torna al piano): Piano, Obiettivo e calendario
          const wk = dayKey(mondayOf(Date.now())), cut = dayKey(addDays(sod(Date.now()), -365));
          const prev = readDeloads(), list = prev.filter(k => k !== wk && k >= cut);
          if (on) { list.push(wk); cloudCount('deload'); }
          const put = l => { try { localStorage.setItem('deloads', JSON.stringify(l)); } catch { /* ok */ } setDeloads(l); };
          put(list);
          // allenamenti già su intervals: si chiede prima; con Annulla non cambia niente (né la settimana né la testata)
          swapWeek(0, on ? 'scarico' : 'settimana di carico').then(r => {
            if (r === 'cancel') { put(prev); return; }
            if (r === 'none') status(on ? 'Scarico anticipato: questa settimana è di scarico.' : 'Scarico anticipato tolto: torna il piano di prima.');
            render();
          }, e => { status(`Non riesco ad aggiornare gli allenamenti: ${e.message}`); render(); });
        },
        // settimana di scarico o di carico decisa da te (anche futura); "undo" torna al piano
        onWeekMode: (ws, mode) => {
          const key = dayKey(ws), cut = dayKey(addDays(sod(Date.now()), -365));
          const dl0 = readDeloads(), nd0 = readNoDeloads();
          const dl = dl0.filter(k => k !== key && k >= cut), nd = nd0.filter(k => k !== key && k >= cut);
          if (mode === 'deload') dl.push(key); else if (mode === 'load') nd.push(key);
          const put = (a, b) => { try { localStorage.setItem('deloads', JSON.stringify(a)); localStorage.setItem('noDeloads', JSON.stringify(b)); } catch { /* ok */ } setDeloads(a); setNoDeloads(b); };
          put(dl, nd);
          // i giorni fermati da uno spostamento seguono lo scarico (o il carico): si liberano, tranne quelli confermati o modificati
          { const all = planEdits(), we = dayKey(addDays(ws, 7)); let ch = false;
            for (const [k, e] of Object.entries(all)) if (k >= key && k < we && (e.moved || e.fz) && !e.mod && !e.ok && !e.sent) { delete all[k]; ch = true; }
            if (ch) savePlanEdits(all); }
          const dd = new Date(ws).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
          const wOff = Math.round((ws - mondayOf(Date.now())) / (7 * 864e5)), back = weekPlan(wOff).plan.deload;
          // allenamenti già su intervals: si chiede prima; con Annulla non cambia niente (né la settimana né la testata)
          swapWeek(wOff, back ? 'scarico' : 'settimana di carico').then(r => {
            if (r === 'cancel') { put(dl0, nd0); return; }
            if (r === 'none') status(mode === 'deload' ? `Settimana del ${dd}: scarico.` : mode === 'load' ? `Settimana del ${dd}: carico, lo scarico passa alla settimana dopo.` : `Settimana del ${dd}: torna al piano.`);
            render();
          }, e => { status(`Non riesco ad aggiornare gli allenamenti: ${e.message}`); render(); });
        },
        svg: workoutSvg, blocksOf: workoutBlocks /* come nel calendario: prima i passi di intervals, poi il testo */, ftp: settings.ftp, offset: off, limits: wkLimits(),
        onWeek: step => { planWeek = step ? Math.max(-52, Math.min(26, planWeek + step)) : 0; drawPlan(); },
        // key nullo = solo ridisegno (apertura/chiusura delle opzioni); edit nullo = torna alla proposta
        onEdit: (key, edit, opt = {}) => {
          let skipChg = false;
          if (key) {
            const all = planEdits(), cur = all[key];
            skipChg = !!cur?.skip !== !!edit?.skip;
            // un giorno spostato (o fermato da uno spostamento) che modifichi ricorda com'era: ↺ torna lì, non alla
            // proposta del piano (che non sa dello spostamento e potrebbe ripetere un lavoro)
            const base = cur?.base || (cur && (cur.moved || cur.fz) ? cur : null);
            if (edit) {
              if (edit.ok && !cur?.ok) cloudCount('ok'); else if (edit.mod) cloudCount('edit');
              all[key] = (edit.mod || edit.skip) && base && !edit.base ? { ...edit, base } : edit;
              for (const [k, sp] of opt.keep || []) if (!all[k]) all[k] = { ...(sp.kind === 'rest' ? { kind: 'rest' } : sp), fz: true }; // gli altri giorni restano come sono
            } else if (cur?.base && !opt.regen) all[key] = cur.base;
            else delete all[key];
            savePlanEdits(all);
          }
          if (skipChg) drawGoal(); // "non posso" (o il suo annullamento) cambia la linea dell'obiettivo
          drawPlan();
        },
        // ↑ ↓: scambio di due giorni. Gli eventi già in calendario cambiano data anche su intervals (e Garmin);
        // le proposte si salvano come modifiche del giorno di arrivo (stesso allenamento, anche il testo scritto da te)
        onMove: async (A, B, sa, sb, warn, others = []) => {
          const kA = dayKey(A.date), kB = dayKey(B.date);
          let moved = false;
          try {
            for (const [s, to] of [[sa, B.date], [sb, A.date]]) if (s.event) { await moveEvent(s.event, to); moved = true; }
          } catch (e) { status(`Non riesco a spostarlo su intervals: ${e.message}`); render(); return; }
          const all = planEdits();
          // solo uno scambio: niente «modificato» né ↺ (per tornare indietro si risposta); gli altri giorni liberi della
          // settimana restano come sono (il piano non ridistribuisce i lavori)
          const put = (k, s) => { if (s.event) delete all[k]; else all[k] = { ...(s.kind === 'rest' ? { kind: 'rest' } : s), moved: true }; };
          put(kB, sa); put(kA, sb);
          for (const [k, s] of others) if (!all[k]) all[k] = { ...(s.kind === 'rest' ? { kind: 'rest' } : s), fz: true };
          savePlanEdits(all);
          const nm = s => s.event ? String(s.event.name || 'allenamento').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '') : s.kind === 'rest' ? 'riposo' : (KIND_NAME[s.kind] || 'allenamento');
          const wd = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'long' });
          status(`${nm(sa)} spostato a ${wd(B.date)}${moved ? ' (anche su intervals)' : ''}.${warn ? ` Attenzione: ${warn}.` : ''}`);
          if (moved) render(); else { drawGoal(); drawPlan(); }
        },
        // 🏠 rulli / 🌳 fuori per quel giorno (v nullo: torna automatico); gli altri giorni si ricalcolano
        onIO: (key, v) => { cloudCount('io'); const all = planIO(); if (v) all[key] = v; else delete all[key]; savePlanIO(all); drawGoal(); drawPlan(); },
        onUpload: loggedIn() ? days => uploadPlan(days, drawPlan) : null,
        onUnpin: loggedIn() ? () => unpinWeek(off).catch(e => status(`Non riesco a toglierli: ${e.message}`)) : null,
        onDeleteEvent: loggedIn() ? removeEvent : null,
        // giorno fatto o già in calendario: ⬇ FIT e Dettagli, come nel calendario
        onMenu: (slot, d) => {
          const ev = d.state === 'fixed' ? d.event : d.doneEvent, act = d.state === 'done' ? acts.find(a => d.rideIds?.includes(a.id)) : null;
          const row = slot.closest('.pl-day');
          // giorno fatto: subito il dettaglio dell'uscita (lì ⬇ FIT), senza pulsanti nel Piano
          if (act) { $('planBody')._sel = null; row?.classList.remove('sel'); slot.remove(); return openDetail(act); }
          if (loggedIn() && ev && act) {
            const grp = document.createElement('span');
            grp.className = 'fit-grp'; grp.textContent = '⬇ FIT';
            grp.append(fitButton(() => eventFit(settings, ev.id), fitName(ev.date, ev.name), 'pl-fit cal-rm', 'workout'),
              fitButton(() => activityFit(settings, act.id), fitName(act.date, act.name), 'pl-fit cal-rm', 'uscita'));
            slot.append(grp);
          } else if (loggedIn() && act) slot.append(fitButton(() => activityFit(settings, act.id), fitName(act.date, act.name), 'pl-fit cal-rm'));
          // il dettaglio si apre dentro la riga stessa: un solo grafico (quello della riga, più alto), sotto i pulsanti
          // i passi e l'integrazione; Riduci / Aumenta / Modifica si aprono allo stesso posto
          const det = document.createElement('button');
          det.className = 'pl-fit pl-det cal-rm'; det.textContent = 'Dettagli';
          let fit = null;
          const inBox = () => row.querySelector(':scope > .pl-in');
          const closeIn = () => { inBox()?.remove(); row.classList.remove('pl-open'); row.querySelectorAll('.wo-hl').forEach(x => x.remove()); det.classList.remove('on'); det.textContent = 'Dettagli'; fit?.remove(); fit = null; };
          const openIn = k => { closeIn(); const box = document.createElement('div'); box.className = 'cal-inline pl-in'; box.dataset.k = k; row.append(box); return box; };
          det.onclick = e => {
            e.stopPropagation();
            if (act) return openDetail(act); // ← riporta al Piano
            if (inBox()?.dataset.k === 'det') return closeIn();
            const box = openIn('det');
            row.classList.add('pl-open'); det.classList.add('on'); det.textContent = 'Chiudi dettagli';
            fit = evFit(ev); if (fit) { fit.classList.add('cal-rm'); (row.querySelector('.pl-n') || det).prepend(fit); } // ⬇ FIT sulla riga del titolo, a destra
            box.innerHTML = `<div class="cal-detail">${detailCols(ev, settings)}</div>`;
            linkSteps(row);
          };
          slot.append(det);
          if (d.state === 'fixed') wkButtons(slot, ev, () => openIn('wk'));
        },
        // un pulsante del piano cambia l'obiettivo (es. "Passa a Più intensità"): si aggiornano scheda obiettivo e piano
        onGoal: change => {
          try { localStorage.setItem('goal', JSON.stringify({ ...(goal || {}), ...change })); } catch { /* ok */ }
          drawGoal();
          drawPlan();
        },
      });
      drawPlanPmc(plan, src);
      restoreWk('plan', $('planBody'));
    } catch (e) { console.error('plan', e); }
  };
  // cambiando l'obiettivo il piano si ricalcola subito
  drawGoal();
  try { renderHabits($('habitsBody'), hab); } catch (e) { console.error('habits', e); }
  drawPlanNow = drawPlan;
  drawPlan();
  // Calendario
  drawCalendar(acts, events);
  drawLast(acts, others);
  pairHalves(); // alcune schede compaiono o spariscono in base ai dati
  // Analisi avanzate
  if (BETA) renderAnalysis({
    acts, p, events, dayLoads, settings, curve90: icuCurve, chart, resample, openDetail, R, road,
    getCurve,
    loadStreams: async a => { const st = await fetchStreams(settings, a.id); await putAct({ ...a, streams: st }); return st; },
  });
  setupCollapsibles();
}

// ---------- Piano: modifiche dell'utente e invio a intervals ----------
// Le modifiche per giorno restano sul dispositivo; quelle dei giorni passati si cancellano da sole.
function planEdits() {
  let all = {};
  try { all = JSON.parse(localStorage.getItem('planEdits')) || {}; } catch { /* nessuna */ }
  const today = dayKey(Date.now());
  for (const k of Object.keys(all)) if (k < today) delete all[k];
  // spostamenti della v246 (segnati come modifiche, con ↺ che annullava lo scambio): si tolgono, tenendo i testi scritti
  if (Object.values(all).some(e => e?.mv)) {
    for (const [k, e] of Object.entries(all)) if (e?.mv) { if (e.text) { const { mv, mvPrev, ...r } = e; all[k] = r; } else delete all[k]; }
    savePlanEdits(all);
  }
  return all;
}
function savePlanEdits(all) { try { localStorage.setItem('planEdits', JSON.stringify(all)); } catch { /* ok */ } }
// Rulli o fuori scelti per un giorno nel Piano ({ 'AAAA-MM-GG': 'in' | 'out' }): quelli dei giorni passati si cancellano
function planIO() {
  let all = {};
  try { all = JSON.parse(localStorage.getItem('planIO')) || {}; } catch { /* nessuno */ }
  const today = dayKey(Date.now());
  for (const k of Object.keys(all)) if (k < today || !['in', 'out'].includes(all[k])) delete all[k];
  return all;
}
function savePlanIO(all) { try { localStorage.setItem('planIO', JSON.stringify(all)); } catch { /* ok */ } }
// Fondi caricati da KAIROS e modificati prima della v369.04: il nome diceva solo il tratto centrale (es. «1h35» su 1h50).
// Alla sincronizzazione, da oggi in poi, si corregge la durata nel nome (anche su intervals, quindi su MyWhoosh e Garmin).
const durOfName = t => { const h = t.match(/^(\d+)h(\d{2})?$/); if (h) return (+h[1] * 60 + (+h[2] || 0)) * 60; const mm = t.match(/^(\d+)′$/); return mm ? +mm[1] * 60 : null; };
const durForName = s => { const t = Math.round(s / 60), h = Math.floor(t / 60); return h ? `${h}h${String(t % 60).padStart(2, '0')}` : `${t}′`; };
function fondoNameFix(e, today = sod(Date.now())) {
  if (e?.category !== 'WORKOUT' || e.local || e.id == null || sod(e.date) < today || !e.description) return null;
  const m = String(e.name || '').match(/^((?:Fondo|Lunga|Recupero) · )(\d+h(?:\d{2})?|\d+′)( (?:Z2 a|Z1 sotto) \d+ W.*)$/);
  if (!m) return null;
  const tot = wkStats(e.description).secs, cur = durOfName(m[2]);
  return tot && cur != null && Math.abs(tot - cur) >= 60 ? m[1] + durForName(tot) + m[3] : null;
}
async function fixFondoNames(events) {
  let n = 0;
  for (const e of events) {
    const name = fondoNameFix(e);
    if (!name) continue;
    try { await renameEvent(settings, e.id, name); e.name = name; n++; } catch (err) { console.error('nome', err); } // ci riprova alla prossima
  }
  return n;
}
async function uploadPlan(days, redraw) {
  if (!confirm(`Carico ${days.length} allenament${days.length === 1 ? 'o' : 'i'} nel calendario di intervals?`)) return;
  const all = planEdits();
  let ok = 0;
  try {
    for (const d of days) {
      await createWorkout(settings, d.kind === 'strength'
        ? { date: d.date, name: `${d.name} · ${Math.round(d.secs / 60)}′`, description: d.description, type: 'WeightTraining', secs: d.secs, load: d.tss }
        : { date: d.date, name: `${d.name} · ${d.short}`, description: d.description });
      const k = dayKey(d.date);
      all[k] = { ...(all[k] || {}), kind: d.kind, secs: d.secs, ...d.params, sent: true, sentAt: Date.now() };
      ok++;
    }
    status(`${ok} allenamenti caricati su intervals.`);
    cloudCount('upload', ok);
  } catch (e) {
    status(`Caricati ${ok} su ${days.length}: ${e.message}`);
  }
  savePlanEdits(all);
  redraw();
  if (ok) sync(); // così tornano come allenamenti del calendario
}

// ---------- Schede spostabili tra Dashboard e Analisi ----------
// Anteprima: la scheda Analisi compare aprendo l'app con ?beta (poi resta attiva su questo dispositivo; ?beta=0 la toglie)
const BETA = true; // scheda Analisi e schede spostabili: pubblicate per tutti
// La Readiness non è spostabile: resta sempre in cima alla Dashboard
// disposizione di partenza (chi non ha mai spostato le schede); chi le ha sistemate tiene la sua
const DASH_DEFAULT = ['kpis', 'workout', 'last', 'pmc', 'advice', 'well', 'weight', 'cp', 'curve', 'ef', 'dur', 'week'];
const CARD_ORDER = [...DASH_DEFAULT, 'friends', 'zones', 'month', 'year', 'rec', 'radarPower', 'radarHr', 'climb', 'trip', 'heat', 'road']; // l'obiettivo sta nella pagina Piano
const NEW_CARDS = new Set(['climb', 'trip', 'weight', 'friends', 'last']);
function dashCards() {
  if (BETA) try {
    const v = JSON.parse(localStorage.getItem('dashCards'));
    // la scheda Peso arriva in Dashboard una volta anche per chi ha già sistemato le schede (poi decide lui)
    if (Array.isArray(v) && !v.includes('weight') && localStorage.getItem('wtCard') !== '1') { v.push('weight'); localStorage.setItem('dashCards', JSON.stringify(v)); }
    try { localStorage.setItem('wtCard', '1'); } catch { /* ok */ }
    // la scheda Ultima attività arriva in Dashboard una volta, al posto della scheda Amici (che si toglie una volta:
    // gli amici restano nel menu, e la scheda si può rimettere da Impostazioni)
    if (Array.isArray(v) && localStorage.getItem('lastCard') !== '1') {
      const i = v.indexOf('friends'); if (i >= 0) v.splice(i, 1);
      if (!v.includes('last')) v.splice(i >= 0 ? i : Math.min(2, v.length), 0, 'last');
      localStorage.setItem('dashCards', JSON.stringify(v));
    }
    try { localStorage.setItem('lastCard', '1'); localStorage.setItem('frCard', '1'); } catch { /* ok */ }
    if (Array.isArray(v)) return new Set(v);
  } catch { /* predefinite */ }
  return new Set(DASH_DEFAULT);
}
// Ordine scelto dall'utente (le schede nuove non ancora ordinate si aggiungono al loro posto predefinito)
function cardOrder() {
  let saved = [];
  if (BETA) try { saved = JSON.parse(localStorage.getItem('cardOrder')) || []; } catch { /* predefinito */ }
  const out = saved.filter(k => CARD_ORDER.includes(k));
  CARD_ORDER.forEach((k, idx) => {
    if (out.includes(k)) return;
    const prev = CARD_ORDER.slice(0, idx).reverse().find(x => out.includes(x));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
  });
  return out;
}
// Larghezza scelta per ogni scheda: metà (affiancata) o tutta la riga. Il predefinito è nell'HTML (classe "half").
function cardWidths() { try { return JSON.parse(localStorage.getItem('cardWidth')) || {}; } catch { return {}; } }
function applyWidths() {
  const w = cardWidths();
  document.querySelectorAll('.card[data-card]').forEach(el => {
    el.dataset.defHalf ??= el.classList.contains('half') ? '1' : '0';
    const half = w[el.dataset.card] ? w[el.dataset.card] === 'half' : el.dataset.defHalf === '1';
    el.classList.toggle('half', half);
    let b = el.querySelector(':scope > .card-width');
    if (!b) {
      b = document.createElement('button');
      b.className = 'card-width';
      b.onclick = e => {
        e.stopPropagation();
        const cur = cardWidths();
        cur[el.dataset.card] = el.classList.contains('half') ? 'full' : 'half';
        try { localStorage.setItem('cardWidth', JSON.stringify(cur)); } catch { /* ok */ }
        applyWidths(); pairHalves();
        requestAnimationFrame(() => el.parentElement.querySelectorAll('canvas').forEach(cv => Chart.getChart(cv)?.resize()));
      };
      el.prepend(b);
    }
    b.innerHTML = half
      ? '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 8h12M2 8l3-3M2 8l3 3M14 8l-3-3M14 8l-3 3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="3" width="5.5" height="10" rx="1.2" stroke="currentColor" stroke-width="1.5" fill="none"/><rect x="9" y="3" width="5.5" height="10" rx="1.2" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>';
    b.title = half ? 'Allarga a tutta la riga' : 'Affianca (metà riga)';
    b.setAttribute('aria-label', b.title);
  });
}
function applyLayout() {
  applyWidths();
  const set = dashCards(), order = cardOrder();
  for (const k of order) {
    const el = document.querySelector(`[data-card="${k}"]`);
    if (!el) continue;
    if (set.has(k)) $('dashBoard').append(el);
    else $('anaBoard').append(el);
  }
  pairHalves();
  // i grafici spostati si riadattano alla nuova larghezza
  requestAnimationFrame(() => document.querySelectorAll('canvas').forEach(cv => Chart.getChart(cv)?.resize()));
}
// Le schede "half" stanno affiancate a due a due; una mezza scheda senza compagna (perché la successiva
// è a tutta riga, è nascosta o è l'ultima) si allarga a tutta riga, così non restano buchi.
function pairHalves() {
  for (const b of [$('dashBoard'), $('anaBoard')]) {
    let open = null;
    for (const e of b.children) {
      if (e.hidden) continue;
      e.classList.remove('solo');
      if (e.classList.contains('half')) open = open ? null : e;
      else if (open) { open.classList.add('solo'); open = null; }
    }
    if (open) open.classList.add('solo');
  }
}
// Due colonne in Impostazioni: Dashboard e Analisi. Si trascinano le righe da una all'altra e si ordinano.
function saveLayout() {
  const keys = id => [...$(id).querySelectorAll('.lay-row')].map(r => r.dataset.k);
  const dash = keys('layDash'), ana = keys('layAna');
  try {
    localStorage.setItem('cardOrder', JSON.stringify([...dash, ...ana]));
    localStorage.setItem('dashCards', JSON.stringify(dash));
  } catch { /* ok */ }
  syncLayEmpty();
  applyLayout();
}
function syncLayEmpty() {
  for (const id of ['layDash', 'layAna']) $(id).classList.toggle('empty', !$(id).querySelector('.lay-row'));
}
function fillLayoutList() {
  const set = dashCards();
  const row = k => {
    const el = document.querySelector(`[data-card="${k}"]`);
    return el ? `<div class="lay-row" data-k="${k}"><span class="lay-grip" title="Trascina">≡</span>
      <span class="lay-name">${el.dataset.title}${NEW_CARDS.has(k) ? ' <em class="new">nuova</em>' : ''}</span>
      <button class="lay-move" title="Sposta nell'altra colonna" aria-label="Sposta nell'altra colonna"></button></div>` : '';
  };
  const order = cardOrder();
  $('layDash').innerHTML = order.filter(k => set.has(k)).map(row).join('');
  $('layAna').innerHTML = order.filter(k => !set.has(k)).map(row).join('');
  syncLayEmpty();
  // Tocco sulla freccia: manda la scheda in fondo all'altra colonna
  $('layoutList').querySelectorAll('.lay-move').forEach(b => b.onclick = () => {
    const r = b.parentElement, to = r.parentElement.id === 'layDash' ? 'layAna' : 'layDash';
    $(to).append(r); saveLayout();
  });
  // Trascinamento dalla maniglia, con dito o mouse: attraversa le colonne e sceglie la posizione
  $('layoutList').querySelectorAll('.lay-grip').forEach(g => g.onpointerdown = e => {
    e.preventDefault();
    const r = g.parentElement;
    r.classList.add('dragging');
    const move = ev => {
      const lists = [$('layDash'), $('layAna')];
      const list = lists.find(l => { const b = l.getBoundingClientRect(); return ev.clientX >= b.left && ev.clientX <= b.right && ev.clientY >= b.top - 30 && ev.clientY <= b.bottom + 30; })
        || r.parentElement;
      const after = [...list.querySelectorAll('.lay-row:not(.dragging)')].find(x => { const b = x.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      after ? list.insertBefore(r, after) : list.append(r);
      lists.forEach(l => l.classList.toggle('over', l === list));
      // vicino ai bordi dello schermo la pagina scorre da sola
      if (ev.clientY < 60) window.scrollBy(0, -12); else if (ev.clientY > innerHeight - 60) window.scrollBy(0, 12);
    };
    const end = () => {
      r.classList.remove('dragging');
      [$('layDash'), $('layAna')].forEach(l => l.classList.remove('over'));
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
      saveLayout();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  });
}
if (BETA) { $('navAna').hidden = false; $('layoutCard').hidden = false; fillLayoutList(); }
applyLayout();

let calMonth = new Date(); calMonth.setDate(1);
// Telefono: si parte dalla settimana corrente e si aggiungono settimane con le frecce.
// Le settimane caricate restano finché l'app è aperta (anche cambiando pagina); riaprendo l'app si riparte da oggi.
let calWeeks = null, calData = null, calAutoIO = null;
// "Telefono" anche in orizzontale: schermo stretto, oppure touch con poca altezza (telefono ruotato)
const PHONE_MQ = matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)');
// Ruotando il telefono il calendario si ridisegna nella vista giusta, mantenendo le settimane caricate
PHONE_MQ.addEventListener?.('change', () => { if (calData) drawCalendar(calData.acts, calData.events); });
// Vista verticale (stretta): solo qui vale l'ordine "dal più recente"; la griglia larga (anche telefono in orizzontale) è sempre cronologica
const NARROW_MQ = matchMedia('(max-width: 700px)');
NARROW_MQ.addEventListener?.('change', () => { if (calData) drawCalendar(calData.acts, calData.events); });
function drawCalendar(acts, events) {
  calData = { acts, events };
  const phone = PHONE_MQ.matches;
  if (phone) calWeeks ??= { from: mondayOf(Date.now()), to: mondayOf(Date.now()) };
  renderCalendar($('calView'), { month: calMonth, acts: acts.concat(calOthers), events, reverse: settings.calOrder === 'desc' && NARROW_MQ.matches, weeks: phone ? calWeeks : null });
  $('calView').querySelectorAll('[data-cal]').forEach(b => b.onclick = () => {
    const step = +b.dataset.cal;
    if (step === 0) { calMonth = new Date(); calMonth.setDate(1); calWeeks = null; }
    else calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + step, 1);
    drawCalendar(acts, events);
  });
  // In fondo (vista dal più recente): arrivando alla fine si carica da sola la settimana precedente
  calAutoIO?.disconnect();
  const auto = $('calView').querySelector('[data-calauto]');
  if (auto && 'IntersectionObserver' in window) {
    calAutoIO = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting) || !calWeeks) return;
      calAutoIO.disconnect();
      calWeeks.from = addWeeks(calWeeks.from, -1);
      drawCalendar(acts, events);
    }, { rootMargin: '0px 0px 150px 0px' });
    calAutoIO.observe(auto);
  }
  // palestra nel calendario: si apre la sua scheda in Storico › Altri sport, con le domande su sforzo e muscoli
  $('calView').querySelectorAll('[data-gym]').forEach(b => b.onclick = async e => {
    e.stopPropagation();
    const id = b.dataset.gym, g = gymAns()[id]; gymEdit = g?.r && (g?.z || b.dataset.gs !== 'gym') ? null : id;
    try { localStorage.setItem('actKind', 'other'); } catch { /* ok */ }
    showTab('acts'); await render();
    const c = $('actList').querySelector(`[data-oid="${CSS.escape(id)}"]`);
    if (c) { c.scrollIntoView({ block: 'center' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600); }
  });
  $('calView').querySelectorAll('[data-calw]').forEach(b => b.onclick = () => {
    if (b.dataset.calw === 'next') calWeeks.to = addWeeks(calWeeks.to, 1);
    else calWeeks.from = addWeeks(calWeeks.from, -1);
    drawCalendar(acts, events);
  });
  // Tocco su un allenamento previsto: si evidenzia; sullo schermo largo si apre subito il dettaglio sotto il calendario
  // (con i pulsanti), sul telefono compaiono i pulsanti nel riquadro e il dettaglio si apre con "Dettagli".
  // Ritoccando si chiude. Su un'uscita fatta si apre subito il suo dettaglio.
  const closeSel = () => {
    if (draftGet()?.kind === 'ev') draftDrop();
    // tutto quello che l'allenamento aperto aveva aggiunto: dettaglio o editor, pulsanti, ⬇ FIT sul titolo, evidenze e
    // barretta sul grafico, grafico più alto (altrimenti, passando a un altro giorno, restavano lì)
    $('calView').querySelectorAll('.cal-inline, .cal-menu, .cal-trash, .cal-rm, .wo-hl, .wo-cur').forEach(x => x.remove());
    $('calView').querySelectorAll('.cal-ev.sel, .cal-act.sel, .cal-open').forEach(x => x.classList.remove('sel', 'cal-open'));
    if ($('calDetail')) $('calDetail').innerHTML = '';
  };
  const btn = (cls, html, title, fn) => { const x = document.createElement('button'); x.className = cls; x.innerHTML = html; x.title = title; x.setAttribute('aria-label', title); x.onclick = e => { e.stopPropagation(); fn(x); }; return x; };
  $('calView').querySelectorAll('[data-ev], [data-open]').forEach(b => b.onclick = e => {
    if (e.target.closest('.cal-menu, .cal-inline')) return;
    if (b.classList.contains('sel') && e.target.closest('.wo-b')) return; // tocco sul grafico: la barretta, il riquadro resta fermo
    const ev = b.dataset.ev != null ? events.find(x => String(x.id) === b.dataset.ev) : null;
    const act = b.dataset.open != null ? acts.find(a => String(a.id) === b.dataset.open) : null;
    if (!ev && !act) return;
    // uscita fatta (da sola o col workout previsto): si apre subito il dettaglio, con lì ⬇ FIT
    const doneAct = ev && b.dataset.act != null ? acts.find(a => String(a.id) === b.dataset.act) : null;
    if (act || doneAct) { closeSel(); return openDetail(act || doneAct); }
    const wasSel = b.classList.contains('sel');
    closeSel();
    if (wasSel) return;
    b.classList.add('sel');
    const phone = () => matchMedia('(max-width: 700px)').matches;
    const trash = () => btn('cal-trash', '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>', 'Elimina dal calendario',
      async x => { x.disabled = true; if (!(await removeEvent(ev))) x.disabled = false; });
    // Schermo largo: il dettaglio si apre subito sotto il calendario, con tutti i pulsanti accanto al nome (Riduci,
    // Aumenta, Modifica, ⬇ FIT, cestino); le scelte di Riduci / Aumenta / Modifica si aprono lì al posto dei passi
    if (!phone()) {
      const bar = document.createElement('span'); bar.className = 'cd-bar';
      wkButtons(bar, ev, () => {
        const card = $('calDetail').querySelector('.cal-detail'); card.querySelector('.cd-wk')?.remove();
        const box = document.createElement('div'); box.className = 'cd-wk'; card.querySelector('.cd-cols').before(box); return box;
      });
      const f = evFit(ev); if (f) bar.append(f);
      if (ev && loggedIn()) bar.append(trash());
      return renderEventDetail($('calDetail'), ev, settings, { actions: bar });
    }
    const menu = document.createElement('div');
    menu.className = 'cal-menu';
    // Elimina: il cestino nel riquadro, a sinistra sulla riga di Dettagli (finché l'allenamento è selezionato)
    // Telefono: il dettaglio si apre sul posto, dentro il riquadro dell'allenamento toccato (un solo grafico, quello del
    // riquadro, più alto; ⬇ FIT sulla riga del titolo, a destra).
    let fit = null;
    const closeIn = () => {
      $('calView').querySelector('.cal-inline')?.remove(); b.classList.remove('cal-open'); b.querySelectorAll('.wo-hl').forEach(x => x.remove());
      const d = menu.querySelector('.pl-det'); if (d) { d.classList.remove('on'); d.textContent = 'Dettagli'; }
      fit?.remove(); fit = null;
    };
    const openIn = k => { closeIn(); const box = document.createElement('div'); box.className = 'cal-inline cal-in'; box.dataset.k = k; b.append(box); return box; };
    menu.append(btn('pl-fit pl-det cal-rm', 'Dettagli', 'Mostra i dettagli', x => {
      if (x.classList.contains('on')) return closeIn();
      const box = openIn('det');
      b.classList.add('cal-open'); x.classList.add('on'); x.textContent = 'Chiudi dettagli';
      fit = evFit(ev); if (fit) { fit.classList.add('cal-rm'); (b.querySelector('.cal-ev-t') || x).prepend(fit); } // ⬇ FIT sulla riga del titolo, a destra
      box.innerHTML = `<div class="cal-detail">${detailCols(ev, settings)}</div>`;
      linkSteps(b);
    }));
    if (ev && loggedIn()) menu.querySelector('.pl-det').after(trash());
    wkButtons(menu, ev, () => openIn('wk'));
    b.appendChild(menu);
  });
  // tocco sul giorno (la data): si chiude l'allenamento aperto e il calendario torna compatto
  $('calView').querySelectorAll('.cal-date').forEach(d => d.onclick = () => { if ($('calView').querySelector('.cal-ev.sel, .cal-act.sel')) closeSel(); });
  restoreWk('cal', $('tab-cal'));
}
// ⬇ FIT: scarica il file e lo apre nel foglio di condivisione (iPhone: Salva in File, Garmin Connect…), altrimenti download.
// Su iPhone la condivisione vuole un tocco "fresco": se scaricare ha richiesto troppo, il pulsante diventa "Salva FIT".
const fitName = (date, name) => `${dayKey(date)} ${String(name || 'attivita').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60)}.fit`;
// ⬇ FIT dell'allenamento previsto, nel dettaglio (calendario e Piano)
const evFit = ev => (loggedIn() && ev?.category === 'WORKOUT' && ev.id != null && !ev.local ? fitButton(() => eventFit(settings, ev.id), fitName(ev.date, ev.name), 'pl-fit cd-fit') : null);
function fitButton(load, name, cls, label = '⬇ FIT') {
  const bt = document.createElement('button');
  bt.className = cls; bt.title = 'Scarica il file FIT'; bt.textContent = label;
  // si scarica subito, appena compare il pulsante: al tocco il file è già pronto e iOS apre la condivisione
  // (se il tocco aspetta un download lungo, come per le uscite, iOS non la apre più)
  let file = null, err = null;
  const ready = load().then(b => { file = new File([b], name, { type: 'application/octet-stream' }); }, e => { err = e; });
  const save = async () => {
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return true; if (e.name === 'NotAllowedError') return false; }
    }
    const url = URL.createObjectURL(file), a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  };
  bt.onclick = async e => {
    e.stopPropagation();
    if (!file && !err) { bt.disabled = true; bt.textContent = '⬇ …'; await ready; bt.disabled = false; }
    if (err) { bt.textContent = '⚠ FIT'; status(`Non riesco a scaricare il FIT: ${err.message}`); alert(`Non riesco a scaricare il FIT: ${err.message}`); return; }
    const ok = await save();
    bt.textContent = ok ? label : '⬇ Tocca di nuovo';
  };
  return bt;
}
// Elimina un evento: su intervals.icu e qui (calendario, piano). Un allenamento caricato dal Piano torna proposta modificabile.
// Sposta un evento del calendario a un altro giorno, alla stessa ora (Piano: frecce ↑ ↓)
async function moveEvent(ev, toDate) {
  const t = new Date(ev.date), hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:00`;
  const nev = await moveEventDate(settings, ev.id, `${dayIso(toDate)}T${hm}`);
  const date = nev?.date ?? new Date(`${dayIso(toDate)}T${hm}`).getTime();
  await kvSet('events', ((await kvGet('events')) || []).map(x => (String(x.id) === String(ev.id) ? { ...x, ...(nev || {}), date } : x)));
}
// ---------- Gare aggiunte dalla scheda Obiettivo ----------
// Si salvano nell'obiettivo (quindi anche senza intervals e su tutti i dispositivi collegati); se sei collegato
// si creano anche nel calendario di intervals. Si uniscono agli eventi: una gara già su intervals quel giorno conta una volta.
const goalGet = () => { try { return JSON.parse(localStorage.getItem('goal')) || {}; } catch { return {}; } };
const racesSet = rs => { const g = goalGet(); if (rs.length) g.races = rs; else delete g.races; try { localStorage.setItem('goal', JSON.stringify(g)); } catch { /* ok */ } };
function withRaces(evs, lastSync) {
  const rs = Array.isArray(goalGet().races) ? goalGet().races : [];
  if (!rs.length) return evs;
  // creata su intervals e poi cancellata lì (dopo una sincronizzazione riuscita): si toglie anche qui
  const keep = rs.filter(r => !(r.icuId != null && lastSync > (r.at || 0) && !evs.some(e => String(e.id) === String(r.icuId))));
  if (keep.length !== rs.length) racesSet(keep);
  const day = r => new Date(r.date + 'T00:00:00').getTime();
  const add = keep.filter(r => !evs.some(e => (r.icuId != null && String(e.id) === String(r.icuId)) || (/RACE/.test(e.category || '') && startOfDay(e.date) === day(r))))
    .map(r => ({ id: 'loc-' + r.id, local: r.id, date: day(r), name: r.name || 'Gara', category: r.cat, type: 'Ride', load: null, duration: r.h ? r.h * 3600 : null, description: '' }));
  return add.length ? evs.concat(add).sort((a, b) => a.date - b.date) : evs;
}
async function addRace({ name, date, cat, h }) {
  const r = { id: Date.now().toString(36), name, date, cat, ...(h ? { h } : {}), at: Date.now() };
  if (loggedIn()) {
    try {
      const ev = await createRace(settings, { date, name: name || 'Gara', cat, secs: h ? h * 3600 : 0 });
      if (ev) { r.icuId = ev.id; await kvSet('events', ((await kvGet('events')) || []).concat(ev).sort((a, b) => a.date - b.date)); }
      status('Gara aggiunta anche al calendario di intervals.icu.');
    } catch (e) { status(`Gara salvata qui, ma non riesco a crearla su intervals: ${e.message}`); }
  }
  racesSet([...(goalGet().races || []), r]);
  render();
}
async function delRace(ev) {
  const nm = String(ev.name || 'la gara'), dl = new Date(ev.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  const loc = (goalGet().races || []).find(r => (ev.local && r.id === ev.local) || (r.icuId != null && String(r.icuId) === String(ev.id)));
  const onIcu = loc ? loc.icuId : ev.local ? null : ev.id;
  if (onIcu != null && !loggedIn()) { alert('Questa gara è nel calendario di intervals.icu: per toglierla collegati o cancellala lì.'); return; }
  if (!confirm(`Togliere "${nm}" del ${dl}?`)) return; // anche da intervals, se c'è
  if (onIcu != null) {
    try { await deleteEvent(settings, onIcu); } catch (e) { status(`Non riesco a toglierla da intervals: ${e.message}`); return; }
    await kvSet('events', ((await kvGet('events')) || []).filter(x => String(x.id) !== String(onIcu)));
  }
  if (loc) racesSet((goalGet().races || []).filter(r => r !== loc && r.id !== loc.id));
  status('Gara tolta.');
  render();
}
async function removeEvent(ev) {
  if (ev.local) { await delRace(ev); return true; } // gara aggiunta da KAIROS, non ancora su intervals
  if (!confirm(`Eliminare "${String(ev.name || '').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '')}" del ${new Date(ev.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}?`)) return false; // si toglie anche da intervals (e da Garmin)
  try {
    await deleteEvent(settings, ev.id);
  } catch (e) { status(`Non riesco a eliminarlo: ${e.message}`); return false; }
  await kvSet('events', ((await kvGet('events')) || []).filter(x => String(x.id) !== String(ev.id)));
  const rs = goalGet().races || []; if (rs.some(r => String(r.icuId) === String(ev.id))) racesSet(rs.filter(r => String(r.icuId) !== String(ev.id)));
  const all = planEdits(), k = dayKey(ev.date);
  if (all[k]?.sent) { delete all[k]; savePlanEdits(all); }
  if ($('calDetail')) $('calDetail').innerHTML = '';
  status('Evento eliminato.');
  render();
  return true;
}
// ---------- Modifica di un workout già in calendario (↓ Riduci / ↑ Aumenta / ✎ testo) ----------
// Si aggiorna lo stesso evento su intervals.icu; l'originale resta salvato qui per tornare indietro (↺).
const wkOrig = () => { try { return JSON.parse(localStorage.getItem('wkOrig')) || {}; } catch { return {}; } };
const canEditWk = ev => loggedIn() && ev?.category === 'WORKOUT' && ev.id != null && startOfDay(ev.date) >= startOfDay(Date.now());
// pulsanti nel menu del giorno; openBox() restituisce il riquadro dove mostrare le scelte
function wkButtons(menu, ev, openBox) {
  if (!canEditWk(ev)) return;
  const mk = (txt, title, mode) => {
    const x = document.createElement('button');
    x.className = 'pl-fit cal-rm wk-b'; x.textContent = txt; x.title = title; x.setAttribute('aria-label', title);
    x.onclick = e => { e.stopPropagation(); const box = openBox(); if (box) wkPanel(box, ev, mode); };
    return x;
  };
  const has = wkStats(ev.description).secs > 0, row = document.createElement('div');
  row.className = 'wk-row'; // riga a parte: sul telefono non si mescola con ⬇ FIT e Dettagli
  if (has) row.append(mk('↓ Riduci', 'Rendilo più leggero', 'less'), mk('↑ Aumenta', 'Rendilo più impegnativo', 'more'));
  row.append(mk('✎ Modifica', 'Modifica i blocchi del workout', 'edit'));
  menu.append(row);
}
// Editor lasciato aperto: dopo un ridisegno (sincronizzazione al ritorno sull'app) o se iOS ha chiuso l'app,
// si riapre sullo stesso allenamento con le modifiche non ancora salvate.
// Messaggio della Readiness: livello in evidenza, poi il punto debole (o il limite) con i numeri in grassetto
// Piano di oggi (fase della settimana e giorno di riposo): la frase di «Pronto» lo segue, così Readiness e Piano dicono la stessa cosa
let planNow = null, readyNow = null;
function setPlanNow(v) {
  if (JSON.stringify(v) === JSON.stringify(planNow)) return;
  planNow = v;
  const card = $('readyCard'), box = card?.querySelector('.ready-msgbox');
  if (box && readyNow && card.dataset.rday === 'oggi') box.innerHTML = readyMsg(readyNow, true);
}
function readyMsg(r, today = false) {
  let m = r.msg; if (!m) return `<div class="ready-sentence">${esc(r.sentence)}</div>`;
  if (today && planNow && r.level?.min === 80 && !r.layoff) {
    const adv = planNow.rest ? 'oggi riposo come da piano' : planNow.deload ? `settimana di scarico: ${planNow.easy ? 'solo uscite facili' : 'solo richiamo leggero'}` : null;
    if (adv) m = { ...m, advice: adv };
  }
  const nums = t => esc(t).replace(/([+−-]?\d+[.,]\d+\s?(?:h|%|bpm|ms)?|[+−-]?\d+\s?(?:h|%|bpm|ms|giorni)(?![a-z]))/g, '<b>$1</b>'); // numeri con unità o decimali, non "3 notti"
  const x = m.extra;
  return `<div class="ready-msg"><div class="rm-h"><b style="color:${r.level.color}">${esc(m.name)}</b><span>${esc(m.advice)}</span></div>${x ? `
    <div class="rm-x"><span class="rm-i">${ico(x.icon)}</span><span><small>${esc(x.label)}</small> <b>${esc(x.key)}</b>${x.text ? `<em>${nums(x.text)}</em>` : ''}</span></div>` : ''}</div>`;
}
let wkRestore = null;
// Finestra dell'app (non il confirm di sistema, che su iPhone dopo un ridisegno può non rispondere): allenamenti
// già su intervals da sostituire, quelli di KAIROS già spuntati, gli altri da spuntare. Risponde con la scelta.
function askSwap(mine, other, what, line, { sub = null, ok = 'Sostituisci' } = {}) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'news-ov';
    const item = (d, on, i) => { const t = esc(line(d).replace(/^• /, '')); return `<div class="sw-it"><input type="checkbox" data-i="${i}"${on ? ' checked' : ''} aria-label="${t}"><span>${t}</span></div>`; }; // si sceglie solo dalla casella
    const all = [...mine, ...other];
    ov.innerHTML = `<div class="news sw" role="dialog" aria-modal="true" aria-labelledby="swT">
      <h3 id="swT">Allenamenti già su intervals</h3>
      <div class="news-s">${sub || `Li sostituisco con la versione di <b>${what}</b>?`}</div>
      ${mine.length ? `<div class="sw-g">Caricati da KAIROS</div>${mine.map((d, i) => item(d, true, i)).join('')}` : ''}
      ${other.length ? `<div class="sw-g">Creati fuori da KAIROS</div>${other.map((d, i) => item(d, false, mine.length + i)).join('')}` : ''}
      <div class="sw-b"><button class="sw-no">Annulla</button><button class="primary sw-ok">${ok}</button></div></div>`;
    const done = v => { ov.classList.add('out'); setTimeout(() => ov.remove(), 180); resolve(v); };
    const upd = () => { const n = ov.querySelectorAll('.sw-it input:checked').length; const b = ov.querySelector('.sw-ok'); b.disabled = !n; b.textContent = n ? `${ok} (${n})` : ok; };
    ov.onchange = upd;
    ov.onclick = e => {
      if (e.target.closest('.sw-ok')) done([...ov.querySelectorAll('.sw-it input:checked')].map(x => all[+x.dataset.i]));
      else if (e.target.closest('.sw-no') || e.target === ov) done([]);
    };
    document.body.append(ov); upd();
  });
}
// Piano: Fitness · Fatica · Forma giorno per giorno, gli ultimi 3 giorni e la settimana mostrata.
// Prima di oggi linea piena (fatto), da oggi tratteggiata (col piano). Forma = fitness − fatica dello stesso giorno,
// come nella Dashboard. Le caselle senza tocco mostrano la fine settimana (come l'intestazione); toccando, il giorno scelto.
function drawPlanPmc(plan, src) {
  const box = document.querySelector('#planBody [data-ppmc]');
  if (!box || !plan?.days?.length) return;
  const today = sod(Date.now()), ws = plan.wkStart, D1 = 864e5;
  const pre = src.filter(x => x.date < ws).slice(-4); // 3 giorni mostrati + quello prima (scartato)
  if (!pre.length) { box.hidden = true; return; }
  const pts = pre.map(x => ({ date: x.date, ctl: x.ctl, atl: x.atl ?? x.ctl - x.tsb, load: x.load || 0 }));
  for (const d of plan.days) pts.push({ date: d.date, ctl: d.ctl, atl: d.ctl - d.tsb, load: d.tss || 0 });
  pts.forEach(x => { x.tsb = x.ctl - x.atl; }); // forma dello stesso giorno (fitness − fatica), come nella Dashboard
  const S = pts.slice(1), iT = S.findIndex(x => x.date >= today); // primo giorno col piano
  const cut = iT < 0 ? S.length : iT;
  const lbl = S.map(x => new Date(x.date).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' }).replace('.', ''));
  const FZ = [[-Infinity, '#d64545', 'Alto rischio'], [-30, '#3fae49', 'Ottimale'], [-10, '#9aa0a8', 'Zona grigia'], [5, '#4a9fe0', 'Fresco'], [20, '#e0b020', 'Transizione']];
  const zone = v => FZ.reduce((z, x) => (v >= x[0] ? x : z), FZ[0]);
  const SER = [['Fitness', 'ctl', '#2f6fde'], ['Fatica', 'atl', '#c2185b'], ['Forma', 'tsb', '#d98a00']];
  const leg = box.querySelector('.pmc-leg'), day = box.querySelector('.pp-day');
  // senza tocco: fine settimana (dopo la domenica), gli stessi numeri dell'intestazione del Piano
  const L = S[S.length - 1], endPt = { ctl: L.ctl, atl: L.atl, tsb: L.ctl - L.atl };
  const show = i => {
    const x = i < 0 ? endPt : S[i];
    leg.innerHTML = SER.map(([l, k, c], j) => { const v = j === 2 ? Math.round(x.ctl) - Math.round(x.atl) : Math.round(x[k]); /* la forma torna con i numeri mostrati */ const z = j === 2 ? zone(v) : null;
      return `<div class="pmc-box" style="--c:${z ? z[1] : c}"><span>${l}</span><b>${j === 2 && v > 0 ? '+' : ''}${v}</b></div>`; }).join('');
    if (i < 0) { day.innerHTML = `<span>fine settimana · <b>${L.date < today ? 'fatto' : 'previsto'}</b></span><span>tocca un giorno</span>`; return; }
    const nm = new Date(x.date).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' });
    day.innerHTML = `<span>${nm} · <b>${i < cut ? 'fatto' : 'previsto'}</b></span><span><b>${Math.round(x.load)}</b> TSS</span>`;
  };
  const last = () => show(-1);
  last();
  const formStroke = c => {
    const { chart: ch } = c, a = ch.chartArea, y = ch.scales?.y;
    if (!a || !y || !(a.bottom > a.top)) return '#d98a00';
    const g = ch.ctx.createLinearGradient(0, a.bottom, 0, a.top), H = a.bottom - a.top;
    const off = v => { const r = (a.bottom - y.getPixelForValue(v)) / H; return Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0; };
    FZ.forEach(([f, col], n) => { const lo = n ? off(f) : 0, hi = n < FZ.length - 1 ? off(FZ[n + 1][0]) : 1; g.addColorStop(lo, col); g.addColorStop(hi, col); });
    return g;
  };
  // il tratteggio parte dall'ultimo giorno fatto, così le due parti si toccano senza sovrapporsi
  const part = (k, past) => S.map((x, i) => (past ? i < cut : i >= cut - 1) ? x[k] : null);
  const ds = [];
  SER.forEach(([label, k, c], j) => {
    const col = j === 2 ? formStroke : c, w = j === 1 ? 1.3 : 1.8;
    const hov = j === 2 ? (x => zone(x.raw ?? 0)[1]) : c; // pallino sul giorno toccato, come nella Dashboard
    ds.push({ label, data: part(k, true), borderColor: col, borderWidth: w, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: hov, pointHoverBorderWidth: 0, tension: 0.3, yAxisID: 'y' });
    ds.push({ label, data: part(k, false), borderColor: col, borderWidth: w, borderDash: [5, 4], tension: 0.3, yAxisID: 'y', pointHoverRadius: 4, pointHoverBackgroundColor: hov, pointHoverBorderWidth: 0,
      pointRadius: x => (x.dataIndex === S.length - 1 ? 3.5 : 0), pointBackgroundColor: j === 2 ? zone(S[S.length - 1].tsb ?? 0)[1] : c, pointBorderWidth: 0 });
  });
  const maxL = Math.max(100, ...S.map(x => x.load));
  ds.push({ type: 'bar', label: 'TSS', data: S.map(x => x.load), yAxisID: 't', barPercentage: 0.7, order: 9,
    backgroundColor: S.map((_, i) => (i < cut ? 'rgba(136,145,160,.30)' : 'rgba(47,111,222,.20)')) });
  const todayLine = { id: 'ppToday', afterDatasetsDraw(c) {
    if (cut <= 0 || cut >= S.length) return;
    const x = (c.scales.x.getPixelForValue(cut - 1) + c.scales.x.getPixelForValue(cut)) / 2, { top, bottom } = c.chartArea, ctx = c.ctx;
    ctx.save(); ctx.strokeStyle = css('--muted'); ctx.globalAlpha = 0.7; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = css('--muted'); ctx.font = '10px system-ui, sans-serif'; ctx.fillText('oggi', x + 3, top + 9); ctx.restore();
  } };
  // linea verticale sul giorno toccato (come nella Dashboard)
  const touchLine = { id: 'ppTouch', afterDatasetsDraw(c) {
    const act = c.getActiveElements(); if (!act.length) return;
    const x = act[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
    ctx.save(); ctx.strokeStyle = css('--text'); ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
  } };
  chart('planPmcChart', { type: 'line', data: { labels: lbl, datasets: ds }, plugins: [todayLine, touchLine],
    options: { interaction: { mode: 'index', intersect: false }, onHover: (e, els) => { if (els.length) show(els[0].index); },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 6, font: { size: 10 } } },
        y: { ticks: { font: { size: 10 } } }, t: { display: false, min: 0, max: maxL * 2.4 } } } });
  const cv = $('planPmcChart');
  cv.onmouseleave = cv.ontouchend = cv.ontouchcancel = () => { const c = charts.planPmcChart; if (c) { c.setActiveElements([]); c.update('none'); } last(); };
}
function restoreWk(tab, root) {
  const dr = draftGet();
  if (dr?.kind !== 'ev' || dr.tab !== tab || !root || root.querySelector('.wk-ed')) return;
  wkRestore = dr;
  if (tab === 'cal') root.querySelector(`[data-ev="${CSS.escape(String(dr.id))}"]`)?.click();
  const btn = [...root.querySelectorAll('.wk-b')].find(x => x.textContent.includes('Modifica'));
  if (btn) btn.click(); else draftDrop();
  wkRestore = null;
  root.querySelector('.wk-ed')?.scrollIntoView({ block: 'nearest' });
}
// Limiti per l'avviso dell'editor guidato, dai dati dell'atleta: seduta più pesante e uscita più lunga
// delle ultime 8 settimane (TSS almeno 3 × fitness, durata con un margine del 25%)
function wkLimits() {
  const since = Date.now() - 56 * 864e5, rec = (aiCtx?.acts || []).filter(a => a.date >= since && !a.planned);
  if (!rec.length) return null;
  const maxTss = Math.round(Math.max(0, ...rec.map(a => a.tss || 0))), maxSecs = Math.max(0, ...rec.map(a => a.movingTime || 0));
  const ctl = aiCtx?.p?.[aiCtx.p.length - 1]?.ctl || 0;
  return { tss: Math.max(maxTss, Math.round(3 * ctl)), secs: Math.round(maxSecs * 1.25), maxTss, maxSecs, ctl };
}
function wkPanel(box, ev, mode, draft) {
  if (wkRestore && String(wkRestore.id) === String(ev.id)) { mode = wkRestore.mode; draft = wkRestore.text; wkRestore = null; }
  const tab = box.closest('.tab')?.id.replace('tab-', '');
  const keep = (m, text) => draftSet({ kind: 'ev', tab, id: ev.id, day: dayKey(ev.date), mode: m, text });
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cur = wkStats(ev.description), orig = wkOrig()[ev.id];
  const ctl = aiCtx?.p?.[aiCtx.p.length - 1]?.ctl;
  const save = async (desc, btn) => {
    // breve: solo il tipo (il nome fino a « · ») e il giorno, es. «Aggiorno Tempo di sab 13 su intervals?»
    const nm = String(ev.name || 'allenamento').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '').split(' · ')[0].slice(0, 30);
    const dd = new Date(ev.date).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' }).replace('.', '');
    if (!confirm(`Aggiorno ${nm} di ${dd} su intervals?`)) return;
    if (btn) btn.disabled = true;
    let upd;
    const name = wkName(ev.name, desc, settings.ftp); // il nome segue i passi nuovi (blocchi, watt, cadenza)
    try { upd = await updateWorkout(settings, ev.id, { description: desc, ...(name !== ev.name ? { name } : {}) }); cloudCount('wkedit'); }
    catch (e) { if (btn) btn.disabled = false; return status(`Non riesco a modificarlo: ${e.message}`); }
    const o = wkOrig();
    if (o[ev.id] == null) o[ev.id] = ev.description; // la prima versione, per ↺
    if (o[ev.id] === desc) delete o[ev.id]; // tornato all'originale
    try { localStorage.setItem('wkOrig', JSON.stringify(o)); } catch { /* ok */ }
    draftDrop();
    const st = wkStats(desc), nev = upd || { ...ev, name, description: desc, steps: null, duration: st.secs, load: st.tss };
    await kvSet('events', ((await kvGet('events')) || []).map(x => (String(x.id) === String(ev.id) ? { ...x, ...nev } : x)));
    status(`Workout aggiornato: ${fmtDur(st.secs)} · circa ${st.tss} TSS.`);
    render();
  };
  if (mode === 'edit') { // editor guidato: blocchi con − / +, ripetizioni, aggiungi blocco scegliendo la zona
    guidedEditor(box, { text: draft ?? ev.description ?? '', ftp: settings.ftp, saveLabel: 'Salva su intervals', origText: orig,
      onChange: t => keep('edit', t), limits: wkLimits(),
      onSave: (t, btn) => save(t, btn), onUndo: btn => save(orig, btn), onClose: () => { draftDrop(); box.remove(); },
      onText: t => wkPanel(box, ev, 'text', t) });
    return;
  }
  const foot = `<div class="wk-foot">${mode !== 'text' ? '<button class="wk-edit">✎ Modifica</button>' : ''}${orig != null ? '<button class="wk-undo" title="Torna al workout originale">↺ Originale</button>' : ''}<button class="wk-close">Chiudi</button></div>`;
  if (mode === 'text') {
    box.innerHTML = `<div class="wk-ed"><div class="wk-h">✎ Scrivi il workout <small>formato intervals.icu</small></div>
      <textarea class="wk-ta" rows="10" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(draft ?? ev.description)}</textarea>
      <div class="wk-prev"></div>
      <details class="wk-help"><summary>Come si scrive</summary><pre>- 10m ramp 50-75%   riscaldamento in salita
- 20m 88-94% 90rpm  passo: durata, % FTP, cadenza
3x                  le righe sotto si ripetono 3 volte
- 5m 105%
- 3m 55%
                    (riga vuota: fine delle ripetute)
- 1h30m 65-72%      durate: 30s, 5m, 1h, 1m30s</pre></details>
      <div class="wk-foot"><button class="wk-save">Salva su intervals</button>${orig != null ? '<button class="wk-undo">↺ Originale</button>' : ''}<button class="wk-close">Annulla</button></div></div>`;
    const ta = box.querySelector('.wk-ta'), pv = box.querySelector('.wk-prev');
    const upd = () => { const st = wkStats(ta.value); pv.innerHTML = st.secs ? `${workoutSvg(st.blocks)}<small>${fmtDur(st.secs)} · circa ${st.tss} TSS <span class="muted">(ora ${fmtDur(cur.secs)} · ${cur.tss})</span></small>` : '<small class="wk-warn">Non riconosco nessun passo: scrivi righe come "- 20m 88%".</small>'; };
    ta.oninput = () => { keep('text', ta.value); upd(); }; upd(); keep('text', ta.value);
    box.querySelector('.wk-save').onclick = e => {
      if (!wkStats(ta.value).secs && !confirm('Non riconosco nessun passo con durata e %: salvo lo stesso?')) return;
      save(ta.value, e.currentTarget);
    };
  } else {
    draftDrop();
    // lo stesso limite di un giorno del piano (3,5 × fitness, almeno 150; +30% per un giro lungo)
    const cap = Math.round(dayTssCap(ctl, guessKind(cur.blocks) === 'long'));
    const { list, blocked } = workoutOptions(ev.description, mode, { maxTss: cap });
    // il carico della settimana (dal Piano): quanto resta e se una scelta lo supera
    const wl = wkLoad.get(dayKey(mondayOf(ev.date))), after = o => wl.total - cur.tss + o.tss;
    const wlTxt = wl ? `<small class="wk-wl">Settimana: ${wl.total} su ${wl.target} TSS · ${wl.total <= wl.target ? `margine ${wl.target - wl.total}` : `${wl.total - wl.target} oltre`}</small>` : '';
    const over = o => (mode === 'more' && wl && after(o) > wl.target ? ` · <span class="wk-over">settimana a ${after(o)} su ${wl.target}</span>` : '');
    box.innerHTML = `<div class="wk-ed"><div class="wk-h">${mode === 'less' ? '↓ Riduci' : '↑ Aumenta'} <small>ora ${fmtDur(cur.secs)} · ${cur.tss} TSS</small></div>${wlTxt}
      ${list.map((o, i) => `<button class="wk-opt" data-i="${i}"><span><b>${esc(o.label)}</b><small>${fmtDur(o.secs)} · ${o.tss} TSS${over(o)}</small></span>${workoutSvg(o.blocks)}</button>`).join('') || '<small>Nessuna modifica possibile per questo workout: usa ✎ Scrivi tu.</small>'}
      ${blocked.length ? `<small class="wk-warn">Non proposte perché oltre ${cap} TSS in un giorno (lo stesso limite del piano): ${esc(blocked.join(', ').toLowerCase())}.</small>` : ''}
      ${foot}</div>`;
    box.querySelectorAll('.wk-opt').forEach(b => b.onclick = e => { e.stopPropagation(); save(list[+b.dataset.i].desc, b); });
    box.querySelector('.wk-edit').onclick = e => { e.stopPropagation(); wkPanel(box, ev, 'edit'); };
  }
  box.querySelector('.wk-undo')?.addEventListener('click', e => { e.stopPropagation(); save(orig, e.currentTarget); });
  box.querySelectorAll('.wk-close').forEach(b => b.onclick = e => { e.stopPropagation(); draftDrop(); box.remove(); });
  box.onclick = e => e.stopPropagation();
}
// ---------- Dettaglio uscita ----------
// Il dettaglio ricorda da dove è stato aperto (attività, calendario o dashboard) e la posizione di scorrimento.
const TAB_NAMES = { acts: 'Storico', cal: 'Calendario', dash: 'Dashboard', ana: 'Analisi', plan: 'Piano' };
let backTo = { tab: 'acts', scroll: 0 }, dropT = null, ignorePop = false, lastPop = 0;
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Cronologia: solo il dettaglio aggiunge una voce, così il gesto/tasto «indietro» del telefono lo chiude.
// Le schede principali non ne aggiungono: lì il gesto di iOS non ha niente da fare (niente pagina che si ricarica).
// Chiuso il dettaglio dall'app (←, scorrimento, menu) la sua voce si toglie poco dopo, se non l'ha già tolta il telefono.
function leaveDetailHist() {
  if (!document.querySelector('#tab-detail.active')) return;
  clearTimeout(dropT);
  dropT = setTimeout(() => { dropT = null; if (history.state?.kairos === 'detail' && !document.querySelector('#tab-detail.active')) { ignorePop = true; history.back(); } }, 1500); // iOS finisce il suo gesto dopo che alzi il dito
}
try { history.scrollRestoration = 'manual'; } catch { /* ok */ } // lo scorrimento lo rimette l'app, non il browser
// ricaricando col dettaglio aperto si riparte dalla Dashboard: si toglie anche la sua voce, senza lasciare un «indietro» a vuoto
if (history.state?.kairos === 'detail') { ignorePop = true; history.back(); }
function showTab(name) {
  if (name === 'detail') {
    const cur = document.querySelector('.tab.active')?.id.replace('tab-', '');
    if (cur && cur !== 'detail') backTo = { tab: cur, scroll: window.scrollY };
    $('backBtn').textContent = '← ' + (TAB_NAMES[backTo.tab] || 'Indietro');
    // una voce nella cronologia: il «indietro» del telefono (gesto dal bordo su Android, Safari) torna dove eri
    // su iPhone/iPad no: il gesto di iOS mostrerebbe una pagina bianca e ricaricherebbe lento; lì basta il nostro scorrimento, immediato
    if (cur && cur !== 'detail' && !IOS) { clearTimeout(dropT); if (history.state?.kairos !== 'detail') try { history.pushState({ kairos: 'detail' }, ''); } catch { /* ok */ } }
  } else leaveDetailHist();
  if (name === 'detail') cloudCount('detail'); // uso dell'app (per l'amministratore)
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name)); placeRangeBar(name); setPageTitle(name); closeNav();
  document.querySelectorAll(TAB_BTNS).forEach(x => x.classList.toggle('active', x.dataset.tab === name));
  window.scrollTo(0, 0);
}
const detailBack = () => { showTab(backTo.tab); window.scrollTo(0, backTo.scroll); };
$('backBtn').onclick = detailBack;
addEventListener('popstate', () => {
  lastPop = Date.now();
  if (ignorePop) { ignorePop = false; return; } // la voce tolta dall'app
  if (document.querySelector('#tab-detail.active') && history.state?.kairos !== 'detail') detailBack(); // «indietro» del telefono
});

// Scorri col dito da sinistra verso destra (telefono e tablet stretto), con la pagina che segue il dito:
// dettaglio uscita → scorre via e torni dove eri; Calendario → ‹ mese precedente e Piano → settimana precedente, ma
// partendo dal bordo sinistro esce il menu; tutte le altre pagine → il menu esce col dito, partendo dalla parte sinistra (al massimo 110 px). Col menu aperto, trascinandolo
// verso sinistra si chiude. Basta oltre un terzo, o un gesto veloce.
// Su grafici, mappa e zone che si toccano/scorrono vale solo partendo dal bordo sinistro dello schermo.
(function backSwipe() {
  const navOk = () => false; // schermo largo: il menu è già visibile; telefono: il menu è nella pagina «Altro»
  const nav = $('mainNav'), scrim = $('navScrim'), page = $('tab-detail');
  // cosa fa il gesto: menu che esce col dito, dettaglio che scorre via col dito, mese precedente del Calendario (freccia)
  const action = edge => {
    if (document.querySelector('#tab-detail.active')) return { kind: 'back', el: $('backBtn') };
    if (document.querySelector('#tab-cal.active') && !(edge && navOk())) { const el = document.querySelector('#tab-cal.active [data-cal="-1"]'); return el && { kind: 'cal', el }; }
    if (document.querySelector('#tab-plan.active') && !edge) return null; // nel Piano lo scorrimento cambia settimana: il menu solo dal bordo
    return navOk() ? { kind: 'menu' } : null;
  };
  const NO = 'canvas, .chart, .fr-ch svg, .fr-pick, .leaflet-container, #dBlk, .ra-wh, input, select, textarea, [contenteditable], .wk-ed, .cal-inline, .pl-opts, .news, .lay-grip';
  const hScroll = el => { for (; el && el !== document.body; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; return false; };
  const ind = document.createElement('div'); ind.className = 'sw-back'; ind.textContent = '‹'; ind.setAttribute('aria-hidden', 'true'); document.body.append(ind);
  let g = null; // gesto in corso: { kind, el, x, y, ms, on, w }
  const hide = () => { ind.classList.remove('show', 'go'); ind.style.transform = ''; };
  // menu sotto il dito: x = quanto è fuori (−larghezza = chiuso, 0 = aperto); lo sfondo scurisce di pari passo
  const navAt = (x, w) => { nav.style.transition = 'none'; nav.style.transform = `translateX(${x}px)`; scrim.hidden = false; scrim.style.opacity = String(Math.max(0, Math.min(1, 1 + x / w))); };
  const navFree = () => { nav.style.transition = ''; nav.style.transform = ''; scrim.style.opacity = ''; };
  const navSettle = open => {
    navFree();
    if (open) openNav();
    else { closeNav(); scrim.hidden = !document.body.classList.contains('nav-open'); }
  };
  const pageAt = dx => { page.style.transition = 'none'; page.style.transform = `translateX(${dx}px)`; page.style.opacity = String(1 - Math.min(0.5, dx / innerWidth * 0.6)); };
  const pageFree = () => { page.style.transition = ''; page.style.transform = ''; page.style.opacity = ''; };
  addEventListener('touchstart', e => {
    g = null; hide();
    if (e.touches.length !== 1 || document.body.classList.contains('d-dragging') || document.querySelector('.news-ov')) return;
    const t = e.touches[0], edge = t.clientX < 24, base = { x: t.clientX, y: t.clientY, ms: Date.now(), on: false };
    // menu aperto: si chiude trascinandolo verso sinistra
    if (document.body.classList.contains('nav-open')) { g = { ...base, kind: 'shut', w: nav.getBoundingClientRect().width }; return; }
    const act = action(edge);
    if (!act || (!edge && (e.target.closest?.(NO) || hScroll(e.target)))) return;
    if (act.kind === 'menu' && t.clientX > Math.min(110, innerWidth * 0.3)) return; // il menu esce solo partendo dalla parte sinistra dello schermo
    g = { ...base, ...act, w: act.kind === 'menu' ? nav.getBoundingClientRect().width : innerWidth };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!g) return;
    const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.on && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { g = null; return; } // è uno scorrimento in verticale
    if (document.body.classList.contains('d-dragging')) { g = null; hide(); pageFree(); return; }
    if (!g.on && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5 && (g.kind === 'shut' ? dx < 0 : dx > 0)) g.on = true;
    if (!g.on) return;
    if (e.cancelable) e.preventDefault(); // la pagina non scorre in verticale mentre trascini di lato
    if (g.kind === 'menu') navAt(Math.min(0, dx - g.w), g.w);
    else if (g.kind === 'shut') navAt(Math.max(-g.w, Math.min(0, dx)), g.w);
    else if (g.kind === 'back') pageAt(Math.max(0, dx));
    else { const k = Math.min(1, dx / 90); ind.classList.add('show'); ind.classList.toggle('go', k >= 1); ind.style.transform = `translate(${-40 + 56 * k}px, -50%)`; }
  }, { passive: false });
  const end = e => {
    if (!g) return;
    const G = g; g = null; hide();
    if (!G.on) return;
    const t = e.changedTouches[0], dx = t.clientX - G.x, dt = Math.max(1, Date.now() - G.ms), done = e.type === 'touchend';
    const flick = Math.abs(dx) > 40 && Math.abs(dx) / dt > 0.5; // gesto veloce: basta anche corto
    if (G.kind === 'shut') return navSettle(!(done && (-dx > G.w * 0.3 || (flick && dx < 0))));
    const far = G.kind === 'cal' ? dx >= 90 : dx > G.w * 0.33; // menu e dettaglio: oltre un terzo
    const go = done && dx > 0 && (far || flick) && Date.now() - lastPop > 900; // se il telefono è già tornato indietro col suo gesto, non si torna due volte
    if (G.kind === 'menu') return navSettle(go);
    if (G.kind === 'back') {
      page.style.transition = 'transform .18s ease-out, opacity .18s ease-out';
      if (!go) { page.style.transform = 'translateX(0)'; page.style.opacity = '1'; setTimeout(pageFree, 200); return; }
      page.style.transform = `translateX(${innerWidth}px)`; page.style.opacity = '0.4';
      setTimeout(() => { G.el.click(); page.style.transition = 'none'; pageFree(); }, 170);
      return;
    }
    if (go) G.el?.click();
  };
  addEventListener('touchend', end, { passive: true });
  addEventListener('touchcancel', end, { passive: true });
})();

// Km in salita/piano/discesa, velocità max e minima in movimento, quote max/min, dagli stream dell'uscita.
function terrainStats(s) {
  const out = {};
  const t = s.time || [], d = s.dist || [], al = s.alt || [];
  if (d.length > 10 && al.some(v => v != null)) {
    // Confronta quota e distanza ogni ~100 m: pendenza > +1,5% salita, < -1,5% discesa
    let up = 0, down = 0, flat = 0, i0 = 0;
    for (let i = 1; i < d.length; i++) {
      if (d[i] == null || al[i] == null || d[i0] == null || al[i0] == null) { i0 = i; continue; }
      const dd = d[i] - d[i0];
      if (dd < 100) continue;
      const g = (al[i] - al[i0]) / dd;
      if (g > 0.015) up += dd; else if (g < -0.015) down += dd; else flat += dd;
      i0 = i;
    }
    out.tipKm = `↗ ${(up / 1000).toFixed(1)} · → ${(flat / 1000).toFixed(1)} · ↘ ${(down / 1000).toFixed(1)} km`;
  }
  if (d.length > 10 && t.length === d.length) {
    // Velocità su finestre di 5 s; la minima considera solo i tratti in movimento (> 3 km/h)
    const sp = [];
    for (let i = 5; i < d.length; i++) {
      const dt = t[i] - t[i - 5];
      if (dt > 0 && dt <= 10 && d[i] != null && d[i - 5] != null) sp.push((d[i] - d[i - 5]) / dt * 3.6);
    }
    const mov = sp.filter(v => v > 3 && v < 120).sort((x, y) => x - y);
    if (mov.length) {
      const q = p => mov[Math.min(mov.length - 1, Math.floor(mov.length * p))];
      out.tipSpeed = `▲ ${mov[mov.length - 1].toFixed(1)} · ▼ ${q(0.02).toFixed(1)} km/h`;
    }
  }
  const alts = al.filter(v => v != null);
  if (alts.length) {
    let mx = -Infinity, mn = Infinity;
    for (const v of alts) { if (v > mx) mx = v; if (v < mn) mn = v; }
    out.tipAlt = `▲ ${Math.round(mx)} m · ▼ ${Math.round(mn)} m`;
  }
  return out;
}

// Mappa Leaflet con il percorso colorato per intensità, partenza/arrivo e momenti chiave.
let map = null, mapRO = null;
function drawMap(s, keys, startTime) {
  mapScrub = () => {};
  const card = $('dMapCard');
  const pts = [];
  const lat = s.lat || [], lng = s.lng || [];
  for (let i = 0; i < lat.length; i++) if (lat[i] && lng[i]) pts.push([lat[i], lng[i], i]);
  card.hidden = pts.length < 2 || typeof L === 'undefined';
  if (card.hidden) return;
  if (map) { map.remove(); map = null; }
  map = L.map('dMap', { scrollWheelZoom: false, attributionControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  // Al massimo ~1500 punti: leggero anche su telefono
  const every = Math.max(1, Math.floor(pts.length / 1500));
  const line = pts.filter((_, i) => i % every === 0).map(p => [p[0], p[1]]);
  L.polyline(line, { color: '#ffffff', weight: 7, opacity: .9 }).addTo(map);
  L.polyline(line, { color: '#7b3fbf', weight: 4 }).addTo(map);
  const dot = (p, color, title) => L.circleMarker([p[0], p[1]], { radius: 7, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).bindTooltip(title).addTo(map);
  dot(pts[0], '#1f9d55', 'Partenza');
  dot(pts[pts.length - 1], '#d64545', 'Arrivo');
  // Numeri dei momenti chiave anche sulla mappa
  for (const k of keys || []) {
    const sec = Math.round(k.sec);
    const p = pts.reduce((best, q) => (Math.abs((s.time[q[2]] ?? q[2]) - sec) < Math.abs((s.time[best[2]] ?? best[2]) - sec) ? q : best), pts[0]);
    L.marker([p[0], p[1]], { icon: L.divIcon({ className: 'map-pin', html: `<span>${k.n}</span>`, iconSize: [22, 22] }) })
      .bindTooltip(`${k.title} · ${k.value}`).addTo(map);
  }
  const fit = L.latLngBounds(line);
  map.fitBounds(fit, { padding: [20, 20] });
  setTimeout(() => map && map.invalidateSize(), 50);
  // Se la scheda era chiusa la mappa nasce a dimensione zero: quando si apre (o cambia larghezza) si ridimensiona e si ricentra
  mapRO?.disconnect();
  let wasZero = !$('dMap').offsetWidth;
  mapRO = new ResizeObserver(() => {
    const el = $('dMap'), z = !el.offsetWidth || !el.offsetHeight;
    if (!map || z) { wasZero = wasZero || z; return; }
    map.invalidateSize();
    if (wasZero) { map.fitBounds(fit, { padding: [20, 20] }); wasZero = false; }
  });
  mapRO.observe($('dMap'));

  // Pallino che segue il cursore sul grafico potenza/battito
  const runner = L.circleMarker(pts[0], { radius: 8, color: '#fff', weight: 3, fillColor: '#2bb5c4', fillOpacity: 1, interactive: false });
  runner.bindTooltip('', { permanent: true, direction: 'top', offset: [0, -10], className: 'run-tip' });
  const times = s.time;
  mapScrub = sec => {
    if (!map) return;
    if (sec == null) { runner.remove(); return; }
    // ricerca binaria del campione più vicino a quel secondo
    let lo = 0, hi = times.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < sec) lo = mid + 1; else hi = mid; }
    let j = lo;
    for (let d = 0; d < 30 && !(lat[j] && lng[j]); d++) j = lo + (d % 2 ? -(d >> 1) - 1 : (d >> 1) + 1);
    if (!(lat[j] && lng[j])) return;
    const clock = new Date(startTime + times[lo] * 1000).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const km = s.dist?.[lo] != null ? ` · ${(s.dist[lo] / 1000).toFixed(1)} km` : '';
    runner.setLatLng([lat[j], lng[j]]);
    runner.setTooltipContent(`<b>${clock}</b> · ${fmtDur(times[lo])} dalla partenza${km}`);
    if (!map.hasLayer(runner)) runner.addTo(map).openTooltip();
  };
}
let mapScrub = () => {};

// Riporta uno stream a 1 valore al secondo.
// Con moving = true salta le pause (buchi oltre 5 s): serve per la NP, che altrimenti le conterebbe come zeri.
function resample(time, values, moving = false) {
  if (!time.length) return [];
  const n = time[time.length - 1] + 1, out = moving ? [] : new Array(n).fill(0);
  let j = 0;
  for (let t = 0; t < n; t++) {
    while (j + 1 < time.length && time[j + 1] <= t) j++;
    const gap = t - time[j] > 5;
    if (moving) { if (!gap) out.push(values[j] ?? 0); } else out[t] = gap ? 0 : values[j] ?? 0;
  }
  return out;
}
// Media mobile centrata su `win` secondi. Con skipZero ignora i valori mancanti (0/null).
function rolling(arr, win, skipZero = false) {
  const out = new Array(arr.length);
  let sum = 0, cnt = 0;
  const half = Math.floor(win / 2);
  const ok = v => v != null && !(skipZero && !v);
  for (let i = 0; i < Math.min(half, arr.length); i++) if (ok(arr[i])) { sum += arr[i]; cnt++; }
  for (let i = 0; i < arr.length; i++) {
    const add = i + half, rem = i - half - 1;
    if (add < arr.length && ok(arr[add])) { sum += arr[add]; cnt++; }
    if (rem >= 0 && ok(arr[rem])) { sum -= arr[rem]; cnt--; }
    out[i] = cnt ? sum / cnt : null;
  }
  return out;
}
// Finestra di d secondi con la media più alta.
function bestWindow(p, d) {
  let s = 0, best = -1, start = 0;
  for (let i = 0; i < p.length; i++) {
    s += p[i];
    if (i >= d) s -= p[i - d];
    if (i >= d - 1 && s > best) { best = s; start = i - d + 1; }
  }
  return { start, avg: best / d };
}
// Tratto con il maggior guadagno di quota (tollera piccole discese fino a 15 m).
function biggestClimb(alt) {
  let best = null, lo = 0, hi = 0;
  for (let i = 1; i < alt.length; i++) {
    if (alt[i] == null) continue;
    if (alt[lo] == null || alt[i] < alt[lo] && alt[hi] - alt[i] > 15) { lo = hi = i; continue; }
    if (alt[i] >= alt[hi]) {
      hi = i;
      const gain = alt[hi] - alt[lo];
      if (!best || gain > best.gain) best = { from: lo, to: hi, gain };
    } else if (alt[hi] - alt[i] > 15) { lo = hi = i; }
  }
  return best;
}
// Riduce a ~n punti facendo la media, per grafici leggeri anche su telefono.
function downsample(arr, n = 600) {
  if (arr.length <= n) return arr;
  const step = arr.length / n, out = [];
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i * step), e = Math.floor((i + 1) * step);
    let sum = 0, c = 0;
    for (let k = s; k < e; k++) if (arr[k] != null) { sum += arr[k]; c++; }
    out.push(c ? sum / c : null);
  }
  return out;
}

// contesto dell'ultima analisi (forma attuale), usato da altre schede
let aiCtx = null;

// Il workout previsto che l'uscita ha seguito: come nel calendario, l'ennesima uscita del giorno con l'ennesimo workout
async function plannedFor(a) {
  const day = startOfDay(a.date);
  const wos = ((await kvGet('events')) || []).filter(e => e.category === 'WORKOUT' && startOfDay(e.date) === day).sort((x, y) => x.date - y.date);
  if (!wos.length) return null;
  const rides = (await getAll()).filter(x => !x.sport && !x.planned && !x.dupOf && startOfDay(x.date) === day).sort((x, y) => x.date - y.date);
  return wos[rides.findIndex(x => x.id === a.id)] || null;
}
// Legenda del grafico a blocchi: tocca per accendere o spegnere blocchi, potenza e workout previsto (una resta accesa)
function blkLegend(hasPlan) {
  const stairs = '<svg width="20" height="14" viewBox="0 0 20 14" aria-hidden="true"><rect x="0" y="10" width="5" height="4" fill="#8891a0"/><rect x="5" y="7" width="5" height="7" fill="#2f6fde"/><rect x="10" y="4" width="5" height="10" fill="#1f9d55"/><rect x="15" y="0" width="5" height="14" fill="#d98a00"/></svg>'; // le zone a scaletta
  const L = [['Blocchi', 'var(--muted)', stairs], ['Potenza', 'var(--text)', '∿'], ...(hasPlan ? [['Workout', '#c2185b', '┅']] : [])];
  const leg = $('dBlkLeg'), key = 'blkLegOff';
  let hide = [];
  try { hide = (JSON.parse(localStorage.getItem(key)) || []).filter(k => k < L.length); } catch { /* ok */ }
  if (hide.length >= L.length) hide = [];
  leg.innerHTML = L.map(([l, c, sym], k) => `<button type="button" class="pmc-box" data-k="${k}" style="--c:${c}"><span>${l}</span><b>${sym}</b></button>`).join('');
  const apply = () => {
    $('dBlk').querySelectorAll('[data-l]').forEach(g => { g.style.display = hide.includes(+g.dataset.l) ? 'none' : ''; });
    leg.querySelectorAll('[data-k]').forEach(b => { const off = hide.includes(+b.dataset.k); b.classList.toggle('off', off); b.setAttribute('aria-pressed', String(!off)); });
  };
  leg.onclick = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = +b.dataset.k;
    if (hide.includes(k)) hide = hide.filter(x => x !== k);
    else if (hide.length < L.length - 1) hide.push(k);
    else { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; } // l'ultima resta accesa
    try { localStorage.setItem(key, JSON.stringify(hide)); } catch { /* ok */ }
    apply();
  };
  apply();
}

// Scorrimento sui blocchi: la linea segue il dito (o il mouse) e sopra il grafico compaiono i valori medi del blocco:
// potenza (% FTP), battito (% della FC di soglia) e cadenza (senza i tratti a pedali fermi); senza tocco, l'uscita intera.
// I blocchi stanno sullo stesso tempo del grafico Potenza e battito (pause comprese) e la linea si muove insieme alla sua
let blkAt = null, blkOut = null, pwSync = null;
function blkScrub(blk, sec, s, clock) {
  const wrap = $('dBlk'), svg = wrap.querySelector('svg'), info = $('dBlkInfo');
  blkAt = blkOut = null;
  if (!svg) { info.innerHTML = ''; return; }
  const hr = movingWatts(s.time, s.hr || []), cad = movingWatts(s.time, s.cad || []);
  const nz = (v, a, b) => { let t = 0, n = 0; for (let i = a; i < b && i < v.length; i++) if (v[i] > 0) { t += v[i]; n++; } return n ? t / n : null; };
  const segs = []; let t0 = 0;
  for (const [secs, w] of blk.b) { segs.push({ a: t0, b: t0 + secs, w }); t0 += secs; }
  const total = +svg.dataset.total || t0, lthr = settings.lthr;
  const ser = blkSeries(blk); // dentro una serie: «Ripetuta 3/13», «Recupero 3/12»
  // dal secondo dall'inizio (pause comprese) al secondo in movimento
  const mov = e => { if (!clock?.length) return e; let lo = 0, hi = clock.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (clock[m] < e) lo = m + 1; else hi = m; } return lo; };
  const dur = x => { x = Math.round(x); return x < 60 ? `${x}″` : x < 3600 ? `${Math.floor(x / 60)}′${x % 60 ? String(x % 60).padStart(2, '0') + '″' : ''}` : fmtDur(x); };
  const show = (label, a, b, w) => {
    const h = nz(hr, a, b), c = nz(cad, a, b);
    info.innerHTML = `<div>${label} · ${dur(b - a)}</div><div><b class="c-power">${Math.round(w)} W (${Math.round(100 * w / blk.ftp)}%)</b>${h ? `<b class="c-hr">${Math.round(h)} bpm${lthr ? ` (${Math.round(100 * h / lthr)}%)` : ''}</b>` : ''}${c ? `<b class="c-cad">${Math.round(c)} rpm</b>` : ''}</div>`;
  };
  const cur = document.createElement('div');
  cur.className = 'blk-cur'; cur.hidden = true; wrap.append(cur);
  const whole = () => { cur.hidden = true; show('Uscita intera', 0, sec.length, sec.reduce((x, y) => x + y, 0) / (sec.length || 1)); };
  // linea al secondo e (dall'inizio) e valori del blocco lì sotto
  const at = e => {
    const r = svg.getBoundingClientRect(), wr = wrap.getBoundingClientRect(), f = Math.min(1, Math.max(0, e / total));
    const t = mov(e), k = segs.findIndex(x => t < x.b), i = k < 0 ? segs.length - 1 : k;
    Object.assign(cur.style, { left: `${r.left - wr.left + f * r.width}px`, top: `${r.top - wr.top}px`, height: `${r.height}px` }); cur.hidden = false;
    const m = mov(e);
    if (clock?.length && m > 0 && clock[m] - e > 1 && clock[m] - clock[m - 1] > 5) { info.innerHTML = `<div>Pausa · ${dur(clock[m] - clock[m - 1])}</div><div>&nbsp;</div>`; return; }
    const sr = ser.find(([p, q]) => i >= p && i < q), n = sr ? (i - sr[0]) >> 1 : 0;
    show(!sr ? `Blocco ${i + 1}/${segs.length}` : (i - sr[0]) % 2 ? `Recupero ${n + 1}/${(sr[1] - sr[0] - 1) / 2}` : `Ripetuta ${n + 1}/${(sr[1] - sr[0] + 1) / 2}`, segs[i].a, segs[i].b, segs[i].w);
  };
  const pick = ev => { const r = svg.getBoundingClientRect(), e = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * total; at(e); pwSync?.(e); };
  let down = false;
  wrap.onpointerdown = e => { down = true; pick(e); };
  wrap.onpointermove = e => { if (down || e.pointerType === 'mouse') pick(e); };
  wrap.onpointerup = wrap.onpointercancel = () => { down = false; };
  wrap.onpointerleave = e => { down = false; if (e.pointerType === 'mouse') { whole(); pwSync?.(null); } };
  blkAt = at; blkOut = whole;
  whole();
}
// i blocchi larghi quanto l'area del grafico Potenza e battito: lo stesso minuto sta sulla stessa verticale
function alignBlk() {
  const c = charts.dPowerChart, w = $('dBlk'), N = c?.data.labels.length;
  if (!c || !w || $('dBlkCard').hidden || N < 2) return;
  // Potenza e battito chiuso: niente da allineare, i blocchi a tutta larghezza
  if (c.canvas.closest('.card')?.classList.contains('collapsed') || !c.canvas.offsetParent) { if (w.style.padding) w.style.padding = ''; return; }
  const r1 = c.canvas.getBoundingClientRect(), r2 = w.getBoundingClientRect();
  if (!r2.width || !r1.width) return;
  const p0 = c.scales.x.getPixelForValue(0), p1 = c.scales.x.getPixelForValue(N - 1);
  const pl = Math.round(r1.left + p0 - r2.left), pr = Math.round(r2.right - (r1.left + p0 + (p1 - p0) * N / (N - 1)));
  const ok = pl >= 0 && pr >= 0 && pl < 150 && pr < 150; // stessa colonna: altrimenti niente
  const pad = ok ? `0 ${pr}px 0 ${pl}px` : '';
  if (w.style.padding !== pad) w.style.padding = pad;
}
let blkRO = null, blkDraw = null;

let detailSeq = 0;
// ---------- Dettaglio: ordine delle schede, trascinando dal titolo ----------
// L'ordine (salvato e uguale su tutti i dispositivi) è un elenco di chiavi data-dk; le schede nuove si mettono dopo
// quella che le precede nell'ordine iniziale. Le schede a metà larghezza vicine stanno in un gruppo a due colonne.
const D_DEF = ['fuel', 'blk', 'pw', 'wk', 'load', 'drift', 'vs', 'wp', 'cad', 'map', 'best', 'zones'];
function detailOrder() {
  let o = []; try { o = JSON.parse(localStorage.getItem('detailOrder')) || []; } catch { /* ok */ }
  o = o.filter((k, i) => D_DEF.includes(k) && o.indexOf(k) === i);
  D_DEF.forEach((k, i) => { if (o.includes(k)) return; const p = D_DEF.slice(0, i).reverse().find(x => o.includes(x)); o.splice(p ? o.indexOf(p) + 1 : 0, 0, k); });
  return o;
}
function detailLayout(order = detailOrder()) {
  const box = $('dCards'); if (!box) return;
  const cards = new Map([...box.querySelectorAll('[data-dk]')].map(c => [c.dataset.dk, c]));
  // disposizione voluta: schede intere e gruppi di schede a metà larghezza vicine
  const want = []; let grp = null;
  for (const k of order) {
    const c = cards.get(k); if (!c) continue;
    if (c.hasAttribute('data-half')) { if (!grp) want.push(grp = []); grp.push(c); } else { grp = null; want.push(c); }
  }
  const sigW = want.map(x => (Array.isArray(x) ? '[' + x.map(c => c.dataset.dk).join() + ']' : x.dataset.dk)).join();
  const sigB = [...box.children].map(c => (c.dataset.dk || '[' + [...c.children].map(x => x.dataset.dk).join() + ']')).join();
  if (sigW !== sigB) { // si spostano i nodi solo se cambia qualcosa (i grafici non si ridisegnano per niente)
    box.replaceChildren(...want.map(x => { if (!Array.isArray(x)) return x; const g = document.createElement('div'); g.className = 'd-cols'; g.append(...x); return g; }));
    if (map) requestAnimationFrame(() => map?.invalidateSize?.());
  }
  box.querySelectorAll('.d-cols').forEach(g => g.classList.toggle('one', [...g.children].filter(c => !c.hidden).length < 2));
}
// Trascinare le schede dal titolo per cambiarne l'ordine: dettaglio uscita e Amici
function cardDrag({ box, sel, key, order, save, layout }) {
  if (!box) return;
  let st = null, raf = 0;
  const keys = () => [...box.querySelectorAll(sel)].map(key);
  const start = () => { if (!st) return; st.on = true; st.card.classList.add('dragging'); document.body.classList.add('d-dragging'); try { navigator.vibrate?.(15); } catch { /* ok */ } loop(); };
  const stop = () => {
    if (!st) return; clearTimeout(st.timer); cancelAnimationFrame(raf);
    if (st.on) {
      st.card.classList.remove('dragging'); document.body.classList.remove('d-dragging');
      const o = keys(); if (o.join() !== order().join()) save(o);
      const swallow = e => { e.stopPropagation(); e.preventDefault(); }; // niente clic alla fine del trascinamento
      window.addEventListener('click', swallow, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', swallow, true), 300);
    }
    st = null;
  };
  // la scheda sotto il dito: va prima di lei se sei nella metà alta, dopo se nella metà bassa
  // bordo alto utile: sotto le barre fisse in cima (intestazione, menu)
  const topEdge = () => Math.max(0, ...['header', 'nav', '.range-bar'].map(q => document.querySelector(q)).filter(el => el && getComputedStyle(el).position === 'sticky' && el.offsetParent !== null)
    .map(el => el.getBoundingClientRect().bottom));
  const moveTo = (x, y) => {
    y = Math.max(y, topEdge() + 4); // sopra, sotto il dito c'è il menu: si guarda subito sotto
    const over = document.elementFromPoint(x, y)?.closest?.(sel); if (over && !box.contains(over)) return;
    if (!over || over === st.card) return;
    const r = over.getBoundingClientRect(), before = y < r.top + r.height / 2;
    if (st.last === over && st.lastB === before) return;
    st.last = over; st.lastB = before;
    const o = keys().filter(k => k !== key(st.card)), i = o.indexOf(key(over));
    o.splice(before ? i : i + 1, 0, key(st.card));
    if (o.join() !== keys().join()) layout(o);
  };
  // vicino ai bordi dello schermo la pagina scorre da sola
  const loop = () => {
    if (!st?.on) return;
    const y = st.y, top = topEdge(), e = 70, v = y < top + e ? -Math.ceil(Math.min(e, top + e - y) / 5) : y > innerHeight - e ? Math.ceil((y - innerHeight + e) / 5) : 0;
    if (v) { scrollBy(0, v); moveTo(st.x, st.y); }
    raf = requestAnimationFrame(loop);
  };
  box.addEventListener('pointerdown', e => {
    if (e.button > 0 || st) return;
    const head = e.target.closest('.card-title');
    if (!head || e.target.closest('button, a, input, select, label')) return;
    const card = head.closest(sel); if (!card || !box.contains(card) || head.parentElement !== card) return;
    st = { card, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== 'mouse', on: false, timer: 0 };
    if (st.touch) st.timer = setTimeout(start, 450); // col dito: tieni premuto mezzo secondo
    else e.preventDefault(); // col mouse: niente selezione del testo
  });
  window.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    st.x = e.clientX; st.y = e.clientY;
    const d = Math.hypot(st.x - st.x0, st.y - st.y0);
    if (!st.on) { if (st.touch) { if (d > 10) { clearTimeout(st.timer); st = null; } } else if (d > 6) start(); return; }
    moveTo(st.x, st.y);
  });
  // col dito, durante il trascinamento la pagina non scorre (e il browser non annulla il gesto)
  window.addEventListener('touchmove', e => {
    if (!st?.on) return;
    e.preventDefault();
    const t = e.touches[0]; if (t) { st.x = t.clientX; st.y = t.clientY; moveTo(st.x, st.y); }
  }, { passive: false });
  window.addEventListener('pointerup', stop);
  window.addEventListener('touchend', () => { if (st?.on) stop(); });
  window.addEventListener('pointercancel', () => { if (!st?.on) { clearTimeout(st?.timer); st = null; } });
  window.addEventListener('contextmenu', e => { if (st) e.preventDefault(); });
}
cardDrag({ box: $('dCards'), sel: '[data-dk]', key: c => c.dataset.dk, order: () => detailOrder(), layout: o => detailLayout(o),
  save: o => { try { localStorage.setItem('detailOrder', JSON.stringify(o)); } catch { /* ok */ } } });
(function detailReset() {
  $('dOrderReset').onclick = () => { try { localStorage.removeItem('detailOrder'); } catch { /* ok */ } detailLayout(); status('Ordine del dettaglio uscita ripristinato.'); };
})();

async function openDetail(a) {
  if (!a) return;
  const seq = ++detailSeq; // se nel frattempo apri un'altra uscita, la risposta di questa viene ignorata
  blkAt = blkOut = pwSync = blkDraw = null; // niente collegamenti con l'uscita aperta prima
  showTab('detail');
  // Titolo in evidenza: nome dell'uscita grande, sotto la data e il pulsante FIT
  const dName = document.createElement('span'), dSub = document.createElement('span');
  dName.className = 'd-name'; dSub.className = 'd-sub';
  dName.textContent = String(a.name ?? '').replace(/^(MyWhoosh\s*-\s*)?\d{4}-\d{2}-\d{2}\s*-?\s*/, (x, p) => (p ? 'MyWhoosh · ' : '')) || 'Uscita';
  dSub.textContent = fmtDate(a.date);
  if (loggedIn() && a.id && !a.planned) {
    const one = fitButton(() => activityFit(settings, a.id), fitName(a.date, a.name), 'pl-fit d-fit');
    dSub.append(' ', one);
    // con un allenamento previsto quel giorno: "⬇ FIT workout · uscita", come prima nel calendario
    plannedFor(a).then(ev => {
      if (seq !== detailSeq || !ev || ev.id == null || ev.local || !one.isConnected) return;
      const grp = document.createElement('span');
      grp.className = 'fit-grp d-fitgrp'; grp.textContent = '⬇ FIT';
      grp.append(fitButton(() => eventFit(settings, ev.id), fitName(ev.date, ev.name), 'pl-fit', 'workout'),
        fitButton(() => activityFit(settings, a.id), fitName(a.date, a.name), 'pl-fit', 'uscita'));
      one.replaceWith(grp);
    }).catch(() => {});
  }
  $('dTitle').replaceChildren(dName, dSub);
  // 🗑 sulla riga della data e del FIT, a destra: elimina l'uscita dallo storico locale e torna indietro
  if (a.id && !a.planned) {
    const tr = document.createElement('button');
    tr.type = 'button'; tr.className = 'cal-trash d-trash'; tr.title = 'Elimina dallo storico locale'; tr.setAttribute('aria-label', 'Elimina');
    tr.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
    tr.onclick = async e => {
      e.stopPropagation();
      if (!confirm('Eliminare questa attività dallo storico locale?')) return;
      await delAct(a.id); $('backBtn').click(); render();
    };
    dSub.append(tr);
  }
  if (a.dups?.length) { const w = document.createElement('div'); w.className = 'd-dup'; w.textContent = dupText(a.dups); $('dTitle').append(w); }
  $('dBest').innerHTML = '<p class="hint">Caricamento…</p>';
  $('dFuel').hidden = true;
  // niente resti dell'uscita aperta prima (riquadri, grafico, momenti chiave, mappa)
  $('dKpis').innerHTML = ''; $('dKeys').innerHTML = ''; $('dMapCard').hidden = true; $('dBlkCard').hidden = true;
  ['dWkCard', 'dLoadCard', 'dDriftCard', 'dVsCard', 'dWpCard', 'dCadCard'].forEach(id => { $(id).hidden = true; });
  charts.dVsChart?.destroy(); charts.dWpChart?.destroy(); charts.dVsChart = charts.dWpChart = null;
  detailLayout();
  charts.dPowerChart?.destroy(); charts.dZoneChart?.destroy(); charts.dPowerChart = charts.dZoneChart = null; // così le caselline non toccano il grafico vecchio
  let s = a.streams;
  // v2 = stream con coordinate GPS: quelli salvati prima vanno riscaricati una volta
  if (a.source === 'intervals' && (!s || s.v !== 2)) {
    try {
      s = await fetchStreams(settings, a.id);
      await putAct({ ...a, streams: s }); // salvato: la prossima volta si apre subito, anche offline
    } catch (e) { if (seq === detailSeq) $('dBest').innerHTML = `<p class="hint">Impossibile scaricare i dati: ${esc(e.message)}</p>`; return; }
    if (seq !== detailSeq) return;
  }
  if (!s || !s.time?.length) { $('dBest').innerHTML = '<p class="hint">Nessun dato secondo per secondo per questa attività.</p>'; return; }

  const power = resample(s.time, s.power || []);
  const hasPower = power.some(x => x > 0);
  // blocchi per zona con sopra la tua potenza (media di 30″): calcolati una volta e salvati con l'uscita
  {
    const sec = hasPower ? movingWatts(s.time, s.power) : [], ftp = a.ftp || settings.ftp;
    let blk = a.blk?.v === BLK_V ? a.blk : null;
    if (!blk && hasPower && ftp) { blk = rideBlocks(sec, ftp, !!a.indoor); await putAct({ ...a, streams: s, blk }); if (seq !== detailSeq) return; }
    $('dBlkCard').hidden = !blk?.b || !hasPower;
    if (blk?.b && hasPower) {
      const ev = await plannedFor(a); if (seq !== detailSeq) return;
      const plan = ev ? workoutBlocks(ev) : [];
      const clock = movingClock(s.time), all = blk.b.reduce((t, x) => t + x[0], 0);
      // sul telefono i blocchi più stretti di 9 px si uniscono al vicino (solo il disegno); si ridisegna se cambia la larghezza
      let lastMin = null;
      blkDraw = () => {
        const W = $('dBlk').clientWidth, min = W && W < 600 ? Math.round(all * 9 / W) : 0;
        if (lastMin != null && (min === lastMin || (min && lastMin && Math.abs(min - lastMin) < 0.2 * lastMin))) return;
        lastMin = min;
        const view = min ? blkSimplify(blk, min) : blk;
        $('dBlk').innerHTML = rideSvg(view, sec, plan, 130, clock, W ? Math.max(0.8, 500 / W) : 0.8);
        blkLegend(plan.length > 0);
        blkScrub(view, sec, s, clock);
      };
      blkDraw();
    }
  }
  const np = hasPower ? Math.round(normalizedPower(resample(s.time, s.power || [], true))) : a.np;
  const hrs = (s.hr || []).filter(Boolean);
  const cads = (s.cad || []).filter(Boolean);
  // Tempo totale vs in movimento → pause; secondi con cadenza 0 (registrazione attiva) → senza pedalare
  const elapsed = s.time[s.time.length - 1] || a.movingTime;
  const pause = Math.max(0, elapsed - (a.movingTime || elapsed));
  let coast = 0, pedal = 0;
  if (s.cad?.length) for (let i = 1; i < s.time.length; i++) {
    const dt = s.time[i] - s.time[i - 1];
    if (dt > 5) continue; // buco di registrazione = pausa, già conteggiata
    if (s.cad[i]) pedal += dt; else coast += dt;
  }
  const pct = (x, t) => t ? ` (${Math.round(x / t * 100)}%)` : '';
  const tipDur = `⏱ ${fmtDur(elapsed)} · ⏸ ${fmtDur(pause)}${pct(pause, elapsed)}`;
  const terrain = terrainStats(s);
  const tipCad = s.cad?.length ? `⟳ ${fmtDur(pedal)} · ⏸ ${fmtDur(coast)}${pct(coast, pedal + coast)}` : null;
  const maxHr = hrs.length ? Math.max(...hrs) : null;
  const maxP = hasPower ? Math.max(...power) : null;
  const kj = hasPower ? Math.round(power.reduce((x, y) => x + y, 0) / 1000) : null;
  const vi = hasPower && a.avgPower ? (np / a.avgPower).toFixed(2) : null;
  const speed = a.movingTime ? (a.distance / a.movingTime) * 3.6 : 0;
  const kpiList = [
    // Ordinati per categoria: percorso, carico, potenza, battito, cadenza
    ['Durata', fmtDur(a.movingTime), 'time', tipDur], ['Distanza', `${(a.distance / 1000).toFixed(1)} km`, 'time', terrain.tipKm],
    [a.indoor ? 'Dislivello virtuale' : 'Dislivello', `${Math.round(a.ascent || 0)} m`, 'time', terrain.tipAlt], ['Velocità media', `${speed.toFixed(1)} km/h`, 'time', terrain.tipSpeed],
    ['TSS', a.tss ?? '–', 'load'], ['IF', a.ifactor ?? '–', 'load'],
    ['Potenza media', a.avgPower ? `${a.avgPower} W` : '–', 'power'], ['NP', np ? `${np} W` : '–', 'power'],
    ['Potenza max', maxP ? `${maxP} W` : '–', 'power'], ...(vi ? [['Variabilità (VI)', vi, 'power']] : []),
    ['FC media / max', a.avgHr ? `${a.avgHr} / ${maxHr}` : '–', 'hr'],
    ...(a.decoupling != null ? [['Disaccoppiamento', `${a.decoupling.toFixed(1)}%`, 'hr', `${(e => !e.ok ? `non valutabile: ${e.why}` : Math.abs(a.decoupling) < 5 ? '✓ < 5%' : '⚠ > 5%')(decEval({ ...a, streams: s, np: np || a.np }))}${a.ef ? ` · EF ${a.ef.toFixed(2)}` : ''}`]] : []),
    ['Cadenza media', cads.length ? Math.round(cads.reduce((x, y) => x + y, 0) / cads.length) + ' rpm' : '–', 'cad', tipCad],
  ];
  $('dKpis').innerHTML = kpiList.map(kpi).join('');

  // Integrazione consigliata per durata e intensità di questa uscita
  const fuel = fuelPlan({ secs: a.movingTime, ifactor: a.ifactor || (np && settings.ftp ? np / settings.ftp : null), weight: settings.weight, kj, date: a.date });
  $('dFuel').hidden = !fuel;
  $('dFuelBody').innerHTML = fuelHtml(fuel);

  // Grafico potenza + battito nel tempo, smussato, con i momenti chiave numerati
  const hrSec = resample(s.time, s.hr || []);
  // Smussamento proporzionato alla durata: 30″ per un'uscita breve, fino a 2′ per le lunghe.
  const win = Math.round(Math.min(120, Math.max(30, power.length / 120)));
  const pSmooth = rolling(power, win);
  const hSmooth = rolling(hrSec, Math.round(win / 2), true); // il battito è già più regolare
  const N = 200;
  const pw = downsample(pSmooth, N);
  const hr = downsample(hSmooth, N);
  const step = power.length / pw.length;
  const labels = pw.map((_, i) => fmtDur(i * step));
  const at = sec => Math.min(N - 1, Math.round(sec / step));

  const keys = [];
  if (hasPower) {
    const add = (d, title) => {
      if (power.length < d * 1.5) return;
      const { start, avg } = bestWindow(power, d);
      keys.push({ series: 'p', sec: start + d / 2, title, value: `${Math.round(avg)} W`, from: start, to: start + d });
    };
    add(5, 'Sprint (5″)');
    add(60, 'Miglior 1′');
    add(300, 'Miglior 5′');
    add(1200, 'Miglior 20′');
  }
  if (hrs.length) {
    let im = 0;
    hSmooth.forEach((v, i) => { if (v > hSmooth[im]) im = i; });
    keys.push({ series: 'h', sec: im, title: 'Battito massimo', value: `${maxHr} bpm` });
  }
  // Salita più lunga: tratto continuo con il maggior guadagno di quota
  const altSec = resample(s.time, s.alt || []);
  if (altSec.some(Boolean)) {
    const climb = biggestClimb(rolling(altSec, 30, true));
    if (climb && climb.gain > 80) {
      const len = climb.to - climb.from;
      const wAvg = hasPower ? power.slice(climb.from, climb.to).reduce((x, y) => x + y, 0) / len : null;
      keys.push({ series: 'p', sec: (climb.from + climb.to) / 2, title: 'Salita principale',
        value: `+${Math.round(climb.gain)} m in ${fmtDur(len)}${wAvg ? ` · ${Math.round(wAvg)} W` : ''}`, from: climb.from, to: climb.to });
    }
  }
  keys.sort((a, b) => a.sec - b.sec).forEach((k, i) => (k.n = i + 1));

  const altS = downsample(rolling(altSec, 30, true), N);
  const altVals = altS.filter(v => v != null);
  const altMin = altVals.length ? Math.min(...altVals) : 0, altMax = altVals.length ? Math.max(...altVals) : 1;

  // Evidenzia sulla potenza i tratti dei migliori sforzi
  const highlight = pw.map((_, i) => (keys.some(k => k.from != null && k.from <= i * step && i * step <= k.to) ? pw[i] : null));
  const pal = { p: '#7b3fbf', h: '#d64545' };
  const narrow = matchMedia('(max-width: 600px)').matches;
  const pwCfg = {
    type: 'line',
    data: { labels, datasets: [
      // Altimetria in sottofondo, su un asse nascosto (order alto = disegnata dietro)
      ...(altS.some(v => v != null) ? [{ label: 'Altimetria', data: altS.map(v => v != null ? Math.round(v) : null), yAxisID: 'y3', order: 10,
        borderColor: '#8891a066', backgroundColor: '#8891a01f', fill: 'start', pointRadius: 0, borderWidth: 1, tension: .4, spanGaps: true }] : []),
      ...(hasPower ? [
        { label: `Potenza (W, media ${win < 60 ? win + '″' : Math.round(win / 60) + '′'})`, data: pw.map(x => x != null ? Math.round(x) : null), borderColor: '#7b3fbf', backgroundColor: '#7b3fbf1c', fill: true, pointRadius: 0, borderWidth: 1.5, tension: .4, cubicInterpolationMode: 'monotone' },
        { label: 'Tratti migliori', data: highlight, borderColor: 'transparent', backgroundColor: '#7b3fbf55', fill: 'origin', pointRadius: 0, tension: .4, spanGaps: false },
      ] : []),
      { label: 'Battito (bpm)', data: hr.map(x => x ? Math.round(x) : null), borderColor: '#d64545', pointRadius: 0, borderWidth: 1.5, tension: .4, cubicInterpolationMode: 'monotone', spanGaps: true, yAxisID: 'y2' },
      ...(hasPower && settings.ftp ? [{ label: 'FTP', data: pw.map(() => settings.ftp), borderColor: '#8891a0', borderDash: [5, 5], pointRadius: 0, borderWidth: 1 }] : []),
    ] },
    options: {
      layout: { padding: { top: 22 } }, // spazio per minuto e FTP nell'angolo
      // Scorrendo sul grafico (mouse o dito) il pallino si muove sulla mappa
      onHover: (e, _els, c) => {
        if (e.type === 'mouseout') { pwShow(-1); blkOut?.(); return mapScrub(null); }
        const i = Math.round(c.scales.x.getValueForPixel(e.x));
        if (i >= 0 && i < N) { mapScrub(i * step); pwShow(i); blkAt?.(i * step); }
      },
      interaction: { mode: 'index', intersect: false },
      // niente fumetto: i valori del punto toccato scorrono nelle caselline sopra il grafico
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      // Spazio libero in alto per i segnaposto numerati
      // sul telefono i numeri degli assi dentro il grafico: l'area (e i blocchi sopra) a tutta larghezza
      scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true, grace: '35%', ticks: { mirror: narrow } }, y2: { position: 'right', grid: { display: false }, grace: '35%', ticks: { mirror: narrow } },
        // L'altimetria occupa al massimo i 2/3 inferiori, per non coprire le curve
        y3: { display: false, min: altMin, max: altMin + (altMax - altMin) * 1.6 || 1 } },
    },
    plugins: [{
      // Segnaposto numerati in alto, impilati se vicini, con linea tratteggiata fino alla curva
      id: 'keyPins',
      afterDatasetsDraw(c) {
        const { ctx, chartArea: area, scales } = c;
        const R = 10, rows = [];
        for (const k of keys) {
          const i = at(k.sec);
          const v = k.series === 'p' ? pw[i] : hr[i];
          if (v == null) continue;
          const x = scales.x.getPixelForValue(i);
          const y = (k.series === 'p' ? scales.y : scales.y2).getPixelForValue(v);
          let row = 0;
          while ((rows[row] || []).some(px => Math.abs(px - x) < R * 2 + 4)) row++;
          (rows[row] ||= []).push(x);
          const py = area.top + R + 2 + row * (R * 2 + 4);
          ctx.save();
          ctx.strokeStyle = pal[k.series]; ctx.globalAlpha = .6; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x, py + R); ctx.lineTo(x, y); ctx.stroke();
          ctx.globalAlpha = 1; ctx.setLineDash([]);
          ctx.fillStyle = pal[k.series];
          ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = css('--card') || '#fff'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(x, py, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = pal[k.series]; ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(k.n, x, py + .5);
          ctx.restore();
        }
      },
    }, vLinePlugin, { id: 'blkAlign', afterLayout: () => requestAnimationFrame(alignBlk) }],
  };
  // Caselline-legenda come in Fitness · Fatica · Forma: valore del punto toccato, senza tocco i valori dell'uscita
  const hasAlt = altS.some(v => v != null), hasHr = hr.some(Boolean);
  const iP = hasAlt ? 1 : 0, iH = iP + (hasPower ? 2 : 0);
  const PB = [
    ...(hasPower ? [{ l: 'Potenza', c: pal.p, ds: [iP, iP + 1], v: i => pw[i] != null ? `${Math.round(pw[i])} W` : '–', avg: a.avgPower ? `${a.avgPower} W` : '–' }] : []),
    ...(hasHr ? [{ l: 'Battito', c: pal.h, ds: [iH], v: i => hr[i] ? `${Math.round(hr[i])} bpm` : '–', avg: a.avgHr ? `${a.avgHr} bpm` : '–' }] : []),
    ...(hasAlt ? [{ l: 'Quota', c: '#8891a0', ds: [0], v: i => altS[i] != null ? `${Math.round(altS[i])} m` : '–', avg: a.ascent ? `+${Math.round(a.ascent)} m` : '–' }] : []),
  ];
  const ftpTxt = hasPower && settings.ftp ? ` · FTP <b>${settings.ftp}</b>` : '';
  $('dPwLeg').style.gridTemplateColumns = `repeat(${Math.max(1, PB.length)}, 1fr)`;
  $('dPwLeg').innerHTML = PB.map((x, k) => `<button type="button" class="pmc-box" data-k="${k}" style="--c:${x.c}"><span>${x.l}</span><b>–</b></button>`).join('');
  let pwIdx = null;
  const pwShow = i => {
    if (i === pwIdx) return; pwIdx = i;
    $('dPwLeg').querySelectorAll('.pmc-box b').forEach((el, k) => { el.textContent = i < 0 ? PB[k].avg : PB[k].v(i); });
    $('dPwAt').innerHTML = (i < 0 ? 'media uscita' : `<b>${labels[i]}</b>`) + ftpTxt;
  };
  pwShow(-1);
  if (PB.length) wireBoxes($('dPwLeg'), 'dPowerChart', pwCfg, PB.map(x => x.ds), 'dPwHide' + PB.map(x => x.l[0]).join(''))();
  chart('dPowerChart', pwCfg);
  const pwCv = $('dPowerChart');
  const pwOut = () => { const c = charts.dPowerChart; if (c) { c.setActiveElements([]); c.update('none'); } pwShow(-1); mapScrub(null); blkOut?.(); };
  pwCv.onmouseleave = pwOut; pwCv.ontouchend = pwOut; pwCv.ontouchcancel = pwOut;
  // dai blocchi: la stessa linea sul grafico (e il pallino sulla mappa); null = finito
  // (con Potenza e battito chiuso il grafico non c'è ancora: la mappa segue lo stesso)
  pwSync = e => {
    const c = charts.dPowerChart;
    if (e == null) { if (c) { c.setActiveElements([]); c.update('none'); } pwShow(-1); mapScrub(null); return; }
    const i = at(e), k = c ? c.data.datasets.findIndex((_, j) => c.isDatasetVisible(j)) : -1;
    if (k >= 0) { c.setActiveElements([{ datasetIndex: k, index: i }]); c.update('none'); }
    pwShow(i); mapScrub(i * step);
  };
  // si riallinea anche quando cambia la larghezza dei blocchi (scheda riaperta, finestra più larga)
  blkRO?.disconnect(); blkRO = window.ResizeObserver ? new ResizeObserver(() => requestAnimationFrame(() => { blkDraw?.(); alignBlk(); })) : null;
  blkRO?.observe($('dBlkCard')); const pwCard = pwCv.closest('.card'); if (pwCard) blkRO?.observe(pwCard);
  requestAnimationFrame(alignBlk);
  // Momenti chiave in un'area richiudibile: chiusa mostra solo un'anteprima dei numeri
  $('dKeys').innerHTML = keys.length ? `<details class="keys-box">
    <summary><span class="kb-nums">${keys.map(k => `<span class="num" style="--c:${pal[k.series]}">${k.n}</span>`).join('')}</span>
      <span class="kb-t">${keys.length} momenti chiave</span><span class="kb-more">Mostra dettagli</span></summary>
    <div class="keys">${keys.map(k => `
    <div class="key"><span class="num" style="--c:${pal[k.series]}">${k.n}</span>
      <div><b>${k.title}</b> · ${k.value}<div class="s">a ${fmtDur(k.sec)}</div></div></div>`).join('')}</div></details>` : '';

  // Mappa del percorso
  drawMap(s, keys, a.date);
  setupCollapsibles();

  // Migliori sforzi, con confronto ai record degli ultimi 90 giorni
  const lbl = d => (d < 60 ? `${d}s` : `${d / 60}'`);
  if (hasPower) {
    const be = bestEfforts(power);
    const icuCurve = (await kvGet('curve')) || {};
    const kgDay = weightAt((await kvGet('wellness')) || [], a.date + 864e5 - 1, settings.weight)?.kg; // peso di quel giorno (W/kg)
    // raggruppati per zona (una cornice col nome della zona, anche se lo sforzo è uno solo); 🏆 = record dei 90 giorni
    const items = Object.entries(be).map(([d, w]) => {
      const rec = icuCurve[d], top = rec && w >= rec;
      const zi = settings.ftp ? POWER_ZONES.findIndex(z => w / settings.ftp <= z.max) : -1;
      return { zi, html: `<div${top ? ' title="Record degli ultimi 90 giorni"' : ''}><span>${lbl(+d)}${top ? ` ${ico('coppa')}` : ''}</span><b>${w} W</b>${kgDay ? `<span>${(w / kgDay).toFixed(1)} W/kg</span>` : ''}</div>` };
    });
    const groups = []; for (const it of items) { const g = groups[groups.length - 1]; if (g && g.zi === it.zi) g.list.push(it); else groups.push({ zi: it.zi, list: [it] }); }
    $('dBest').innerHTML = '<div class="best">' + groups.map(g => {
      const z = g.zi >= 0 ? POWER_ZONES[g.zi] : null;
      return `<div class="bz"${z ? ` style="--z:${ZONE_COLORS[g.zi]}"` : ''}>${z ? `<div class="bz-h">${z.name}</div>` : ''}<div class="bz-r">${g.list.map(x => x.html).join('')}</div></div>`;
    }).join('') + '</div>';
    const z = powerZones(power, settings.ftp);
    chart('dZoneChart', {
      type: 'bar', plugins: [zoneLabels(z)],
      data: { labels: POWER_ZONES.map(x => x.name), datasets: [{ label: 'Minuti', data: z.map(x => Math.round(x / 60)),
        backgroundColor: ['#8891a0', '#2f6fde', '#1f9d55', '#d98a00', '#e0662b', '#d64545', '#7b3fbf'] }] },
      options: { indexAxis: 'y', events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { y: { reverse: true } } } // Z1 in basso, Z7 in alto; niente fumetto: il tempo è già sulla barra
    });
  } else {
    $('dBest').innerHTML = '<p class="hint">Nessun dato di potenza.</p>';
    charts.dZoneChart?.destroy();
  }
  // Analisi dell'uscita: workout fatto vs previsto, carico, deriva, volte scorse, W′, cadenza
  try {
    const ev = await plannedFor(a); if (seq !== detailSeq) return;
    const all = (await getAll()).filter(x => Number.isFinite(x.date) && !x.dupOf); if (seq !== detailSeq) return;
    // CP e W′ dai migliori sforzi dei 90 giorni fino all'uscita (se non bastano, 180)
    const cpw = async () => {
      const end = startOfDay(a.date), past = end < startOfDay(Date.now());
      for (const n of [90, 180]) { const f = fitCP(await getCurve(`r.${isoDay(end - n * 864e5)}.${isoDay(end)}`, past)); if (f?.cp) return f; }
      return null;
    };
    await drawRideAnalysis({ a: { ...a, streams: s }, s, ftp: a.ftp || settings.ftp, ev, plan: ev ? workoutBlocks(ev) : [], acts: [...all, ...(calOthers || [])],
      p: aiCtx?.p || [], events: (await kvGet('events')) || [], cpw: loggedIn() ? cpw : null, chart, charts, vLinePlugin, openDetail, isCurrent: () => seq === detailSeq,
      sync: e => pwSync?.(e), layout: () => detailLayout() }); // scorrendo W′ o le ripetute: linea su Potenza e battito e puntino sulla mappa
    setupCollapsibles();
  } catch (e) { console.error('rideAnalysis', e); }
}

// Riquadro dato; con `tip` mostra un fumetto al passaggio del mouse o al tocco (telefono)
// Numeri del periodo: quando cambiano salgono (o scendono) veloci come un contatore, dal valore di prima
function kpiCount(K) { // (stato sulla funzione: si può chiamare prima che questa riga venga letta)
  cancelAnimationFrame(kpiCount.raf || 0);
  const els = [...$('kpis').querySelectorAll('.kpi .v')], from = kpiCount.prev || [], to = K.map(k => k[1]);
  kpiCount.prev = to;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || to.every((v, i) => v === (from[i] ?? 0))) return;
  const t0 = performance.now(), D = 700;
  const step = now => {
    const x = Math.min(1, (now - t0) / D), e = 1 - (1 - x) ** 3; // veloce all'inizio, rallenta alla fine
    K.forEach((k, i) => { const a = from[i] ?? 0; if (els[i]) els[i].textContent = k[2](a + (to[i] - a) * e); });
    if (x < 1) kpiCount.raf = requestAnimationFrame(step);
  };
  step(t0);
}
const kpi = ([l, v, cat, tip]) => `<div class="kpi${cat ? ' c-' + cat : ''}${tip ? ' has-tip' : ''}"${tip ? ` tabindex="0" data-tip="${esc(tip)}"` : ''}>
  <div class="v">${v}</div><div class="l">${l}${tip ? ' <span class="i">ⓘ</span>' : ''}</div></div>`;
document.addEventListener('click', e => {
  const k = e.target.closest('.has-tip');
  document.querySelectorAll('.has-tip.tip-on').forEach(x => x !== k && x.classList.remove('tip-on'));
  if (k) { tipSide(k); k.classList.toggle('tip-on'); }
});
// il fumetto si apre dal lato dove c'è spazio
const tipSide = k => { const r = k.getBoundingClientRect(), right = r.left + r.width / 2 > innerWidth / 2; k.classList.toggle('tip-r', right); k.classList.toggle('tip-l', !right); };
document.addEventListener('pointerover', e => { const k = e.target.closest?.('.has-tip'); if (k) tipSide(k); });
// Ogni grafico a blocchi (col mouse): passandoci sopra, barretta con durata, % e watt del passo sotto il cursore
let curBar = null;
// Col dito (telefono): toccando il grafico di un allenamento già selezionato o aperto la barretta va lì e resta ferma
// (il riquadro non si chiude); trascinando la segue; un tocco fuori la toglie. Il primo tocco seleziona come sempre.
const TOUCH_BAR = '.cal-ev.sel .wo-b[data-bl], .pl-day.sel .wo-b[data-bl], .cal-detail .wo-b[data-bl]';
let touchBar = null;
const curAt = (bar, e) => {
  if (curBar && curBar !== bar) barCursor(curBar, null);
  curBar = bar; setCursorFtp(settings.ftp); barCursor(bar, e.clientX - bar.getBoundingClientRect().left);
};
document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  touchBar = e.target.closest?.(TOUCH_BAR) || null;
  if (touchBar) curAt(touchBar, e); else if (curBar) { barCursor(curBar, null); curBar = null; }
});
document.addEventListener('pointerup', () => { touchBar = null; });
document.addEventListener('pointercancel', () => { touchBar = null; });
document.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') { if (touchBar?.isConnected) curAt(touchBar, e); return; } // il tocco simula il mouse: si ignora
  const bar = e.target.closest?.('.wo-b[data-bl]');
  if (curBar && curBar !== bar) { barCursor(curBar, null); curBar = null; }
  if (bar) curAt(bar, e);
});
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const wkLeft = draftGet(); // editor lasciato aperto: si torna sulla sua scheda
if (wkLeft) document.querySelector(`[data-tab=${wkLeft.kind === 'plan' ? 'plan' : wkLeft.tab}]`)?.click();
const justLogged = await oauthReturn();
fillSettings();
drawLogin();
drawPrefState();
render();
cloudGo(justLogged); // accesso al cloud di KAIROS (se attivo), in sottofondo
if (justLogged) { document.querySelector('[data-tab=dash]').click(); sync(); }
else if (loggedIn()) prefs.sync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => watchUpdates(r, APP_VERSION)).catch(() => {});
// novità della versione (una volta per dispositivo); chi usava già l'app ha le impostazioni salvate
showNews(APP_VERSION, { existingUser: (() => { try { return !!localStorage.getItem('settings'); } catch { return false; } })() });
kvGet('lastSync').then(t => t && status('Ultima sincronizzazione: ' + new Date(t).toLocaleString('it-IT'))).then(autoSync);
