import { roadCardHtml } from './road.js';
import { decEval, DEC_VI, DEC_COAST, hrAtPower, weightAt } from './metrics.js';
import { GOAL_TYPES, GOAL_STYLES, goalCheck, goalRef, hoursLoad, lastYearRef, HOURS_RAMP, HOURS_FULL, SAFE_RAMP, EASY_RAMP, cycleAvgOf, autoCycleInfo, noteCycleChange, yearMode, yearRows, seasonYear, yearProjection, YEAR_P, YEAR_W, YEAR_PCT, YEAR_BASE, roadF } from './plan.js';
import { ico } from './icons.js';
import { barretta } from './barretta.js';
// Analisi avanzate (scheda "Analisi"; ogni scheda si può portare in Dashboard dalle Impostazioni).
// CP e W′, efficienza aerobica, durabilità, pianificatore obiettivo (mostrato nella pagina Piano), anno a quadretti, record.
const D = 864e5;
const $ = id => document.getElementById(id);
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MONTHS_L = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const dShort = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: '2-digit' });
// Nomi dei colori nei testi scritti col colore vero del grafico
const cw = (t, c) => `<span class="cw" style="color:${c}">${t}</span>`;

// ---------- Modello CP a 2 parametri: lavoro = CP·t + W′, dai migliori sforzi tra 3 e 20 minuti ----------
// Come un test CP: si prova ogni coppia "sforzo breve + sforzo lungo"; valgono solo quelle la cui curva sta sopra tutti
// gli altri migliori sforzi (entrambi gli sforzi erano a tutta) e tra queste si tiene il CP più alto. Le durate non massimali (es. i 15–20′ di un test 3′+12′, presi col
// recupero) non tirano più giù la stima. Coppie con W′ fuori da 6–40 kJ scartate: di solito lo sforzo breve non era a tutta.
const CP_SECS = [180, 240, 300, 360, 420, 480, 600, 720, 900, 1200];
const CP_SHORT = [180, 240, 300, 360], CP_LONG = [600, 720, 900, 1200], WP_MIN = 6000, WP_MAX = 40000;
// dateOf (facoltativo): dall'id dell'uscita alla sua data. Tra coppie con CP quasi uguale (entro l'1%)
// si sceglie quella con i due sforzi più vicini nel tempo: stessa stima, ma da un solo momento di forma
export const CP_TIE = 0.01;
// maxGap (facoltativo, ms): scarta le coppie con i due sforzi più distanti di così (se le date sono note)
export function fitCP(curve, dateOf = null, maxGap = Infinity) {
  if (!curve) return null;
  const pairs = [];
  for (const s1 of CP_SHORT) for (const s2 of CP_LONG) {
    const p1 = curve[s1], p2 = curve[s2];
    if (!(p1 > 0 && p2 > 0) || s2 / s1 < 2.4) continue;
    const cp = (p2 * s2 - p1 * s1) / (s2 - s1), wp = (p1 - cp) * s1;
    if (!(cp > 0 && cp < p2 && wp >= WP_MIN && wp <= WP_MAX)) continue;
    // la curva del modello deve stare sopra tutti gli altri migliori sforzi (tolleranza 1%): se uno la supera,
    // uno dei due sforzi della coppia non era a tutta (es. i 4′ di un test 3′+12′ presi col recupero)
    if (CP_SECS.some(t => curve[t] > 0 && curve[t] > (cp + wp / t) * 1.01)) continue;
    pairs.push({ cp, wp, s1, p1: Math.round(p1), s2, p2: Math.round(p2), a1: curve._act?.[s1], a2: curve._act?.[s2] });
  }
  const gap = x => { const d1 = dateOf?.(x.a1), d2 = dateOf?.(x.a2); return d1 != null && d2 != null ? Math.abs(d2 - d1) : Infinity; };
  if (maxGap < Infinity) {
    const near = pairs.filter(x => gap(x) <= maxGap);
    return near.length ? near.sort((x, y) => y.cp - x.cp)[0] : null;
  }
  if (pairs.length) {
    const top = Math.max(...pairs.map(x => x.cp));
    return pairs.filter(x => x.cp >= top * (1 - CP_TIE)).sort((x, y) => gap(x) - gap(y) || y.cp - x.cp)[0];
  }
  // nessuna coppia credibile: retta su tutte le durate (il metodo di prima)
  const pts = CP_SECS.filter(s => curve[s] > 0).map(s => [s, curve[s]]);
  if (pts.length < 4) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[0] * p[1]);
  const mx = avg(xs), my = avg(ys);
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  const cp = num / den, wp = my - cp * mx;
  return cp > 0 && wp > 0 ? { cp, wp } : null;
}
const cpLbl = s => (s % 60 ? `${s}″` : `${s / 60}′`);
const cpFrom = f => (f?.s1 ? `da ${cpLbl(f.s1)} a ${f.p1} W e ${cpLbl(f.s2)} a ${f.p2} W` : 'dalla media di tutte le durate tra 3 e 20′');
// Come cpFrom, con il giorno di ciascuno sforzo (cliccabile: apre l'uscita) e i giorni che li separano
const CP_GAP = 21;
function cpFromDays(f, acts) {
  if (!f?.s1) return { html: cpFrom(f), gap: 0 };
  const find = id => (id ? acts.find(a => a.id === 'icu-' + id || a.id === id) : null);
  const x1 = find(f.a1), x2 = find(f.a2);
  const day = (x, extra = '') => (x ? ` <button type="button" class="cp-day" data-act="${x.id}">${new Date(x.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}${extra}</button>` : '');
  if (x1 && x1 === x2) return { html: `da ${cpLbl(f.s1)} a ${f.p1} W e ${cpLbl(f.s2)} a ${f.p2} W,${day(x1, ', stessa uscita')}`, gap: 0 };
  const gap = x1 && x2 ? Math.round(Math.abs(x2.date - x1.date) / D) : 0;
  return { html: `da ${cpLbl(f.s1)} a ${f.p1} W${day(x1)} e ${cpLbl(f.s2)} a ${f.p2} W${day(x2)}`, gap };
}

const rangeLbl = R => `${dShort(R.from)} → ${dShort(R.to)}`;

// L'ora migliore col cuore: FC media in quei 60′ rispetto alla soglia cardiaca. Sotto soglia c'era margine:
// si porta l'ora fino alla soglia con il rapporto watt/battito dell'atleta (NP e FC media delle uscite regolari
// di almeno 45′ nelle ultime 12 settimane). Correzione al massimo +10%: il cuore è meno preciso dei watt.
// Se l'ora (anche portata a soglia) resta sotto la stima, la stima viene da sforzi brevi ed è forse alta.
async function hourMargin(ctx, act, p60, est, day) {
  const lthr = ctx.settings.lthr; if (!lthr) return '';
  let st = act.streams;
  if (!st?.hr?.length && ctx.loadStreams) st = await ctx.loadStreams(act);
  const pw = st?.power || [], hr = st?.hr || [], tm = st?.time || [];
  if (pw.length < 1800 || hr.length !== pw.length || tm.length !== pw.length) return '';
  // la finestra di 60′ con la potenza media più alta (il tempo serve per le pause)
  const n = pw.length; let best = -1, bi = 0, be = 0, sum = 0, j = 0;
  for (let i = 0; i < n; i++) {
    sum += pw[i] || 0;
    while (tm[i] - tm[j] >= 3600) { sum -= pw[j] || 0; j++; }
    if (tm[i] - tm[j] >= 3590 && sum / (i - j + 1) > best) { best = sum / (i - j + 1); bi = j; be = i + 1; }
  }
  if (best < 0) return '';
  const win = hr.slice(bi, be).filter(v => v > 40), hrAvg = win.length > (be - bi) / 2 ? win.reduce((a, b) => a + b, 0) / win.length : null;
  if (!hrAvg) return '';
  const H = Math.round(hrAvg), bpm = `${H} bpm, soglia ${lthr}`, used = p60 >= est;
  // ⏱ = watt misurati nei 60′, ❤️ = quello che viene dal cuore
  const line = (t, c = '') => `<div class="cp-ln${c}">${t}</div>`;
  if (hrAvg >= 0.97 * lthr) return used ? line(`${ico('crono')} 60′ a tutta · ${ico('battito')} ${bpm}`) : line(`${ico('crono')} 60′ ${p60} W${day} · ${ico('battito')} già in soglia: stima alta`, ' warn');
  const since = Date.now() - 84 * D;
  const pts = ctx.acts.filter(a => a.date >= since && a.movingTime >= 2700 && (a.np || a.avgPower) > 0 && a.avgHr > 0).map(a => [a.avgHr, a.np || a.avgPower]);
  let slope = null;
  if (pts.length >= 6) {
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
    const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
    if (r > 0.3 && sxy > 0) slope = sxy / sxx;
  }
  if (!slope) return used ? line(`${ico('crono')} 60′ · ${ico('battito')} sotto soglia (${bpm}): FTP forse più alta`, ' good') : '';
  const fHr = Math.round(Math.min(p60 * 1.1, p60 + slope * (lthr - hrAvg)));
  if (used) return fHr > est + 2 ? line(`${ico('battito')} <b>Col cuore ~${fHr} W</b> (60′ a ${bpm})`, ' good') : '';
  return fHr < est - 5 ? line(`${ico('crono')} 60′ ${p60} W${day} · ${ico('battito')} ~${fHr} W: stima forse alta`, ' warn') : '';
}

// Stima di CP, W′ e FTP di un periodo (scheda CP e curva di potenza): la coppia di sforzi a tutta con i due sforzi entro
// 3 settimane; se nel periodo non c'è, il mese migliore del periodo; FTP stimata = 95% della CP, mai sotto i migliori 60′.
export async function cpEstimate(ctx, R) {
  // i mesi del periodo scelto (almeno gli ultimi 3, per avere comunque una tendenza)
  const end = new Date(R.to);
  const first = new Date(Math.min(R.from, new Date(end.getFullYear(), end.getMonth() - 2, 1).getTime()));
  const months = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 0), last = e >= end;
    months.push({ d, key: `r.${iso(d)}.${iso(last ? end : e)}`, past: !last && e.getTime() < sod(Date.now()),
      inR: new Date(d.getFullYear(), d.getMonth() + 1, 1) > R.from && d <= R.to });
  }
  const [curves, curP] = await Promise.all([Promise.all(months.map(m => ctx.getCurve(m.key, m.past))),
    ctx.getCurve(`r.${iso(R.from)}.${iso(R.to)}`, false)]);
  // data di ogni uscita (per scegliere, a parità di stima, la coppia di sforzi più vicini)
  const actDate = new Map(ctx.acts.map(a => [a.id, a.date]));
  const dateOf = id => (id ? actDate.get('icu-' + id) ?? actDate.get(id) : null);
  const fits = curves.map(c => fitCP(c, dateOf));
  // Mese poco affidabile: W′ molto sopra il solito insieme a una CP sotto il solito.
  // Succede quando nel mese ci sono sforzi brevi forti ma nessuno sforzo lungo al massimo.
  const med = a => { const v = a.filter(x => x != null).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const mWp = med(fits.map(f => f?.wp)), mCp = med(fits.map(f => f?.cp));
  const weak = fits.map(f => !!f && mWp && mCp && f.wp > mWp * 1.4 && f.cp < mCp);
  // Stima del periodo da un solo momento di forma: la coppia migliore con i due sforzi entro 3 settimane;
  // se nel periodo non c'è, il mese migliore del periodo (lì gli sforzi sono per forza vicini);
  // senza date (o senza mesi buoni) la coppia migliore del periodo come prima, con l'avviso di distanza
  let cur = fitCP(curP, dateOf, CP_GAP * D), curM = -1;
  if (!cur) {
    fits.forEach((f, i) => { if (months[i].inR && f?.s1 && !weak[i] && (curM < 0 || f.cp > fits[curM].cp)) curM = i; });
    cur = curM >= 0 ? fits[curM] : fitCP(curP, dateOf);
  }
  const p60 = curP?.[3600] > 0 ? Math.round(curP[3600]) : null, a60 = curP?._act?.[3600] || null;
  const estCp = cur ? Math.round(cur.cp * 0.95) : 0, est = cur || p60 ? Math.max(estCp, p60 || 0) : null;
  return { months, curves, curP, dateOf, fits, weak, cur, curM, p60, a60, estCp, est };
}

