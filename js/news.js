import { ico } from './icons.js';
// Novità dopo un aggiornamento (riquadro in sovraimpressione, una volta per versione su ogni dispositivo) e barra
// "È disponibile una nuova versione" se l'app è aperta mentre esce un aggiornamento.
// A ogni versione con novità per gli atleti si aggiunge una voce in cima a NEWS (2–3 punti brevi).
export const NEWS = [
  { v: 'v407.02', items: ['<b>Sessione guidata per il corpo libero</b>: nel Calendario, nel Piano e in Dashboard tocca <b>▶ Inizia la sessione</b>. Riscaldamento, serie, recuperi e allungamento arrivano uno dopo l\'altro, con conto alla rovescia e bip sopra la musica, senza fermarla.', 'Gli esercizi a tempo partono da soli; per quelli a ripetizioni tocchi <b>✓ Fatto</b>. Lo schermo resta acceso.', '<b>Come si fa</b>: tocca la <b>i</b> accanto a un esercizio per vedere l\'omino e la spiegazione.'] },
  { v: 'v402.02', items: ['<b>Nuova barra in basso</b> (telefono e tablet in verticale): Dashboard, Amici, Calendario, Attività e <b>··· Altro</b>, che apre in una pagina tutto il resto: Analisi, Piano, Kloud, Impostazioni, Guida e Tema scuro.', '<b>Confronto rapido con un amico</b>: tocca un amico nella scheda Amici e si apre il confronto solo fra te e lui. In tabella tocca un nome e la sua linea si accende nel grafico.'] },
  { v: 'v384.04', items: ['<b>Readiness giorno per giorno</b>: in Dashboard scorri col dito sulla linea sotto l\'anello della Readiness.', 'L\'anello mostra quel giorno: punteggio, numero di ogni pilastro, frase e barre di TSS e fitness. Il giorno compare sopra l\'anello.', 'Lasci il dito e torna tutto a oggi.'] },
  { v: 'v373.01', items: ['<b>Nuovo menu laterale</b>: sul telefono si apre con <b>☰</b> in alto a sinistra o scorrendo col dito da sinistra verso destra. Dentro trovi anche Impostazioni, Guida e Tema scuro.', 'Su PC e tablet in orizzontale il menu è sempre a sinistra: la freccia <b>‹</b> in fondo lo riduce a sole icone.', '<b>👥 Amici</b>, nuova voce del menu: aggiungi i tuoi amici col codice amico e confrontate settimana, fitness, potenza migliore e gara obiettivo. Come stai e peso li vedono solo se lo scegli tu.'] },
  { v: 'v360', items: ['<b>Novità nella scheda Attività</b>: tocca un\'uscita e trovi 6 schede nuove: workout fatto vs previsto, effetto sul carico, deriva cardiaca, confronto con le volte scorse, riserva sopra soglia (W′) e cadenza.', 'Sui loro grafici scorri col dito: i numeri cambiano nelle caselline, senza fumetti.', 'Schede delle uscite più leggibili: fonte sotto la data, numeri principali in grande e barra facile / medio / intenso.'] },
  { v: 'v319', items: ['<b>Grafici a blocchi migliorati</b>: passandoci sopra (o toccando) vedi durata e watt del blocco; le serie di ripetute brevi si leggono una per una.', '<b>Calendario e Piano sistemati</b>, da PC e da smartphone: dettagli più ordinati.'] },
  { v: 'v254', items: ['<b>Le tue uscite disegnate a blocchi</b>: dai tuoi watt KAIROS ricostruisce i blocchi per zona, come nei workout. Le uscite libere li mostrano nel calendario e nel Piano.', 'Nel <b>dettaglio dell’uscita</b> il riquadro «Blocchi per zona» ha sopra la linea della tua potenza e, se seguivi un workout, il workout previsto tratteggiato: vedi dove sei stato sotto o sopra. La legenda accende e spegne ogni livello.'] },
  { v: 'v250', items: ['<b>Specifici più vari</b>: quando un tema del blocco torna, o più mesi di fila della tabella annuale hanno lo stesso lavoro, cambiano le strutture: SFR in salita, progressivi, soglia decrescente e criss-cross, VO2max 4×8′, 40/20 e 30/30.', 'Su strada niente più due sedute uguali nella stessa settimana.', 'I pulsanti ora si chiamano <b>↓ Riduci</b> e <b>↑ Aumenta</b>.', '<b>↑ Aumenta sugli allenamenti in calendario</b>: stesso limite del Piano (almeno 150 TSS in un giorno) e il margine della settimana in alto.'] },
  { v: 'v234', items: ['Grafico della forma nel Piano: mentre scorri col dito, linea verticale e pallini sul giorno toccato, come nella Dashboard.'] },
  { v: 'v233', items: ['<b>Fitness, fatica e forma nel Piano</b>: sotto i giorni un grafico con gli ultimi 3 giorni e la settimana prevista dal piano. Tocca un giorno per vedere i suoi valori; si aggiorna appena cambi qualcosa.'] },
  { v: 'v232', items: ['<b>Scarico a scelta</b>: nella scheda Obiettivo, «Settimana di scarico» con richiami leggeri (2×5′ a ritmo) o tutto facile.', 'Nel Piano i richiami si chiamano «Richiamo leggero», non più Sweet spot o Tempo.'] },
  { v: 'v231', items: ['Corretto: nella modifica guidata premendo − o + la pagina scorreva fino all\'Obiettivo. Ora resta ferma.'] },
  { v: 'v230', items: ['<b>Modifica guidata</b>: tocca la % di un blocco e scrivila a mano col tastierino; − e + restano per i passi di 5.'] },
  { v: 'v229', items: ['<b>Scarico e carico decisi da te</b>: nel Piano, su questa settimana o su una futura, «Fai scarico questa settimana» oppure, su uno scarico previsto, «Fai carico» (lo scarico passa alla settimana dopo). I blocchi dopo si riadattano.'] },
  { v: 'v228', items: ['<b>Integrazione, orario corretto</b>: il consiglio "prima" dice sempre da che orario parte («di solito il sabato parti alle 7:15») e non propone più un pasto alle 4–5 del mattino: pasto 2–3 ore prima solo dalle 8:30, colazione leggera tra 7:30 e 8:30, prima niente pasto.', 'Anche l\'allenamento consigliato in Dashboard ora mostra i passi in elenco compatto, come il calendario.', '<b>Integrazione più schematica</b>: carbo, liquidi, sodio e kcal su una riga; prima, durante e dopo in elenchi brevi.', '<b>Modifica guidata</b>: con un blocco di una serie selezionato, «+ Aggiungi blocco» chiede se metterlo dopo la serie (scelta iniziale) o dentro.'] },
  { v: 'v227', items: ['<b>Dettaglio più compatto</b>: nel calendario i passi dell\'allenamento in elenco (durata, zona, %, cadenza, watt) al posto del testo di intervals; sul telefono in verticale senza il grafico ripetuto.', '<b>Integrazione secondo l\'orario</b>: se parti presto (es. 5:30) il consiglio "prima" cambia: niente pasto, carboidrati la sera prima e qualcosa di veloce al risveglio.', 'Piano più pulito (via "fatto" e "già in calendario"), mappa che non copre più i menu, doppioni nascosti negli altri sport.'] },
  { v: 'v226', items: ['<b>Sposta un allenamento</b>: nel Piano tocca un giorno e usa ↑ ↓ per scambiarlo con il giorno prima o dopo. Quelli già nel calendario di intervals cambiano data anche lì.', 'Oggi non puoi? Seleziona il giorno di riposo e portalo a oggi con ↑: tutta la settimana slitta di un giorno.'] },
  { v: 'v225', items: ['<b>Readiness più chiara</b>: sotto 60 la Dashboard scrive «TSS facili oggi» e il Piano spiega che il limite è il tipo di lavoro (niente qualità), non il volume, con quanti TSS facili puoi fare.'] },
  { v: 'v224', items: ['<b>Più gare nell\'anno</b>: nella scheda Obiettivo, sotto la gara obiettivo, puoi aggiungere le altre gare (nome, data, A/B/C, durata). Se sei collegato a intervals si creano anche lì.', '<b>Grafico più chiaro</b>: pallino verde grande per la gara obiettivo, rossi per le altre, con la legenda.', 'Corretto: cambiando ore o mesociclo nella scheda si perdeva la gara obiettivo dell\'anno.'] },
  { v: 'v223', items: ['<b>Fitness prevista sull\'anno con le gare</b>: le gare in calendario entrano nella previsione e compaiono come pallini rossi sul grafico. Da intervals ora arrivano gli eventi dei prossimi 12 mesi (prima 70 giorni).'] },
  { v: 'v222', items: ['<b>Anno a periodi con la gara obiettivo</b>: scarico finale, attivazione e recupero; se la gara cade fuori dal Racing KAIROS propone di spostare lo schema.', '<b>Gare in calendario</b>: attivazione il giorno prima e recupero il giorno dopo; con una gara A la settimana si alleggerisce.', '<b>Grafico della fitness</b> sui prossimi 12 mesi, colorato per periodo.'] },
  { v: 'v221', items: ['<b>Anno a periodi</b>: nella scheda Obiettivo puoi costruire la stagione con una tabella mese per mese (Base, Build, Racing, Transizione) con lavoro, intensità in % FTP e volume. Il Piano la segue settimana per settimana.'] },
  { v: 'v220', items: ['<b>Mesociclo automatico più preciso</b>: ora guarda se nella settimana di scarico FC a riposo, HRV e sensazioni tornano ai tuoi valori da riposato. Se in 2 degli ultimi 4 scarichi non succede, passa al 2+1.'] },
  { v: 'v219', items: ['<b>Novità a ogni aggiornamento</b>: come questa, alla prima apertura dopo una nuova versione.', '<b>Avviso di aggiornamento</b>: se l\'app è aperta quando esce una versione nuova, una barra ti propone di caricarla con un tocco.'] },
  { v: 'v218', items: ['<b>Mesociclo a scelta</b> nella scheda Obiettivo: 3+1, 2+1 o automatico (lo sceglie KAIROS dai tuoi dati e ti dice perché).'] },
  { v: 'v217', items: ['<b>Forma a colori</b> anche nel riquadro della Dashboard, con il nome della zona (Ottimale, Zona grigia…).', '<b>iPad</b>: in orizzontale il menu in alto si vede di nuovo bene.'] },
  { v: 'v216', items: ['<b>Scarico intelligente</b>: con segnali di fatica (FC a riposo, forma, sensazioni, HRV) il Piano ti propone di anticipare lo scarico.'] },
];
const num = v => parseFloat(String(v || '').replace(/[^\d.]/g, '')) || 0; // v366.01 = correzione della v366
const KEY = 'newsSeen';
const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const set = v => { try { localStorage.setItem(KEY, v); } catch { /* ok */ } };

