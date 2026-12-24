// Consigli strutturati per area: carico, recupero, tipo di lavoro, previsione.
// pmcData: giorni { date, load, ctl, atl } fino a oggi; activities: uscite; events: calendario intervals.

const D = 864e5;
const sum = a => a.reduce((s, x) => s + x, 0);
const avg = a => (a.length ? sum(a) / a.length : 0);
const f0 = x => Math.round(x);

// fase: { phase, deload } della settimana in corso nel Piano (null senza Piano): il consiglio sull'intensità la segue
export function structuredAdvice(pmcData, activities, events, wstat, fase = null) {
  if (!pmcData.length || !activities.length) {
    return [{ title: 'Inizia', icon: 'stella', items: [{ level: 'info', text: 'Carica o sincronizza qualche attività per ricevere consigli.' }] }];
  }
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const today = day0.getTime();
  const last = pmcData[pmcData.length - 1];
  const ctl = last.ctl, atl = last.atl, tsb = ctl - atl;
  const loads = n => pmcData.slice(-n).map(d => d.load || 0);
  const groups = [];

  // ---------- Carico ----------
  const carico = [];
  const acwr = ctl > 0 ? atl / ctl : 0;
  // con meno di 6 settimane di storico la fitness parte da zero: ACWR e crescita non sono ancora affidabili
  const young = pmcData.length < 42;
  if (young) carico.push({ level: 'info', text: `Storico breve (${pmcData.length} giorni): rapporto fatica/fitness e crescita della fitness diventano affidabili dopo circa 6 settimane di dati.` });
  else if (acwr > 1.5) carico.push({ level: 'bad', text: `Rapporto fatica/fitness (ACWR) ${acwr.toFixed(2)}: il carico recente è molto più alto di quello a cui sei abituato. Sopra 1,5 cresce il rischio di sovrallenamento e infortuni: riduci per qualche giorno.` });
  else if (acwr > 1.3) carico.push({ level: 'ok', text: `ACWR ${acwr.toFixed(2)}: stai spingendo. Va bene per un blocco di carico breve, non per più di 1–2 settimane.` });
  else if (acwr >= 0.8) carico.push({ level: 'good', text: `ACWR ${acwr.toFixed(2)}: carico recente in equilibrio con la tua fitness (zona ideale 0,8–1,3).` });
  else carico.push({ level: 'info', text: `ACWR ${acwr.toFixed(2)}: stai facendo meno di quanto la tua fitness sopporti; se non è una settimana di scarico, puoi aumentare.` });

  const wk = sum(loads(7));
  // solo le settimane che rientrano davvero nello storico (le mancanti non contano come settimane a zero)
  const prev4 = [1, 2, 3, 4].filter(i => pmcData.length >= 7 * (i + 1)).map(i => sum(pmcData.slice(-(7 * (i + 1)), -(7 * i)).map(d => d.load || 0)));
  const avg4 = avg(prev4);
  if (avg4 > 0) {
    const r = wk / avg4;
    const extra = r > 1.3 ? ' Aumento sopra il 30%: la settimana prossima tienila più leggera.'
      : r < 0.6 ? ' Settimana di scarico: ottimo per assorbire il lavoro.' : '';
    carico.push({ level: r > 1.3 ? 'ok' : r < 0.6 ? 'info' : 'good',
      text: `Ultimi 7 giorni: ${f0(wk)} TSS, ${r >= 1 ? '+' : ''}${f0((r - 1) * 100)}% rispetto alla media delle 4 settimane precedenti (${f0(avg4)}).${extra}` });
  }
  // Monotonia di Foster: giorni troppo simili tra loro = poco recupero
  const l7 = loads(7), m = avg(l7), sd = Math.sqrt(avg(l7.map(x => (x - m) ** 2)));
  if (m > 0 && (sd === 0 || m / sd > 2)) carico.push({ level: 'ok', text: `Monotonia ${sd ? (m / sd).toFixed(1) : 'massima'}: i giorni della settimana sono troppo simili. Alterna giorni duri a giorni davvero facili o di riposo.` });
  const ramp = ctl - (pmcData[Math.max(0, pmcData.length - 8)]?.ctl ?? ctl);
  const rampTxt = ramp > 8 ? ': troppo rapido, rischi di non recuperare' : ramp > 5 ? ': impegnativo (fino a +5 è sostenibile, oltre +8 troppo)' : ramp >= 2 ? ': crescita sostenibile' : '';
  if (!young) carico.push({ level: ramp > 8 ? 'bad' : ramp > 5 ? 'ok' : 'good', text: Math.abs(ramp) < 0.05 ? 'Fitness stabile negli ultimi 7 giorni.' // sotto 0,1 punti: niente «in calo di 0.0»
    : `Fitness ${ramp > 0 ? 'in crescita' : 'in calo'} di ${Math.abs(ramp).toFixed(1).replace('.', ',')} punti in 7 giorni${rampTxt}.` });
  groups.push({ title: 'Carico', icon: 'trend', items: carico });

  // ---------- Recupero ----------
  const rec = [...(wstat?.flags || [])];
  if (tsb < -30) rec.push({ level: 'bad', text: `Forma ${f0(tsb)}: fatica molto alta. Prevedi 1–2 giorni di riposo o recupero attivo in Z1.` });
  else if (tsb < -10) rec.push({ level: 'ok', text: `Forma ${f0(tsb)}: zona di allenamento produttivo. Inserisci un giorno facile ogni 3–4.` });
  else if (tsb <= 5) rec.push({ level: 'good', text: fase?.deload ? `Forma ${f0(tsb)}: equilibrio. Settimana di scarico: la qualità riprende col carico.` : `Forma ${f0(tsb)}: equilibrio, buon momento per un lavoro di qualità.` });
  else rec.push({ level: tsb > 25 ? 'ok' : 'good', text: `Forma +${f0(tsb)}: sei fresco${tsb > 25 ? ', anche troppo: rischi di perdere fitness' : ', ideale per una gara o un test'}.` });
  let streak = 0;
  for (let i = pmcData.length - 1; i >= 0 && (pmcData[i].load || 0) > 0; i--) streak++;
  if (streak >= 6) rec.push({ level: 'ok', text: `${streak} giorni di fila con allenamento: inserisci un giorno di riposo completo.` });
  if (!streak) {
    let off = 0;
    for (let i = pmcData.length - 1; i >= 0 && !((pmcData[i].load || 0) > 0); i--) off++;
    if (off >= 3) rec.push({ level: 'info', text: `${off} giorni senza allenamento.` });
  }
  groups.push({ title: 'Recupero', icon: 'letto', items: rec });

  // ---------- Tipo di lavoro ----------
  const tipo = [];
  const recent7 = activities.filter(a => a.date > Date.now() - 7 * D);
  const hard = recent7.filter(a => (a.ifactor ?? 0) >= 0.85).length;
  // Base, scarico e transizione: l'intensità (soglia, VO2max) non è prevista dal Piano, quindi non si chiede; si avvisa
  // solo se ce n'è più di quanta ne prevede. Costruzione, specifica, Build, Racing e senza obiettivo: come prima
  const calm = fase && (fase.deload || ['base', 'ybase', 'taper', 'transition', 'ytr', 'yfree'].includes(fase.phase));
  const fName = !fase ? '' : fase.deload ? 'settimana di scarico' : ['base', 'ybase'].includes(fase.phase) ? 'Base' : fase.phase === 'taper' ? 'scarico prima dell’obiettivo' : 'Transizione';
  // qui «intensa» = almeno 10′ in Z5 o sopra (VO2max e oltre): gli sweet spot previsti in Base possono superare IF 0,85
  const hiZ = recent7.filter(a => sum((a.zones || []).slice(4)) >= 600).length;
  if (calm) { if (hiZ >= 2) tipo.push({ level: 'ok', text: `${hiZ} sedute intense (10′ o più in Z5+) in 7 giorni in ${fName}: più di quanto prevede il Piano.` }); }
  else if (hard === 0 && recent7.length >= 2) tipo.push({ level: 'info', text: 'Nessuna seduta intensa negli ultimi 7 giorni: aggiungine una (soglia o VO2max) per stimolare la FTP.' });
  else if (hard >= 3) tipo.push({ level: 'ok', text: `${hard} sedute intense in 7 giorni: sono tante, 2 di qualità a settimana bastano.` });
  else if (hard) tipo.push({ level: 'good', text: `${hard === 1 ? 'Una seduta intensa' : hard + ' sedute intense'} negli ultimi 7 giorni: dose giusta.` });
  const long14 = Math.max(0, ...activities.filter(a => a.date > Date.now() - 14 * D).map(a => a.movingTime || 0));
  if (long14 < 2.5 * 3600) tipo.push({ level: 'info', text: `Uscita più lunga delle ultime 2 settimane: ${(long14 / 3600).toFixed(1)} h. Un lungo da 3 ore o più in Z2 a settimana sostiene la resistenza.` });
  // periodo: il blocco di carico in corso del Piano (3+1, 2+1…), senza Piano gli ultimi 28 giorni
  const bw = fase?.block, z = [0, 0, 0, 0, 0, 0, 0];
  const dd = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const zHead = !bw ? 'Ultimi 28 giorni' : bw.prev ? `Blocco ${bw.cyc} precedente · ${dd(bw.from)} – ${dd(bw.to - D)}` : `Blocco ${bw.cyc} · ${bw.week} · dal ${dd(bw.from)}`;
  activities.filter(a => (bw ? a.date >= bw.from && a.date < bw.to : a.date > Date.now() - 28 * D)).forEach(a => (a.zones || []).forEach((s, i) => (z[i] += s)));
  const zt = sum(z);
  if (zt) {
    const low = (z[0] + z[1]) / zt, mid = (z[2] + z[3]) / zt, high = (z[4] + z[5] + z[6]) / zt;
    // con il Piano: confronto con la Z3–Z4 prevista dagli allenamenti in calendario (avviso oltre +10 punti); senza: oltre il 40%
    const ref = fase?.block?.planMid, grey = ref != null ? mid > ref + 0.1 : mid > 0.4;
    const note = grey ? (ref != null ? ` Z3–Z4: ${f0(mid * 100)}%, previsto dal Piano ${f0(ref * 100)}%. Sposta ore verso Z2 e tieni il medio nelle sedute previste.` : ' Troppo tempo nella "zona grigia": sposta ore verso Z2 e concentra l\'intensità in poche sedute.')
      : ref != null ? ` In linea col Piano (Z3–Z4 prevista ${f0(ref * 100)}%).` : low >= 0.75 ? ' Distribuzione polarizzata: ottima.' : '';
    // schema: una barra divisa in facile / medio / intenso e sotto, per ognuno, % e ore
    const hm = x => { const m = Math.round(x / 60); return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}′` : `${m}′`; };
    const parts = [['Facile', 'Z1–Z2', low, z[0] + z[1], '#2f6fde'], ['Medio', 'Z3–Z4', mid, z[2] + z[3], '#d98a00'], ['Intenso', 'Z5+', high, z[4] + z[5] + z[6], '#d64545']];
    const html = `<div class="ad-dist"><div class="ad-h">${zHead}</div>
      <div class="ad-bar">${parts.map(([, , f, , c]) => (f > 0 ? `<i style="flex:${f.toFixed(3)};background:${c}">${f >= 0.12 ? `${f0(f * 100)}%` : ''}</i>` : '')).join('')}</div>
      <div class="ad-leg">${parts.map(([n, zz, f, t, c]) => `<span style="--c:${c}"><b>${f0(f * 100)}%</b> ${n} <small>${zz} · ${hm(t)}</small></span>`).join('')}</div>
      ${note ? `<div class="ad-note">${note.trim()}</div>` : ''}</div>`;
    tipo.push({ level: grey ? 'ok' : 'good', html, text: `${zHead}: ${f0(low * 100)}% facile (Z1–Z2), ${f0(mid * 100)}% medio (Z3–Z4), ${f0(high * 100)}% intenso (Z5+).${note}` });
  }
  groups.push({ title: 'Tipo di lavoro', icon: 'bersaglio', items: tipo });

  // ---------- Previsione con il piano di intervals ----------
  const prev = [];
  const planned = new Map();
  for (const e of events) {
    if (e.category !== 'WORKOUT' && !/RACE/.test(e.category || '')) continue;
    const d = new Date(e.date); d.setHours(0, 0, 0, 0);
    if (d.getTime() > today) planned.set(d.getTime(), (planned.get(d.getTime()) || 0) + (e.load || 0));
  }
  let c = ctl, a = atl;
  const fut = [];
  for (let i = 1; i <= 14; i++) {
    const dt = new Date(today); dt.setDate(dt.getDate() + i); // per giorni di calendario: regge il cambio dell'ora
    const t = dt.getTime(), load = planned.get(t) || 0;
    const form = c - a; // la forma di un giorno usa i valori della sera prima
    c += (load - c) * (1 - Math.exp(-1 / 42)); a += (load - a) * (1 - Math.exp(-1 / 7)); // stesse costanti del grafico
    fut.push({ t, form, ctl: c });
  }
  const wd = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' });
  if (planned.size) {
    const best = fut.slice(0, 7).reduce((mx, x) => (x.form > mx.form ? x : mx));
    // schema come «Tipo di lavoro»: tre caselline con il valore tra 7 giorni e, sotto, quello di oggi
    const sg = v => (v > 0 ? `+${v}` : String(v).replace('-', '−'));
    const cells = [['Fitness', f0(fut[6].ctl), `oggi ${f0(ctl)}`, '#2f6fde'], ['Forma', sg(f0(fut[6].form)), `oggi ${sg(f0(ctl) - f0(atl))}`, '#d98a00'], ['Più fresco', wd(best.t), `forma ${sg(f0(best.form))}`, '#1f9d55']];
    const html = `<div class="ad-dist"><div class="ad-h">Tra 7 giorni · con i workout pianificati</div>
      <div class="ad-leg">${cells.map(([n, v, sub, c]) => `<span style="--c:${c}"><small>${n}</small><b>${v}</b><small>${sub}</small></span>`).join('')}</div></div>`;
    prev.push({ level: 'info', html, text: `Con i workout pianificati, tra 7 giorni: fitness ${f0(fut[6].ctl)} (oggi ${f0(ctl)}) e forma ${f0(fut[6].form)}. Giorno più fresco della settimana: ${wd(best.t)} (forma ${f0(best.form)}).` });
    const race = events.filter(e => /RACE/.test(e.category || '') && e.date > Date.now()).sort((x, y) => x.date - y.date)[0];
    if (race) {
      const rd = new Date(race.date); rd.setHours(0, 0, 0, 0);
      const r = fut.find(x => x.t === rd.getTime());
      if (r) {
        const msg = r.form < 5 ? 'Troppo affaticato: alleggerisci i giorni prima.' : r.form > 25 ? 'Molto fresco: puoi permetterti un po\' più di carico prima.' : 'Nella finestra ideale (+5 / +25).';
        prev.push({ level: r.form >= 5 && r.form <= 25 ? 'good' : 'ok', text: `Gara "${race.name}" (${wd(r.t)}): forma prevista ${f0(r.form)}. ${msg}` });
      }
    }
  } else {
    prev.push({ level: 'info', text: 'Nessun allenamento pianificato su intervals nei prossimi giorni: pianificali per vedere come evolverà la forma.' });
  }
  const avgDaily = avg(loads(28));
  const trend = avgDaily > ctl + 2 ? ', quindi continuerà a salire' : avgDaily < ctl - 2 ? ', quindi calerà lentamente' : ', cioè resterà stabile';
  prev.push({ level: 'info', text: `Mantenendo il carico medio delle ultime 4 settimane (${f0(avgDaily * 7)} TSS a settimana) la fitness tenderà verso ${f0(avgDaily)}${trend}.` });
  groups.push({ title: 'Previsione', icon: 'previsione', items: prev });

  return groups;
}
