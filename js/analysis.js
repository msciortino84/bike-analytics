// Analisi avanzate (scheda "Analisi"; ogni scheda si può portare in Dashboard dalle Impostazioni).
// CP e W′, efficienza aerobica, durabilità, pianificatore obiettivo, anno a quadretti, record.
const D = 864e5;
const $ = id => document.getElementById(id);
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const dShort = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: '2-digit' });

// ---------- Modello CP a 2 parametri: lavoro = CP·t + W′, sui migliori sforzi tra 3 e 20 minuti ----------
const CP_SECS = [180, 240, 300, 360, 420, 480, 600, 720, 900, 1200];
export function fitCP(curve) {
  if (!curve) return null;
  const pts = CP_SECS.filter(s => curve[s] > 0).map(s => [s, curve[s]]);
  if (pts.length < 4) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[0] * p[1]);
  const mx = avg(xs), my = avg(ys);
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  const cp = num / den, wp = my - cp * mx;
  return cp > 0 && wp > 0 ? { cp, wp } : null;
}

const rangeLbl = R => `${dShort(R.from)} → ${dShort(R.to)}`;

async function cpCard(ctx) {
  const R = ctx.R;
  // Grafico: i mesi del periodo scelto (almeno gli ultimi 3, per avere comunque una tendenza)
  const end = new Date(R.to);
  const first = new Date(Math.min(R.from, new Date(end.getFullYear(), end.getMonth() - 2, 1).getTime()));
  const months = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 0), last = e >= end;
    months.push({ d, key: `r.${iso(d)}.${iso(last ? end : e)}`, past: !last && e.getTime() < sod(Date.now()) });
  }
  const [curves, curP] = await Promise.all([Promise.all(months.map(m => ctx.getCurve(m.key, m.past))),
    ctx.getCurve(`r.${iso(R.from)}.${iso(R.to)}`, false)]);
  const fits = curves.map(fitCP);
  // Mese poco affidabile: W′ molto sopra il solito insieme a una CP sotto il solito.
  // Succede quando nel mese ci sono sforzi brevi forti ma nessuno sforzo lungo al massimo.
  const med = a => { const v = a.filter(x => x != null).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const mWp = med(fits.map(f => f?.wp)), mCp = med(fits.map(f => f?.cp));
  const weak = fits.map(f => !!f && mWp && mCp && f.wp > mWp * 1.4 && f.cp < mCp);
  const cur = fitCP(curP);
  const ftp = ctx.settings.ftp;
  const short = (R.to - R.from) / D < 42;
  let html = '';
  if (cur) {
    const est = Math.round(cur.cp * 0.95);
    let tip = '';
    if (ftp && est > ftp * 1.03) tip = `<div class="ana-note good">↑ La stima supera la tua FTP di ${est - ftp} W: forse è ora di aggiornarla o di fare un test.</div>`;
    else if (ftp && est < ftp * 0.93) tip = `<div class="ana-note warn">↓ La stima è sotto la tua FTP: nel periodo mancano sforzi massimali tra 3 e 20 minuti, oppure la forma è calata.</div>`;
    html = `<div class="ana-nums"><div><b>${Math.round(cur.cp)} W</b><span>CP · periodo</span></div>
      <div><b>${(cur.wp / 1000).toFixed(1)} kJ</b><span>W′ · riserva sopra CP</span></div>
      <div><b>${est} W</b><span>FTP stimata${ftp ? ` · tua ${ftp}` : ''}</span></div></div>${tip}
      ${short ? '<div class="hint">Periodo breve: la stima è affidabile solo se contiene sforzi al massimo tra 3 e 20 minuti.</div>' : ''}`;
  } else html = '<div class="ana-note warn">Nel periodo scelto mancano sforzi massimali tra 3 e 20 minuti: allarga il periodo per avere una stima.</div>';
  $('cpInfo').innerHTML = html + `<div class="cp-leg"><span><i class="l"></i>CP (W)</span>${weak.some(Boolean) ? '<span><i class="o"></i>mese poco affidabile</span>' : ''}<span><i class="b"></i>W′ (kJ, scala a destra)</span>${ftp ? '<span><i class="d"></i>FTP impostata</span>' : ''}<span class="cp-per">Periodo ${rangeLbl(R)}</span></div>`;
  $('cpHelp').innerHTML = `<details class="ana-help"><summary>Come leggerla</summary>
    <p><b>CP</b> è la potenza che sostieni a lungo: il tuo motore aerobico, molto vicino all'FTP. <b>W′</b> è la riserva, in kJ, da spendere <i>sopra</i> la CP: scatti, strappi, cambi di ritmo. Esempio: con CP 250 W e W′ 20 kJ, a 300 W svuoti la riserva in circa 6–7 minuti, a 350 W in poco più di 3.</p>
    <p><b>FTP stimata</b> ≈ 95% della CP. Se supera la FTP impostata di oltre il 3% (messaggio verde) aggiornala o fai un test: le tue zone sono troppo basse.</p>
    <p><b>Messaggio arancione</b>: quasi sempre significa che nel periodo <i>non hai fatto sforzi al massimo</i> tra 3 e 20 minuti, non che sei peggiorato. Senza uno sforzo vero la stima esce bassa.</p>
    <p><b>Grafico</b>: guarda i <b>picchi</b> della linea, che dicono quanto vali; le valli sono spesso mesi di solo fondo o di pausa. Le barre chiare sono la W′ del mese: alte = più esplosivo, basse con CP alta = passista.</p>
    <p><b>Per una stima affidabile</b> allarga il periodo a 3–6 mesi e ogni tanto fai uno sforzo al massimo di 3–5 minuti e uno di 12–20 minuti.</p>
  </details>`;
  ctx.chart('cpChart', {
    type: 'line',
    data: { labels: months.map(m => MONTHS[m.d.getMonth()] + (months.length > 12 ? ` ${String(m.d.getFullYear()).slice(2)}` : '')), datasets: [
      { label: 'CP', data: fits.map(f => f ? Math.round(f.cp) : null), borderColor: '#7b3fbf', backgroundColor: '#7b3fbf', spanGaps: true, tension: .3, order: 1,
        pointRadius: weak.map(w => (w ? 4 : 3)), pointBackgroundColor: weak.map(w => (w ? 'transparent' : '#7b3fbf')), pointBorderColor: weak.map(w => (w ? '#7b3fbf88' : '#7b3fbf')),
        segment: { borderDash: c => (weak[c.p0DataIndex] || weak[c.p1DataIndex] ? [4, 4] : undefined), borderColor: c => (weak[c.p0DataIndex] || weak[c.p1DataIndex] ? '#7b3fbf66' : undefined) } },
      ...(ftp ? [{ label: 'FTP impostata', data: months.map(() => ftp), borderColor: '#8888', borderDash: [4, 4], pointRadius: 0, borderWidth: 1, order: 2 }] : []),
      // W′: barre leggere sullo sfondo, con la sua scala a destra
      { type: 'bar', label: 'W′', yAxisID: 'y2', data: fits.map(f => f ? +(f.wp / 1000).toFixed(1) : null), backgroundColor: weak.map(w => (w ? '#7b3fbf0a' : '#7b3fbf1f')), borderColor: weak.map(w => (w ? '#7b3fbf33' : '#7b3fbf55')), borderWidth: 1, borderRadius: 4, barPercentage: .6, order: 3 },
    ] },
    options: { plugins: { legend: { display: false },
      tooltip: { callbacks: { label: t => t.dataset.label === 'W′' ? `W′: ${t.raw} kJ` : `${t.dataset.label}: ${t.raw} W`,
        footer: items => (weak[items[0]?.dataIndex] ? 'Stima poco affidabile: mancano sforzi al massimo di 12–20′' : '') } } },
      scales: { x: { ticks: { maxTicksLimit: 12 } }, y: { grace: '8%', ...(ftp ? { suggestedMax: ftp + 10 } : {}) },
        y2: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { color: '#7b3fbf99', callback: v => `${v} kJ`, maxTicksLimit: 5 } } } },
  });
}

