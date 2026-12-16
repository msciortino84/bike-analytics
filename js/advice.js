// ---------- Wellness: HRV, sonno, FC a riposo ----------
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

export function wellnessStatus(wellness) {
  const days = [...wellness].sort((a, b) => a.date - b.date);
  const today = days.filter(d => d.date > Date.now() - 2 * 864e5).pop() || null; // oggi o ieri
  // HRV come media mobile di 7 giorni (sul logaritmo) contro la media di 60: la notte singola
  // dell'Apple Watch (SDNN) oscilla troppo per decidere da sola. Fascia normale = ±0,5 dev. standard.
  const sdv = a => { const m = avg(a); return a.length > 1 ? Math.sqrt(avg(a.map(x => (x - m) ** 2))) : null; };
  const since = n => days.filter(d => d.date > Date.now() - n * 864e5);
  const lnB = since(60).filter(d => d.hrv > 0).map(d => Math.log(d.hrv));
  const ln7 = since(7).filter(d => d.hrv > 0).map(d => Math.log(d.hrv));
  const hrvBase = lnB.length ? Math.exp(avg(lnB)) : null;
  const hrv7 = ln7.length ? Math.exp(avg(ln7)) : null;
  const okR = d => d.restingHR >= 30 && d.restingHR <= 90;
  const rhrBase = avg(since(60).filter(okR).map(d => d.restingHR));
  const r7 = since(7).filter(okR).map(d => d.restingHR);
  const rhr7 = r7.length >= 3 ? avg(r7) : null;
  const res = { today, hrvBase, rhrBase, hrv7, rhr7, flags: [] };
  if (lnB.length >= 7 && ln7.length >= 3) {
    const sB = sdv(lnB) || 0.1, z = (avg(ln7) - avg(lnB)) / sB;
    res.hrvZ = z; res.hrvBand = [Math.exp(avg(lnB) - 0.5 * sB), Math.exp(avg(lnB) + 0.5 * sB)];
    const pct = Math.round(Math.abs(hrv7 / hrvBase - 1) * 100);
    if (z < -1.5) res.flags.push({ level: 'bad', key: 'hrv', text: `HRV media 7 giorni ${Math.round(hrv7)} ms, ${pct}% sotto la tua norma (${Math.round(hrvBase)}): il corpo non sta recuperando. Riduci il carico per qualche giorno.` });
    else if (z < -0.5) res.flags.push({ level: 'ok', key: 'hrvtrend', text: `HRV media 7 giorni ${Math.round(hrv7)} ms, sotto la tua fascia normale: accumuli fatica, evita lavori molto intensi.` });
    else res.flags.push({ level: 'good', key: 'hrvok', text: `HRV media 7 giorni ${Math.round(hrv7)} ms, ${z > 0.5 ? 'sopra' : 'dentro'} la tua fascia normale: recupero ok.` });
  }
  if (rhr7 && rhrBase && rhr7 > rhrBase + 3) res.flags.push({ level: 'ok', key: 'rhr', text: `FC a riposo media 7 giorni ${Math.round(rhr7)} bpm, +${Math.round(rhr7 - rhrBase)} rispetto al solito: possibile fatica o inizio di malanno.` });
  if (today?.sleepSecs && today.sleepSecs < 6 * 3600) res.flags.push({ level: 'ok', key: 'sleep', text: `Hai dormito ${(today.sleepSecs / 3600).toFixed(1)} h: meglio un allenamento facile.` });
  return res;
}

// ---------- Allenamento del giorno ----------
// Le descrizioni usano la sintassi workout di intervals.icu, così diventano allenamenti strutturati.
const WORKOUTS = {
  rest: { name: 'Riposo', minutes: 0, text: 'Giorno di riposo completo, oppure 20-30 minuti di camminata o stretching.', description: '' },
  recovery: { name: 'Recupero attivo', minutes: 45, text: '45 minuti molto facili in Z1, cadenza agile.',
    description: '- 45m 50% 90rpm' },
  endurance: { name: 'Endurance Z2', minutes: 90, text: '1h30 costante in Z2, la base della resistenza aerobica.',
    description: 'Warmup\n- 10m ramp 50-65% 85-95rpm\n\nMain set\n- 70m 65-72% 85-95rpm\n\nCooldown\n- 10m 50% 85-95rpm' },
  sweetspot: { name: 'Sweet Spot 3x12', minutes: 75, text: '3 ripetute da 12 minuti all\'88-92% FTP con 5 minuti di recupero.',
    description: 'Warmup\n- 15m ramp 50-75% 85-95rpm\n\nMain set 3x\n- 12m 88-92% 85-95rpm\n- 5m 55% 85-95rpm\n\nCooldown\n- 9m 50% 85-95rpm' },
  threshold: { name: 'Soglia 2x20', minutes: 80, text: '2 ripetute da 20 minuti al 95-100% FTP con 8 minuti di recupero.',
    description: 'Warmup\n- 15m ramp 50-75% 85-95rpm\n\n3x\n- 1m 110% 95-105rpm\n- 1m 50% 85-95rpm\n\nMain set 2x\n- 20m 95-100% 85-95rpm\n- 8m 55% 85-95rpm\n\nCooldown\n- 5m 50% 85-95rpm' },
  vo2: { name: 'VO2max 5x4', minutes: 70, text: '5 ripetute da 4 minuti al 110-120% FTP con 4 minuti di recupero.',
    description: 'Warmup\n- 15m ramp 50-75% 85-95rpm\n\n2x\n- 30s 120% 95-105rpm\n- 1m30s 50% 85-95rpm\n\nMain set 5x\n- 4m 110-120% 95-105rpm\n- 4m 50% 85-95rpm\n\nCooldown\n- 10m 50% 85-95rpm' },
  openers: { name: 'Attivazione pre-gara', minutes: 45, text: '45 minuti facili con 3 brevi accelerazioni per arrivare brillante alla gara.',
    description: '- 20m 60% 85-95rpm\n\n3x\n- 1m 105% 85-95rpm\n- 3m 55% 85-95rpm\n\n- 13m 55% 85-95rpm' },
};

