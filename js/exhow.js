// Come si esegue ogni esercizio di forza proposto da KAIROS (circuiti A e B del Piano): 2–3 frasi pratiche.
// Si riconosce dal nome, quindi vale anche per i workout già su intervals; i nomi scritti a mano senza spiegazione restano senza.
import { exFig } from './exfig.js';
const HOW = {
  'squat': 'Piedi larghi quanto le spalle, punte un po’ in fuori. Scendi come per sederti finché le cosce sono parallele al pavimento, poi risali spingendo coi talloni. Schiena dritta, ginocchia in linea con le punte.',
  'squat con pausa 2″ in basso': 'Come lo squat: scendi come per sederti, resta fermo 2″ in basso, poi risali. Talloni a terra, schiena dritta, ginocchia in linea con le punte dei piedi.',
  'squat bulgaro': 'Di spalle a una sedia, appoggia il dorso di un piede sulla seduta e porta l’altro piede avanti di un passo lungo. Scendi col ginocchio dietro verso terra e risali spingendo col tallone davanti. Busto dritto; se perdi l’equilibrio tieniti al muro.',
  'affondi alternati': 'In piedi, fai un passo lungo in avanti e scendi finché entrambe le ginocchia sono piegate a 90°, poi torna su spingendo col piede davanti. Alterna le gambe. Il ginocchio davanti resta sopra la caviglia.',
  'affondi indietro': 'Fai un passo lungo all’indietro e scendi col ginocchio dietro quasi a terra, poi torna su spingendo col tallone della gamba davanti. Alterna. Più facile per le ginocchia dell’affondo in avanti.',
  'step-up su una sedia': 'Appoggia tutto il piede sulla sedia e sali spingendo con quella gamba, senza darti slancio con l’altra. Scendi piano. Usa una sedia robusta contro il muro; se è troppo alta, usa un gradino.',
  'ponte glutei': 'A pancia in su, ginocchia piegate e piedi a terra. Solleva il bacino fino ad allineare spalle, anche e ginocchia, stringi i glutei 1″ e scendi. Non inarcare la zona lombare.',
  'ponte glutei a una gamba': 'Come il ponte glutei, ma con una gamba tesa in aria: sollevi il bacino spingendo solo col tallone a terra. Il bacino resta dritto, senza ruotare. Poi cambi gamba.',
  'ponte glutei con pausa 3″ in alto': 'Come il ponte glutei: sollevi il bacino, resti fermo 3″ in alto stringendo i glutei, poi scendi piano. Non inarcare la schiena.',
  'plank': 'Avambracci a terra sotto le spalle, gambe tese sulle punte dei piedi. Corpo dritto dalla testa ai talloni: pancia e glutei contratti, bacino né alto né basso. Respira normalmente.',
  'plank con tocco alla spalla': 'In posizione da piegamento a braccia tese, tocca la spalla sinistra con la mano destra e poi viceversa. Il bacino deve restare fermo: coi piedi più larghi è più facile.',
  'plank alzando una gamba alla volta': 'In plank sugli avambracci, solleva una gamba tesa di una spanna, tienila 2″ e riappoggiala, poi l’altra. Il bacino non ruota e non si alza.',
  'sedia al muro': 'Schiena appoggiata al muro, scendi finché le cosce sono parallele al pavimento, ginocchia a 90° sopra le caviglie. Resta fermo per il tempo indicato, braccia libere.',
  'squat jump leggeri': 'Fai uno squat poco profondo e salta verso l’alto senza forzare. Atterra morbido sulle punte, piegando subito le ginocchia, e riparti. Meglio scarpe e pavimento non scivoloso.',
  'squat a metà, lenti': 'Scendi a metà dello squat in 3″, risali in 2″, senza mai fermarti né stendere del tutto le gambe. Le cosce restano sempre in tensione.',
  'dead bug': 'A pancia in su, braccia tese verso il soffitto e ginocchia piegate a 90° sopra le anche. Allunga insieme il braccio destro dietro la testa e la gamba sinistra in avanti, poi torna e cambia lato. La zona lombare resta schiacciata a terra.',
  'hollow hold': 'A pancia in su, solleva spalle e gambe tese da terra, braccia lungo i fianchi o sopra la testa: il corpo fa una barchetta. La zona lombare resta a terra. Più facile con le ginocchia piegate.',
  'bird dog': 'A quattro zampe, mani sotto le spalle e ginocchia sotto le anche. Allunga insieme il braccio destro in avanti e la gamba sinistra indietro, tieni 2″ e torna, poi cambia lato. La schiena resta piatta come un tavolo.',
  'calf raise a una gamba': 'In piedi su una gamba, tieniti leggero al muro. Sali sulla punta più in alto possibile, poi scendi lentamente. Se hai un gradino, fai scendere il tallone sotto il livello della punta.',
  'calf raise': 'In piedi, piedi paralleli. Sali sulle punte più in alto possibile, tieni 1″ e scendi lentamente. Ginocchia tese ma non bloccate.',
  'affondi laterali': 'Piedi larghi, fai un passo lungo di lato e scendi piegando quella gamba, con l’altra tesa. Spingi col tallone per tornare al centro. Busto dritto, ginocchio in linea con la punta.',
  'affondo laterale con pausa': 'Come l’affondo laterale: scendi di lato, resta fermo 2″ in basso, poi torna al centro spingendo col tallone. Busto dritto.',
  'affondi incrociati': 'Porta una gamba dietro e di traverso rispetto all’altra, come per un inchino, e scendi col ginocchio dietro verso terra. Torna su spingendo con la gamba davanti. Lavora l’esterno del gluteo.',
  'mountain climber': 'In posizione da piegamento a braccia tese, porta un ginocchio verso il petto e poi l’altro, alternando a ritmo. Bacino basso e fermo, mani sotto le spalle.',
  'mountain climber lenti': 'Come il mountain climber, ma lento: porta un ginocchio al petto in 2″, riportalo indietro, poi l’altro. Bacino basso e fermo, pancia contratta.',
  'skater': 'Salta di lato su un piede e atterra morbido sull’altro, portando la gamba libera dietro, come un pattinatore. Poi salta dall’altra parte. Ginocchio leggermente piegato all’atterraggio.',
  'push-up': 'Mani poco più larghe delle spalle, corpo dritto. Scendi col petto verso terra coi gomiti a 45° dal busto, poi spingi su. Se è troppo difficile, appoggia le ginocchia.',
  'push-up con pausa in basso': 'Come il piegamento: scendi col petto a un palmo da terra, resta fermo 2″, poi spingi su. Corpo dritto; anche sulle ginocchia va bene.',
  'push-up a mani strette': 'Mani sotto le spalle o più strette, gomiti che scorrono vicini al busto. Scendi e risali: lavora di più il tricipite. Anche sulle ginocchia va bene.',
  'plank laterale': 'Sul fianco, avambraccio a terra sotto la spalla, gambe tese una sopra l’altra. Solleva il bacino finché il corpo è dritto e resta fermo. Più facile con le ginocchia piegate a terra.',
  'plank laterale con gamba alzata': 'Come il plank laterale, ma solleva e tieni in alto la gamba di sopra. Il bacino non deve scendere. Poi cambia lato.',
  'plank laterale con rotazione': 'In plank laterale, porta il braccio libero sotto il busto ruotando, poi riaprilo verso il soffitto. Il bacino resta alto, il movimento è lento.',
  'superman': 'A pancia in giù, braccia tese avanti. Solleva insieme braccia, petto e gambe di pochi centimetri, tieni 2″ e scendi. Guarda il pavimento, senza alzare la testa.',
  'superman a braccia a y': 'Come il superman, ma con le braccia aperte a Y e i pollici verso l’alto. Solleva braccia e petto stringendo le scapole, tieni 2″ e scendi.',
  'superman alternato': 'A pancia in giù, braccia tese avanti. Solleva insieme il braccio destro e la gamba sinistra, tieni 2″ e scendi, poi cambia lato. Guarda il pavimento.',
  'dip su una sedia': 'Di spalle a una sedia ferma, mani sul bordo e gambe piegate davanti. Scendi piegando i gomiti all’indietro fino a circa 90°, poi spingi su. Schiena vicina alla sedia; con le gambe tese è più difficile.',
  'dip su una sedia, lenti': 'Come il dip su una sedia, ma scendi in 3″ e risali in 2″. Gomiti che vanno indietro, non di lato, e spalle lontane dalle orecchie.',
  'pike push-up': 'Mani a terra e bacino in alto, il corpo fa una V capovolta. Piega i gomiti portando la testa verso terra davanti alle mani, poi spingi su. Lavora le spalle.',
  'stacco a una gamba': 'In piedi su una gamba col ginocchio appena piegato, piega il busto in avanti allungando l’altra gamba dietro, finché busto e gamba sono quasi orizzontali. Torna su stringendo il gluteo. Schiena dritta; tieniti al muro se serve.',
  'equilibrio su una gamba': 'In piedi su una gamba, ginocchio appena piegato, sguardo fisso davanti. Resta fermo per il tempo indicato. Per renderlo più difficile, chiudi gli occhi.',
  'good morning': 'In piedi, mani dietro la testa e ginocchia appena piegate. Piega il busto in avanti spingendo il sedere indietro, con la schiena dritta, finché senti tirare dietro le cosce. Poi torna su.',
  'plank inverso': 'Seduto a terra, mani dietro i fianchi con le dita verso i piedi e gambe tese. Solleva il bacino finché il corpo è dritto dalle spalle ai talloni e resta fermo. Più facile con le ginocchia piegate.',
  'jumping jack': 'Salta aprendo le gambe e portando le braccia sopra la testa, poi salta richiudendo. Ritmo costante, atterraggio morbido sulle punte.',
  'burpee lenti': 'Da in piedi, accovacciati e appoggia le mani a terra, porta indietro i piedi uno alla volta fino al plank, poi riportali avanti e alzati. Senza salto e senza fretta.',
  'corsa sul posto a ginocchia alte': 'Corri sul posto portando le ginocchia all’altezza delle anche, sulle punte e con le braccia che accompagnano. Busto dritto, ritmo vivace.',
};
const norm = s => String(s || '').toLowerCase().replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[″"]/g, '″').replace(/\s+/g, ' ').trim();
export const exHow = name => HOW[norm(name)] || null;

// Il pulsantino «i» accanto all'esercizio e la spiegazione (nascosta) sotto
// Spiegazione a punti: una frase (o pezzo dopo «;») per riga, invece del testo continuo
export const howSteps = h => (h || '').split(/(?<=\.)\s+|[;:]\s+/).map(x => x.trim().replace(/\.$/, '')).filter(Boolean).map(x => x.charAt(0).toUpperCase() + x.slice(1));
export const howList = (h, esc) => `<ul class="ex-hl">${howSteps(h).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
// Una riga dell'elenco esercizi, sempre su una riga: nome (con … se non ci sta), serie e «i»; la spiegazione si apre sotto
// e, se il nome era tagliato, lo riporta intero sopra la figura
export const exLi = (name, reps, esc) => { const h = exHow(name);
  return `<li class="ex-li"><span class="ex-row"><span class="ex-n">${esc(name)}</span>${reps ? ` <b>${esc(reps)}</b>` : ''}${h ? `<button type="button" class="ex-hb" data-exhow aria-expanded="false" aria-label="Come si fa: ${esc(name)}">i</button>` : ''}</span>${h ? `<span class="ex-ht" hidden><b class="ex-fn">${esc(name)}</b>${exFig(norm(name))}${howList(h, esc)}</span>` : ''}</li>`; };
// Un solo ascoltatore per tutta l'app: apre/chiude la spiegazione senza far scattare i tocchi della scheda sotto
if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-exhow]'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const li = b.closest('li'), t = li?.querySelector('.ex-ht'); if (!t) return;
  const open = t.hidden; t.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.classList.toggle('on', open); li.classList.toggle('ex-open', open); const n = li.querySelector('.ex-n'); li.classList.toggle('ex-trunc', !!n && n.scrollWidth > n.clientWidth + 1);
}, true);
