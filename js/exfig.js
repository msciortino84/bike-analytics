// Omini degli esercizi di forza: due pose (partenza tenue, arrivo piena) disegnate con angoli dei segmenti.
// Angoli in gradi: 0 = avanti (destra), 90 = su, -90 = giù, 180 = indietro. Ogni posa si appoggia da sola sul pavimento
// (il punto più basso tocca terra, salvo «up»); la seconda si allinea alla prima sul giunto «an».
const LEN = { t: 18, th: 13, sh: 13, ft: 5, ua: 10, fa: 9 };
const dir = (a, l) => [Math.cos(a * Math.PI / 180) * l, -Math.sin(a * Math.PI / 180) * l];
const add = (p, a, l) => { const d = dir(a, l); return [p[0] + d[0], p[1] + d[1]]; };
function joints(o) {
  const H = [0, 0], S = add(H, o.t, LEN.t), J = { H, S, Hd: add(S, o.hd ?? o.t, 6.5) };
  const leg = (th, sh, ft, k) => { if (th == null) return; const K = add(H, th, LEN.th), A = add(K, sh, LEN.sh);
    Object.assign(J, { ['K' + k]: K, ['A' + k]: A, ['T' + k]: add(A, ft ?? 0, LEN.ft) }); };
  const arm = (ua, fa, k) => { if (ua == null) return; const E = add(S, ua, LEN.ua); Object.assign(J, { ['E' + k]: E, ['W' + k]: add(E, fa, LEN.fa) }); };
  leg(o.th, o.sh, o.ft, ''); leg(o.th2, o.sh2, o.ft2, '2'); arm(o.ua, o.fa, ''); arm(o.ua2, o.fa2, '2');
  return J;
}
const shift = (J, dx, dy) => Object.fromEntries(Object.entries(J).map(([k, p]) => [k, [p[0] + dx, p[1] + dy]]));
const low = J => Math.max(...Object.entries(J).map(([k, p]) => p[1] + (k === 'Hd' ? 4.5 : 0)));
const seg = (J, a, b) => J[a] && J[b] ? `M${J[a][0].toFixed(1)} ${J[a][1].toFixed(1)}L${J[b][0].toFixed(1)} ${J[b][1].toFixed(1)}` : '';
const body = (J, cls) => `<g class="${cls}"><path d="${[['S', 'H'], ['S', 'E'], ['E', 'W'], ['H', 'K'], ['K', 'A'], ['A', 'T'], ['S', 'E2'], ['E2', 'W2'], ['H', 'K2'], ['K2', 'A2'], ['A2', 'T2']]
  .map(([a, b]) => seg(J, a, b)).join('')}"/><circle cx="${J.Hd[0].toFixed(1)}" cy="${J.Hd[1].toFixed(1)}" r="4.5"/></g>`;
// Attrezzi in grigio: sedia (s: x del bordo, h: altezza seduta), muro (x)
const chair = (x, h, w = 14, back = 'l') => `M${x} ${60 - h}h${back === 'l' ? -w : w}M${x} ${60 - h}V60M${x + (back === 'l' ? -w : w)} ${60 - h}V60M${x + (back === 'l' ? -w : w)} ${60 - h}v-14`;
const wall = x => `M${x} 14V60`;

const ST = { t: 90, th: -90, sh: -90, ua: -92, fa: -90 };                      // in piedi
const SQ = { t: 60, th: -8, sh: -112, ua: 0, fa: 0 };                          // squat
const PLK = { t: 172, hd: 180, th: -4, sh: -4, ft: -90, ua: -90, fa: -90 };     // plank a braccia tese
const PLF = { t: 175, hd: 180, th: -6, sh: -6, ft: -90, ua: -90, fa: 180 };     // plank sugli avambracci
const SUP = { t: 180, hd: 180, ua: 0, fa: 0 };                                 // a pancia in su
const PRN = { t: 180, hd: 180, th: 0, sh: 0, ft: 0, ua: 180, fa: 180 };        // a pancia in giù
const QUAD = { t: 178, hd: 180, th: -90, sh: 0, ft: 0, ua: -90, fa: -90 };      // a quattro zampe
const LAT = { t: 162, hd: 162, th: -18, sh: -18, ft: 0, ua: -90, fa: 180, ua2: -18, fa2: -18 }; // plank laterale
const FR = { t: 90, th: -100, sh: -90, ft: 180, th2: -80, sh2: -90, ft2: 0, ua: -110, fa: -95, ua2: -70, fa2: -85 }; // di fronte

