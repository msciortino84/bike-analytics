// Guida: i gruppi partono chiusi (si vede solo il titolo) e si aprono toccando il titolo.
// I link in alto (e quelli dentro il testo) aprono il gruppo e ci portano lì. La stessa logica vale per la
// pagina guida.html da sola e per la Guida dentro l'app (con il menu laterale).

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
