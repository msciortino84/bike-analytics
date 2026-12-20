# KAIROS Cloud – come attivarlo (una volta sola, solo l'amministratore)

Il cloud è un Worker di Cloudflare con un database D1. Gratis, senza installare nulla: si fa tutto dal sito di Cloudflare.
Gli utenti non devono fare niente: con la nuova versione dell'app entrano da soli.

## 1. Account
Crea un account gratuito su dash.cloudflare.com.

## 2. Database
Menu **Storage & Databases → D1 SQL Database → Create**. Nome: `kairos`. Le tabelle si creano da sole.

## 3. Worker
1. **Compute (Workers) → Workers & Pages → Create → Start with Hello World**. Nome: `kairos-cloud` → **Deploy**.
2. **Edit code**: cancella tutto, incolla il contenuto di `cloud/worker.js` → **Deploy**.
3. Nel Worker, **Settings → Bindings → Add → D1 database**: nome variabile `DB`, database `kairos`.
4. **Settings → Variables and Secrets → Add**:
   - `ADMIN_IDS` = il tuo ID atleta di intervals (es. `i12345`, lo vedi in intervals.icu → Impostazioni). Tipo: Secret.
   - `ORIGINS` = `https://msciortino84.github.io` (tipo Text).
5. Copia l'indirizzo del Worker: `https://kairos-cloud.<tuo-nome>.workers.dev`.

## 4. App
Manda l'indirizzo: va messo in `js/cloud.js` (`CLOUD_URL`). Da quella versione l'app si collega al cloud.

## Prova
Aprendo `https://kairos-cloud.<tuo-nome>.workers.dev/v1/admin/users` nel browser deve rispondere `{"error":"sessione non valida"}`: vuol dire che funziona.

## Aggiornare il Worker
Quando `cloud/worker.js` cambia: **Edit code**, incolla la versione nuova, **Deploy**. Il database resta.

## Cosa salva
- `users`: ID e nome intervals, primo e ultimo accesso.
- `sessions`: un codice per dispositivo (si salva solo la sua impronta SHA-256).
- `access`: aperture dell'app (giorno e ora, dispositivo, versione, paese). Aperture a meno di 30′ dallo stesso dispositivo contano una volta.
- `profile`: impostazioni di KAIROS (obiettivo, scarichi, schede, FTP, riassunto del Piano).
- `usage`: contatori d'uso per dispositivo (pagine aperte, sincronizzazioni, allenamenti confermati e caricati).
- `diag`: stato della sincronizzazione (ultima riuscita, ultimo errore, quanti giorni hanno sonno, HRV e FC a riposo).
- `days`: fitness e fatica degli ultimi giorni; Readiness, sonno, HRV e FC a riposo solo se l'atleta acconsente.
- `codes`: il codice amico di ogni utente.
- `friends`: le amicizie e le richieste in attesa.
- `tries`: i codici amico sbagliati dell'ultima ora (oltre 10 si aspetta un'ora: niente tentativi a caso).
- `stats`: i valori riassunti che vedono gli amici (settimana, fitness, gara, potenza migliore; come sta e peso solo se l'atleta li condivide).

Mai uscite, indirizzo IP o chiavi di intervals. Il peso solo se l'atleta lo condivide con gli amici.