async function cpCard(ctx) {
  const R = ctx.R;
  // Grafico: i mesi del periodo scelto (almeno gli ultimi 3); stima del periodo come in cpEstimate
  const { months, curP, fits, weak, cur, curM, p60, a60 } = await cpEstimate(ctx, R);
  // l'ultimo mese con una stima buona: come stai adesso, se diverso dalla stima del periodo
  let nowI = -1;
  fits.forEach((f, i) => { if (months[i].inR && f?.s1 && !weak[i]) nowI = i; });
  const ftp = ctx.settings.ftp;
  // mesi mostrati solo per la tendenza (prima del periodo scelto): più sbiaditi
  const out = months.map(m => !m.inR), anyOut = out.some(Boolean);
  // se la stima del periodo è bassa: il mese recente (tra quelli nel grafico) con la stima più alta da una coppia di sforzi a tutta
  let lastI = -1;
  fits.forEach((f, i) => { if (f?.s1 && !weak[i] && (lastI < 0 || f.cp >= fits[lastI].cp)) lastI = i; });
  const lastTest = () => {
    if (lastI < 0 || (cur && fits[lastI].cp < cur.cp * 1.03)) return '';
    const f = fits[lastI], m = months[lastI].d;
    return `<div class="cp-ln">${ico('trend')} Miglior mese recente: <b>${MONTHS_L[m.getMonth()]}${m.getFullYear() !== new Date().getFullYear() ? ' ' + m.getFullYear() : ''}</b> · FTP ≈ ${Math.round(f.cp * 0.95)} W</div>`;
  };
  const short = (R.to - R.from) / D < 42;
  // l'ora a tutta è la misura diretta dell'FTP: la stima non scende mai sotto la miglior potenza di 60′ del periodo
  const act60 = a60 ? ctx.acts.find(a => a.id === 'icu-' + a60 || a.id === a60) : null;
  const dayOf = x => (x ? ` <button type="button" class="cp-day" data-act="${x.id}">${new Date(x.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</button>` : '');
  // da dove viene la stima, in una riga: «4′ 302 W 23 ott + 20′ 265 W 5 lug»
  const pairTxt = f => {
    if (!f?.s1) return 'media delle durate 3–20′';
    const find = id => (id ? ctx.acts.find(a => a.id === 'icu-' + id || a.id === id) : null), x1 = find(f.a1), x2 = find(f.a2);
    return `${cpLbl(f.s1)} ${f.p1} W${x1 === x2 ? '' : dayOf(x1)} + ${cpLbl(f.s2)} ${f.p2} W${dayOf(x2)}`;
  };
  let html = '';
  if (cur || p60) {
    const estCp = cur ? Math.round(cur.cp * 0.95) : 0, hour = p60 && p60 > estCp;
    const est = Math.max(estCp, p60 || 0), gap = cur ? cpFromDays(cur, ctx.acts).gap : 0;
    const L = [];
    if (hour) L.push(`<div class="cp-ln">${ico('crono')} Dai 60′: <b>${p60} W</b>${dayOf(act60)}${cur ? ` · 95% CP ${estCp} W` : ''}</div>`);
    const mName = i => MONTHS_L[months[i].d.getMonth()] + (months[i].d.getFullYear() !== new Date().getFullYear() ? ' ' + months[i].d.getFullYear() : '');
    // dal mese migliore: il mese dice già quando, le date dei due sforzi non servono (e la riga resta corta)
    if (cur) L.push(`<div class="cp-ln">${ico('batteria')} CP ${curM >= 0 ? `di <b>${mName(curM)}</b>: ${cpLbl(cur.s1)} ${cur.p1} W + ${cpLbl(cur.s2)} ${cur.p2} W` : `da ${pairTxt(cur)}`}</div>`);
    if (nowI >= 0 && nowI !== curM && Math.abs(fits[nowI].cp - (cur?.cp || 0)) > (cur?.cp || 0) * 0.03) L.push(`<div class="cp-ln">${ico('calendario')} Ultimo mese (${MONTHS_L[months[nowI].d.getMonth()].slice(0, 3)}): FTP ≈ ${Math.round(fits[nowI].cp * 0.95)} W</div>`);
    L.push('<div id="cpHr"></div>');
    if (gap > CP_GAP && curM < 0) L.push(`<div class="cp-ln warn">⚠ Sforzi a ${gap} giorni: stima poco affidabile</div>`);
    if (ftp && est > ftp * 1.03) L.push(`<div class="cp-ln good">↑ ${est - ftp} W sopra la tua FTP: aggiornala o fai un test</div>`);
    else if (ftp && est < ftp * 0.93) L.push('<div class="cp-ln warn">↓ Sotto la tua FTP: mancano sforzi a tutta 3–20′</div>');
    if (!cur?.s1 || (ftp && est < ftp * 0.93)) L.push(lastTest());
    if (short) L.push('<div class="cp-ln">Periodo breve: serve uno sforzo a tutta 3–20′</div>');
    html = `<div class="ana-nums">${cur ? `<div><b>${Math.round(cur.cp)} W</b><span>CP</span></div>
      <div><b>${(cur.wp / 1000).toFixed(1)} kJ</b><span>W′ <i>riserva</i></span></div>` : ''}
      <div><b>${est} W</b><span>FTP stimata${ftp ? ` <i>Impostata ${ftp} W</i>` : ''}</span></div></div>
      <div class="cp-lns">${L.join('')}</div>`;
  } else html = '<div class="cp-lns"><div class="cp-ln warn">Nessuno sforzo a tutta 3–20′: allarga il periodo</div>' + lastTest() + '</div>';
  $('cpInfo').innerHTML = html + `<div class="cp-leg"><span><i class="l"></i>CP</span>${weak.some(Boolean) ? '<span><i class="o"></i>mese incerto</span>' : ''}${anyOut ? '<span><i class="f"></i>prima del periodo</span>' : ''}<span><i class="b"></i>W′ kJ (a destra)</span>${ftp ? '<span><i class="d"></i>FTP</span>' : ''}</div>`;
  $('cpInfo').querySelectorAll('.cp-day').forEach(btn => {
    btn.onclick = () => { const a = ctx.acts.find(x => x.id === btn.dataset.act); if (a) ctx.openDetail(a); };
  });
  // col cuore: se l'ora era sotto la soglia cardiaca c'era margine (dai dati dell'atleta: watt per battito)
  if (p60 && act60) hourMargin(ctx, act60, p60, Math.max(cur ? Math.round(cur.cp * 0.95) : 0, p60), dayOf(act60)).then(h => {
    const el = $('cpHr'); if (!el || !h) return;
    el.outerHTML = h;
    $('cpInfo').querySelectorAll('.cp-day').forEach(btn => { btn.onclick = () => { const a = ctx.acts.find(x => x.id === btn.dataset.act); if (a) ctx.openDetail(a); }; });
  }).catch(() => {});
  $('cpHelp').innerHTML = `<details class="ana-help"><summary>Come leggerla</summary>
    <p><b>CP</b> è la potenza che sostieni a lungo: il tuo motore aerobico, molto vicino all'FTP. <b>W′</b> è la riserva, in kJ, da spendere <i>sopra</i> la CP: scatti, strappi, cambi di ritmo. Esempio: con CP 250 W e W′ 20 kJ, a 300 W svuoti la riserva in circa 6–7 minuti, a 350 W in poco più di 3.</p>
    <p><b>FTP stimata</b> ≈ 95% della CP, ma mai sotto i tuoi <b>migliori 60′</b> del periodo: un'ora tenuta è già una misura diretta dell'FTP. Se quei 60′ li hai fatti con il cuore sotto la tua soglia (FC di soglia nelle impostazioni), compare anche una stima <b>col cuore</b>: porta i 60′ fino alla soglia con i watt per battito delle tue uscite delle ultime 12 settimane, al massimo +10%. Se invece i tuoi migliori 60′, anche portati a soglia col cuore, restano sotto la stima, la riga ${cw('arancione', 'var(--ok)')} ti avvisa: «stima alta» se il cuore era già in soglia (60′ a tutta), «stima forse alta» se il valore viene dal cuore (quei 60′ potevano non essere a tutta): la CP viene da sforzi brevi che non reggi per un'ora. È indicativa: caldo, stanchezza e deriva cardiaca spostano il cuore.</p><p><b>Da un solo momento di forma</b>: per i numeri in alto KAIROS usa solo coppie di sforzi a non più di 3 settimane l'una dall'altra. Se nel periodo non ce ne sono prende il <b>mese migliore</b> del periodo («CP di luglio»). La riga <b>${ico('calendario')} Ultimo mese</b> compare quando come stai adesso è diverso di oltre il 3%. Senza le date degli sforzi resta la coppia migliore, con l'avviso <b>⚠ Sforzi a N giorni</b>. Se supera la FTP impostata di oltre il 3% (messaggio ${cw('verde', 'var(--good)')}) aggiornala o fai un test: le tue zone sono troppo basse.</p>
    <p><b>Messaggio ${cw('arancione', 'var(--ok)')}</b>: quasi sempre significa che nel periodo <i>non hai fatto sforzi al massimo</i> tra 3 e 20 minuti, non che sei peggiorato. Senza uno sforzo vero la stima esce bassa.</p>
    <p><b>Grafico</b>: guarda i <b>picchi</b> della linea, che dicono quanto vali; le valli sono spesso mesi di solo fondo o di pausa. Le barre chiare sono la W′ del mese: alte = più esplosivo, basse con CP alta = passista.</p>
    <p><b>Per una stima affidabile</b> allarga il periodo a 3–6 mesi e ogni tanto fai uno sforzo al massimo di 3–5 minuti e uno di 12–20 minuti.</p>
  </details>`;
  // barretta: senza tocco l'ultimo mese
  const cpLab = months.map(m => `${MONTHS[m.d.getMonth()]} ${m.d.getFullYear()}`);
  ctx.chart('cpChart', barretta({
    type: 'line',
    data: { labels: months.map(m => MONTHS[m.d.getMonth()] + (months.length > 12 ? ` ${String(m.d.getFullYear()).slice(2)}` : '')), datasets: [
      { label: 'CP', data: fits.map(f => f ? Math.round(f.cp) : null), borderColor: '#7b3fbf', backgroundColor: '#7b3fbf', spanGaps: true, tension: .3, order: 1,
        pointRadius: weak.map(w => (w ? 4 : 3)),
        pointBackgroundColor: weak.map((w, i) => (w ? 'transparent' : out[i] ? '#7b3fbf55' : '#7b3fbf')),
        pointBorderColor: weak.map((w, i) => (out[i] ? '#7b3fbf55' : w ? '#7b3fbf88' : '#7b3fbf')),
        segment: { borderDash: c => (weak[c.p0DataIndex] || weak[c.p1DataIndex] ? [4, 4] : undefined),
          borderColor: c => (out[c.p0DataIndex] || out[c.p1DataIndex] ? '#7b3fbf40' : weak[c.p0DataIndex] || weak[c.p1DataIndex] ? '#7b3fbf66' : undefined) } },
      ...(ftp ? [{ label: 'FTP impostata', data: months.map(() => ftp), borderColor: '#8888', borderDash: [4, 4], pointRadius: 0, borderWidth: 1, order: 2 }] : []),
      // W′: barre leggere sullo sfondo, con la sua scala a destra
      { type: 'bar', label: 'W′', yAxisID: 'y2', data: fits.map(f => f ? +(f.wp / 1000).toFixed(1) : null), backgroundColor: weak.map((w, i) => (w || out[i] ? '#7b3fbf0a' : '#7b3fbf1f')), borderColor: weak.map((w, i) => (out[i] ? '#7b3fbf22' : w ? '#7b3fbf33' : '#7b3fbf55')), borderWidth: 1, borderRadius: 4, barPercentage: .6, order: 3 },
    ] },
    options: {
      scales: { x: { ticks: { maxTicksLimit: 12 } }, y: { grace: '8%', ...(ftp ? { suggestedMax: ftp + 10 } : {}) },
        y2: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { color: '#7b3fbf99', callback: v => `${v} kJ`, maxTicksLimit: 5 } } } },
  }, 'cpChart', i => { const k = i < 0 ? months.length - 1 : i, f = fits[k];
    return { day: `<b>${cpLab[k]}</b>${out[k] ? ' · prima del periodo, solo per la tendenza' : weak[k] ? ' · stima poco affidabile: mancano sforzi al massimo di 12–20′' : f?.s1 ? ` · ${cpFrom(f)}` : ''}`,
      boxes: [['CP', f ? `${Math.round(f.cp)} W` : '–', '#7b3fbf'], ['W′', f ? `${(f.wp / 1000).toFixed(1).replace('.', ',')} kJ` : '–', '#a17fd6'], ...(ftp ? [['FTP', `${ftp} W`, '#8891a0']] : [])] }; }));
}

// ---------- Curva di potenza del periodo (filtri in alto), a confronto con lo stesso periodo un anno prima ----------
// La curva intera di intervals (ogni durata, sulla scala dei tempi) più le uscite caricate da file. Sotto, FTP stimata e
// W′ con lo stesso calcolo della scheda CP (cpEstimate) e, per confronto, l'eFTP di intervals (basta un solo sforzo).
const PC_COL = '#7b3fbf', PC_COL2 = '#d6609a';
const tickLbl = s => (s < 60 ? `${s}s` : s < 3600 ? `${s / 60}′` : `${s / 3600}h`);
const secLbl = t => {
  const s = Math.round(t);
  if (s < 60) return `${s}″`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)}′${String(s % 60).padStart(2, '0')}″` : `${s / 60}′`;
  const m = Math.round((s % 3600) / 60);
  return `${Math.floor(s / 3600)}h${m ? String(m).padStart(2, '0') + '′' : ''}`;
};
// punti della curva: intervals + uscite da file; sempre non crescente; al massimo ~160 punti distribuiti sulla scala
function pcPoints(c, files) {
  const m = new Map();
  for (const k in c || {}) { const s = +k; if (s > 0 && c[k] > 0) m.set(s, [c[k], c._act?.[k] || null]); }
  for (const a of files) for (const k in a.curve || {}) { const s = +k, w = a.curve[k]; if (s > 0 && w > (m.get(s)?.[0] || 0)) m.set(s, [w, a.id]); }
  let pts = [...m].map(([s, [w, id]]) => ({ s, w, id })).sort((x, y) => x.s - y.s);
  for (let i = pts.length - 2; i >= 0; i--) if (pts[i].w < pts[i + 1].w) { pts[i].w = pts[i + 1].w; pts[i].id = pts[i + 1].id; }
  if (pts.length > 160) {
    const step = Math.log(pts[pts.length - 1].s / pts[0].s) / 150; let last = -Infinity;
    pts = pts.filter((p, i) => { const l = Math.log(p.s); if (i === pts.length - 1 || l - last >= step) { last = l; return true; } return false; });
  }
  return pts;
}
// watt a una durata qualsiasi (tra due punti, in proporzione sulla scala dei tempi); null oltre lo sforzo più lungo
function pcAt(pts, t) {
  if (!pts.length || t > pts[pts.length - 1].s * 1.001) return null;
  if (t <= pts[0].s) return pts[0];
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].s <= t) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], f = (Math.log(t) - Math.log(a.s)) / (Math.log(b.s) - Math.log(a.s));
  return { s: t, w: a.w + (b.w - a.w) * f, id: f < 0.5 ? a.id : b.id };
}
let pcSeq = 0;
export async function powerCurveCard(ctx) {
  const R = ctx.R, D1 = D;
  const my = ++pcSeq;
  const shiftY = t => { const d = new Date(t); d.setFullYear(d.getFullYear() - 1); return d.getTime(); };
  // un tasto: confronto con la curva di sempre (dalla prima uscita a oggi) al posto dell'anno scorso
  let ever = false;
  try { ever = localStorage.getItem('curveAll') === '1'; } catch { /* no */ }
  const first = ctx.acts.reduce((m, a) => Math.min(m, a.date), Date.now());
  const RC = ever ? { from: sod(first), to: sod(Date.now()) } : { from: shiftY(R.from), to: shiftY(R.to) };
  const [E, C] = await Promise.all([cpEstimate(ctx, R), cpEstimate(ctx, RC)]);
  if (ctx.stale?.() || my !== pcSeq) return; // nel frattempo è cambiato il periodo
  const files = r => ctx.acts.filter(a => a.source !== 'intervals' && a.curve && a.date >= r.from && a.date < r.to + D1);
  const P = pcPoints(E.curP, files(R)), Q = pcPoints(C.curP, files(RC));
  const name = ever ? 'Storica' : 'Anno prec.';
  if (!P.length) {
    $('curveInfo').innerHTML = '<p class="hint">Nessun dato di potenza nel periodo.</p>';
    $('curveFoot').innerHTML = '';
    ctx.chart('curveChart', { type: 'line', data: { datasets: [] } });
    return;
  }
  const xMax = Math.max(P[P.length - 1].s, Q.length ? Q[Q.length - 1].s : 0), wkg = ctx.settings?.weight;
  // il giorno dello sforzo, sempre con l'anno: toccandolo si apre l'uscita
  const dayOf = id => { const a = id ? ctx.acts.find(x => x.id === 'icu-' + id || x.id === id) : null;
    return a ? `<button type="button" class="cp-day" data-act="${String(a.id).replace(/"/g, '&quot;')}">${dShort(a.date)}</button>` : ''; };
  $('curveInfo').innerHTML = `<div class="pmc-leg ef-leg" id="curveLeg">${'<div class="pmc-box"><span></span><b>–</b><small class="pc-kg"></small><i></i></div>'.repeat(3)}</div>`
    + `<div class="pc-rg"><button type="button" class="pc-all${ever ? ' on' : ''}" aria-pressed="${ever}">Storica</button></div>`;
  $('curveInfo').querySelector('.pc-all').onclick = () => {
    try { localStorage.setItem('curveAll', ever ? '0' : '1'); } catch { /* ok */ }
    powerCurveCard(ctx).catch(e => console.error('powerCurveCard', e));
  };
  let sel = Math.min(300, xMax);
  const show = t => {
    sel = t;
    const p = pcAt(P, t), q = pcAt(Q, t), box = [...$('curveLeg').querySelectorAll('.pmc-box')];
    // i W/kg sotto i watt, col peso del giorno dello sforzo (l'ultimo registrato entro quel giorno; senza, il peso
    // attuale) e il peso usato accanto; il giorno dello sforzo va sotto il grafico, accanto al nome
    const kgOf = x => {
      if (!x) return '';
      const a = x.id ? ctx.acts.find(y => y.id === 'icu-' + x.id || y.id === x.id) : null;
      const k = weightAt(ctx.wellness, a ? a.date + D1 - 1 : Date.now(), wkg);
      return k ? `${(x.w / k.kg).toFixed(1).replace('.', ',')} W/kg · ${String(Math.round(k.kg * 10) / 10).replace('.', ',')} kg` : '';
    };
    const set = (k, lbl, v, sub, c, kg = '') => { box[k].style.setProperty('--c', c); box[k].querySelector('span').textContent = lbl; box[k].querySelector('.pc-kg').textContent = kg; box[k].querySelector('b').textContent = v; box[k].querySelector('i').innerHTML = sub; };
    set(0, 'Periodo', p ? `${Math.round(p.w)} W` : '–', '', PC_COL, kgOf(p));
    set(1, name, q ? `${Math.round(q.w)} W` : '–', '', PC_COL2, kgOf(q));
    const when = [...document.querySelectorAll('#curveFoot .pc-when')];
    if (when.length) [[p, P], [q, Q]].forEach(([x, X], k) => { when[k].innerHTML = x ? (x.id && dayOf(x.id) ? `sforzo del ${dayOf(x.id)}` : '') : X.length ? 'nessuno sforzo così lungo' : ''; });
    const d = p && q ? p.w - q.w : null, pct = d != null ? d / q.w * 100 : null, sg = x => (x >= 0 ? '+' : '−');
    set(2, 'Differenza', pct == null ? '–' : `${sg(pct)}${Math.abs(Math.round(pct))}%`, d == null ? '' : `${sg(d)}${Math.abs(Math.round(d))} W`,
      pct == null || Math.abs(pct) < 1 ? '#888' : pct > 0 ? '#1f9d55' : '#d64545');
  };
  $('curveFoot').onclick = e => { const b = e.target.closest('.cp-day'), a = b && ctx.acts.find(x => x.id === b.dataset.act); if (a) ctx.openDetail?.(a); };
  // Sotto il grafico: FTP stimata e W′ col calcolo della scheda CP; l'eFTP di intervals (modello a un parametro) solo per confronto
  const ef = !!(E.curP?._eftp || C.curP?._eftp), kj = X => (X.cur ? `${(X.cur.wp / 1000).toFixed(1)} kJ` : '–');
  const row = (col, lbl, X, pts) => `<span class="pc-nm"><i class="pc-dot" style="background:${col}"></i>${lbl}<small class="pc-when"></small></span>${!pts.length ? '<em>nessun dato</em>'
    : `<b>${X.est ? `${X.est} W` : '–'}</b><b>${kj(X)}</b>${ef ? `<span>${X.curP?._eftp ? `${X.curP._eftp} W` : '–'}</span>` : ''}`}`;
  $('curveFoot').innerHTML = `<div class="pc-tb${ef ? '' : ' pc-tb3'}"><span></span><span class="pc-h">FTP<br>stimata</span><span class="pc-h">W′</span>${ef ? '<span class="pc-h">eFTP</span>' : ''}${row(PC_COL, 'Periodo', E, P)}${row(PC_COL2, name, C, Q)}</div>`;
  show(sel);
  const ftp = ctx.settings?.ftp;
  const vline = { id: 'pcLine', afterDatasetsDraw(c) {
    const x = c.scales.x.getPixelForValue(sel), g = c.ctx, { top, bottom } = c.chartArea;
    g.save(); g.strokeStyle = '#8888'; g.lineWidth = 1; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke(); g.setLineDash([]);
    for (const [pts, col] of [[P, PC_COL], [Q, PC_COL2]]) { const v = pcAt(pts, sel); if (v) { g.fillStyle = col; g.beginPath(); g.arc(x, c.scales.y.getPixelForValue(v.w), 4, 0, 2 * Math.PI); g.fill(); } }
    // la durata scelta, in un'etichetta sopra la linea: la segue mentre scorri (dentro i bordi del grafico)
    const css = getComputedStyle(c.canvas), txt = secLbl(sel);
    g.font = `700 12px ${css.fontFamily}`;
    const w = g.measureText(txt).width + 14, h = 20, lx = Math.min(c.chartArea.right - w / 2, Math.max(c.chartArea.left + w / 2, x));
    g.fillStyle = css.getPropertyValue('--text').trim() || '#222'; g.beginPath(); g.roundRect(lx - w / 2, top - h - 4, w, h, 10); g.fill();
    g.fillStyle = css.getPropertyValue('--card').trim() || '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, lx, top - h / 2 - 4);
    g.restore();
  } };
  const TK = [1, 5, 15, 30, 60, 120, 300, 600, 1200, 3600, 7200, 14400, 28800].filter(v => v <= xMax * 1.05);
  ctx.chart('curveChart', {
    type: 'line', plugins: [vline],
    data: { datasets: [
      { label: 'Periodo', data: P.map(p => ({ x: p.s, y: Math.round(p.w) })), borderColor: PC_COL, backgroundColor: PC_COL + '1c', fill: true, borderWidth: 2, pointRadius: 0, cubicInterpolationMode: 'monotone' },
      { label: name, data: Q.map(p => ({ x: p.s, y: Math.round(p.w) })), borderColor: PC_COL2, borderWidth: 1.5, pointRadius: 0, cubicInterpolationMode: 'monotone' },
      ...(ftp ? [{ label: 'FTP', data: [{ x: 1, y: ftp }, { x: xMax, y: ftp }], borderColor: '#8891a0', borderDash: [5, 5], borderWidth: 1, pointRadius: 0 }] : []),
    ] },
    options: { parsing: false, normalized: true, layout: { padding: { top: 28 } }, interaction: { mode: 'nearest', axis: 'x', intersect: false },
      // col dito (o il mouse) si scorre la curva: la durata segue il dito, senza saltare da un punto all'altro
      onHover: (e, els, c) => {
        const a = c.chartArea; if (e.x == null || e.x < a.left || e.x > a.right) return;
        const t = Math.min(xMax, Math.max(1, c.scales.x.getValueForPixel(e.x)));
        if (Math.abs(Math.log(t / sel)) > 0.002) { show(t); c.draw(); }
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { type: 'logarithmic', min: 1, max: xMax, afterBuildTicks: a => { a.ticks = TK.map(v => ({ value: v })); },
        ticks: { callback: v => tickLbl(v), autoSkip: false, maxRotation: 0, font: { size: 10 } } },
        y: { grace: '5%', ticks: { callback: v => v } } } },
  });
}

