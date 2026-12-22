// Personalizzazioni uguali su tutti i dispositivi: le scelte fatte in KAIROS (schede, obiettivo,
// sensazioni, tema…) si salvano in un elemento PRIVATO dell'account intervals.icu, e ogni dispositivo
// collegato allo stesso account le ritrova. Per ogni voce vale la modifica più recente.
import { listCustomItems, getCustomItem, createCustomItem, putCustomItem, deleteCustomItem } from './intervals.js';

const NAME = 'KAIROS – impostazioni (non modificare)';
const TYPE = 'FITNESS_CHART';
const DESC = 'Personalizzazioni dell\'app KAIROS, uguali su tutti i tuoi dispositivi. Non modificare né cancellare.';
// Voci del dispositivo da sincronizzare (in localStorage)
const KEYS = ['goal', 'feel', 'planEdits', 'wkOrig', 'dashCards', 'cardOrder', 'cardWidth', 'collapsed', 'theme', 'range', 'monthUnit',
  'pmcWk', 'wellBand', 'readyDet', 'actKind', 'efMode', 'efView', 'curveAll', 'tripFrom', 'tripTo', 'wellHide', 'pmcHide',
  'deloads', 'noDeloads', 'detailOrder', 'planIO', 'cloudHealth', 'frShare', 'gymRpe'];
const isKey = k => KEYS.includes(k) || /^dPwHide/.test(k);
// Elenchi per uscita o per giorno: al primo collegamento di un dispositivo si uniscono a quelli già salvati
const MAPS = ['feel', 'planEdits', 'wkOrig', 'planIO', 'gymRpe'];
const union = (a, b) => { try { return JSON.stringify({ ...JSON.parse(a), ...JSON.parse(b) }); } catch { return b; } };
// Campi dentro "settings" (chiave API, proxy, token e soglie lette da intervals restano sul dispositivo)
const SET_FIELDS = ['calOrder', 'yearGoal'];
const META = 'syncMeta', ITEM = 'syncItem';
// I dati stanno in fondo alla descrizione dell'elemento (intervals non conserva il contenuto dei grafici),
// compressi in una riga corta: "#KAIROS#z:" + deflate in base64. Si leggono anche quelli in chiaro delle versioni precedenti.
const MARK = '\n\n#KAIROS#';
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
// Forma compatta (senza perdere nulla, prima della compressione): ogni voce è [codice, ora, valore].
// Codice = posizione nell'elenco delle voci; ora = millisecondi dalla prima modifica, in base 36;
// valore = il JSON già "aperto" (niente virgolette ripetute) e le schede come numeri di posizione.
// ATTENZIONE: i codici sono la posizione in questo elenco e sono già salvati su intervals. L'elenco è fisso:
// una voce nuova si aggiunge SOLO in fondo (inserirla in mezzo sposta i codici e scambia i valori tra le voci).
const CODES = ['goal', 'feel', 'planEdits', 'wkOrig', 'dashCards', 'cardOrder', 'cardWidth', 'collapsed', 'theme', 'range', 'monthUnit',
  'pmcWk', 'wellBand', 'readyDet', 'actKind', 'efMode', 'efView', 'curveAll', 'tripFrom', 'tripTo', 'wellHide', 'pmcHide',
  'settings.calOrder', 'settings.yearGoal', 'deloads', 'noDeloads', 'detailOrder'];
