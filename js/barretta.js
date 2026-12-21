// Barretta: al posto del fumetto, una linea verticale sul punto toccato e i valori nelle caselline sopra il grafico.
// Si scorre col dito o col mouse; lasciando tornano i valori di riposo (i = -1).
// view(i) → { day: testo sopra le caselline, boxes: [[etichetta, valore, colore], …] }
export function barretta(cfg, canvasId, view) {
  const box = document.getElementById(canvasId)?.closest('.chart');
  if (!box) return cfg;
  let rd = box.previousElementSibling;
  if (!rd?.classList.contains('bar-rd')) { rd = document.createElement('div'); rd.className = 'bar-rd'; box.before(rd); }
  rd.hidden = box.hidden;
  let cur = null;
  const show = i => {
    if (i === cur) return; cur = i;
    const v = view(i);
    rd.innerHTML = `<div class="bar-day">${v.day}</div><div class="pmc-leg" style="grid-template-columns:repeat(${v.boxes.length},1fr)">${v.boxes
      .map(([l, val, c]) => `<div class="pmc-box" style="--c:${c}"><span>${l}</span><b>${val}</b></div>`).join('')}</div>`;
  };
  show(-1);
  // Su iPhone, dopo il dito arrivano anche eventi del mouse simulati che riattiverebbero il punto: per un attimo si ignorano
  let touchAt = 0;
  const plug = { id: 'barretta',
    beforeEvent(c, a) {
      const n = a.event.native?.type || '';
      if (n.startsWith('touch')) touchAt = Date.now();
      else if (Date.now() - touchAt < 800) return false;
    },
    afterEvent(c, a) {
      const n = a.event.native?.type || '';
      if (a.event.type === 'mouseout' || n === 'touchend' || n === 'touchcancel') { c.setActiveElements([]); show(-1); a.changed = true; }
    },
    afterDatasetsDraw(c) {
      const act = c.getActiveElements(); if (!act.length) return;
      const x = act[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
      ctx.save(); ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#888';
      ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
    } };
  cfg.plugins = [...(cfg.plugins || []), plug];
  const o = cfg.options ||= {};
  o.events = ['mousemove', 'mouseout', 'touchstart', 'touchmove', 'touchend', 'touchcancel'];
  o.interaction = { mode: 'index', intersect: false };
  o.onHover = (e, els) => { if (els.length) show(els[0].index); };
  o.plugins = { ...o.plugins, legend: { display: false }, tooltip: { enabled: false } };
  return cfg;
}