// ---------- Efficienza aerobica: EF (NP ÷ FC) e disaccoppiamento delle uscite di fondo; FC a potenza di riferimento ----------
const cleanN = n => String(n ?? '').replace(/^(MyWhoosh\s*-\s*)?\d{4}-\d{2}-\d{2}\s*-?\s*/, (x, p) => (p ? 'MyWhoosh · ' : ''));
// Caldo: almeno 3 °C sopra la mediana delle tue uscite dei 90 giorni prima (rulli ed esterno separati, servono
// almeno 5 uscite con la temperatura). Ritorna { hot, base } o null se non si può dire.
function heatRef(acts) {
  const by = new Map([[true, []], [false, []]]);
  for (const a of acts) if (a.temp != null) by.get(!!a.indoor).push([a.date, a.temp]);
  return (a, t) => {
    if (t == null) return null;
    const xs = by.get(!!a.indoor).filter(([d]) => d < a.date && d >= a.date - 90 * D).map(x => x[1]).sort((x, y) => x - y);
    if (xs.length < 5) return null;
    const h = xs.length >> 1, base = xs.length % 2 ? xs[h] : (xs[h - 1] + xs[h]) / 2;
    return { hot: t >= base + 3, base };
  };
}
const degTxt = t => `${Math.round(t)} °C`;
// Grafico: linea tratteggiata sull'uscita scelta; le uscite col caldo hanno il punto rosso (HOT)
const selLine = get => ({ id: 'efLine', afterDatasetsDraw(c) {
  const i = get(); if (i == null) return;
  const pt = c.getDatasetMeta(0).data[i]; if (!pt) return;
  const { top, bottom } = c.chartArea, g = c.ctx;
  g.save(); g.strokeStyle = '#8888'; g.lineWidth = 1; g.setLineDash([3, 3]);
  g.beginPath(); g.moveTo(pt.x, top); g.lineTo(pt.x, bottom); g.stroke(); g.restore();
} });
const HOT = '#d64545';
// Sotto il grafico: le uscite del giorno toccato (ognuna apre il suo dettaglio) o un invito a toccare
function efList(ctx, rides, i, tag, onBack) {
  const el = $('efRides');
  if (i == null) el.innerHTML = '<span class="hint">Tocca un punto per vedere l’uscita</span>';
  else {
    const a = rides[i], day = startOfDayT(a.date), same = rides.filter(r => startOfDayT(r.date) === day);
    el.innerHTML = `<div class="ef-rh"><b>${dShort(a.date)}</b> · ${same.length > 1 ? `${same.length} uscite` : 'uscita'}${tag}<button type="button" class="ef-x" title="Torna al periodo">✕</button></div>` + same.map(r => `<button type="button" class="ef-ride" data-i="${rides.indexOf(r)}">${cleanN(r.name)} ›</button>`).join('');
  }
  const tap = e => {
    const b = e.target.closest('.ef-ride'); if (b) return ctx.openDetail?.(rides[+b.dataset.i]);
    if (e.target.closest('.ef-x')) onBack();
  };
  // su iPhone il primo tocco dopo aver scorso il grafico può non diventare un click: si apre già al rilascio del dito
  el.onpointerup = e => { if (e.pointerType !== 'mouse') { e.preventDefault(); tap(e); } };
  el.onclick = e => { if (!e.pointerType || e.pointerType === 'mouse') tap(e); };
}
function efCard(ctx) {
  const R = ctx.R;
  // Filtro Tutte / Indoor / Outdoor e vista EF / FC Z2 / FC Z3 (ricordati sul dispositivo)
  const pref = (k, d, ok) => { try { const v = localStorage.getItem(k); return ok.includes(v) ? v : d; } catch { return d; } };
  const mode = pref('efMode', 'all', ['all', 'in', 'out']), view = pref('efView', 'ef', ['ef', 'z2', 'z3']);
  for (const [id, cur, attr] of [['efMode', mode, 'm'], ['efView', view, 'v']])
    $(id).querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset[attr] === cur);
      b.onclick = () => { try { localStorage.setItem(id, b.dataset[attr]); } catch { /* ok */ } efCard(ctx); };
    });
  const heat = heatRef(ctx.acts);
  if (view !== 'ef') return fcView(ctx, mode, view, heat);
  const rides = ctx.acts.filter(a => a.ef > 0 && a.date >= R.from && a.date < R.to + D && (a.movingTime || 0) >= 2700 && (a.ifactor ?? 1) <= 0.85
    && (mode === 'all' || (mode === 'in') === !!a.indoor))
    .sort((a, b) => a.date - b.date);
  const kind = mode === 'in' ? ' indoor' : mode === 'out' ? " all'aperto" : '';
  if (rides.length < 3) {
    $('efInfo').innerHTML = `<p class="hint">Nel periodo ${rangeLbl(R)} ci sono meno di 3 uscite di fondo${kind} (≥ 45 min, IF ≤ 0,85) con potenza e battito: allarga il periodo${mode !== 'all' ? ' o scegli Tutte' : ''}.</p>`;
    $('efAt').textContent = ''; $('efRides').innerHTML = '';
    ctx.chart('efChart', { type: 'line', data: { labels: [], datasets: [] } });
    return;
  }
  const roll = rides.map((_, i) => avg(rides.slice(Math.max(0, i - 5), i + 1).map(a => a.ef)));
  // Tendenza: retta dei minimi quadrati sull'EF delle uscite (non serve avere dati in tutte e due le metà)
  const x0 = rides[0].date, xs = rides.map(a => (a.date - x0) / D), ys = rides.map(a => a.ef);
  const mx = avg(xs), my = avg(ys), sxx = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
  const slope = sxx ? xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0) / sxx : 0;
  const span = xs[xs.length - 1], fit = xs.map(x => my + slope * (x - mx));
  const ch = span >= 14 && rides.length >= 5 ? slope * span / my * 100 : null;
  const wk = Math.max(1, Math.round(span / 7));
  const ev = new Map(rides.map(a => [a, decEval(a)]));
  const decs = rides.filter(a => ev.get(a)?.ok).map(a => Math.abs(a.decoupling));
  const nNo = rides.filter(a => ev.get(a) && !ev.get(a).ok).length;
  const dAvg = avg(decs), dOk = decs.filter(x => x < 5).length;
  const hot = rides.map(a => !!heat(a, a.temp)?.hot);
  // Verdetto in due righe: motore (EF) e resistenza (disaccoppiamento)
  const eng = ch == null ? ['', '→', 'Motore: servono almeno 5 uscite su 2 settimane per vedere la tendenza.']
    : ch >= 2 ? ['good', '↑', `Motore in crescita: +${ch.toFixed(0)}% di watt a parità di battito in ${wk} settimane.`]
    : ch <= -2 ? ['warn', '↓', `Motore in calo: ${ch.toFixed(0)}% in ${wk} settimane (fatica, caldo o poco fondo).`]
    : ['', '→', `Motore stabile nelle ultime ${wk} settimane (${ch >= 0 ? '+' : ''}${ch.toFixed(1)}%).`];
  const r = decs.length >= 3 ? dOk / decs.length : null;
  const res = r == null ? ['', '·', 'Resistenza: servono almeno 3 uscite regolari (VI ≤ 1,08, poche soste) per giudicarla.']
    : r >= 0.7 ? ['good', '✓', `Resistenza buona: il battito resta stabile in ${dOk} uscite regolari su ${decs.length}.`]
    : r >= 0.4 ? ['', '~', `Resistenza discreta: battito stabile in ${dOk} uscite regolari su ${decs.length}. Allunga il fondo.`]
    : ['warn', '!', `Resistenza da costruire: il battito sale nel finale in ${decs.length - dOk} uscite regolari su ${decs.length}.`];
  const note = [eng, res].map(([c, i, t]) => `<div class="ana-note ${c}"><b>${i}</b> ${t}</div>`).join('');
  // Niente fumetto: tre caselline con i valori del periodo; toccando un punto mostrano quelli dell'uscita,
  // la data va nell'angolo e sotto il grafico le uscite di quel giorno, ognuna apre il suo dettaglio
  const efAvg = avg(rides.map(a => a.ef)), lastI = rides.length - 1;
  $('efInfo').innerHTML = `${note}<div class="pmc-leg ef-leg" id="efLeg">
    <div class="pmc-box" style="--c:#1f9d55"><span>EF</span><b>–</b><i></i></div>
    <div class="pmc-box" style="--c:#d98a00"><span>Disaccopp.</span><b>–</b><i></i></div>
    <div class="pmc-box" style="--c:#2f6fde"><span>Media 6</span><b>–</b><i></i></div></div>
    <div class="hint">Punti: singole uscite, ${cw('verdi', '#1f9d55')} se il disaccoppiamento è sotto il 5%, ${cw('arancio', '#d98a00')} se sopra, ${cw('grigi', '#888')} se non valutabile (VI oltre ${String(DEC_VI).replace('.', ',')} o almeno ${DEC_COAST}% del tempo a pedali fermi: troppi saliscendi o soste)${mode === 'all' ? "; ■ indoor, ● all'aperto" : ''}${hot.some(Boolean) ? `; bordo ${cw('rosso', HOT)} = caldo (almeno 3 °C sopra il tuo solito)` : ''}. Linea ${cw('blu', '#2f6fde')}: media delle ultime 6; tratteggio: tendenza (sale = stai migliorando). Sui rulli il caldo alza il disaccoppiamento: confronta Indoor e Outdoor.</div>`;
  const decTxt = a => { const e = ev.get(a); return !e ? '–' : e.ok ? `${Math.abs(a.decoupling).toFixed(1)}%` : 'n.v.'; };
  let efSel = null;
  const efShow = i => {
    efSel = i;
    const box = [...$('efLeg').querySelectorAll('.pmc-box')], set = (k, v, sub) => { box[k].querySelector('b').textContent = v; box[k].querySelector('i').textContent = sub; };
    if (i == null) {
      set(0, efAvg.toFixed(2), 'medio periodo');
      set(1, dAvg != null ? dAvg.toFixed(1) + '%' : '–', decs.length ? `${dOk}/${decs.length} sotto 5%` : nNo ? 'non valutabile' : '');
      set(2, roll[lastI].toFixed(2), 'ultime 6');
      $('efAt').innerHTML = `<b>${rides.length}</b> uscite di fondo`;
      efList(ctx, rides, null);
      return;
    }
    const a = rides[i], e = ev.get(a);
    set(0, a.ef.toFixed(2), 'uscita');
    set(1, decTxt(a), e && !e.ok ? e.why : e ? (Math.abs(a.decoupling) < 5 ? '✓ sotto 5%' : '⚠ sopra 5%') : '');
    set(2, roll[i].toFixed(2), `tendenza ${fit[i].toFixed(2)}`);
    $('efAt').textContent = '';
    efList(ctx, rides, i, a.temp != null ? ` · ${degTxt(a.temp)}${hot[i] ? ' · caldo' : ''}` : '', () => efShow(null));
  };
  efShow(null);
  ctx.chart('efChart', {
    type: 'line', plugins: [selLine(() => efSel)],
    data: { labels: rides.map(a => dShort(a.date)).concat(['', '']), datasets: [
      { label: 'EF uscita', data: rides.map(a => +a.ef.toFixed(2)), showLine: false, pointRadius: 3.5,
        pointStyle: rides.map(a => (mode === 'all' && a.indoor ? 'rect' : 'circle')),
        pointBackgroundColor: rides.map(a => !ev.get(a)?.ok ? '#8889' : Math.abs(a.decoupling) < 5 ? '#1f9d55bb' : '#d98a00bb'), borderColor: 'transparent',
        pointBorderColor: hot.map(h => (h ? HOT : 'transparent')), pointBorderWidth: hot.map(h => (h ? 2.5 : 0)) },
      // la retta prosegue di 2 posti vuoti a destra (al passo medio tra le uscite)
      { label: 'Tendenza', data: fit.concat([1, 2].map(k => my + slope * (span + k * span / Math.max(1, rides.length - 1) - mx))).map(v => +v.toFixed(3)), borderColor: ch == null ? '#8888' : ch >= 2 ? '#1f9d55' : ch <= -2 ? '#d98a00' : '#888', borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5 },
      { label: 'Media 6 uscite', data: roll.map(v => +v.toFixed(2)), borderColor: '#2f6fde', pointRadius: 0, tension: .3, borderWidth: 1.5 },
    ] },
    options: { interaction: { mode: 'index', intersect: false }, layout: { padding: { top: 18 } },
      // la scelta resta anche togliendo il dito, così si può toccare l'uscita sotto il grafico
      onHover: (e, els, c) => { const i = els.length ? Math.min(els[0].index, rides.length - 1) : null; if (i != null && i !== efSel) { efShow(i); c.draw(); } },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { ticks: { maxTicksLimit: 6 } } } },
  });
}