for (const k of [...KEYS, ...SET_FIELDS.map(f => 'settings.' + f)]) if (!CODES.includes(k)) CODES.push(k); // voci nuove: in fondo
// Valori che non possono essere giusti (arrivati scambiati da una versione vecchia): si ignorano
const VALID = { 'settings.yearGoal': v => v == null || (typeof v === 'number' && v > 0), 'settings.calOrder': v => v == null || v === 'asc' || v === 'desc' };
const CARDS = ['kpis', 'workout', 'pmc', 'advice', 'year', 'radarPower', 'radarHr', 'well', 'week', 'month', 'curve', 'zones', 'cp', 'ef', 'dur', 'climb', 'trip', 'heat', 'rec'];
const cardIn = x => (CARDS.includes(x) ? CARDS.indexOf(x) : x), cardOut = x => (typeof x === 'number' ? CARDS[x] : x);
const SHAPE = { // voci con le schede: elenco di nomi, o nome → larghezza
  dashCards: [v => v.map(cardIn), v => v.map(cardOut)],
  cardOrder: [v => v.map(cardIn), v => v.map(cardOut)],
  cardWidth: [v => Object.entries(v).map(([k, w]) => [cardIn(k), w === 'half' ? 1 : w === 'full' ? 0 : w]), v => Object.fromEntries(v.map(([k, w]) => [cardOut(k), w === 1 ? 'half' : w === 0 ? 'full' : w]))],
};
function encVal(k, str) {
  if (str == null) return [null];
  try {
    const v = JSON.parse(str);
    if (JSON.stringify(v) !== str) return [str, 1]; // non è JSON "normale": si tiene il testo com'è
    const sh = SHAPE[k];
    if (sh) { const e = sh[0](v); if (JSON.stringify(sh[1](e)) === str) return [e, 2]; }
    return [v];
  } catch { return [str, 1]; }
}
function decVal(k, val, how) {
  if (how === 1) return val;
  if (val === null) return null;
  return JSON.stringify(how === 2 ? SHAPE[k][1](val) : val);
}
function compact({ d, t }) {
  const ks = Object.keys(t), base = Math.min(...ks.map(k => t[k]));
  return [2, base.toString(36), ...ks.map(k => { const c = CODES.indexOf(k); return [c >= 0 ? c : k, (t[k] - base).toString(36), ...encVal(k, d[k] ?? null)]; })];
}
function expand(a) {
  const base = parseInt(a[1], 36), d = {}, t = {};
  for (const [c, dt, val, how] of a.slice(2)) { const k = typeof c === 'number' ? CODES[c] : c; t[k] = base + parseInt(dt, 36); d[k] = decVal(k, val, how); }
  return { v: 1, d, t };
}
async function pack(o) {
  const json = JSON.stringify(Object.keys(o.t).length ? compact(o) : o);
  if (typeof CompressionStream === 'undefined') return json; // browser vecchio: in chiaro
  try { return 'z:' + b64(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'))).replace(/=+$/, ''); } catch { return json; }
}
async function unpack(txt) {
  let o;
  if (!txt.startsWith('z:')) o = JSON.parse(txt);
  else {
    let b = txt.slice(2); b += '='.repeat((4 - b.length % 4) % 4);
    const bin = Uint8Array.from(atob(b), c => c.charCodeAt(0));
    o = JSON.parse(new TextDecoder().decode(await pipe(bin, new DecompressionStream('deflate-raw'))));
  }
  return Array.isArray(o) && o[0] === 2 ? expand(o) : o;
}
async function readItem(it) {
  if (it?.content?.kairos?.t) return it.content.kairos;
  const tag = MARK.trim(), i = (it?.description || '').indexOf(tag);
  if (i >= 0) try { const o = await unpack(it.description.slice(i + tag.length).trim()); if (o?.t) return o; } catch { /* rovinata */ }
  return null;
}

const ls = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* pieno o bloccato */ } },
};
const readMeta = () => { try { return JSON.parse(ls.get(META)) || { base: {}, t: {} }; } catch { return { base: {}, t: {} }; } };

