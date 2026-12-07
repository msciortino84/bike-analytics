# Proposte per il Piano (da un amico ciclista) — da fare dopo le considerazioni

Stato: **in discussione, non implementare ancora**.

## 1. Scarico anticipato dai segnali (deciso)
- Niente scheda fissa: nel Piano non compare nulla quando va tutto bene.
- Una **nota nel Piano** solo quando scatta, con il perché e un pulsante "Anticipa lo scarico"
  (la settimana diventa di scarico e il mesociclo riparte da lì).
- Due livelli: **consigliato** e **da fare** (niente "opzionale").
- Segnali, sempre rispetto ai valori abituali dell'atleta:
  - FC a riposo, media di 3 mattine: +2/4 bpm = segnale; oltre +4 = grave (oltre +4/5 per più giorni: "possibile malattia").
  - Forma (TSB): da -20 a -30 = segnale; sotto -30 = grave. Sopra -20 non conta da sola (-10/-30 è la zona produttiva).
  - Sensazioni: "così così" 3 mattine = segnale; "male" 2 mattine = grave.
  - HRV sotto la fascia normale: 2 giorni = segnale; 3+ giorni = grave.
- Regola: due segnali, oppure uno grave = consigliato; due gravi, oppure FC alta + sensazioni male = da fare.
- Soglie: confermate dall'utente in linea di massima (Forma da -20, FC su media 3 giorni, aggiunta HRV).

## 2. Mesociclo a scelta
- 3+1 (oggi fisso), 2+1, oppure automatico (dal recupero della forma negli scarichi passati).

## 3. Macrociclo a calendario ("anno a periodi")
- Alternativa al calcolo a ritroso dalla gara. Esempio del foglio:
  - Base nov-gen: forza 70/80/90% FTP
  - Build feb-apr: soglia 100/110/120% FTP
  - Racing mag-lug; Transizione ago-ott "a sensazione"
- Le % sono l'intensità dei lavori principali (330 = FTP dell'amico; 120% = 396 W). Watt dalla FTP di ognuno.
- Dentro ogni periodo vale il mesociclo scelto (2+1 o 3+1).
- **Modello deciso**: tabella "Anno" nel Piano, una riga per mese (nov-ott), sincronizzata come le altre personalizzazioni.
  Colonne: **Mese · Periodo (Base/Build/Racing/Transizione) · Lavoro principale (Forza/Soglia/Gare/A sensazione)
  · Intensità % FTP · Watt (calcolati dalla FTP) · Volume (ore o carico a settimana)**.
  Due modalità: "Dalla gara" (attuale) o "Anno a periodi". Chi sceglie l'anno parte dallo schema dell'amico già compilato.
- Costruzione: periodo di ~13 settimane = blocchi del mesociclo (2+1: 4 blocchi; 3+1: 3 blocchi) + 1 settimana di passaggio.
  L'intensità cambia all'inizio del blocco più vicino al cambio di mese. Racing guidato dalle gare
  (gara, recupero, richiamo, scarico); Transizione libera, senza scarichi programmati.
- Deciso: **lo schema lo tiene ogni atleta** (sincronizzato tra i suoi dispositivi); KAIROS propone uno schema base.
- **Schema base** (volume = % delle ore abituali dell'atleta, dal suo storico; mesociclo di partenza 3+1):
  | Mese | Periodo | Lavoro | Intensità | Volume |
  |---|---|---|---|---|
  | Nov | Base | Forza (rapporti duri) | 70% | 80% |
  | Dic | Base | Forza | 80% | 90% |
  | Gen | Base | Forza | 90% | 100% |
  | Feb | Build | Soglia | 100% | 105% |
  | Mar | Build | Soglia | 105% | 110% |
  | Apr | Build | Fuori soglia (VO2) | 115% | 110% |
  | Mag | Racing | Gare | — | 100% |
  | Giu | Racing | Gare | — | 100% |
  | Lug | Racing | Gare | — | 95% |
  | Ago | Racing | Mantenimento + gare (richiami 105%) | — | 105% |
  | Set | Transizione | A sensazione (attiva) | — | 75% |
  | Ott | Transizione | A sensazione | — | 60% |
  Con una gara obiettivo fuori dal Racing, KAIROS propone di far scorrere i periodi.

## Altre idee in sospeso
- Confronto tra atleti visibile a tutta la rete KAIROS: serve un piccolo server (Cloudflare Worker + KV),
  partecipazione volontaria, solo riassunti. Da decidere: voci, accesso (codice invito o elenco), account Cloudflare.