// FC a potenza di riferimento: battito medio nei tratti a potenza stabile in Z2 (65–75% FTP) o Z3 (80–90%), almeno
// 5′ per uscita (riassunto salvato con l'uscita: hrPowerBins). Stessi watt per tutte le uscite = si vede la forma;
// rulli ed esterno separati (sui rulli il battito è più alto), con la temperatura di quei tratti.
const FC_BAND = { z2: [0.65, 0.75], z3: [0.80, 0.90] };
const ENV = { true: ['Rulli', '#2f6fde', 'rulli'], false: ['Esterno', '#1f9d55', "all'aperto"] };
function fcView(ctx, mode, view, heat) {
  const R = ctx.R, ftp = ctx.settings?.ftp, [f1, f2] = FC_BAND[view];
  const lo = Math.round((ftp || 0) * f1), hi = Math.floor((ftp || 0) * f2), band = `${lo}–${hi} W`;
  const kind = mode === 'in' ? ' sui rulli' : mode === 'out' ? " all'aperto" : '';
  const inP = ctx.acts.filter(a => a.date >= R.from && a.date < R.to + D && (mode === 'all' || (mode === 'in') === !!a.indoor));
  const rides = [], val = [];
  if (ftp) for (const a of [...inP].sort((x, y) => x.date - y.date)) { const v = hrAtPower(a.hrp, lo, hi); if (v) { rides.push(a); val.push(v); } }
  // uscite non ancora lette (si scaricano un po' alla volta, fino a 12 mesi indietro)
  const wait = inP.filter(a => !a.hrp && a.source === 'intervals' && a.avgHr > 0 && a.avgPower > 0 && (a.movingTime || 0) >= 1500 && a.date >= Date.now() - 365 * D).length;
  const waitTxt = wait ? `<p class="hint">Ancora da leggere: ${wait} uscite del periodo, arrivano con le prossime sincronizzazioni.</p>` : '';
  if (rides.length < 3) {
    $('efInfo').innerHTML = `<p class="hint">${!ftp ? 'Imposta la FTP: la fascia di watt parte da lì.' : `Nel periodo ${rangeLbl(R)} ci sono meno di 3 uscite${kind} con almeno 5′ stabili a ${band}: allarga il periodo${mode !== 'all' ? ' o scegli Tutte' : ''}.`}</p>${waitTxt}`;
    $('efAt').textContent = ''; $('efRides').innerHTML = '';
    ctx.chart('efChart', { type: 'line', data: { labels: [], datasets: [] } });
    return;
  }
  const tOf = (a, i) => val[i].temp ?? a.temp ?? null;
  const hr = rides.map((a, i) => heat(a, tOf(a, i)));
  const hot = hr.map(h => !!h?.hot);
  // media delle ultime 6, separata per rulli ed esterno
  const avgOf = flag => {
    const idx = rides.map((a, i) => (!!a.indoor === flag ? i : -1)).filter(i => i >= 0), out = rides.map(() => null);
    idx.forEach((i, k) => { out[i] = +avg(idx.slice(Math.max(0, k - 5), k + 1).map(j => val[j].hr)).toFixed(1); });
    return idx.length ? { out, last: out[idx[idx.length - 1]], n: idx.length } : null;
  };
  const envs = [true, false].map(f => [f, avgOf(f)]).filter(([, m]) => m);
  // Tendenza (retta sui giorni) per rulli ed esterno, con almeno 4 uscite; a destra 2 posti vuoti dove la retta prosegue
  const EXT = 2, N = rides.length, gap = N > 1 ? (rides[N - 1].date - rides[0].date) / (N - 1) : D;
  const tAt = i => (i < N ? rides[i].date : rides[N - 1].date + (i - N + 1) * gap);
  const trends = envs.map(([f]) => {
    const idx = rides.map((a, i) => (!!a.indoor === f ? i : -1)).filter(i => i >= 0);
    if (idx.length < 4) return null;
    const xs = idx.map(i => rides[i].date / D), ys = idx.map(i => val[i].hr), mx = avg(xs), my = avg(ys);
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0); if (!sxx) return null;
    const b = xs.reduce((s, x, k) => s + (x - mx) * (ys[k] - my), 0) / sxx, at = i => +(my + b * (tAt(i) / D - mx)).toFixed(1);
    const data = Array(N + EXT).fill(null); for (const i of idx) data[i] = at(i); for (let i = N; i < N + EXT; i++) data[i] = at(i);
    return { f, data, month: b * 30 };
  }).filter(Boolean);
  const trTxt = trends.map(({ f, month: m }) => `${cw(ENV[f][0], ENV[f][1])} ${Math.abs(m) < 0.5 ? 'stabile' : `${m > 0 ? '+' : '−'}${Math.abs(m).toFixed(1).replace('.', ',')} bpm al mese, ${m < 0 ? 'in miglioramento' : 'in peggioramento'}`}`).join(' · ');
  $('efInfo').innerHTML = `<div class="pmc-leg ef-leg" id="efLeg">${'<div class="pmc-box"><span></span><b>–</b><small class="pc-kg"></small><i></i></div>'.repeat(3)}</div>
    <div class="hint">Battito medio nei tratti a potenza stabile tra ${band} (${f1 * 100}–${f2 * 100}% della FTP ${ftp} W), almeno 5′ per uscita, senza i primi 10′. Più basso = più in forma. ${cw('■ rulli', ENV.true[1])}, ${cw('○ esterno', ENV.false[1])}; linee: media delle ultime 6${trends.length ? '; tratteggio: tendenza' : ''}${hot.some(Boolean) ? `; ${cw('rossi', HOT)} = caldo (almeno 3 °C sopra il tuo solito)` : ''}.</div>${trTxt ? `<div class="hint">Tendenza: ${trTxt}.</div>` : ''}${waitTxt}`;
  let sel = null;
  const show = i => {
    sel = i;
    const box = [...$('efLeg').querySelectorAll('.pmc-box')];
    const set = (k, lbl, v, sub, c) => { box[k].style.setProperty('--c', c); box[k].querySelector('span').textContent = lbl; box[k].querySelector('b').textContent = v; box[k].querySelector('i').textContent = sub; };
    if (i == null) {
      envs.forEach(([f, m], k) => set(k, ENV[f][0], `${Math.round(m.last)} bpm`, 'media ultime 6', ENV[f][1]));
      if (envs.length < 2) set(1, 'Uscite', String(rides.length), `con 5′ a ${band}`, '#888');
      set(2, 'Fascia', band, `FTP ${ftp} W`, '#888');
      $('efAt').innerHTML = `<b>${rides.length}</b> uscite`;
      efList(ctx, rides, null);
      return;
    }
    const a = rides[i], v = val[i], t = tOf(a, i), h = hr[i], env = ENV[!!a.indoor];
    set(0, 'FC', `${Math.round(v.hr)} bpm`, env[2], env[1]);
    set(1, 'Watt', `${Math.round(v.p)} W`, `${Math.round(v.n / 60)}′ stabili`, '#888');
    set(2, 'Temp.', t != null ? degTxt(t) : '–', t == null ? 'non registrata' : h ? `${h.hot ? 'caldo · ' : ''}solito ${degTxt(h.base)}` : '', h?.hot ? '#d64545' : '#888');
    $('efAt').textContent = '';
    efList(ctx, rides, i, '', () => show(null));
  };
  show(null);
  const ds = envs.map(([f, m]) => ({ label: `Media 6 ${ENV[f][2]}`, data: m.out, borderColor: ENV[f][1], spanGaps: true, pointRadius: 0, tension: .3, borderWidth: 1.5 }))
    .concat(trends.map(t => ({ label: `Tendenza ${ENV[t.f][2]}`, data: t.data, borderColor: ENV[t.f][1] + 'aa', borderDash: [6, 4], spanGaps: true, pointRadius: 0, borderWidth: 1.5 })));
  ctx.chart('efChart', {
    type: 'line', plugins: [selLine(() => sel)],
    data: { labels: rides.map(a => dShort(a.date)).concat(Array(EXT).fill('')), datasets: [
      { label: 'FC', data: val.map(v => +v.hr.toFixed(1)), showLine: false,
        pointStyle: rides.map(a => (a.indoor ? 'rect' : 'circle')), pointRadius: rides.map(a => (a.indoor ? 3.5 : 4)), pointBorderWidth: 1.5,
        pointBackgroundColor: rides.map((a, i) => (a.indoor ? (hot[i] ? HOT : ENV.true[1] + 'bb') : 'transparent')), pointBorderColor: rides.map((a, i) => (hot[i] ? HOT : ENV[!!a.indoor][1])) },
      ...ds,
    ] },
    options: { interaction: { mode: 'index', intersect: false }, layout: { padding: { top: 18 } },
      onHover: (e, els, c) => { const i = els.length ? Math.min(els[0].index, N - 1) : null; if (i != null && i !== sel) { show(i); c.draw(); } },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { ticks: { maxTicksLimit: 6 } }, y: { grace: '10%', ticks: { callback: v => `${v}` } } } },
  });
}

// ---------- Durabilità: miglior 5′ dopo 1000/2000/3000 kJ di lavoro, rispetto al 5′ da fresco ----------
const startOfDayT = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const KJ = [0, 1000, 2000, 3000];
export function durabilityOf(power) {
  const n = power.length, W = 300;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + (power[i] || 0);
  const out = {};
  for (const kj of KJ) {
    let i0 = 0;
    while (i0 < n && cum[i0] / 1000 < kj) i0++;
    let best = 0;
    for (let i = i0; i + W <= n; i++) { const p = (cum[i + W] - cum[i]) / W; if (p > best) best = p; }
    out[kj] = best > 0 ? best : null;
  }
  return out;
}
function durCard(ctx) {
  const long = ctx.acts.filter(a => (a.movingTime || 0) >= 7200 && a.avgPower && a.date >= Date.now() - 365 * D).slice(0, 15);
  const withS = long.filter(a => a.streams?.power?.some(x => x > 0));
  const missing = long.filter(a => !withS.includes(a) && a.source === 'intervals');
  const best = Object.fromEntries(KJ.map(k => [k, 0])), cnt = Object.fromEntries(KJ.map(k => [k, 0]));
  const per = [];
  for (const a of withS) {
    const pw = ctx.resample(a.streams.time, a.streams.power);
    const r = durabilityOf(pw);
    const kj = Math.round(pw.reduce((s, x) => s + (x || 0), 0) / 1000);
    per.push({ a, r, kj });
    for (const k of KJ) if (r[k]) { best[k] = Math.max(best[k], r[k]); cnt[k]++; }
  }
  const fmtK = k => (k ? `dopo ${k / 1000}.000 kJ` : 'da fresco');
  let html = '';
  if (best[0]) {
    html += '<div class="dur-bars">' + KJ.map(k => {
      const pct = best[k] ? best[k] / best[0] * 100 : null;
      const few = cnt[k] > 0 && cnt[k] < 3;
      const col = pct == null ? 'var(--line)' : pct >= 95 ? '#1f9d55' : pct >= 90 ? '#2f6fde' : pct >= 85 ? '#d98a00' : '#d64545';
      return `<div class="dur-row${few ? ' few' : ''}"><span>${fmtK(k)}</span>
        <span class="rp-bar"><i style="width:${pct ?? 0}%;background:${col}"></i></span>
        <b style="color:${col}">${best[k] ? Math.round(best[k]) + ' W' : '–'}</b>
        <small>${pct != null ? Math.round(pct) + '%' : ''}<em>${cnt[k]} usc.</em></small></div>`;
    }).join('') + '</div>';
    const k2 = cnt[2000] >= 3 ? 2000 : cnt[1000] >= 3 ? 1000 : null;
    const pk = k2 ? best[k2] / best[0] * 100 : null;
    let msg;
    if (pk == null) msg = `<div class="ana-note">Pochi dati: servono almeno 3 uscite che superano i 1.000–2.000 kJ. ${missing.length ? 'Tocca il pulsante qui sotto per analizzare le altre uscite lunghe.' : 'Fai uscite lunghe con un 5′ forte nel finale.'}</div>`;
    else if (pk >= 95) msg = `<div class="ana-note good">Ottima durabilità: ${fmtK(k2)} tieni ancora il ${Math.round(pk)}% del tuo 5′ da fresco.</div>`;
    else if (pk >= 88) msg = `<div class="ana-note">Buona durabilità: ${fmtK(k2)} tieni il ${Math.round(pk)}% del 5′ da fresco. Lavori nel finale delle uscite lunghe la migliorano.</div>`;
    else msg = `<div class="ana-note warn">${fmtK(k2)} il tuo miglior 5′ è il ${Math.round(pk)}% di quello da fresco. Può essere poca tenuta, oppure semplicemente non hai mai spinto forte nel finale: prova un 5′ a tutta nell'ultima ora di un'uscita lunga.</div>`;
    html += msg;
    // Le ultime uscite analizzate: quanto lavoro hanno e cosa hai fatto dopo
    const rows = per.sort((x, y) => y.a.date - x.a.date).slice(0, 5).map(({ a, r, kj }) => {
      const last = [3000, 2000, 1000].find(k => r[k]);
      return `<li data-id="${a.id}"><span>${dShort(a.date)}</span><span class="dur-n">${a.name.replace(/</g, '&lt;')}</span>
        <span>${kj.toLocaleString('it-IT')} kJ</span><span>${r[0] ? Math.round(r[0]) + ' W' : '–'} → ${last ? Math.round(r[last]) + ' W' : '–'}</span></li>`;
    }).join('');
    html += `<details class="ana-help"><summary>Uscite analizzate (${per.length})</summary><div class="hint">kJ totali dell'uscita · miglior 5′ da fresco → miglior 5′ nell'ultima fascia raggiunta</div><ul class="dur-list">${rows}</ul></details>`;
  } else html += '<p class="hint">Nessuna uscita lunga analizzata ancora: tocca il pulsante qui sotto.</p>';
  if (missing.length) html += `<button id="durLoad" class="mini-btn">Analizza altre ${missing.length} uscite lunghe</button>`;
  html += `<details class="ana-help"><summary>Come leggerla</summary>
    <p>Misura quanta potenza <b>conservi quando sei già stanco</b>. Per ogni uscita di almeno 2 ore Kairos conta il lavoro fatto (kJ, circa le kcal spese) e cerca il tuo miglior 5 minuti <b>da fresco</b> e <b>dopo</b> 1.000, 2.000 e 3.000 kJ. Ogni riga mostra il migliore tra tutte le uscite e in quante uscite hai superato quella soglia.</p>
    <p>La <b>percentuale</b> confronta con il 5′ da fresco: sopra il 95% ottima, 88–95% buona, sotto l'88% la potenza cala molto con la fatica.</p>
    <p><b>Attenzione</b>: è il miglior 5′ che hai <i>fatto</i>, non il massimo che <i>potevi</i>. Se nel finale delle uscite lunghe vai solo piano, la percentuale esce bassa anche se le gambe c'erano. Le righe con meno di 3 uscite sono sbiadite: troppo pochi dati.</p>
    <p>Per misurarla davvero: ogni tanto, nell'ultima ora di un'uscita lunga, fai un 5′ a tutta.</p>
  </details>`;
  $('durBody').innerHTML = html;
  const byId = new Map(ctx.acts.map(a => [a.id, a]));
  $('durBody').querySelectorAll('.dur-list li').forEach(li => { li.onclick = () => ctx.openDetail(byId.get(li.dataset.id)); });
  const btn = $('durLoad');
  if (btn) btn.onclick = async () => {
    btn.disabled = true;
    let n = 0;
    for (const a of missing) {
      btn.textContent = `Scarico ${++n}/${missing.length}…`;
      try { a.streams = await ctx.loadStreams(a); } catch { /* si riprova la prossima volta */ }
    }
    durCard(ctx);
  };
}