export function initPrefSync({ getSettings, setSettings, onApply, onState }) {
  let meta = readMeta(), timer = null, busy = null, applying = false;
  const saveMeta = () => ls.set(META, JSON.stringify(meta));
  const ready = () => { const s = getSettings(); return !!(s.token || s.apiKey); };

  // Valore attuale di ogni voce su questo dispositivo (stringa, o null se assente)
  function localDoc() {
    const d = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (isKey(k)) d[k] = ls.get(k); }
    for (const k of KEYS) if (!(k in d)) d[k] = null;
    const s = getSettings();
    for (const f of SET_FIELDS) d['settings.' + f] = s[f] == null ? null : JSON.stringify(s[f]);
    return d;
  }
  // Segna l'ora delle voci cambiate su questo dispositivo dall'ultimo confronto. Alla prima volta
  // le voci partono con ora 0: le scelte già salvate sugli altri dispositivi vincono su quelle di questo.
  function markLocal() {
    const d = localDoc(), now = Date.now(), first = !Object.keys(meta.base).length;
    for (const [k, v] of Object.entries(d)) if (v !== (meta.base[k] ?? null) || !(k in meta.base)) {
      meta.t[k] = !first && (k in meta.base || v != null) ? now : (meta.t[k] || 0);
      meta.base[k] = v;
    }
    saveMeta();
    return d;
  }
  const dirty = () => Object.entries(localDoc()).some(([k, v]) => v !== (meta.base[k] ?? null));
  function applyRemote(k, v) {
    if (k.startsWith('settings.')) {
      let val = null; try { val = v == null ? null : JSON.parse(v); } catch { return; }
      if (VALID[k] && !VALID[k](val)) val = null; // valore sbagliato: si torna al predefinito
      setSettings({ [k.slice(9)]: val });
    }
    else ls.set(k, v);
  }

  // L'elemento è uno solo per account: se per errore ce ne sono due (due dispositivi partiti insieme),
  // vale il più vecchio e gli altri si uniscono a questo e si cancellano.
  async function findItem(s) {
    const all = (await listCustomItems(s) || []).filter(x => x.name === NAME).sort((a, b) => a.id - b.id);
    if (!all.length) { ls.set(ITEM, null); return null; }
    // questo dispositivo usava un altro elemento: riparte come nuovo, e valgono le scelte dell'elemento principale
    const prev = ls.get(ITEM);
    if (prev && prev !== String(all[0].id)) { for (const k in meta.t) meta.t[k] = 0; saveMeta(); }
    ls.set(ITEM, String(all[0].id));
    const main = await getCustomItem(s, all[0].id);
    for (const x of all.slice(1)) {
      try {
        const o = await readItem(await getCustomItem(s, x.id)), m = (main.content ??= {}).kairos = (await readItem(main)) || { v: 1, d: {}, t: {} };
        // dal doppione si prende solo ciò che manca nel principale (gli elenchi si uniscono)
        for (const [k, t] of Object.entries(o?.t || {})) {
          if (!t || o.d[k] == null) continue;
          if (!m.t[k] || m.d[k] == null) { m.t[k] = t; m.d[k] = o.d[k]; main._merged = true; }
          else if (MAPS.includes(k)) { const u = union(o.d[k], m.d[k]); if (u !== m.d[k]) { m.d[k] = u; m.t[k] = Date.now(); main._merged = true; } }
        }
        await deleteCustomItem(s, x.id);
      } catch { /* si riprova la volta dopo */ }
    }
    return main;
  }
  const body = async (d, t) => ({ name: NAME, description: DESC + MARK + await pack({ v: 1, d, t }), type: TYPE, visibility: 'PRIVATE', hide_script: true, content: {} });

  // Confronta con intervals: scarica le voci più nuove, carica le proprie
  async function run({ keepalive = false } = {}) {
    if (!ready()) return;
    const s = getSettings();
    const local = markLocal();
    const item = await findItem(s);
    const rem = (await readItem(item)) || { d: {}, t: {} };
    const rd = rem.d || {}, rt = rem.t || {};
    let changed = [], push = !item || !!item._merged;
    // elemento ancora con i dati in chiaro (versione precedente): si riscrive compresso, così la descrizione si accorcia
    if (item && typeof CompressionStream !== 'undefined' && !(item.description || '').startsWith(DESC + MARK)) push = true; // formato vecchio: si riscrive compatto
    for (const k of new Set([...Object.keys(local), ...Object.keys(rd)])) {
      const lt = meta.t[k] || 0, r = rt[k] || 0;
      if (r > lt) { // più nuova sull'altro dispositivo
        let v = rd[k] ?? null, t = r;
        if (!lt && MAPS.includes(k) && v != null && local[k] != null) { v = union(local[k], v); if (v !== rd[k]) { t = Date.now(); push = true; } }
        if (v !== (local[k] ?? null)) { applying = true; applyRemote(k, v); applying = false; changed.push(k); }
        meta.base[k] = v; meta.t[k] = t;
      } else if (!lt && !r && local[k] != null && item) {
        // voce mai scelta su nessun dispositivo (o caricata senza ora dalla versione precedente):
        // vale il predefinito, come sul dispositivo che ha creato l'elemento
        if (MAPS.includes(k)) { // elenchi: si tengono e si condividono
          const v = rd[k] != null ? union(rd[k], local[k]) : local[k];
          if (v !== local[k]) { applying = true; applyRemote(k, v); applying = false; changed.push(k); }
          meta.base[k] = v; meta.t[k] = Date.now(); push = true;
        }
        else { applying = true; applyRemote(k, null); applying = false; changed.push(k); meta.base[k] = null; }
      } else if (lt > r || (lt === r && (rd[k] ?? null) !== (local[k] ?? null) && lt)) push = true;
    }
    saveMeta();
    if (push) {
      // chi crea l'elemento fissa tutte le sue scelte, anche quelle lasciate al predefinito
      if (!item) { const now = Date.now(); for (const k in meta.base) if (!meta.t[k]) meta.t[k] = now; saveMeta(); }
      const d = {}, t = {};
      for (const k of Object.keys(meta.base)) if (meta.t[k]) { d[k] = meta.base[k]; t[k] = meta.t[k]; } // solo voci con un'ora
      let saved;
      if (item) saved = await putCustomItem(s, item.id, await body(d, t), keepalive);
      else { saved = await createCustomItem(s, await body(d, t)); if (saved?.id) ls.set(ITEM, String(saved.id)); }
      // controllo: intervals deve aver conservato i dati, altrimenti non si dice "sincronizzato"
      if (!keepalive) {
        let back = await readItem(saved);
        if (!back && saved?.id) back = await readItem(await getCustomItem(s, saved.id));
        if (!back || Object.keys(t).some(k => back.t?.[k] !== t[k])) throw new Error('intervals non ha conservato le personalizzazioni');
      }
    }
    if (changed.length) onApply(changed);
    onState?.({ ok: true, at: Date.now() });
  }
  function sync(opts) {
    if (busy) { busy.again = true; return busy.p; }
    busy = { again: false };
    busy.p = run(opts).catch(e => { onState?.({ ok: false, error: e.message }); })
      .finally(() => { const again = busy.again; busy = null; if (again) sync(opts); });
    return busy.p;
  }
  // Dopo ogni modifica locale si carica entro pochi secondi
  const soon = () => { if (!ready()) return; clearTimeout(timer); timer = setTimeout(() => { timer = null; if (dirty()) sync(); }, 2500); };
  const origSet = Storage.prototype.setItem, origDel = Storage.prototype.removeItem;
  Storage.prototype.setItem = function (k, v) { origSet.call(this, k, v); if (this === localStorage && !applying && (isKey(k) || k === 'settings')) soon(); };
  Storage.prototype.removeItem = function (k) { origDel.call(this, k); if (this === localStorage && !applying && isKey(k)) soon(); };
  // Tornando sull'app si riprendono le modifiche degli altri dispositivi; uscendo si carica subito
  document.addEventListener('visibilitychange', () => {
    if (!ready()) return;
    if (document.visibilityState === 'visible') sync();
    else if (timer) { clearTimeout(timer); timer = null; if (dirty()) sync({ keepalive: true }); }
  });
  return { sync, forget: () => { ls.set(ITEM, null); ls.set(META, null); meta = { base: {}, t: {} }; } };
}