// Alla partenza: le novità delle versioni non ancora viste (al massimo le ultime 4). Chi installa adesso non vede
// nulla (è tutto nuovo); chi usava già l'app prima di questo riquadro vede le ultime novità.
export function showNews(appVersion, { existingUser = false } = {}) {
  let seen = get();
  if (!seen) {
    if (!existingUser) { set(appVersion); return; }
    seen = 'v215';
  }
  const list = NEWS.filter(n => num(n.v) > num(seen) && num(n.v) <= num(appVersion)).slice(0, 4);
  set(appVersion);
  if (!list.length) return;
  const ov = document.createElement('div');
  ov.className = 'news-ov';
  ov.innerHTML = `<div class="news" role="dialog" aria-modal="true" aria-labelledby="newsTitle">
    <h3 id="newsTitle">${ico('stella')} Novità della ${list[0].v}</h3><div class="news-s">KAIROS si è aggiornata${list.length > 1 ? `: ecco le ultime novità` : ''}</div>
    <ul>${list.flatMap(n => n.items).map(t => `<li>${t}</li>`).join('')}</ul>
    <button class="primary news-ok">Ho capito</button></div>`;
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 180); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') close(); };
  ov.onclick = e => { if (e.target === ov || e.target.closest('.news-ok')) close(); };
  document.addEventListener('keydown', esc);
  document.body.append(ov);
}

// Barra di aggiornamento: quando il service worker nuovo prende il controllo mentre l'app è aperta
// (la pagina si carica già dalla rete: se il service worker nuovo ha la stessa versione della pagina, l'app è già aggiornata e la barra non serve)
const swVersion = sw => new Promise(ok => { if (!sw) return ok(''); const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data?.version || ''); sw.postMessage({ ask: 'version' }, [c.port2]); setTimeout(() => ok(''), 2000); });
export function watchUpdates(reg, appVersion = '') {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller; // alla prima installazione non è un aggiornamento
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    if (!hadController || document.querySelector('.upd-bar')) return;
    const v = await swVersion(navigator.serviceWorker.controller);
    if (appVersion && v === appVersion) return; // pagina e service worker già alla stessa versione
    if (document.querySelector('.upd-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'upd-bar';
    bar.innerHTML = '<span>È disponibile una nuova versione di KAIROS</span><button>Aggiorna</button>';
    bar.querySelector('button').onclick = () => location.reload();
    document.body.append(bar);
  });
  // tornando sull'app (es. iPhone) si controlla se è uscita una versione nuova
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg?.update?.().catch(() => {}); });
}