// ---------- Quanto hai scalato: il dislivello dell'anno confrontato con montagne famose ----------
const MOUNTAINS = [
  { name: 'Vesuvio', h: 1281, where: 'Campania' },
  { name: 'Etna', h: 3357, where: 'Sicilia' },
  { name: 'Monte Bianco', h: 4806, where: 'Alpi' },
  { name: 'Kilimangiaro', h: 5895, where: 'Tanzania' },
  { name: 'Aconcagua', h: 6961, where: 'Ande' },
  { name: 'Everest', h: 8849, where: 'Himalaya' },
];
// Oltre l'Everest: traguardi verso il cielo
const SKY = [
  { name: "quota di volo di un aereo di linea", short: 'Aereo di linea', h: 11000, icon: 'aereo' },
  { name: 'lancio record di Felix Baumgartner', short: 'Baumgartner', h: 38969, icon: 'mongolfiera' },
  { name: "linea di Kármán, dove inizia lo spazio", short: 'Inizio dello spazio', h: 100000, icon: 'razzo' },
  { name: 'Stazione Spaziale Internazionale', short: 'Stazione Spaziale', h: 408000, icon: 'satellite' },
];
function mountainSvg(frac, label) {
  // Sagoma stilizzata con cima innevata; il colore sale fino alla quota raggiunta
  const y = 150 - 135 * Math.min(1, frac);
  return `<svg viewBox="0 0 240 160" class="mt-svg" aria-label="${label}">
    <defs><clipPath id="mtClip"><path d="M0 150 L60 80 L85 98 L125 15 L160 70 L180 58 L240 150 Z"/></clipPath>
      <linearGradient id="mtFill" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2f6fde"/><stop offset="1" stop-color="#7b3fbf"/></linearGradient></defs>
    <path d="M0 150 L60 80 L85 98 L125 15 L160 70 L180 58 L240 150 Z" fill="var(--line)"/>
    <g clip-path="url(#mtClip)"><rect x="0" y="${y.toFixed(1)}" width="240" height="${(150 - y).toFixed(1)}" fill="url(#mtFill)" opacity=".85"/>
      <path d="M125 15 L108 50 L118 45 L126 54 L134 44 L143 50 Z" fill="#fff" opacity=".9"/></g>
    <line x1="0" x2="240" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#7b3fbf" stroke-dasharray="3 3" stroke-width="1"/>
  </svg>`;
}
function climbCard(ctx) {
  const now = new Date(), y = now.getFullYear(), start = new Date(y, 0, 1).getTime();
  const lyStart = new Date(y - 1, 0, 1).getTime(), lySame = new Date(y - 1, now.getMonth(), now.getDate()).getTime() + D;
  const up = ctx.acts.filter(a => a.date >= start && !a.indoor).reduce((s, a) => s + (a.ascent || 0), 0); // solo all'aperto
  const upLy = ctx.acts.filter(a => a.date >= lyStart && a.date < lySame && !a.indoor).reduce((s, a) => s + (a.ascent || 0), 0);
  const ev = MOUNTAINS[MOUNTAINS.length - 1];
  const ALL = [...MOUNTAINS, ...SKY];
  const passed = ALL.filter(m => up >= m.h);
  let next = ALL.find(m => up < m.h), nextH, nextName;
  const top = ALL[ALL.length - 1];
  if (next) { nextH = next.h; nextName = next.name; }
  else { const n = Math.floor(up / top.h) + 1; nextH = n * top.h; nextName = `${n} volte la ${top.name}`; }
  const prevH = next ? (passed.length ? passed[passed.length - 1].h : 0) : Math.floor(up / top.h) * top.h;
  const times = up / ev.h;
  const fmt = v => Math.round(v).toLocaleString('it-IT');
  const last = passed[passed.length - 1];
  const head = passed.length
    ? `Quest'anno hai scalato <b>${fmt(up)} m</b>${times >= 1 ? `, cioè <b>${times.toLocaleString('it-IT', { maximumFractionDigits: 1 })} volte l'Everest</b>` : ''}: hai superato ${ico(last.icon)} <b>${last.name}</b> (${fmt(last.h)} m).`
    : `Quest'anno hai scalato <b>${fmt(up)} m</b>: sei in cammino verso il <b>${MOUNTAINS[0].name}</b>.`;
  const isSky = !next || SKY.includes(next);
  // In montagna: la sagoma si riempie; oltre l'Everest: una barra verso il cielo
  const fig = isSky
    ? `<div class="sky-fig"><div class="sky-bar"><i style="height:${Math.min(100, (up - prevH) / (nextH - prevH) * 100).toFixed(1)}%"></i></div><div class="sky-ic">${ico(next?.icon || 'satellite')}</div></div>`
    : mountainSvg((up - prevH) / (nextH - prevH), nextName);
  $('climbBody').innerHTML = `<div class="mt-wrap">
      <div class="mt-fig">${fig}<div class="mt-cap">${nextName} · ${fmt(nextH)} m</div></div>
      <div class="mt-txt"><p>${head}</p>
        <p>Prossimo traguardo: <b>${nextName}</b>, mancano <b>${fmt(nextH - up)} m</b>.</p>
        ${upLy ? `<p class="hint">L'anno scorso alla stessa data: ${fmt(upLy)} m (${up >= upLy ? '+' : ''}${fmt(up - upLy)} m).</p>` : ''}
        <div class="mt-list">${ALL.map(m => `<span class="${up >= m.h ? 'ok' : ''}">${up >= m.h ? '✓' : '○'} ${m.short || m.name} <small>${fmt(m.h)} m</small></span>`).join('')}</div>
      </div></div>`;
}

// ---------- In viaggio: i km dell'anno come un viaggio in linea d'aria da una città ----------
const CITIES = [
  ['Palermo', 38.116, 13.361], ['Catania', 37.502, 15.087], ['Messina', 38.193, 15.554], ['Reggio Calabria', 38.111, 15.647], ['Cosenza', 39.298, 16.254],
  ['Bari', 41.117, 16.872], ['Napoli', 40.852, 14.268], ['Roma', 41.903, 12.496], ['Pescara', 42.462, 14.216], ['Perugia', 43.112, 12.389],
  ['Firenze', 43.770, 11.256], ['Bologna', 44.495, 11.343], ['Genova', 44.406, 8.934], ['Venezia', 45.440, 12.316], ['Verona', 45.438, 10.993],
  ['Milano', 45.464, 9.190], ['Torino', 45.070, 7.687], ['Trieste', 45.650, 13.777], ['Bolzano', 46.498, 11.354], ['Nizza', 43.710, 7.262],
  ['Marsiglia', 43.296, 5.370], ['Lione', 45.764, 4.836], ['Ginevra', 46.204, 6.143], ['Zurigo', 47.377, 8.541], ['Monaco di Baviera', 48.135, 11.582],
  ['Vienna', 48.208, 16.373], ['Lubiana', 46.056, 14.505], ['Zagabria', 45.815, 15.982], ['Budapest', 47.498, 19.040], ['Praga', 50.075, 14.438],
  ['Berlino', 52.520, 13.405], ['Amburgo', 53.551, 9.994], ['Francoforte', 50.110, 8.682], ['Parigi', 48.857, 2.352], ['Bruxelles', 50.850, 4.352],
  ['Amsterdam', 52.368, 4.904], ['Copenaghen', 55.676, 12.568], ['Oslo', 59.914, 10.752], ['Stoccolma', 59.329, 18.069], ['Helsinki', 60.170, 24.938],
  ['Varsavia', 52.230, 21.012], ['Barcellona', 41.385, 2.173], ['Madrid', 40.417, -3.704], ['Lisbona', 38.722, -9.139], ['Siviglia', 37.389, -5.984],
  ['Belgrado', 44.787, 20.457], ['Sofia', 42.698, 23.322], ['Atene', 37.984, 23.728], ['Istanbul', 41.008, 28.978], ['Bucarest', 44.426, 26.103],
  ['Kiev', 50.450, 30.523], ['Mosca', 55.756, 37.617], ['Capo Nord', 71.170, 25.784], ['Londra', 51.507, -0.128], ['Edimburgo', 55.953, -3.188],
  ['Ankara', 39.933, 32.860], ['Teheran', 35.689, 51.389], ['Pechino', 39.904, 116.407], ['Gibilterra', 36.140, -5.354], ['San Pietroburgo', 59.934, 30.335],
  ['Volgograd', 48.708, 44.513], ['Tbilisi', 41.716, 44.783], ['Baku', 40.409, 49.867], ['Astana', 51.169, 71.449], ['Almaty', 43.238, 76.946],
  ['Tashkent', 41.299, 69.240], ['Samarcanda', 39.654, 66.976], ['Bishkek', 42.875, 74.570], ['Ürümqi', 43.825, 87.617], ['Novosibirsk', 55.008, 82.935],
  ['Ulan Bator', 47.886, 106.906], ['Lanzhou', 36.061, 103.834], ["Xi'an", 34.341, 108.940], ['Ekaterinburg', 56.838, 60.597], ['Kazan', 55.796, 49.108],
  ['Murmansk', 68.970, 33.075], ['Tromsø', 69.649, 18.956], ['Rovaniemi', 66.503, 25.729], ['Riga', 56.950, 24.105], ['Minsk', 53.900, 27.567],
  // mete lontane e città di passaggio sulle loro rotte
  ['Tunisi', 36.806, 10.181], ['Tripoli', 32.887, 13.191], ['Il Cairo', 30.044, 31.236], ['Gerusalemme', 31.768, 35.214], ['Riad', 24.713, 46.675],
  ['Dubai', 25.205, 55.271], ['Karachi', 24.861, 67.010], ['Nuova Delhi', 28.614, 77.209], ['Mumbai', 19.076, 72.878], ['Kathmandu', 27.717, 85.324],
  ['Calcutta', 22.573, 88.364], ['Dacca', 23.810, 90.413], ['Bangkok', 13.756, 100.502], ['Hanoi', 21.028, 105.854], ['Kuala Lumpur', 3.139, 101.687],
  ['Singapore', 1.352, 103.820], ['Giacarta', -6.208, 106.846], ['Manila', 14.600, 120.984], ['Hong Kong', 22.320, 114.169], ['Shanghai', 31.230, 121.474],
  ['Seul', 37.567, 126.978], ['Tokyo', 35.676, 139.650], ['Vladivostok', 43.116, 131.886], ['Irkutsk', 52.287, 104.305], ['Jakutsk', 62.035, 129.675],
  ['Darwin', -12.463, 130.845], ['Alice Springs', -23.698, 133.880], ['Perth', -31.951, 115.861], ['Sydney', -33.869, 151.209], ['Brisbane', -27.470, 153.026],
  ['Auckland', -36.848, 174.763], ['Port Moresby', -9.443, 147.180], ['Nouméa', -22.276, 166.458],
  ['Algeri', 36.754, 3.059], ['Marrakech', 31.629, -7.981], ['Dakar', 14.716, -17.467], ['Timbuctù', 16.766, -3.003], ['Niamey', 13.512, 2.112],
  ['Lagos', 6.524, 3.379], ['Kinshasa', -4.441, 15.266], ['Khartum', 15.501, 32.560], ['Addis Abeba', 9.030, 38.740], ['Nairobi', -1.286, 36.817],
  ['Dar es Salaam', -6.792, 39.208], ['Luanda', -8.839, 13.289], ['Lusaka', -15.387, 28.323], ['Windhoek', -22.560, 17.066], ['Johannesburg', -26.204, 28.047],
  ['Città del Capo', -33.925, 18.424], ['Antananarivo', -18.879, 47.508],
  ['Reykjavik', 64.147, -21.943], ['Azzorre', 37.741, -25.676], ['Capo Verde', 14.933, -23.513], ['Nuuk', 64.181, -51.694], ['Terranova', 47.562, -52.713],
  ['Montréal', 45.502, -73.567], ['Boston', 42.360, -71.059], ['New York', 40.713, -74.006], ['Chicago', 41.878, -87.630], ['Denver', 39.739, -104.990],
  ['Las Vegas', 36.170, -115.140], ['Los Angeles', 34.052, -118.244], ['San Francisco', 37.775, -122.419], ['Città del Messico', 19.433, -99.133],
  ['Miami', 25.762, -80.192], ['Caracas', 10.481, -66.904], ['Recife', -8.048, -34.877], ['Salvador', -12.977, -38.501], ['Rio de Janeiro', -22.907, -43.173],
  ['San Paolo', -23.551, -46.633], ['Montevideo', -34.901, -56.164], ['Buenos Aires', -34.604, -58.382], ['Brasilia', -15.794, -47.882], ['Manaus', -3.119, -60.022],
];
const DESTS = ['Roma', 'Milano', 'Parigi', 'Berlino', 'Londra', 'Madrid', 'Lisbona', 'Vienna', 'Istanbul', 'Atene', 'Mosca', 'Capo Nord', 'Pechino',
  'Il Cairo', 'Reykjavik', 'Dubai', 'Nairobi', 'Nuova Delhi', 'New York', 'Città del Capo', 'Rio de Janeiro', 'Singapore', 'Tokyo', 'Los Angeles',
  'Buenos Aires', 'Sydney', 'Auckland'];
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function gcDist(a, b) {
  const [l1, g1] = [rad(a[0]), rad(a[1])], [l2, g2] = [rad(b[0]), rad(b[1])];
  return 2 * 6371 * Math.asin(Math.sqrt(Math.sin((l2 - l1) / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin((g2 - g1) / 2) ** 2));
}
function gcPoint(a, b, f) { // punto a frazione f del cerchio massimo tra a e b
  const [l1, g1] = [rad(a[0]), rad(a[1])], [l2, g2] = [rad(b[0]), rad(b[1])];
  const d = gcDist(a, b) / 6371;
  if (d === 0) return a;
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(l1) * Math.cos(g1) + B * Math.cos(l2) * Math.cos(g2);
  const y = A * Math.cos(l1) * Math.sin(g1) + B * Math.cos(l2) * Math.sin(g2);
  const z = A * Math.sin(l1) + B * Math.sin(l2);
  return [deg(Math.atan2(z, Math.hypot(x, y))), deg(Math.atan2(y, x))];
}
let tripMap = null, tripLayer = null;
function tripCard(ctx) {
  const y = new Date().getFullYear(), start = new Date(y, 0, 1).getTime();
  const km = ctx.acts.filter(a => a.date >= start).reduce((s, a) => s + (a.distance || 0), 0) / 1000;
  let from = 'Palermo', to = 'Pechino';
  try { from = localStorage.getItem('tripFrom') || from; to = localStorage.getItem('tripTo') || to; } catch { /* predefiniti */ }
  const city = n => CITIES.find(c => c[0] === n);
  const A = city(from) || CITIES[0], dA = c => gcDist([A[1], A[2]], [c[1], c[2]]);
  let B = city(to) || city('Parigi'), passed = null;
  // meta raggiunta: si passa da soli alla prossima meta più lontana (la scelta salvata resta quella)
  if (dA(B) <= km) {
    const next = DESTS.filter(n => n !== A[0]).map(city).filter(c => dA(c) > km).sort((p, q) => dA(p) - dA(q))[0];
    if (next) { passed = B[0]; B = next; }
  }
  const total = dA(B);
  const f = Math.min(1, km / total), pos = gcPoint([A[1], A[2]], [B[1], B[2]], f);
  const near = CITIES.filter(c => c[0] !== B[0]).map(c => ({ c, d: gcDist(pos, [c[1], c[2]]) })).sort((x, z) => x.d - z.d)[0];
  const fmt = v => Math.round(v).toLocaleString('it-IT');
  const opt = (list, sel) => list.map(n => `<option${n === sel ? ' selected' : ''}>${n}</option>`).join('');
  const where = f >= 1 ? `<b>Sei arrivato a ${B[0]}!</b> E ti avanzano ancora <b>${fmt(km - total)} km</b>: scegli una meta più lontana.`
    : `${passed ? `<b>${passed}</b> raggiunta ✓, prossima meta <b>${B[0]}</b>. ` : ''}Saresti ${near.d < 40 ? `a <b>${near.c[0]}</b>` : `a ${fmt(near.d)} km da <b>${near.c[0]}</b>`}, al <b>${Math.round(f * 100)}%</b> del viaggio: mancano <b>${fmt(total - km)} km</b> a ${B[0]}.`;
  $('tripBody').innerHTML = `<div class="trip-form">
      <label>Partenza <select id="tripFrom">${opt(CITIES.map(c => c[0]).sort((p, q) => p.localeCompare(q)), A[0])}</select></label>
      <label>Meta <select id="tripTo">${opt(DESTS.filter(n => n !== A[0]), B[0])}</select></label></div>
    <p class="trip-txt">Con i <b>${fmt(km)} km</b> pedalati quest'anno, partendo da ${A[0]} in linea retta verso ${B[0]} (${fmt(total)} km): ${where}</p>
    <div class="trip-reach">${(() => {
      // solo le ultime 3 mete raggiunte e quelle che mancano; le altre raggiunte in un numero
      const all = DESTS.filter(n => n !== A[0]).map(n => ({ n, d: dA(city(n)) })).sort((p, q) => p.d - q.d);
      const ok = all.filter(x => x.d <= km), hid = Math.max(0, ok.length - 3);
      return (hid ? `<span class="ok">✓ altre ${hid} mete</span>` : '')
        + all.slice(hid).map(({ n, d }) => `<span class="${d <= km ? 'ok' : ''}">${d <= km ? '✓' : '○'} ${n} <small>${fmt(d)} km</small></span>`).join('');
    })()}</div>
    <div id="tripMap" class="trip-map"></div>
    <div class="hint">Distanze in linea d'aria dalla città di partenza: su strada sarebbero circa un quarto in più.</div>`;
  $('tripFrom').onchange = e => { try { localStorage.setItem('tripFrom', e.target.value); } catch { /* ok */ } tripCard(ctx); };
  $('tripTo').onchange = e => { try { localStorage.setItem('tripTo', e.target.value); } catch { /* ok */ } tripCard(ctx); };
  if (typeof L === 'undefined') return;
  const draw = () => {
    if (tripMap) { tripMap.remove(); tripMap = null; }
    tripMap = L.map('tripMap', { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '© OpenStreetMap' }).addTo(tripMap);
    const pts = Array.from({ length: 65 }, (_, i) => gcPoint([A[1], A[2]], [B[1], B[2]], i / 64));
    const done = Array.from({ length: 33 }, (_, i) => gcPoint([A[1], A[2]], [B[1], B[2]], f * i / 32));
    tripLayer = L.layerGroup([
      L.polyline(pts, { color: '#8891a0', weight: 3, dashArray: '6 6' }),
      L.polyline(done, { color: '#2f6fde', weight: 4 }),
      L.circleMarker([A[1], A[2]], { radius: 6, color: '#1f9d55', fillOpacity: 1 }).bindTooltip(A[0]),
      L.circleMarker([B[1], B[2]], { radius: 6, color: '#d64545', fillOpacity: 1 }).bindTooltip(B[0]),
      // L'emoji del ciclista guarda a sinistra: lo giriamo se il viaggio va verso est
      L.marker(pos, { icon: L.divIcon({ className: 'trip-bike', iconSize: [26, 26], iconAnchor: [13, 13],
        html: `<span style="display:inline-block;${gcPoint([A[1], A[2]], [B[1], B[2]], Math.min(1, f + 0.01))[1] > pos[1] ? 'transform:scaleX(-1)' : ''}">${ico('bici')}</span>` }) }).bindTooltip(`${fmt(km)} km`),
    ]).addTo(tripMap);
    tripMap.fitBounds(L.latLngBounds(pts), { padding: [20, 20] });
  };
  // La mappa si crea quando la scheda è visibile (in una scheda nascosta Leaflet non conosce le dimensioni)
  const el = $('tripMap');
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); draw(); } });
  io.observe(el);
}