// ---------- Efficienza aerobica: EF (NP ÷ FC) e disaccoppiamento delle uscite di fondo ----------
function efCard(ctx) {
  const R = ctx.R;
  // Filtro Tutte / Indoor / Outdoor (ricordato sul dispositivo)
  let mode = 'all';
  try { mode = localStorage.getItem('efMode') || 'all'; } catch { /* predefinito */ }
  $('efMode').querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.m === mode);
    b.onclick = () => { try { localStorage.setItem('efMode', b.dataset.m); } catch { /* ok */ } efCard(ctx); };
  });
  const rides = ctx.acts.filter(a => a.ef > 0 && a.date >= R.from && a.date < R.to + D && (a.movingTime || 0) >= 2700 && (a.ifactor ?? 1) <= 0.85
    && (mode === 'all' || (mode === 'in') === !!a.indoor))
    .sort((a, b) => a.date - b.date);
  const kind = mode === 'in' ? ' indoor' : mode === 'out' ? " all'aperto" : '';
  if (rides.length < 3) {
    $('efInfo').innerHTML = `<p class="hint">Nel periodo ${rangeLbl(R)} ci sono meno di 3 uscite di fondo${kind} (≥ 45 min, IF ≤ 0,85) con potenza e battito: allarga il periodo${mode !== 'all' ? ' o scegli Tutte' : ''}.</p>`;
    ctx.chart('efChart', { type: 'line', data: { labels: [], datasets: [] } });
    return;
  }
  const roll = rides.map((_, i) => avg(rides.slice(Math.max(0, i - 5), i + 1).map(a => a.ef)));
  // Confronto: seconda metà del periodo contro la prima
  const mid = R.from + (R.to + D - R.from) / 2;
  const e2 = avg(rides.filter(a => a.date >= mid).map(a => a.ef)), e1 = avg(rides.filter(a => a.date < mid).map(a => a.ef));
  const decs = rides.filter(a => a.decoupling != null).map(a => Math.abs(a.decoupling));
  const dAvg = avg(decs), dOk = decs.filter(x => x < 5).length;
  const half = Math.round((R.to + D - R.from) / D / 2);
  const [hn, hu, fem] = half >= 60 ? [Math.round(half / 30), 'mesi', false] : half >= 14 ? [Math.round(half / 7), 'settimane', true] : [half, 'giorni', false];
  const hl = `${hn} ${hu}`, ult = fem ? 'Ultime' : 'Ultimi', rif = fem ? 'alle' : 'ai';
  let note = '';
  if (e1 && e2) {
    const ch = (e2 / e1 - 1) * 100;
    note = `<div class="ana-note ${ch >= 1 ? 'good' : ch <= -2 ? 'warn' : ''}">${ch >= 1 ? '↑' : ch <= -2 ? '↓' : '→'} ${ult} ${hl} ${ch >= 0 ? '+' : ''}${ch.toFixed(1)}% rispetto ${rif} ${hl} prima: ${ch >= 1 ? 'a parità di battito produci più watt, la base aerobica migliora' : ch <= -2 ? 'efficienza in calo: fatica, caldo o poco fondo' : 'efficienza stabile'}.</div>`;
  } else note = '<div class="hint">Per il confronto servono uscite di fondo in tutte e due le metà del periodo.</div>';
  $('efInfo').innerHTML = `<div class="ana-nums"><div><b>${avg(rides.map(a => a.ef)).toFixed(2)}</b><span>EF medio · periodo</span></div>
    <div><b>${dAvg != null ? dAvg.toFixed(1) + '%' : '–'}</b><span>Disaccoppiamento${decs.length ? ` · ${dOk}/${decs.length} sotto 5%` : ''}</span></div>
    <div><b>${rides.length}</b><span>Uscite di fondo${kind} · periodo</span></div></div>${note}
    <div class="hint">Punti: singole uscite, verdi se il disaccoppiamento è sotto il 5%, arancio se sopra${mode === 'all' ? "; ■ indoor, ● all'aperto" : ''}. Linea: media delle ultime 6. Sui rulli il caldo alza il disaccoppiamento: confronta Indoor e Outdoor.</div>`;
  ctx.chart('efChart', {
    type: 'line',
    data: { labels: rides.map(a => dShort(a.date)), datasets: [
      { label: 'EF uscita', data: rides.map(a => +a.ef.toFixed(2)), showLine: false, pointRadius: 3.5,
        pointStyle: rides.map(a => (mode === 'all' && a.indoor ? 'rect' : 'circle')),
        pointBackgroundColor: rides.map(a => a.decoupling == null ? '#8889' : Math.abs(a.decoupling) < 5 ? '#1f9d55bb' : '#d98a00bb'), borderColor: 'transparent' },
      { label: 'Media 6 uscite', data: roll.map(v => +v.toFixed(2)), borderColor: '#2f6fde', pointRadius: 0, tension: .3, borderWidth: 2 },
    ] },
    options: { interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false },
      tooltip: { callbacks: { afterLabel: t => t.datasetIndex === 0 ? `${rides[t.dataIndex].name}${rides[t.dataIndex].indoor ? ' · indoor' : ''}${rides[t.dataIndex].decoupling != null ? ` · disacc. ${rides[t.dataIndex].decoupling.toFixed(1)}%` : ''}` : '' } } },
      scales: { x: { ticks: { maxTicksLimit: 6 } } } },
  });
}