const F = {
  'squat': [ST, SQ, 'A'],
  'squat con pausa 2″ in basso': [ST, SQ, 'A'],
  'squat bulgaro': [{ t: 88, th: -75, sh: -100, th2: -105, sh2: 175, ft2: 180, ua: -92, fa: -90 }, { t: 84, th: -15, sh: -100, th2: -112, sh2: 150, ft2: 180, ua: -92, fa: -90 }, 'A',
    (a, b) => chair(b.A2[0] + 4, 60 - b.A2[1] - 1.5, 14, 'l')],
  'affondi alternati': [ST, { t: 90, th: -12, sh: -90, th2: -118, sh2: -172, ft2: -95, ua: -92, fa: -90 }, 'H'],
  'affondi indietro': [ST, { t: 90, th: -12, sh: -90, th2: -118, sh2: -172, ft2: -95, ua: -92, fa: -90 }, 'A'],
  'step-up su una sedia': [{ t: 86, th: -10, sh: -140, th2: -95, sh2: -95, ft2: 0, ua: -92, fa: -90 }, { t: 90, th: -90, sh: -90, th2: -100, sh2: -150, ft2: -60, ua: -92, fa: -90, up: 15 }, 'A',
    (a, b) => `M${(a.A[0] - 5).toFixed(1)} 60V45H${(a.A[0] + 14).toFixed(1)}V60`],
  'ponte glutei': [{ ...SUP, th: 52, sh: -72 }, { ...SUP, t: 203, th: 22, sh: -80, ua: -15, fa: -5 }, 'A'],
  'ponte glutei a una gamba': [{ ...SUP, th: 52, sh: -72, th2: 52, sh2: 20 }, { ...SUP, t: 203, th: 22, sh: -80, th2: 22, sh2: 22, ft2: 70, ua: -15, fa: -5 }, 'A'],
  'ponte glutei con pausa 3″ in alto': [{ ...SUP, th: 52, sh: -72 }, { ...SUP, t: 203, th: 22, sh: -80, ua: -15, fa: -5 }, 'A'],
  'plank': [null, PLF],
  'plank con tocco alla spalla': [PLK, { ...PLK, ua2: -40, fa2: 160 }, 'W'],
  'plank alzando una gamba alla volta': [PLF, { ...PLF, th2: 6, sh2: 6, ft2: -90 }, 'W'],
  'sedia al muro': [null, { t: 90, th: 0, sh: -90, ua: -90, fa: -90 }, 'H', (a, b) => wall(b.S[0] - 3)],
  'squat jump leggeri': [SQ, { t: 90, th: -90, sh: -90, ft: -55, ua: 60, fa: 75, up: 8 }, 'A'],
  'squat a metà, lenti': [ST, { t: 72, th: -45, sh: -112, ua: 0, fa: 0 }, 'A'],
  'dead bug': [{ ...SUP, th: 90, sh: 0, ft: 0, ua: 90, fa: 90 }, { ...SUP, th: 90, sh: 0, ft: 0, ua: 90, fa: 90, th2: 8, sh2: 8, ft2: 80, ua2: 172, fa2: 172 }, 'H'],
  'hollow hold': [null, { t: 165, hd: 160, th: 18, sh: 18, ft: 60, ua: 170, fa: 172 }],
  'bird dog': [QUAD, { ...QUAD, ua2: 172, fa2: 172, th2: 2, sh2: 2, ft2: -80 }, 'W'],
  'calf raise a una gamba': [{ ...ST, th2: -100, sh2: -170, ft2: -80 }, { ...ST, ft: -55, th2: -100, sh2: -170, ft2: -80 }, 'T'],
  'calf raise': [ST, { ...ST, ft: -55 }, 'T'],
  'affondi laterali': [{ ...FR, th: -110, sh: -110, th2: -70, sh2: -70 }, { ...FR, t: 85, th: -150, sh: -150, ft: 180, th2: -25, sh2: -95, ua: -60, fa: 0, ua2: -60, fa2: 0 }, 'A'],
  'affondo laterale con pausa': [{ ...FR, th: -110, sh: -110, th2: -70, sh2: -70 }, { ...FR, t: 85, th: -150, sh: -150, ft: 180, th2: -25, sh2: -95, ua: -60, fa: 0, ua2: -60, fa2: 0 }, 'A'],
  'affondi incrociati': [ST, { t: 90, th: -12, sh: -90, th2: -112, sh2: -168, ft2: -95, ua: -40, fa: 0 }, 'A'],
  'mountain climber': [PLK, { ...PLK, th2: -150, sh2: -70, ft2: -90 }, 'W'],
  'mountain climber lenti': [PLK, { ...PLK, th2: -150, sh2: -70, ft2: -90 }, 'W'],
  'skater': [null, { t: 68, th: -62, sh: -112, th2: -125, sh2: -165, ft2: -120, ua: -25, fa: -5, ua2: -145, fa2: -170 }],
  'push-up': [PLK, { ...PLK, t: 177, th: -2, sh: -2, ua: -35, fa: -120 }, 'T'],
  'push-up con pausa in basso': [PLK, { ...PLK, t: 177, th: -2, sh: -2, ua: -35, fa: -120 }, 'T'],
  'push-up a mani strette': [PLK, { ...PLK, t: 177, th: -2, sh: -2, ua: -50, fa: -125 }, 'T'],
  'plank laterale': [{ ...LAT, t: 172, hd: 165, th: -4, sh: -2 }, LAT, 'T'],
  'plank laterale con gamba alzata': [LAT, { ...LAT, th2: 8, sh2: 8, ft2: 0 }, 'T'],
  'plank laterale con rotazione': [{ ...LAT, ua2: 90, fa2: 90 }, { ...LAT, ua2: -55, fa2: -160 }, 'T'],
  'superman': [PRN, { ...PRN, t: 168, hd: 165, th: 10, sh: 10, ft: 10, ua: 163, fa: 163 }, 'H'],
  'superman a braccia a y': [PRN, { ...PRN, t: 168, hd: 165, th: 10, sh: 10, ft: 10, ua: 150, fa: 150 }, 'H'],
  'superman alternato': [PRN, { ...PRN, t: 172, hd: 170, ua2: 165, fa2: 165, th2: 12, sh2: 12, ft2: 12 }, 'H'],
  'dip su una sedia': [{ t: 92, th: -2, sh: -90, ua: -105, fa: -92 }, { t: 98, th: 20, sh: -75, ua: -150, fa: -40 }, 'A', (a, b) => chair(a.W[0] + 1, 60 - a.W[1], 14, 'l')],
  'dip su una sedia, lenti': [{ t: 92, th: -2, sh: -90, ua: -105, fa: -92 }, { t: 98, th: 20, sh: -75, ua: -150, fa: -40 }, 'A', (a, b) => chair(a.W[0] + 1, 60 - a.W[1], 14, 'l')],
  'pike push-up': [{ t: -140, hd: -140, th: -65, sh: -65, ft: -70, ua: -130, fa: -135 }, { t: -150, hd: -125, th: -65, sh: -65, ft: -70, ua: -80, fa: -120 }, 'T'],
  'stacco a una gamba': [{ ...ST, th2: -98, sh2: -100 }, { t: 5, hd: 0, th: -85, sh: -95, th2: 178, sh2: 178, ft2: -90, ua: -90, fa: -90 }, 'A'],
  'equilibrio su una gamba': [null, { ...ST, th2: -20, sh2: -110, ft2: -20, ua: -40, fa: -40 }],
  'good morning': [{ ...ST, ua: 50, fa: 170 }, { t: 12, hd: 5, th: -80, sh: -100, ua: -28, fa: 92 }, 'A'],
  'plank inverso': [{ t: 110, hd: 100, th: 0, sh: 0, ft: 90, ua: -112, fa: -95 }, { t: 168, hd: 160, th: -8, sh: -8, ft: 90, ua: -90, fa: -90 }, 'T'],
  'jumping jack': [FR, { ...FR, th: -120, sh: -120, th2: -60, sh2: -60, ua: 135, fa: 110, ua2: 45, fa2: 70 }, 'H'],
  'burpee lenti': [{ t: 55, th: -10, sh: -110, ua: -75, fa: -90 }, PLK, 'W'],
  'corsa sul posto a ginocchia alte': [null, { t: 88, th: 0, sh: -95, ft: -40, th2: -95, sh2: -90, ua: -130, fa: 60, ua2: -40, fa2: 110 }],
};
function place(o) { const J = joints(o); return shift(J, 0, 60 - (o.up || 0) - low(J)); }
// SVG pronto per la spiegazione, o '' se l'esercizio non ha un omino
export function exFig(key) {
  const f = F[key]; if (!f) return '';
  const [pa, pb, an = 'H', prop] = f;
  let b = place(pb), a = pa && place(pa);
  if (a) { const k = a[an] && b[an] ? an : 'H'; b = shift(b, a[k][0] - b[k][0], 0); }
  const pts = [...Object.values(b), ...(a ? Object.values(a) : [])];
  const pr = prop ? prop(a || b, b) : '';
  const prx = [...pr.matchAll(/M(-?[\d.]+) /g)].map(m => +m[1]);
  const xs = pts.map(p => p[0]).concat(prx), ys = pts.map(p => p[1]);
  let x0 = Math.min(...xs) - 7, x1 = Math.max(...xs) + 7, y0 = Math.min(...ys) - 8, y1 = 63;
  // scala fissa (1 unità = 1,4 px) e altezza tagliata sul disegno: gli esercizi a terra non lasciano spazio vuoto sopra
  const w = Math.max(110, x1 - x0), h = Math.max(26, y1 - y0), cx = (x0 + x1) / 2, k = 1.4;
  x0 = cx - w / 2; y0 = y1 - h;
  return `<svg class="ex-fig" width="${Math.round(w * k)}" height="${Math.round(h * k)}" viewBox="${x0.toFixed(1)} ${y0.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" aria-hidden="true"><path class="ex-fl" d="M${(x0 + 2).toFixed(1)} 60H${(x0 + w - 2).toFixed(1)}"/>${pr ? `<path class="ex-pr" d="${pr}"/>` : ''}${a ? body(a, 'ex-a') : ''}${body(b, 'ex-b')}</svg>`;
}
export const exFigKeys = () => Object.keys(F);