// ---------- Anno a periodi: tabella dei mesi (periodo, lavoro, intensità, volume) ----------
const MESI = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const MESI_L = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const YEAR_STEPS = { forza: [60, 65, 70, 75, 80, 85, 90, 95, 100], soglia: [91, 95, 98, 100, 102, 105], vo2: [105, 110, 115, 120, 125], mant: [91, 95, 100, 105, 110], gare: [null, 91, 95, 100, 105] };
// lavori adatti a ogni periodo (il primo è quello proposto quando cambi periodo)
const YEAR_WORK = { base: ['forza', 'soglia', 'free'], build: ['soglia', 'vo2', 'forza'], race: ['gare', 'mant', 'soglia', 'vo2'], tr: ['free', 'forza'] };
const YEAR_COL = { base: '#2f6fde', build: '#d98a00', race: '#d64545', tr: '#1f9d55', taper: '#7a5af5' };
function yearTable(ctx, g, hours, rate, capH, redraw) {
  const rows = yearRows(g), ftp = ctx.ftp, m0 = new Date().getMonth();
  const S = seasonYear(g), wk = S.at(Date.now()), r0 = wk?.row || rows[m0];
  const W = p => (ftp && p ? `${Math.round(p * ftp / 100 / 5) * 5}` : '—');
  const fH = v => String(Math.round(v * 2) / 2).replace('.', ',');
  // cella modificabile: si vede il testo, sopra c'è il menu trasparente (si apre toccando)
  const sel = (k, i, val, opts, short = {}) => `<span class="yc"><span>${short[val] || (opts.find(([v]) => (v ?? '') === (val ?? '')) || opts[0])[1]}</span><select class="yr-sel" data-k="${k}" data-i="${i}" aria-label="${MESI_L[i]}: ${{ p: 'periodo', w: 'lavoro', pct: 'intensità', vol: 'volume' }[k]}">${opts.map(([v, t]) => `<option value="${v ?? ''}"${(v ?? '') === (val ?? '') ? ' selected' : ''}>${t}</option>`).join('')}</select></span>`;
  const order = [10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const body = order.map(i => { const r = rows[i], steps = YEAR_STEPS[r.w];
    const works = [...new Set([...YEAR_WORK[r.p], r.w])];
    return `<tr class="${i === m0 ? 'now' : ''}"><td>${MESI[i]}</td>
      <td><span class="pc p-${r.p}">${sel('p', i, r.p, Object.entries(YEAR_P), { tr: 'Transiz.' })}</span></td>
      <td>${sel('w', i, r.w, works.map(w => [w, YEAR_W[w]]), { mant: 'Manten.', free: 'Libero' })}</td>
      <td class="n">${steps ? sel('pct', i, r.pct, [...new Set([...steps, r.pct])].sort((a, b) => (a ?? 0) - (b ?? 0)).map(v => [v, v ? v + '%' : '—'])) : '—'}</td>
      <td class="n">${W(r.pct)}</td>
      <td class="n">${sel('vol', i, r.vol, Array.from({ length: 25 }, (_, k) => 30 + 5 * k).map(v => [v, v + '%']))}</td></tr>`; }).join('');
  // gara obiettivo (facoltativa) e, se cade fuori dal Racing, la proposta di far scorrere lo schema
  const yg = S.goal, gm = yg ? new Date(yg.gd).getMonth() : null;
  let shift = 0;
  if (yg && rows[gm].p !== 'race') for (const k of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) if (rows[(gm - k + 12) % 12].p === 'race') { shift = k; break; }
  const dLongY = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  const nM = k => `${Math.abs(k)} ${Math.abs(k) === 1 ? 'mese' : 'mesi'}`;
  const shiftTxt = !shift ? '' : `<div class="ana-note warn">La gara del <b>${dLongY(yg.gd)}</b> cade in <b>${YEAR_P[rows[gm].p]}</b>. Facendo scorrere lo schema ${shift > 0 ? 'in avanti' : 'indietro'} di ${nM(shift)} cade in Racing (${MESI_L[gm]}: ${YEAR_W[rows[(gm - shift + 12) % 12].w].toLowerCase()}). <button type="button" id="yrShift">Sposta di ${nM(shift)}</button></div>`;
  const wkTxt = !wk ? '' : wk.type === 'deload' ? ' · questa settimana scarico' : wk.type === 'load' ? ` · settimana ${wk.j + 1} di ${wk.L} di carico` : '';
  const what = r0.w === 'free' ? 'uscite libere e facili, a sensazione'
    : `${YEAR_W[r0.w]}${r0.pct ? ` ${/^8/.test(r0.pct) ? 'all’' : 'al '}<b>${r0.pct}%</b>${ftp ? ` = <b>${W(r0.pct)} W</b>` : ''}` : ''}${r0.w === 'forza' ? ' a 50–60 rpm' : ''}`;
  // fitness prevista sull'anno
  const pr = yearProjection(g, { pmc: ctx.p, rate, hours, capH, events: ctx.events });
  const pk = pr.out.reduce((b, x) => (!b || x.c > b.c ? x : b), null), atG = yg ? pr.out.find(x => x.t === yg.gd) : null;
  const fitTxt = pk ? `<div class="hint">${ico('trend')} Fitness prevista: oggi <b>${Math.round(ctx.p[ctx.p.length - 1]?.ctl || 0)}</b> → picco circa <b>${Math.round(pk.c)}</b> ${/^[AO]/.test(MESI_L[new Date(pk.t).getMonth()]) ? 'ad' : 'a'} ${MESI_L[new Date(pk.t).getMonth()].toLowerCase()}${atG ? ` · il giorno della gara circa <b>${Math.round(atG.c)}</b>` : ''} (seguendo il Piano${pr.races.length ? `, con ${pr.races.length === 1 ? 'la gara' : `le ${pr.races.length} gare`} in calendario` : ''}).</div>` : '';
  // altre gare: quelle in calendario (intervals o aggiunte qui) nei prossimi 12 mesi, e il modulo per aggiungerne
  const esc = v => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const t0 = sod(Date.now()), dShort = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const others = (ctx.events || []).filter(e => /RACE/.test(e.category || '') && sod(e.date) >= t0 && sod(e.date) < t0 + 380 * D && sod(e.date) !== yg?.gd).sort((a, b) => a.date - b.date);
  const racesTxt = !ctx.races ? '' : `<div class="yr-goal yr-races"><span class="yr-gl">Altre gare (facoltative)${others.length ? '' : ': aggiungile qui o nel calendario di intervals'}</span>
    ${others.length ? `<ul class="yr-rl">${others.map(e => { const c = (e.category || '').slice(-1); return `<li><span class="yr-rc rc-${c}">${c}</span><span class="yr-rn">${esc(e.name || 'Gara')}</span><span class="yr-rd">${dShort(e.date)}</span><button type="button" class="yr-rdel" data-ev="${esc(e.id)}" aria-label="Togli ${esc(e.name || 'la gara')}">✕</button></li>`; }).join('')}</ul>` : ''}
    <input id="yrRName" placeholder="es. GF dei Colli" aria-label="Nome della gara"><input type="date" id="yrRDate" min="${iso(Date.now())}" aria-label="Data della gara">
    <select id="yrRCat" aria-label="Importanza della gara"><option value="RACE_A">A · obiettivo</option><option value="RACE_B" selected>B · importante</option><option value="RACE_C">C · allenamento</option></select>
    <select id="yrRH" aria-label="Durata della gara"><option value="">durata?</option>${[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8].map(h => `<option value="${h}">${String(h).replace('.', ',')} h</option>`).join('')}</select>
    <button type="button" class="yr-add" id="yrRAdd">+ Aggiungi gara</button></div>`;
  $('goalOut').innerHTML = `<div class="yr-goal"><span class="yr-gl">Gara obiettivo (facoltativa)</span><input id="yrGName" placeholder="es. Granfondo" value="${(g.yGoal?.name || '').replace(/"/g, '&quot;')}" aria-label="Nome della gara obiettivo"><input type="date" id="yrGDate" value="${g.yGoal?.date || ''}" aria-label="Data della gara obiettivo">${g.yGoal?.date ? '<button type="button" id="yrGDel" aria-label="Togli la gara obiettivo">✕</button>' : ''}</div>${racesTxt}
    ${yg && yg.gd >= sod(Date.now()) ? `<div class="hint">${ico('bandiera')} ${yg.name ? `<b>${yg.name.replace(/</g, '&lt;')}</b> il` : 'Gara il'} ${dLongY(yg.gd)}: scarico finale dal ${dLongY(yg.taperFrom)}, attivazione il giorno prima, poi una settimana di recupero.</div>` : ''}${shiftTxt}
    <div class="yr-now">Ora: <b>${MESI_L[m0]} · ${YEAR_P[r0.p]}</b> · ${what} · <b>${fH(hours * r0.vol / 100)} h</b> a settimana (${r0.vol}% delle tue ${fH(hours)} h)${r0.p === 'tr' ? '' : ` · mesociclo ${S.cycle}${wkTxt}`}</div>
    ${fitTxt}<div class="yr-wrap"><table class="yr"><thead><tr><th>Mese</th><th>Periodo</th><th>Lavoro</th><th class="n">%FTP</th><th class="n">Watt</th><th class="n">Vol.</th></tr></thead><tbody>${body}</tbody></table></div>
    <small class="yr-h">Tocca una cella per cambiarla · i watt seguono la tua FTP${ftp ? ` (${ftp} W)` : ' (impostala per vederli)'} · volume = % delle ore a settimana (sopra) · <button type="button" class="linklike" id="yrReset">Ripristina lo schema base</button></small>${pr.out.length && (atG || pr.races.length) ? `<small class="yr-leg">${atG ? '<span><i class="lg-g"></i>gara obiettivo</span>' : ''}${pr.races.length ? '<span><i class="lg-r"></i>altre gare</span>' : ''}</small>` : ''}`;
  const store = rs => {
    let cur = {}; try { cur = JSON.parse(localStorage.getItem('goal')) || {}; } catch { /* nuovo */ }
    try { localStorage.setItem('goal', JSON.stringify({ ...g, ...cur, season: 'year', year: rs })); } catch { /* ok */ }
    redraw();
  };
  $('goalOut').querySelector('.yr').addEventListener('change', e => {
    const el = e.target.closest('.yr-sel'); if (!el) return;
    const i = +el.dataset.i, k = el.dataset.k, rs = rows.map(r => ({ p: r.p, w: r.w, pct: r.pct, vol: r.vol })), r = rs[i];
    if (k === 'p') { r.p = el.value; if (!YEAR_WORK[r.p].includes(r.w)) { r.w = YEAR_WORK[r.p][0]; r.pct = null; } }
    else if (k === 'w') r.w = el.value;
    else if (k === 'pct') r.pct = el.value === '' ? null : +el.value;
    else r.vol = +el.value;
    // lavoro cambiato: intensità dentro i limiti del lavoro nuovo (quella dello schema base se è lo stesso lavoro)
    const L = YEAR_PCT[r.w];
    if (k === 'w' || k === 'p') r.pct = !L ? null : r.pct != null && r.pct >= L[0] && r.pct <= L[1] ? r.pct : YEAR_BASE[i].w === r.w ? YEAR_BASE[i].pct : r.w === 'gare' ? null : YEAR_STEPS[r.w][Math.floor(YEAR_STEPS[r.w].length / 2)];
    store(rs);
  });
  const saveG = yGoal => { let cur = {}; try { cur = JSON.parse(localStorage.getItem('goal')) || {}; } catch { /* nuovo */ }
    const ng = { ...g, ...cur, season: 'year', yGoal }; if (!yGoal) delete ng.yGoal;
    try { localStorage.setItem('goal', JSON.stringify(ng)); } catch { /* ok */ } redraw(); };
  const gChange = () => { const date = $('yrGDate').value, name = $('yrGName').value.trim(); saveG(date ? { name, date } : name ? { name, date: '' } : null); };
  $('yrGDate').addEventListener('change', gChange); $('yrGName').addEventListener('change', gChange);
  if ($('yrGDel')) $('yrGDel').onclick = () => saveG(null);
  if (ctx.races) {
    $('yrRAdd').onclick = async () => {
      const date = $('yrRDate').value, name = $('yrRName').value.trim();
      if (!date || sod(new Date(date + 'T00:00:00').getTime()) < sod(Date.now())) { $('yrRDate').focus(); return; }
      $('yrRAdd').disabled = true;
      await ctx.races.add({ name, date, cat: $('yrRCat').value, h: +$('yrRH').value || 0 });
    };
    $('goalOut').querySelectorAll('.yr-rdel').forEach(b => b.onclick = () => { const ev = others.find(e => String(e.id) === b.dataset.ev); if (ev) ctx.races.del(ev); });
  }
  if ($('yrShift')) $('yrShift').onclick = () => { if (!confirm(`Far scorrere tutto lo schema ${shift > 0 ? 'in avanti' : 'indietro'} di ${nM(shift)}?`)) return;
    store(rows.map((_, m) => { const r = rows[(m - shift + 12) % 12]; return { p: r.p, w: r.w, pct: r.pct, vol: r.vol }; })); };
  // grafico: la fitness prevista, colorata per periodo, con la gara
  const chartBox = $('goalChart')?.closest('.chart');
  if (chartBox) { chartBox.hidden = !pr.out.length; const rd = chartBox.previousElementSibling; if (rd?.classList.contains('bar-rd')) rd.hidden = chartBox.hidden; }
  if (pr.out.length) {
    const labels = pr.out.map(x => new Date(x.t + D / 2).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }));
    const PN = { base: 'Base', build: 'Build', race: 'Racing', tr: 'Transizione', taper: 'Scarico finale' };
    const gi = pr.out.findIndex(x => atG && x.t === yg.gd);
    // barretta: senza tocco la gara obiettivo (o l'ultimo punto)
    ctx.chart('goalChart', barretta({ type: 'line', data: { labels, datasets: [
      { label: 'Fitness prevista', data: pr.out.map(x => +x.c.toFixed(1)), borderColor: '#2f6fde', backgroundColor: '#2f6fde14', fill: true, pointRadius: 0, tension: .3, borderWidth: 2,
        segment: { borderColor: c => YEAR_COL[pr.out[c.p1DataIndex]?.p] || '#2f6fde' } },
      ...(pr.races.length ? [{ label: 'Gare in calendario', data: pr.out.map(x => (pr.races.some(r => r.t === x.t) ? +x.c.toFixed(1) : null)), borderColor: '#d64545', backgroundColor: '#fff', pointRadius: 5, pointHoverRadius: 6, pointBorderWidth: 2.5, showLine: false }] : []),
      ...(atG ? [{ label: yg.name || 'Gara', data: pr.out.map(x => (x.t === yg.gd ? +x.c.toFixed(1) : null)), borderColor: '#fff', backgroundColor: '#1f9d55', pointRadius: 8, pointHoverRadius: 9, pointBorderWidth: 2.5, showLine: false, order: -1 }] : []),
    ] }, options: { scales: { x: { ticks: { maxTicksLimit: 7 } } } } }, 'goalChart', i => {
      const k = i < 0 ? (gi >= 0 ? gi : pr.out.length - 1) : i, x = pr.out[k], col = YEAR_COL[x.p] || '#2f6fde';
      const rn = [...(gi === k ? [yg.name || 'Gara'] : []), ...pr.races.filter(r => r.t === x.t).map(r => `${r.name}${r.a ? ' (A)' : ''}`)];
      return { day: `<b>${labels[k]}</b>${rn.length ? ` · ${rn.map(esc).join(', ')}` : ''}`, boxes: [['Fitness', Math.round(x.c), col], ['Periodo', PN[x.p] || '–', col]] }; }));
  }
  $('yrReset').onclick = () => { if (confirm('Rimettere lo schema base? Le tue modifiche si perdono.')) store(null); };
}