// ---------- Durabilità: miglior 5′ dopo 1000/2000/3000 kJ di lavoro, rispetto al 5′ da fresco ----------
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
  for (const a of withS) {
    const r = durabilityOf(ctx.resample(a.streams.time, a.streams.power));
    for (const k of KJ) if (r[k]) { best[k] = Math.max(best[k], r[k]); cnt[k]++; }
  }
  let html = '';
  if (best[0]) {
    html += '<div class="dur-bars">' + KJ.map(k => {
      const pct = best[k] ? best[k] / best[0] * 100 : null;
      const col = pct == null ? 'var(--line)' : pct >= 95 ? '#1f9d55' : pct >= 90 ? '#2f6fde' : pct >= 85 ? '#d98a00' : '#d64545';
      return `<div class="dur-row"><span>${k ? `dopo ${k / 1000}.000 kJ` : 'da fresco'}</span>
        <span class="rp-bar"><i style="width:${pct ?? 0}%;background:${col}"></i></span>
        <b style="color:${col}">${best[k] ? Math.round(best[k]) + ' W' : '–'}</b><small>${pct != null ? Math.round(pct) + '%' : `${cnt[k]} uscite`}</small></div>`;
    }).join('') + '</div>';
    const p2 = best[2000] ? best[2000] / best[0] * 100 : null;
    html += `<div class="ana-note ${p2 == null ? '' : p2 >= 95 ? 'good' : p2 < 88 ? 'warn' : ''}">${p2 == null
      ? 'Ancora nessuna uscita oltre i 2.000 kJ con un 5′ intenso: servono uscite lunghe con un finale impegnativo.'
      : p2 >= 95 ? 'Ottima durabilità: anche stanco mantieni quasi tutta la potenza.'
      : p2 >= 88 ? 'Buona durabilità. Uscite lunghe con lavori nel finale la migliorano ancora.'
      : 'La potenza cala molto con la fatica: inserisci lavori a soglia nell\'ultima ora delle uscite lunghe.'}</div>`;
  } else html += '<p class="hint">Nessuna uscita lunga analizzata ancora.</p>';
  html += `<div class="hint">Miglior 5 minuti dopo aver speso 1.000, 2.000 e 3.000 kJ, su ${withS.length} uscite di almeno 2 ore degli ultimi 12 mesi.</div>`;
  if (missing.length) html += `<button id="durLoad" class="mini-btn">Analizza altre ${missing.length} uscite lunghe</button>`;
  $('durBody').innerHTML = html;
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