export function suggestWorkout(pmcData, activities, events, wstat, ready) {
  const last = pmcData[pmcData.length - 1] || { ctl: 0, atl: 0 };
  const tsb = last.ctl - last.atl;
  const reasons = [];
  const hard = a => (a.ifactor ?? 0) >= 0.85;
  const recent = activities.filter(a => a.date > Date.now() - 7 * 864e5);
  const lastTwo = activities.filter(a => a.date > Date.now() - 2 * 864e5);
  const race = events.find(e => /RACE/.test(e.category || '') && e.date > Date.now() - 864e5);
  const sodT = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const daysToRace = race ? Math.round((sodT(race.date) - sodT(Date.now())) / 864e5) : null; // giorni di calendario
  let pick;

  // Allenamenti già pianificati nei prossimi 2 giorni: un lavoro duro domani o dopodomani
  // esclude la qualità oggi, per arrivarci freschi.
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const next = events
    .filter(e => (e.category === 'WORKOUT' || /RACE/.test(e.category || '')) && e.date >= day0.getTime() + 864e5 && e.date < day0.getTime() + 3 * 864e5)
    .map(e => {
      const h = (e.duration || 0) / 3600;
      const IF = e.load && h ? Math.sqrt(e.load / h / 100) : 0;
      const dIn = Math.round((new Date(e.date).setHours(0, 0, 0, 0) - day0.getTime()) / 864e5);
      return { ...e, IF, dIn, hard: /RACE/.test(e.category || '') || IF >= 0.85 || (e.load || 0) >= 90 || h >= 3 };
    }).sort((x, y) => x.date - y.date);
  const nextHard = next.find(e => e.hard);
  const when = e => (e.dIn === 1 ? 'domani' : 'dopodomani');
  const nm = e => String(e.name || '').replace(/^\d{4}-\d{2}-\d{2}\s*-?\s*/, '');
  const nextNote = nextHard ? `${when(nextHard)} hai "${nm(nextHard)}"${nextHard.load ? ` (${nextHard.load} TSS)` : ''}` : null;

  // La Readiness ha la precedenza: sotto 40 recupero, sotto 60 solo fondo
  if (ready?.layoff && ready.score >= 60 && !(daysToRace != null && daysToRace <= 1)) { // rientro dopo un fermo: fondo
    pick = 'endurance';
    reasons.push(`rientro dopo ${ready.layoff.days} giorni senza allenamenti: prima un po' di fondo`);
    return { key: pick, ...WORKOUTS[pick], reasons };
  } else if (ready && ready.score < 60 && !(daysToRace != null && daysToRace <= 1)) {
    pick = ready.score < 25 ? 'rest' : ready.score < 40 || (nextHard && nextHard.dIn === 1) ? 'recovery' : 'endurance';
    reasons.push(`Readiness ${ready.score} (${ready.level.name.toLowerCase()})`);
    if (nextNote) reasons.push(`${nextNote}: arrivaci recuperato`);
    return { key: pick, ...WORKOUTS[pick], reasons };
  }
  if (nextHard && !(daysToRace != null && daysToRace <= 1)) {
    // domani duro: oggi recupero o fondo breve; dopodomani duro: fondo, niente qualità
    pick = nextHard.dIn === 1 ? (tsb < -15 ? 'recovery' : 'endurance') : 'endurance';
    reasons.push(`${nextNote}: oggi niente lavori intensi`);
    return { key: pick, ...WORKOUTS[pick], reasons };
  }
  if (daysToRace != null && daysToRace <= 1) { pick = 'openers'; reasons.push(`gara "${race.name}" ${daysToRace <= 0 ? 'oggi' : 'domani'}`); }
  else if ((wstat?.hrvZ ?? 0) < -1.5 || tsb < -35) { pick = tsb < -40 ? 'rest' : 'recovery'; reasons.push(wstat?.hrvZ < -1.5 ? 'HRV (media 7 gg) molto bassa' : `forma molto negativa (${tsb.toFixed(0)})`); }
  else if (daysToRace != null && daysToRace <= 7) { pick = 'endurance'; reasons.push(`scarico: gara tra ${daysToRace} giorni`); }
  else if (tsb < -20 || (wstat?.hrvZ ?? 0) < -0.5 || wstat?.flags.some(f => f.key === 'sleep' || f.key === 'rhr')) {
    pick = 'endurance';
    reasons.push(tsb < -20 ? `fatica alta (forma ${tsb.toFixed(0)})` : 'recupero non ottimale (HRV, sonno o FC a riposo)');
  } else if (lastTwo.some(hard)) { pick = 'endurance'; reasons.push('lavoro intenso nelle ultime 48 ore'); }
  else {
    const qualityThisWeek = recent.filter(hard).length;
    if (qualityThisWeek >= 2) { pick = 'endurance'; reasons.push(`già ${qualityThisWeek} sedute intense questa settimana`); }
    else {
      const lastVo2 = recent.some(a => (a.ifactor ?? 0) >= 0.95);
      pick = tsb > -5 ? (lastVo2 ? 'threshold' : 'vo2') : 'sweetspot';
      reasons.push(tsb > -5 ? `sei fresco (forma ${tsb.toFixed(0)})` : `forma ${tsb.toFixed(0)}: carico produttivo`);
    }
  }
  return { key: pick, ...WORKOUTS[pick], reasons };
}