// ---------- Pianificatore: carico settimanale per arrivare alla fitness voluta in una data ----------
export function goalCard(ctx) {
  let g = null;
  try { g = JSON.parse(localStorage.getItem('goal')); } catch { /* nessun obiettivo */ }
  const C0 = ctx.p[ctx.p.length - 1]?.ctl || 0;
  const def = { date: iso(Date.now() + 70 * D), ctl: Math.round(C0 + 10), name: '' };
  const saved = !!g;
  g = { ...def, ...g };
  // giorni in cui allenarsi: se non scelti, quelli abituali (dalle tue uscite)
  const habDays = (ctx.habits?.days || []).filter(d => d.kind === 'usual').map(d => d.i);
  const selDays = Array.isArray(g.days) && g.days.length ? g.days : habDays;
  // rulli o fuori: come l'hai scelto, altrimenti come esci di solito quel giorno
  const habMode = i => { const hd = ctx.habits?.days?.[i]; return hd?.rides > 0 ? (hd.indoor >= 0.5 ? 'in' : 'out') : (i >= 5 ? 'out' : 'in'); };
  const modeOf = i => g.mode?.[i] || habMode(i);
  // ore e TSS orario: da qui nasce la fitness raggiungibile
  const habH = Math.round((ctx.habits?.weeklySecs || 0) / 1800) / 2;
  // l'anno scorso negli stessi 3 mesi prima della data: confronto, e (se sei in pausa) ore e fondo di riferimento
  const ly = lastYearRef(g, ctx.acts, ctx.p);
  // come uscivi quando hai fissato l'obiettivo: TSS orario delle sedute del Piano, ore automatiche (quelle delle
  // settimane di carico) e ore che i tuoi giorni possono contenere. Gli stessi numeri che usa il calendario.
  const ref = goalRef(ctx.habits, ctx.acts, ly, g);
  const tph = ref.rate, fb = ref.hours, capH = ref.capH;
  const hoursOf = v => v || fb;
  const opts = { tph, fallback: fb, pmc: ctx.p, capH, lostH: ref.lostH, wkCut: ctx.wkCut || null }; // wkCut: giorni tolti nel Piano
  // ore in più verso l'obiettivo (spunta + quante): salvate come ore finali
  const plus0 = g.hoursEnd > 0 ? Math.max(0, Math.round(g.hoursEnd - hoursOf(g.hours))) : 0;
  const DN = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
  const gdBtn = (l, i) => { const on = selDays.includes(i), md = modeOf(i);
    return `<button type="button" class="gd${on ? ' on ' + md : ''}" data-i="${i}" data-m="${on ? md : ''}" aria-label="${DN[i]}: ${on ? (md === 'in' ? 'rulli' : 'fuori') : 'riposo'}">${l}${on ? `<i>${ico(md === 'in' ? 'casa' : 'albero')}</i>` : ''}</button>`; };
  const Y = yearMode(g);
  $('goalBody').innerHTML = `<div class="yr-mode-l">Come costruire la stagione</div>
    <div class="yr-mode" id="goalSeason"><button type="button" data-s=""${Y ? '' : ' class="on"'}>Dalla gara</button><button type="button" data-s="year"${Y ? ' class="on"' : ''}>Anno a periodi</button></div>
    <div class="goal-days" id="goalDays"><span class="gd-lbl">Giorni in cui ti alleni${Array.isArray(g.days) && g.days.length ? '' : ' (dalle tue abitudini)'} · tocca: ${ico('casa')} rulli → ${ico('albero')} fuori → riposo</span>${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(gdBtn).join('')}</div>
    <div class="goal-hours"><label for="goalHours">Ore a settimana</label><b id="goalHoursLbl"></b>
      <input type="range" id="goalHours" min="0" max="20" step="0.5" value="${g.hours || 0}"><small id="goalHoursInfo"></small></div>
    <div class="goal-str"${Y ? ' hidden' : ''}><input type="checkbox" id="goalMore"${plus0 ? ' checked' : ''} aria-label="Più ore negli ultimi 3 mesi"><span>Più ore negli ultimi 3 mesi</span></div>
    <div class="goal-plus" id="goalPlus"${plus0 && !Y ? '' : ' hidden'}>${[1, 2, 3, 4, 5, 6].map(n => `<button type="button" class="gp${n === (plus0 || 2) ? ' on' : ''}" data-n="${n}">+${n} h</button>`).join('')}<small id="goalHoursEndInfo"></small></div>
    <div class="goal-str"><input type="checkbox" id="goalStr"${g.strength !== false ? ' checked' : ''} aria-label="Corpo libero nei giorni di riposo"><span>Corpo libero nei giorni di riposo</span></div>
    <div class="goal-form">
      <label${Y ? ' hidden' : ''}>Evento <input id="goalName" placeholder="es. Granfondo" value="${(g.name || '').replace(/"/g, '&quot;')}"></label>
      <label${Y ? ' hidden' : ''}>Data <input type="date" id="goalDate" value="${g.date}"></label>
      <label${Y ? ' hidden' : ''}>Fitness voluta <input type="number" id="goalCtl" min="10" max="150" value="${g.ctl}"></label>
      <label class="goal-wide"${Y ? ' hidden' : ''}>Tipo di evento <select id="goalType">${Object.entries(GOAL_TYPES).map(([k, v]) => `<option value="${k}"${(g.type || '') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="goal-wide"${Y ? ' hidden' : ''}>Come ci arrivo <select id="goalStyle">${Object.entries(GOAL_STYLES).map(([k, v]) => `<option value="${k}"${(g.style || 'balanced') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="goal-wide">Mesociclo <select id="goalCycle">${[['3+1', '3+1'], ['2+1', '2+1'], ['auto', 'Automatico']].map(([k, v]) => `<option value="${k}"${(g.cycle || '3+1') === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
        <small class="goal-cyc">${g.cycle === 'auto' ? `Automatico: <b>${autoCycleInfo().cycle}</b>, perché ${autoCycleInfo().why}.` : g.cycle === '2+1' ? '2 settimane di carico e 1 di scarico.' : '3 settimane di carico e 1 di scarico, a mese (4+1 nei mesi da 5 settimane).'}</small></label>
      <label class="goal-wide">Settimana di scarico <select id="goalDl"><option value="recall"${g.dlEasy ? '' : ' selected'}>Con richiami leggeri</option><option value="easy"${g.dlEasy ? ' selected' : ''}>Tutto facile</option></select>
        <small class="goal-cyc">${g.dlEasy ? 'Solo fondo e uscite facili in Z1–Z2, niente lavori.' : 'Uscite più corte con 2 richiami leggeri: 50′ facili con 2×5′ a ritmo, per non perdere brillantezza.'}</small></label>
    </div><div id="goalOut"></div>`;
  const save = e => {
    const btns = [...$('goalDays').querySelectorAll('.gd')];
    const sel = btns.filter(b => b.dataset.m).map(b => +b.dataset.i);
    const mode = Object.fromEntries(btns.filter(b => b.dataset.m).map(b => [b.dataset.i, b.dataset.m]));
    const hours = +$('goalHours').value || null;
    const plus = $('goalMore').checked ? +($('goalPlus').querySelector('.gp.on')?.dataset.n || 2) : 0;
    const date = $('goalDate').value;
    // giorni: restano "dalle tue abitudini" finché non li cambi, così il piano può aggiungere un'uscita se serve
    const asHab = !(Array.isArray(g.days) && g.days.length) && sel.length === habDays.length && sel.every(i => habDays.includes(i));
    const ng = { name: $('goalName').value.trim(), date, ctl: +$('goalCtl').value, type: $('goalType').value, style: $('goalStyle').value,
      days: sel.length && !asHab ? sel : null, mode, strength: $('goalStr').checked, hours, hoursEnd: null,
      // inizio del ciclo 3+1: resta lo stesso finché non cambi data dell'evento
      start: saved && g.start && g.date === date ? g.start : iso(Date.now() - ((new Date().getDay() + 6) % 7) * D),
      cycle: $('goalCycle').value, ...($('goalDl').value === 'easy' ? { dlEasy: true } : {}), ...(g.season ? { season: g.season } : {}), ...(Array.isArray(g.year) ? { year: g.year } : {}),
      ...(g.yGoal ? { yGoal: g.yGoal } : {}), ...(Array.isArray(g.races) && g.races.length ? { races: g.races } : {}) };
    // mesociclo cambiato a stagione iniziata: vale da questa settimana, prima resta quello di allora
    if (saved && g.start && g.date === date) {
      const h = noteCycleChange(g, ng);
      if (h.length) ng.cycleHist = h;
      if (ng.cycle === 'auto') ng.autoNow = autoCycleInfo().cycle;
    }
    // riferimento del nuovo obiettivo (giorni, data e inizio come li salvi): lo stesso che userà la scheda dopo
    const r = goalRef(ctx.habits, ctx.acts, lastYearRef(ng, ctx.acts, ctx.p), ng);
    ng.hoursEnd = plus ? Math.round(((hours || r.hours) + plus) * 2) / 2 : null;
    // cambiate le ore: la fitness voluta si ricalcola su quello che le ore permettono (resta modificabile)
    if (['goalHours', 'goalMore', 'goalPlus'].includes(e?.target?.id) || e === 'suggest') {
      const ck = goalCheck(ng, C0, { tph: r.rate, fallback: r.hours, pmc: ctx.p, capH: r.capH, lostH: r.lostH, wkCut: ctx.wkCut || null });
      if (ck && ck.suggest > 0) ng.ctl = Math.round(ck.suggest);
    }
    try { localStorage.setItem('goal', JSON.stringify(ng)); } catch { /* ok */ }
    goalCard(ctx);
    ctx.onChange?.();
  };
  ['goalName', 'goalDate', 'goalCtl', 'goalType', 'goalStyle', 'goalCycle', 'goalDl', 'goalStr', 'goalHours', 'goalMore'].forEach(id => $(id).addEventListener('change', save));
  // slider a mezz'ore: 0 = automatico (dalle tue abitudini). Accanto: carico e fitness che quelle ore reggono
  const fH = v => String(v).replace('.', ',');
  const hm = v => `${Math.floor(v)}h${v % 1 ? '30' : '00'}`;
  const dShortG = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const hLbl = () => { const v = +$('goalHours').value, plus = $('goalMore').checked ? +($('goalPlus').querySelector('.gp.on')?.dataset.n || 2) : 0, v1 = plus ? hoursOf(v) + plus : 0;
    const hl = hoursLoad(hoursOf(v), tph, cycleAvgOf(g));
    $('goalHoursLbl').textContent = v ? hm(v) : `automatico: ~${fH(Math.round(fb * 2) / 2)} h nelle settimane di carico${habH ? ` (di solito ne fai ~${fH(habH)}${tph.season ? ', in stagione di più' : ''})` : ''}`;
    $('goalHoursInfo').textContent = `≈ ${Math.round(hl.cap)} TSS a settimana con le sedute del Piano (2 specifici, il resto fondo a ~${tph.z2} TSS l'ora${tph.road >= 1.005 ? `; fuori ×${tph.road.toFixed(2).replace('.', ',')} col fattore strada` : ''}) · fitness a regime ~${Math.round(hl.avg / 7)}${capH < hoursOf(v) - 0.25 ? ` · con i tuoi giorni ci stanno al massimo ~${fH(Math.round(capH * 2) / 2)} h` : ''}`;
    const gd = new Date($('goalDate').value + 'T00:00:00').getTime();
    $('goalHoursEndInfo').textContent = v1 && v1 !== hoursOf(v) && gd > 0
      ? `Da ${hm(hoursOf(v))} salgono gradualmente dal ${dShortG(gd - HOURS_RAMP * D)} fino a ${hm(v1)} dal ${dShortG(gd - HOURS_FULL * D)}, poi restano così fino all'obiettivo.`
      : ''; };
  $('goalHours').addEventListener('input', hLbl); hLbl();
  $('goalPlus').onclick = e => { const b = e.target.closest('.gp'); if (!b) return;
    $('goalPlus').querySelectorAll('.gp').forEach(x => x.classList.toggle('on', x === b)); save({ target: { id: 'goalPlus' } }); };
  // tondini: rulli → fuori → riposo → rulli
  $('goalDays').onclick = e => { const b = e.target.closest('.gd'); if (!b) return;
    b.dataset.m = { '': 'in', in: 'out', out: '' }[b.dataset.m || '']; save(); };

  // Dalla gara / Anno a periodi
  $('goalSeason').onclick = e => { const b = e.target.closest('button'); if (!b || b.classList.contains('on')) return;
    let cur = {}; try { cur = JSON.parse(localStorage.getItem('goal')) || {}; } catch { /* nuovo */ }
    const ng = { ...g, ...cur, season: b.dataset.s || undefined };
    if (!ng.season) delete ng.season;
    if (!ng.start) ng.start = iso(Date.now() - ((new Date().getDay() + 6) % 7) * D);
    try { localStorage.setItem('goal', JSON.stringify(ng)); } catch { /* ok */ }
    goalCard(ctx); ctx.onChange?.(); };
  const chartBox = $('goalChart')?.closest('.chart');
  if (chartBox) chartBox.hidden = false;
  if (Y) { yearTable(ctx, g, hoursOf(g.hours), tph, capH, () => { goalCard(ctx); ctx.onChange?.(); }); return; }

  const today = sod(Date.now());
  const out = $('goalOut');
  // stesse formule del Piano (plan.js), così scheda e settimana proposta dicono gli stessi numeri
  const ck = goalCheck(g, C0, opts);
  if (!ck || !(g.ctl > 0)) { out.innerHTML = '<p class="hint">Scegli una data da oggi in avanti e la fitness che vuoi avere.</p>'; return; }
  const { days, taper, ramp, weekly, reach, suggest, verdict, reason, earliest, hoursNeeded, hours: hrs, hoursEnd: hrsEnd } = ck;
  const loads4 = ctx.p.slice(-28).reduce((s, d) => s + (d.load || 0), 0) / 4;
  const planned = ctx.events.filter(e => e.date >= today && e.date < today + 7 * D).reduce((s, e) => s + (e.load || 0), 0);
  const projArr = ck.proj;
  const dLong = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  const hTxt = Math.abs(hrsEnd - hrs) >= 0.25 ? `${fH(Math.round(hrs * 2) / 2)} h a settimana che salgono a ${fH(Math.round(hrsEnd * 2) / 2)}` : `${g.hours ? '' : 'circa '}${fH(Math.round(hrs * 2) / 2)} h a settimana`;
  const better = Math.round(suggest) !== g.ctl && Math.round(suggest) > C0 ? ` <button type="button" class="goal-use" id="goalUse">Usa ${Math.round(suggest)}</button>` : '';
  const when = earliest ? (earliest <= ck.date ? `In modo sostenibile potresti arrivarci già il <b>${dLong(earliest)}</b>.` : `In modo sostenibile ci arrivi il <b>${dLong(earliest)}</b>.`)
    : `Con ${hTxt} a ${g.ctl} non ci arrivi in modo sostenibile: servono più ore o una fitness più bassa.`;
  let msg;
  if (verdict === 'taper') msg = `<div class="ana-note">Settimana dell'obiettivo: scarico, per arrivare freschi. Il Piano lo gestisce da solo.</div>`;
  else if (verdict === 'hold') msg = `<div class="ana-note good">Sei già all'obiettivo o sopra: si mantiene, e si arriva più freschi.</div>`;
  else {
    const head = { ok: '<i class="vd" style="--c:#1f9d55"></i><b>Sostenibile</b>', risk: '<i class="vd" style="--c:#d98a00"></i><b>Rischioso</b>', impossible: '<i class="vd" style="--c:#d64545"></i><b>Impossibile</b>' }[verdict];
    const daysTxt = ck.limitedByDays ? ` Con i giorni che hai ci stanno al massimo circa <b>${fH(Math.round(capH * 2) / 2)} h</b> a settimana: per usare le ore scelte aggiungi un giorno.` : '';
    const why = verdict === 'impossible' && reason === 'hours'
      ? `con ${hTxt} e le sedute del Piano al picco arrivi al massimo a <b>${Math.round(reach)}</b>. ${hoursNeeded ? `Per ${g.ctl} servirebbero circa <b>${fH(hoursNeeded)} h</b> a settimana negli ultimi 3 mesi.` : `Per ${g.ctl} non bastano neanche 25 h: scegli una data più lontana.`}${daysTxt}`
      : verdict === 'impossible' ? `servirebbe salire oltre +${SAFE_RAMP} di fitness a settimana: troppo poco tempo. Il Piano si ferma a +${SAFE_RAMP} e arrivi a circa <b>${Math.round(reach)}</b>.`
      : verdict === 'risk' ? `la fitness deve salire più di +${EASY_RAMP} a settimana in qualche periodo (all'inizio +${fH(ramp.toFixed(1))}): si può, ma il rischio di sovraccarico sale.`
      : `la fitness sale in modo regolare, sotto +${EASY_RAMP} a settimana, dentro le tue ore.`;
    msg = `<div class="ana-note ${{ ok: 'good', risk: 'warn', impossible: 'bad' }[verdict]}">${head}: ${why}${better}<br>${when}</div>`;
  }
  // Settimane in cui nel Piano hai tolto giorni ("Non posso") e il carico non ci sta tutto: la linea ne tiene conto
  const cuts = (ck.weeks || []).filter(w => w.cut > 0);
  if (cuts.length && !['taper', 'hold'].includes(verdict)) {
    const ck0 = goalCheck(g, C0, { ...opts, wkCut: null });
    const wkL = w => { const a = new Date(w.ws), b = new Date(w.ws + 6 * D); return `${a.getDate()}${a.getMonth() !== b.getMonth() ? ' ' + a.toLocaleDateString('it-IT', { month: 'short' }) : ''}–${b.getDate()} ${b.toLocaleDateString('it-IT', { month: 'short' })}`; };
    const lost = cuts.map(w => `${wkL(w)}: −${Math.round(w.cut)} TSS`).join(', ');
    const r0 = Math.round(ck0?.reach ?? reach), r1 = Math.round(reach);
    const tail = r1 < r0 ? `Al massimo arrivi a <b>${r1}</b> invece di ${r0}.` : r1 >= g.ctl ? `Il Piano lo recupera nelle settimane dopo: a ${g.ctl} ci arrivi lo stesso.` : `Dove arrivi non cambia (${r1}).`;
    msg += `<div class="ana-note goal-cut">✕ <b>Giorni tolti nel Piano</b> (${lost}): carico sotto il previsto, la linea della fitness ne tiene conto. ${tail}</div>`;
  }
  const lyPk = ly && ly.peak > ly.ctl + 1 && Math.abs(ly.peakDate - ly.date) > 3 * D; // picco in un altro momento
  // il blocco in corso (settimane di carico che restano e scarico) e le fasi della stagione, come nel calendario
  const W0 = ck.weeks[0], blk = W0 && W0.type !== 'taper' ? ck.weeks.filter(w => w.block === W0.block) : [];
  const ld = blk.filter(w => w.type === 'load'), dl = blk.find(w => w.type === 'deload');
  const cycle = ld.length ? ` In questo blocco: ${ld.length > 1 ? 'settimane di carico crescenti, circa' : 'settimana di carico da circa'} <b>${ld.map(w => Math.round(w.T)).join(' → ')}</b> TSS${dl ? `, poi <b>${Math.round(dl.T)}</b> nella settimana di scarico` : ', poi lo scarico finale'}.`
    : W0?.type === 'deload' ? ` Questa è una settimana di scarico (circa <b>${Math.round(W0.T)}</b> TSS).` : '';
  const dS = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const PH = { base: 'Base', build: 'Costruzione', specific: 'Specifica' }, segs = [];
  for (const w of ck.season.weeks) {
    if (!PH[w.phase] || w.ws + 7 * D <= today) continue;
    const last = segs[segs.length - 1];
    if (last?.phase === w.phase) { last.to = w.ws; if (w.type === 'load' && w.j === 0) last.n++; } else segs.push({ phase: w.phase, from: w.ws, to: w.ws, n: w.type === 'load' ? 1 : 0 });
  }
  const phases = segs.length ? `<div class="hint">${ico('calendario')} Mesociclo <b>${ck.season.cycle}</b> · ${segs.map(x => `<b>${PH[x.phase]}</b> ${x.from <= today ? 'fino al' : `dal ${dS(x.from)} al`} ${dS(x.to + 6 * D)}${x.n > 1 ? ` (${x.n} blocchi)` : ''}`).join(' · ')} · <b>scarico finale</b> dal ${dS(ck.season.taperFrom)}.</div>` : '';
  out.innerHTML = `${saved ? '' : '<p class="ana-note">Obiettivo non ancora salvato: cambia un campo per salvarlo e il Piano lo userà.</p>'}<div class="ana-nums">
      <div><b>${Math.round(weekly)}</b><span>TSS a settimana adesso (media)</span></div>
      <div><b>${Math.round(loads4)}</b><span>Media ultime 4 settimane</span></div>
      <div><b>${Math.round(planned)}</b><span>In calendario prossimi 7 gg</span></div>
    </div>${msg}${ly ? `<div class="goal-ly">${ico('calendario')} <b>L'anno scorso</b> negli stessi 3 mesi: ${fH(Math.round(ly.h0 * 2) / 2)} → ${fH(Math.round(ly.h1 * 2) / 2)} h a settimana (media ${fH(Math.round(ly.hours * 2) / 2)} h, ${Math.round(ly.tss)} TSS), fitness <b>${Math.round(ly.ctl)}</b> al ${new Date(ly.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}${lyPk ? `; picco <b>${Math.round(ly.peak)}</b> il ${new Date(ly.peakDate).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : ''}, con ${fH(Math.round(ly.peakHours * 2) / 2)} h a settimana nelle 6 settimane prima${lyPk ? ' del picco' : ''}. Con le ore scelte quest'anno il picco può arrivare fino a <b>${Math.round(reach)}</b>.</div>` : ''}<div class="hint">Fitness oggi ${Math.round(C0)} → ${g.ctl} ${g.name ? `per ${g.name.replace(/</g, '&lt;')} ` : ''}${days ? `in ${days} giorni` : 'oggi'}${taper ? `, con ${taper} giorni di scarico finale: la fitness voluta è il picco prima dello scarico, il giorno dell'obiettivo sarà circa ${Math.round(ck.end)} (più fresco)` : ''}.${cycle}</div>${phases}`;
  const use = $('goalUse');
  if (use) use.onclick = () => save('suggest');
  const labels = [], proj = [];
  for (let i = 0; i <= days; i++) {
    labels.push(new Date(today + i * D + D / 2).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }));
    proj.push(+(i ? projArr[i - 1] : C0).toFixed(1));
  }
  // barretta: senza tocco il giorno dell'obiettivo
  ctx.chart('goalChart', barretta({
    type: 'line',
    data: { labels, datasets: [
      { label: 'Fitness prevista', data: proj, borderColor: '#2f6fde', backgroundColor: '#2f6fde22', fill: true, pointRadius: 0, pointHoverRadius: 4, tension: .3 },
      { label: 'Obiettivo', data: labels.map(() => g.ctl), borderColor: '#1f9d55', borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, borderWidth: 1 },
    ] },
    options: { scales: { x: { ticks: { maxTicksLimit: 6 } } } },
  }, 'goalChart', i => { const k = i < 0 ? labels.length - 1 : i;
    return { day: k === labels.length - 1 ? `<b>${labels[k]}</b> · ${g.name ? g.name.replace(/</g, '&lt;') : 'obiettivo'}` : k ? `<b>${labels[k]}</b>` : '<b>oggi</b>', boxes: [['Fitness prevista', Math.round(proj[k]), '#2f6fde'], ['Obiettivo', g.ctl, '#1f9d55']] }; }));
}

// ---------- Anno a quadretti: un quadretto al giorno colorato per il carico ----------
let heatYear = new Date().getFullYear();
function heatCard(ctx) {
  const y = heatYear;
  $('heatTitle').innerHTML = `${ico('griglia')} Anno a quadretti · ${y}`;
  const loads = new Map();
  if (ctx.dayLoads) for (const [k, v] of Object.entries(ctx.dayLoads)) loads.set(k, v);
  else for (const a of ctx.acts) { const k = iso(a.date); loads.set(k, (loads.get(k) || 0) + (a.tss || 0)); }
  const ridesByDay = new Map();
  for (const a of ctx.acts) { const k = iso(a.date); if (!ridesByDay.has(k)) ridesByDay.set(k, a); }
  const jan1 = new Date(y, 0, 1), start = new Date(jan1); start.setDate(1 - ((jan1.getDay() + 6) % 7));
  const S = 12, G = 2, top = 16, left = 22;
  let cells = '', mlab = '', active = 0, tot = 0, streak = 0, bestStreak = 0, weekMax = 0, wk = 0;
  const col = v => !v ? 'var(--line)' : v < 40 ? '#b5d4f4' : v < 80 ? '#6fa8e8' : v < 120 ? '#2f6fde' : '#173e8a';
  const today = sod(Date.now());
  for (let w = 0; w < 54; w++) {
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start); dt.setDate(start.getDate() + w * 7 + d);
      if (dt.getFullYear() !== y) continue;
      const k = iso(dt), v = Math.round(loads.get(k) || 0);
      if (dt.getTime() <= today) { if (v) { active++; tot += v; streak++; bestStreak = Math.max(bestStreak, streak); } else streak = 0; }
      wk += v;
      if (dt.getDate() === 1) mlab += `<text x="${left + w * (S + G)}" y="10" class="heat-m">${MONTHS[dt.getMonth()]}</text>`;
      cells += `<rect x="${left + w * (S + G)}" y="${top + d * (S + G)}" width="${S}" height="${S}" rx="2.5" fill="${col(v)}"${dt.getTime() > today ? ' opacity=".35"' : ''}${ridesByDay.has(k) ? ` data-d="${k}" class="heat-r"` : ''}><title>${dt.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })}: ${v ? v + ' TSS' : 'riposo'}</title></rect>`;
    }
    weekMax = Math.max(weekMax, wk); wk = 0;
  }
  const dl = ['L', '', 'M', '', 'V', '', 'D'].map((t, i) => t ? `<text x="0" y="${top + i * (S + G) + 10}" class="heat-m">${t}</text>` : '').join('');
  const W = left + 54 * (S + G);
  $('heatBody').innerHTML = `<div class="heat-wrap"><svg viewBox="0 0 ${W} ${top + 7 * (S + G)}" class="heat">${mlab}${dl}${cells}</svg></div>
    <div class="heat-foot"><span><b>${active}</b> ${active === 1 ? 'giorno attivo' : 'giorni attivi'}</span><span><b>${tot.toLocaleString('it-IT')}</b> TSS</span><span><b>${bestStreak}</b> ${bestStreak === 1 ? 'giorno' : 'giorni di fila'} al massimo</span><span><b>${weekMax}</b> TSS nella settimana più carica</span>
    <span class="heat-leg">meno <i style="background:var(--line)"></i><i style="background:#b5d4f4"></i><i style="background:#6fa8e8"></i><i style="background:#2f6fde"></i><i style="background:#173e8a"></i> più</span></div>`;
  $('heatBody').querySelector('svg').onclick = e => {
    const k = e.target.dataset?.d;
    if (k) ctx.openDetail(ridesByDay.get(k));
  };
  $('heatPrev').onclick = () => { heatYear--; heatCard(ctx); };
  $('heatNext').onclick = () => { if (heatYear < new Date().getFullYear()) { heatYear++; heatCard(ctx); } };
}