// ---------- Pianificatore: carico settimanale per arrivare alla fitness voluta in una data ----------
function goalCard(ctx) {
  let g = null;
  try { g = JSON.parse(localStorage.getItem('goal')); } catch { /* nessun obiettivo */ }
  const C0 = ctx.p[ctx.p.length - 1]?.ctl || 0;
  const def = { date: iso(Date.now() + 70 * D), ctl: Math.round(C0 + 10), name: '' };
  g = { ...def, ...g };
  $('goalBody').innerHTML = `<div class="goal-form">
      <label>Evento <input id="goalName" placeholder="es. Granfondo" value="${(g.name || '').replace(/"/g, '&quot;')}"></label>
      <label>Data <input type="date" id="goalDate" value="${g.date}"></label>
      <label>Fitness voluta <input type="number" id="goalCtl" min="10" max="150" value="${g.ctl}"></label>
    </div><div id="goalOut"></div>`;
  const save = () => {
    const ng = { name: $('goalName').value.trim(), date: $('goalDate').value, ctl: +$('goalCtl').value };
    try { localStorage.setItem('goal', JSON.stringify(ng)); } catch { /* ok */ }
    goalCard(ctx);
  };
  ['goalName', 'goalDate', 'goalCtl'].forEach(id => $(id).addEventListener('change', save));

  const a = Math.exp(-1 / 42), today = sod(Date.now());
  const days = Math.round((sod(new Date(g.date + 'T00:00:00')) - today) / D);
  const out = $('goalOut');
  if (!(days > 0) || !(g.ctl > 0)) { out.innerHTML = '<p class="hint">Scegli una data futura e la fitness che vuoi avere.</p>'; return; }
  const taper = days >= 21 ? 7 : days >= 10 ? 4 : 0, n = days - taper;
  const Tp = g.ctl * (taper ? 1.03 : 1); // nello scarico la fitness cala un po'
  const L = (Tp - C0 * a ** n) / (1 - a ** n);
  const ramp = (L - C0) * (1 - a ** 7);
  const loads4 = ctx.p.slice(-28).reduce((s, d) => s + (d.load || 0), 0) / 4;
  const planned = ctx.events.filter(e => e.date >= today && e.date < today + 7 * D).reduce((s, e) => s + (e.load || 0), 0);
  const Lsafe = C0 + 6 / (1 - a ** 7), reach = Lsafe + (C0 - Lsafe) * a ** n;
  let msg;
  if (L <= C0 * 0.9 && g.ctl <= C0) msg = `<div class="ana-note good">Sei già sopra l'obiettivo: puoi mantenere o arrivare più fresco.</div>`;
  else if (ramp > 8) msg = `<div class="ana-note warn">Servirebbe una rampa di +${ramp.toFixed(1)} di fitness a settimana: troppo ripida, rischio di sovraccarico. Con una rampa sostenibile (+6) arriveresti a circa <b>${Math.round(reach)}</b>.</div>`;
  else msg = `<div class="ana-note ${ramp > 5 ? '' : 'good'}">Rampa di +${ramp.toFixed(1)} a settimana: ${ramp > 5 ? 'impegnativa ma fattibile' : 'sostenibile'}.</div>`;
  out.innerHTML = `<div class="ana-nums">
      <div><b>${Math.round(L * 7)}</b><span>TSS a settimana da fare</span></div>
      <div><b>${Math.round(loads4)}</b><span>Media ultime 4 settimane</span></div>
      <div><b>${Math.round(planned)}</b><span>In calendario prossimi 7 gg</span></div>
    </div>${msg}<div class="hint">Fitness oggi ${Math.round(C0)} → ${g.ctl} ${g.name ? `per ${g.name.replace(/</g, '&lt;')} ` : ''}in ${days} giorni${taper ? `, con ${taper} giorni di scarico finale` : ''}.</div>`;
  const labels = [], proj = [];
  let c = C0;
  for (let i = 0; i <= days; i++) {
    labels.push(new Date(today + i * D).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }));
    if (i) c += ((i <= n ? L : L * 0.5) - c) * (1 - a);
    proj.push(+c.toFixed(1));
  }
  ctx.chart('goalChart', {
    type: 'line',
    data: { labels, datasets: [
      { label: 'Fitness prevista', data: proj, borderColor: '#2f6fde', backgroundColor: '#2f6fde22', fill: true, pointRadius: 0, tension: .3 },
      { label: 'Obiettivo', data: labels.map(() => g.ctl), borderColor: '#1f9d55', borderDash: [4, 4], pointRadius: 0, borderWidth: 1 },
    ] },
    options: { interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false } }, scales: { x: { ticks: { maxTicksLimit: 6 } } } },
  });
}

