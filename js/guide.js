// Guida: i gruppi partono chiusi (si vede solo il titolo) e si aprono toccando il titolo.
// I link in alto (e quelli dentro il testo) aprono il gruppo e ci portano lì. La stessa logica vale per la
// pagina guida.html da sola e per la Guida dentro l'app (con il menu laterale).

import { ico } from './icons.js';
import { feelIco } from './readiness.js';
// Le emoji della guida diventano le icone KAIROS, le stesse dell'app.
const EMO = { '🎯': 'bersaglio', '📅': 'calendario', '🗓️': 'calendario', '📆': 'calendario', '📌': 'puntina', '📊': 'barre', '📈': 'trend', '🔋': 'batteria',
  '🏋️': 'manubrio', '⚡': 'fulmine', '🏆': 'coppa', '🏅': 'coppa', '🚴': 'bici', '⚙️': 'regolazioni', '🎉': 'stella', '💡': 'stella', '🌳': 'albero', '🏠': 'casa', '🗑': 'cestino',
  '🍌': 'borraccia', '📏': 'distanza', '⚖️': 'bilancia', '🚀': 'tachimetro', '📲': 'telefono', '📱': 'telefono', '💻': 'pc', '😴': 'luna', '💤': 'luna', '⛰️': 'monte', '⛰': 'monte',
  '🏃': 'corsa', '🚶': 'camminata', '👥': 'amici', '👯': 'amici', '👤': 'utente', '🔄': 'sync', '🔁': 'sync', '⚠️': 'avviso', '🗺️': 'mappa', '🔥': 'fiamma', '🏁': 'bandiera', '🕔': 'orologio', '🕑': 'orologio',
  '💬': 'fumetto', '🛌': 'letto', '🔮': 'previsione', '🛣️': 'strada', '🌡': 'termometro', '🦵': 'pedale', '📝': 'nota', '📖': 'nota', '☁️': 'kloud', '📨': 'busta', '🔐': 'occhio',
  '🔒': 'lucchetto', '🔍': 'lente', '🔎': 'lente', '❤️': 'cuore', '🫀': 'battito', '⏱️': 'crono', '⏱': 'crono', '⏸': 'pausa', '🔔': 'campana', '✈️': 'aereo', '🎈': 'mongolfiera', '🛰️': 'satellite',
  '📉': 'grafico', '🔬': 'analisi', '🧩': 'griglia', '🗂️': 'griglia', '🎨': 'tavolozza', '🔢': 'numeri', '🧮': 'numeri', '🚦': 'semaforo', '🧭': 'bussola', '👆': 'tocco', '👉': 'tocco',
  '🧱': 'blocchi', '🏷️': 'etichetta', '🔑': 'chiave', '🚧': 'avviso', '🧠': 'stella', '💪': 'batteria', '📍': 'luogo', '🔗': 'link', '💾': 'disco' };
const FACES = { '😫': 1, '😕': 2, '😐': 3, '🙂': 4, '😄': 5 };
const DOTS = { '🟢': '#1f9d55', '🟠': '#d98a00', '🔴': '#d64545', '🟣': '#7b3fbf' };
const EMO_RE = new RegExp(`(${[...Object.keys(EMO), ...Object.keys(FACES), ...Object.keys(DOTS)].map(k => k.replace(/\uFE0F/g, '')).sort((a, b) => b.length - a.length).join('|')})\uFE0F?`, 'gu');
const emoHtml = e => { const k = e.replace(/\uFE0F/g, ''), n = Object.keys(EMO).find(x => x.replace(/\uFE0F/g, '') === k);
  return n ? ico(EMO[n]) : FACES[k] ? feelIco(FACES[k]).replace('class="feel-ico"', 'class="ki"') : DOTS[k] ? `<i class="vd" style="--c:${DOTS[k]}"></i>` : e; };
function kairosIcons(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) { EMO_RE.lastIndex = 0; if (EMO_RE.test(n.nodeValue)) list.push(n); }
  for (const n of list) {
    const span = document.createElement('span');
    span.innerHTML = n.nodeValue.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(EMO_RE, emoHtml);
    n.replaceWith(...span.childNodes);
  }
}
const secOf = el => el?.closest?.('section.g') || null;

function setOpen(sec, open) {
  sec.classList.toggle('closed', !open);
  sec.querySelector(':scope > h2')?.setAttribute('aria-expanded', String(open));
}

// apre il gruppo che contiene l'elemento e lo porta sotto la barra in alto
export function guideGo(root, id, offset = () => 0) {
  const el = id && root.querySelector('#' + CSS.escape(id));
  if (!el) return false;
  const sec = secOf(el);
  if (sec) setOpen(sec, true);
  requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset()), behavior: 'auto' }));
  return true;
}

export function initGuide(root, { offset = () => 0 } = {}) {
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  kairosIcons(root);
  root.querySelectorAll('section.g').forEach(sec => {
    const h = sec.querySelector(':scope > h2');
    if (!h) return;
    h.classList.add('g-head');
    h.setAttribute('role', 'button');
    h.tabIndex = 0;
    h.insertAdjacentHTML('beforeend', '<span class="g-chev" aria-hidden="true"></span>');
    setOpen(sec, false);
    const toggle = () => setOpen(sec, sec.classList.contains('closed'));
    h.addEventListener('click', toggle);
    h.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
  // i link interni (#piano, #fattore-strada…) aprono il gruppo giusto
  root.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    if (id && guideGo(root, id, offset)) e.preventDefault();
  });
}