// ---------- Bacheca dei record: record attuali e quando sono stati battuti ----------
const RECORDS = [
  { k: 'dist', icon: 'distanza', name: 'Uscita più lunga', val: a => a.distance / 1000, fmt: v => `${v.toFixed(1)} km` },
  { k: 'time', icon: 'crono', name: 'Più tempo in sella', val: a => a.movingTime / 3600, fmt: v => `${Math.floor(v)}h${String(Math.round((v % 1) * 60)).padStart(2, '0')}` },
  { k: 'up', icon: 'monte', name: 'Più dislivello', val: a => (a.indoor ? null : a.ascent), fmt: v => `${Math.round(v).toLocaleString('it-IT')} m` },
  { k: 'tss', icon: 'fiamma', name: 'TSS più alto', val: a => a.tss, fmt: v => `${Math.round(v)}` },
  { k: 'np', icon: 'fulmine', name: 'NP più alta (≥ 1 ora)', val: a => (a.movingTime >= 3600 ? a.np : null), fmt: v => `${Math.round(v)} W` },
  { k: 'spd', icon: 'tachimetro', name: 'Media più alta all\'aperto (≥ 30 km)', val: a => (!a.indoor && a.distance >= 30000 && a.movingTime ? a.distance / a.movingTime * 3.6 : null), fmt: v => `${v.toFixed(1)} km/h` },
];
async function recCard(ctx) {
  const asc = [...ctx.acts].sort((a, b) => a.date - b.date);
  const cur = {}, events = [];
  asc.forEach((a, i) => {
    for (const r of RECORDS) {
      const v = r.val(a);
      if (!(v > 0)) continue;
      if (!cur[r.k] || v > cur[r.k].v) {
        if (cur[r.k] && i >= 10) events.push({ r, a, v, prev: cur[r.k].v });
        cur[r.k] = { v, a };
      }
    }
  });
  const tiles = RECORDS.filter(r => cur[r.k]).map(r => `<button class="rec-tile" data-id="${cur[r.k].a.id}">
      <span class="rec-i">${ico(r.icon)}</span><b>${r.fmt(cur[r.k].v)}</b><span>${r.name}</span><small>${dShort(cur[r.k].a.date)}</small></button>`).join('');
  const all = await ctx.getCurve('all', false);
  const pw = [[60, '1′'], [300, '5′'], [1200, '20′'], [3600, '60′']].filter(([s]) => all?.[s]);
  const pwHtml = pw.length ? `<div class="rec-pw">${ico('fulmine')} Record di potenza: ${pw.map(([s, l]) => `<span><small>${l}</small> <b>${Math.round(all[s])} W</b></span>`).join('')}</div>` : '';
  // Una riga per tipo di record (l'ultima volta che è stato battuto), con quante volte nell'ultimo anno
  const lastBy = new Map();
  for (const e of events) lastBy.set(e.r.k, e);
  const yearAgo = Date.now() - 365 * D;
  const list = [...lastBy.values()].sort((x, y) => y.a.date - x.a.date).map(e => {
    const n = events.filter(x => x.r.k === e.r.k && x.a.date >= yearAgo).length;
    return `<li data-id="${e.a.id}"><span class="rec-i">${ico(e.r.icon)}</span>
      <span class="rec-t"><b>${e.r.name}: ${e.r.fmt(e.v)}</b><small>${dShort(e.a.date)} · ${e.a.name.replace(/</g, '&lt;')} · prima ${e.r.fmt(e.prev)}${n > 1 ? ` · battuto ${n} volte in un anno` : ''}</small></span></li>`;
  }).join('');
  $('recBody').innerHTML = `<div class="rec-grid">${tiles}</div>${pwHtml}
    ${list ? `<h3 class="rec-h">Quando li hai battuti</h3><ul class="rec-list">${list}</ul>` : ''}`;
  const byId = new Map(ctx.acts.map(a => [a.id, a]));
  $('recBody').querySelectorAll('[data-id]').forEach(el => { el.onclick = () => ctx.openDetail(byId.get(el.dataset.id)); });
}

// Fattore strada: quanto rendi fuori rispetto alla stima del Piano, per tipo di uscita; tocca un tipo per le uscite usate
function roadCard(ctx) {
  const el = $('roadBody'); if (!el) return;
  el.innerHTML = roadCardHtml(ctx.road, roadF);
  const byId = new Map(ctx.acts.map(a => [a.id, a]));
  el.querySelectorAll('[data-id]').forEach(b => { b.onclick = () => { const a = byId.get(b.dataset.id); if (a) ctx.openDetail(a); }; });
}

export async function renderAnalysis(ctx) {
  for (const f of [efCard, durCard, heatCard, climbCard, tripCard, roadCard]) {
    try { f(ctx); } catch (e) { console.error(f.name, e); }
  }
  for (const f of [cpCard, recCard]) f(ctx).catch(e => console.error(f.name, e));
}