// ---------- Anno a quadretti: un quadretto al giorno colorato per il carico ----------
let heatYear = new Date().getFullYear();
function heatCard(ctx) {
  const y = heatYear;
  $('heatTitle').textContent = `Anno a quadretti · ${y}`;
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
  { k: 'dist', icon: '📏', name: 'Uscita più lunga', val: a => a.distance / 1000, fmt: v => `${v.toFixed(1)} km` },
  { k: 'time', icon: '⏱', name: 'Più tempo in sella', val: a => a.movingTime / 3600, fmt: v => `${Math.floor(v)}h${String(Math.round((v % 1) * 60)).padStart(2, '0')}` },
  { k: 'up', icon: '⛰', name: 'Più dislivello', val: a => a.ascent, fmt: v => `${Math.round(v).toLocaleString('it-IT')} m` },
  { k: 'tss', icon: '🔥', name: 'TSS più alto', val: a => a.tss, fmt: v => `${Math.round(v)}` },
  { k: 'np', icon: '⚡', name: 'NP più alta (≥ 1 ora)', val: a => (a.movingTime >= 3600 ? a.np : null), fmt: v => `${Math.round(v)} W` },
  { k: 'spd', icon: '🚀', name: 'Media più alta all\'aperto (≥ 30 km)', val: a => (!a.indoor && a.distance >= 30000 && a.movingTime ? a.distance / a.movingTime * 3.6 : null), fmt: v => `${v.toFixed(1)} km/h` },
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
      <span class="rec-i">${r.icon}</span><b>${r.fmt(cur[r.k].v)}</b><span>${r.name}</span><small>${dShort(cur[r.k].a.date)}</small></button>`).join('');
  const all = await ctx.getCurve('all', false);
  const pw = [[60, '1′'], [300, '5′'], [1200, '20′'], [3600, '60′']].filter(([s]) => all?.[s]);
  const pwHtml = pw.length ? `<div class="rec-pw">⚡ Record di potenza: ${pw.map(([s, l]) => `<span><small>${l}</small> <b>${Math.round(all[s])} W</b></span>`).join('')}</div>` : '';
  // Una riga per tipo di record (l'ultima volta che è stato battuto), con quante volte nell'ultimo anno
  const lastBy = new Map();
  for (const e of events) lastBy.set(e.r.k, e);
  const yearAgo = Date.now() - 365 * D;
  const list = [...lastBy.values()].sort((x, y) => y.a.date - x.a.date).map(e => {
    const n = events.filter(x => x.r.k === e.r.k && x.a.date >= yearAgo).length;
    return `<li data-id="${e.a.id}"><span class="rec-i">${e.r.icon}</span>
      <span class="rec-t"><b>${e.r.name}: ${e.r.fmt(e.v)}</b><small>${dShort(e.a.date)} · ${e.a.name.replace(/</g, '&lt;')} · prima ${e.r.fmt(e.prev)}${n > 1 ? ` · battuto ${n} volte in un anno` : ''}</small></span></li>`;
  }).join('');
  $('recBody').innerHTML = `<div class="rec-grid">${tiles}</div>${pwHtml}
    ${list ? `<h3 class="rec-h">Quando li hai battuti</h3><ul class="rec-list">${list}</ul>` : ''}`;
  const byId = new Map(ctx.acts.map(a => [a.id, a]));
  $('recBody').querySelectorAll('[data-id]').forEach(el => { el.onclick = () => ctx.openDetail(byId.get(el.dataset.id)); });
}

export async function renderAnalysis(ctx) {
  for (const f of [efCard, durCard, goalCard, heatCard]) {
    try { f(ctx); } catch (e) { console.error(f.name, e); }
  }
  for (const f of [cpCard, recCard]) f(ctx).catch(e => console.error(f.name, e));
}
