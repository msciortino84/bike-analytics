// Icone in stile KAIROS: solo contorno, tratto tondo, col gradiente dell'anello (verde → blu → viola → rosso → arancio).
// ico('cuore') → <svg class="ki">…</svg>; misura 1em, quindi segue il testo in cui sta.
// Ogni icona: d = tratto, p = punti pieni [cx, cy, r].
const I = {
  kloud: { d: 'M28 76H74A17 17 0 0 0 74 42A25 25 0 0 0 27 40A18 18 0 0 0 28 76Z' },
  grafico: { d: 'M12 14V86H88M24 66L42 44L56 56L82 28' },
  analisi: { d: 'M42 44m-28 0a28 28 0 1 0 56 0a28 28 0 1 0-56 0M24 50L34 40L44 48L58 32M62 64L86 88' },
  griglia: { d: 'M16 16h28v28h-28zM56 16h28v28h-28zM16 56h28v28h-28zM56 56h28v28h-28z' },
  tavolozza: { d: 'M50 12A38 38 0 1 0 50 88C58 88 61 81 57 75C53 69 57 62 65 62H74A14 14 0 0 0 88 48C88 28 70 12 50 12Z', p: [[32, 44, 6], [48, 28, 6], [68, 34, 6]] },
  numeri: { d: 'M40 14L32 86M70 14L62 86M18 36H86M14 64H82' },
  semaforo: { d: 'M38 8H62A8 8 0 0 1 70 16V84A8 8 0 0 1 62 92H38A8 8 0 0 1 30 84V16A8 8 0 0 1 38 8Z', p: [[50, 28, 7], [50, 50, 7], [50, 72, 7]] },
  bussola: { d: 'M50 50m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0M64 36L56 56L36 64L44 44Z' },
  tocco: { d: 'M50 50m-16 0a16 16 0 1 0 32 0a16 16 0 1 0-32 0M22 22A40 40 0 0 1 78 22M22 78A40 40 0 0 0 78 78', p: [[50, 50, 6]] },
  blocchi: { d: 'M12 86V62H30V86ZM30 86V38H48V86ZM48 86V52H66V86ZM66 86V24H84V86Z' },
  etichetta: { d: 'M14 14H50L88 52L52 88L14 50Z', p: [[34, 34, 6]] },
  chiave: { d: 'M32 50m-18 0a18 18 0 1 0 36 0a18 18 0 1 0-36 0M50 50H88M76 50V64M88 50V62' },
  luogo: { d: 'M50 90C30 66 20 52 20 38A30 30 0 0 1 80 38C80 52 70 66 50 90ZM50 38m-10 0a10 10 0 1 0 20 0a10 10 0 1 0-20 0' },
  link: { d: 'M44 30L52 22A16 16 0 0 1 78 48L70 56M56 70L48 78A16 16 0 0 1 22 52L30 44M40 60L60 40' },
  disco: { d: 'M18 14H70L86 30V86H18ZM32 14V34H62V14M32 86V60H68V86' },
  lampadina: { d: 'M50 12A26 26 0 0 0 34 58C38 62 40 66 40 72H60C60 66 62 62 66 58A26 26 0 0 0 50 12ZM40 82H60M44 90H56' },
  radar: { d: 'M50 10L85 30V70L50 90L15 70V30ZM50 28L68 40L62 66L36 62L32 40Z' },
  curva: { d: 'M12 14V86H88M20 20C26 56 42 72 86 76' },
  zone: { d: 'M14 20H40M14 38H64M14 56H86M14 74H52' },
  foglia: { d: 'M20 80C20 40 44 18 84 16C82 56 60 80 20 80ZM20 80L58 42' },
  scudo: { d: 'M50 10L82 22V48C82 68 68 82 50 90C32 82 18 68 18 48V22ZM36 50L46 60L64 40' },
  lista: { d: 'M34 26H86M34 50H86M34 74H86', p: [[16, 26, 6], [16, 50, 6], [16, 74, 6]] },
  amici: { d: 'M38 40m-14 0a14 14 0 1 0 28 0a14 14 0 1 0-28 0M12 84a26 26 0 0 1 52 0M70 32m-11 0a11 11 0 1 0 22 0a11 11 0 1 0-22 0M68 56a22 22 0 0 1 24 22' },
  utente: { d: 'M50 36m-16 0a16 16 0 1 0 32 0a16 16 0 1 0-32 0M20 86a30 30 0 0 1 60 0' },
  monte: { d: 'M8 84L38 30L54 56L66 40L92 84ZM31 43L38 50L45 43' },
  mappa: { d: 'M10 24L37 14L63 26L90 16V76L63 86L37 74L10 84ZM37 14V74M63 26V86' },
  strada: { d: 'M32 88L44 12M68 88L56 12M50 82V70M50 54V44M50 30V22' },
  calendario: { d: 'M14 24h72v62h-72zM14 42H86M32 14V30M68 14V30', p: [[32, 58, 5.5], [50, 58, 5.5], [68, 58, 5.5], [32, 74, 5.5], [50, 74, 5.5]] },
  bersaglio: { d: 'M50 50m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0M50 50m-20 0a20 20 0 1 0 40 0a20 20 0 1 0-40 0', p: [[50, 50, 7]] },
  barre: { d: 'M12 86H88M26 72V52M44 72V24M62 72V40M80 72V58' },
  borraccia: { d: 'M40 12H60M43 12V24Q30 30 30 44V80Q30 88 38 88H62Q70 88 70 80V44Q70 30 57 24V12M30 54H70' },
  bilancia: { d: 'M50 14V84M30 86H70M16 28H84M22 28L10 56Q22 68 34 56ZM78 28L66 56Q78 68 90 56Z' },
  cuore: { d: 'M50 84C22 64 8 48 12 32C16 16 38 12 50 30C62 12 84 16 88 32C92 48 78 64 50 84Z' },
  battito: { d: 'M50 84C22 64 8 48 12 32C16 16 38 12 50 30C62 12 84 16 88 32C92 48 78 64 50 84ZM20 50H38L44 40L52 60L58 50H80' },
  trend: { d: 'M14 76L38 50L54 64L84 30M62 30H84V52' },
  batteria: { d: 'M22 30H70A8 8 0 0 1 78 38V62A8 8 0 0 1 70 70H22A8 8 0 0 1 14 62V38A8 8 0 0 1 22 30ZM88 44V56M30 44V56M44 44V56' },
  pedale: { d: 'M84 50A34 34 0 1 1 70 22M70 8V24H86M50 50L64 70M56 74H74', p: [[50, 50, 7]] },
  telefono: { d: 'M40 12H60A8 8 0 0 1 68 20V80A8 8 0 0 1 60 88H40A8 8 0 0 1 32 80V20A8 8 0 0 1 40 12ZM45 76H55' },
  tablet: { d: 'M28 12H72A8 8 0 0 1 80 20V80A8 8 0 0 1 72 88H28A8 8 0 0 1 20 80V20A8 8 0 0 1 28 12ZM45 76H55' },
  pc: { d: 'M24 20H76A6 6 0 0 1 82 26V64H18V26A6 6 0 0 1 24 20ZM8 78H92' },
  orologio: { d: 'M50 50m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0M50 28V50L64 60' },
  crono: { d: 'M50 58m-30 0a30 30 0 1 0 60 0a30 30 0 1 0-60 0M50 58V40M42 14H58M50 14V26' },
  pausa: { d: 'M50 50m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0M40 36V64M60 36V64' },
  distanza: { d: 'M16 50H84M30 36L16 50L30 64M70 36L84 50L70 64M10 24V76M90 24V76' },
  fiamma: { d: 'M50 88C30 88 20 74 22 60C24 44 40 38 40 16C56 26 64 40 62 54C68 50 70 44 70 38C80 50 82 66 76 76C70 84 61 88 50 88Z' },
  fulmine: { d: 'M58 8L22 56H48L42 92L78 42H52Z' },
  tachimetro: { d: 'M14 74A38 38 0 1 1 86 74M50 62L68 38M30 60L22 64M70 60L78 64', p: [[50, 62, 6]] },
  coppa: { d: 'M30 14H70V36Q70 60 50 60Q30 60 30 36ZM30 22H16Q16 42 32 44M70 22H84Q84 42 68 44M50 60V76M34 86H66M40 76H60' },
  manubrio: { d: 'M24 30V70M12 40V60M76 30V70M88 40V60M24 50H76' },
  corsa: { d: 'M54 34L44 58L56 72L52 90M44 58L32 70L16 68M38 40L54 34L66 46L80 42', p: [[64, 18, 8]] },
  camminata: { d: 'M50 34L46 62L58 76L60 90M46 62L36 90M34 54L40 38L50 34L62 50L72 54', p: [[54, 18, 8]] },
  bici: { d: 'M24 66m-17 0a17 17 0 1 0 34 0a17 17 0 1 0-34 0M76 66m-17 0a17 17 0 1 0 34 0a17 17 0 1 0-34 0M24 66L40 38H66M40 38L52 66H24M52 66L66 38L76 66M34 28H48M62 26H72' },
  bandiera: { d: 'M20 90V12M20 16H80L68 34L80 52H20' },
  nota: { d: 'M28 10H62L78 26V82A8 8 0 0 1 70 90H28A8 8 0 0 1 20 82V18A8 8 0 0 1 28 10ZM60 10V28H78M34 50H64M34 66H56' },
  cestino: { d: 'M16 26H84M40 26V16H60V26M26 26L30 86H70L74 26M42 42V70M58 42V70' },
  lucchetto: { d: 'M28 44H72A6 6 0 0 1 78 50V82A6 6 0 0 1 72 88H28A6 6 0 0 1 22 82V50A6 6 0 0 1 28 44ZM34 44V32A16 16 0 0 1 66 32V44M50 60V72' },
  occhio: { d: 'M8 50Q50 6 92 50Q50 94 8 50Z', p: [[50, 50, 12]] },
  sync: { d: 'M82 42A33 33 0 0 0 22 34M18 58A33 33 0 0 0 78 66M22 16V34H40M78 84V66H60' },
  regolazioni: { d: 'M14 28H86M14 50H86M14 72H86', c: [[34, 28], [66, 50], [42, 72]] },
  fumetto: { d: 'M24 18H76A8 8 0 0 1 84 26V60A8 8 0 0 1 76 68H46L30 84V68H24A8 8 0 0 1 16 60V26A8 8 0 0 1 24 18ZM32 36H68M32 50H56' },
  foto: { d: 'M16 32H30L36 22H64L70 32H84A6 6 0 0 1 90 38V76A6 6 0 0 1 84 82H16A6 6 0 0 1 10 76V38A6 6 0 0 1 16 32ZM50 42A14 14 0 1 0 50.01 42Z' },
  divieto: { d: 'M50 50m-36 0a36 36 0 1 0 72 0a36 36 0 1 0-72 0M30 50H70' }, // divieto di accesso
  campana: { d: 'M26 70V46A24 24 0 0 1 74 46V70L84 78H16L26 70ZM42 88H58M50 14V22' },
  lente: { d: 'M42 42m-28 0a28 28 0 1 0 56 0a28 28 0 1 0-56 0M62 62L88 88' },
  spunta: { d: 'M50 50m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0M34 52L46 64L68 40' },
  stella: { d: 'M50 10Q54 46 90 50Q54 54 50 90Q46 54 10 50Q46 46 50 10Z' },
  letto: { d: 'M10 24V84M10 68H90V84M90 68V56Q90 46 80 46H44V68', p: [[28, 54, 9]] },
  previsione: { d: 'M10 76L32 52L48 62M60 50L68 42M78 34L88 26M10 88H90' },
  faccia: { d: 'M50 50m-40 0a40 40 0 1 0 80 0a40 40 0 1 0-80 0M36 38v8M64 38v8M33 60Q50 75 67 60' },
  luna: { d: 'M62 12A40 40 0 1 0 88 66A32 32 0 0 1 62 12Z' },
  casa: { d: 'M12 48L50 16L88 48M24 38V86H76V38M42 86V62H58V86' },
  albero: { d: 'M50 90V58M50 72L38 62M50 66L62 56M30 60Q12 58 16 42Q10 26 30 24Q34 8 52 12Q70 8 74 26Q92 30 86 46Q90 62 70 60Z' },
  termometro: { d: 'M42 62V20A8 8 0 0 1 58 20V62A16 16 0 1 1 42 62ZM50 72V40' },
  avviso: { d: 'M50 12L92 86H8ZM50 40V60', p: [[50, 72, 5]] },
  puntina: { d: 'M34 12H66M40 12V40L26 56H74L60 40V12M50 56V90' },
  busta: { d: 'M18 22H82A8 8 0 0 1 90 30V70A8 8 0 0 1 82 78H18A8 8 0 0 1 10 70V30A8 8 0 0 1 18 22ZM12 28L50 56L88 28' },
  aereo: { d: 'M50 10Q58 10 58 22V40L90 58V68L58 58V78L70 86V92L50 86L30 92V86L42 78V58L10 68V58L42 40V22Q42 10 50 10Z' },
  mongolfiera: { d: 'M50 10C28 10 16 26 18 42C20 58 38 68 42 74H58C62 68 80 58 82 42C84 26 72 10 50 10ZM42 74L40 82H60L58 74M40 82V90H60V82M50 10C40 24 40 58 46 74M50 10C60 24 60 58 54 74' },
  razzo: { d: 'M50 8Q72 26 66 66H34Q28 26 50 8ZM34 66L22 82L36 78M66 66L78 82L64 78M44 66L50 90L56 66M50 34m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0' },
  satellite: { d: 'M10 36H32V64H10ZM68 36H90V64H68ZM32 50H40M60 50H68M50 50m-10 0a10 10 0 1 0 20 0a10 10 0 1 0-20 0M50 40V28M40 18A14 14 0 0 1 60 18' },
  scatto: { d: 'M50 50m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0M44 32L62 50L44 68' },
};
// Il gradiente è uno solo per tutta la pagina (#kiG, in index.html): ogni icona lo richiama nelle proprie coordinate.
export const KI_DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><linearGradient id="kiG" gradientUnits="userSpaceOnUse" x1="10" y1="90" x2="90" y2="10"><stop offset="0" stop-color="#1f9d55"/><stop offset=".25" stop-color="#2f6fde"/><stop offset=".5" stop-color="#7b3fbf"/><stop offset=".75" stop-color="#d64545"/><stop offset="1" stop-color="#d98a00"/></linearGradient></defs></svg>';
if (typeof document !== 'undefined' && !document.getElementById('kiG')) document.body?.insertAdjacentHTML('afterbegin', KI_DEFS);
const U = 'url(#kiG)';
export function ico(name, cls = '') {
  const x = I[name]; if (!x) return '';
  return `<svg class="ki${cls ? ` ${cls}` : ''}" viewBox="0 0 100 100" aria-hidden="true">`
    + `<path d="${x.d}" fill="none" stroke="${U}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`
    + (x.p ? x.p.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${U}"/>`).join('') : '')
    + (x.c ? `<g style="fill:var(--card)" stroke="${U}" stroke-width="8">${x.c.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="9"/>`).join('')}</g>` : '')
    + '</svg>';
}
export const ICON_NAMES = Object.keys(I);
