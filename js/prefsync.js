// Personalizzazioni uguali su tutti i dispositivi: le scelte fatte in KAIROS (schede, obiettivo,
// sensazioni, tema…) si salvano in un elemento PRIVATO dell'account intervals.icu, e ogni dispositivo
// collegato allo stesso account le ritrova. Per ogni voce vale la modifica più recente.
import { listCustomItems, getCustomItem, createCustomItem, putCustomItem } from './intervals.js';

const NAME = 'KAIROS – impostazioni (non modificare)';
const TYPE = 'FITNESS_CHART';
const DESC = 'Personalizzazioni dell\'app KAIROS (ordine delle schede, obiettivo, sensazioni…), sincronizzate tra i tuoi dispositivi. Non modificare né cancellare.';
// Voci del dispositivo da sincronizzare (in localStorage)
const KEYS = ['goal', 'feel', 'planEdits', 'wkOrig', 'dashCards', 'cardOrder', 'cardWidth', 'collapsed', 'theme', 'range', 'monthUnit',
  'pmcWk', 'wellBand', 'readyDet', 'actKind', 'efMode', 'tripFrom', 'tripTo', 'wellHide', 'pmcHide'];
const isKey = k => KEYS.includes(k) || /^dPwHide/.test(k);
// Elenchi per uscita o per giorno: al primo collegamento di un dispositivo si uniscono a quelli già salvati
const MAPS = ['feel', 'planEdits', 'wkOrig'];
const union = (a, b) => { try { return JSON.stringify({ ...JSON.parse(a), ...JSON.parse(b) }); } catch { return b; } };
// Campi dentro "settings" (chiave API, proxy, token e soglie lette da intervals restano sul dispositivo)
const SET_FIELDS = ['calOrder', 'yearGoal'];
const META = 'syncMeta', ITEM = 'syncItem';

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
    if (k.startsWith('settings.')) setSettings({ [k.slice(9)]: v == null ? null : JSON.parse(v) });
    else ls.set(k, v);
  }

  async function findItem(s) {
    const id = ls.get(ITEM);
    if (id) {
      try { return await getCustomItem(s, id); } catch (e) { if (e.status !== 404) throw e; ls.set(ITEM, null); }
    }
    const mine = (await listCustomItems(s) || []).filter(x => x.name === NAME).sort((a, b) => a.id - b.id)[0];
    if (mine) { ls.set(ITEM, String(mine.id)); return getCustomItem(s, mine.id); }
    return null;
  }
  const body = (d, t) => ({ name: NAME, description: DESC, type: TYPE, visibility: 'PRIVATE', hide_script: true, content: { kairos: { v: 1, d, t } } });

  // Confronta con intervals: scarica le voci più nuove, carica le proprie
  async function run({ keepalive = false } = {}) {
    if (!ready()) return;
    const s = getSettings();
    const local = markLocal();
    const item = await findItem(s);
    const rem = item?.content?.kairos || { d: {}, t: {} };
    const rd = rem.d || {}, rt = rem.t || {};
    let changed = [], push = !item;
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
      if (item) await putCustomItem(s, item.id, body(d, t), keepalive);
      else { const c = await createCustomItem(s, body(d, t)); if (c?.id) ls.set(ITEM, String(c.id)); }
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
