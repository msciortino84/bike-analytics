# Kairos

*Il momento giusto per spingere, il momento giusto per recuperare.*

App web per analizzare le uscite in bici: sincronizzazione da intervals.icu, caricamento di file `.fit`/`.json`, carico di lavoro (TSS, CTL/ATL/TSB), curva di potenza, zone, storico e consigli.

## Avvio sul PC

I moduli JavaScript non funzionano aprendo `index.html` con doppio clic: serve un piccolo server locale.

```powershell
cd C:\Sviluppo\BikeAnalytics
python -m http.server 8080
```

Poi apri http://localhost:8080.

## Primo utilizzo

1. Impostazioni → inserisci ID atleta e chiave API di intervals.icu (Settings → Developer Settings).
2. Premi **Sincronizza**: arrivano attività (ultimi 365 giorni), calendario, FTP/FC soglia/peso e curva di potenza.
3. In alternativa, nella scheda Attività carichi file `.fit` o `.json`.

## Se la sincronizzazione dice "CORS"

Il browser potrebbe bloccare le chiamate dirette a intervals.icu. Soluzione gratuita: un Cloudflare Worker che fa da ponte.

```js
export default {
  async fetch(req) {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    const r = await fetch('https://intervals.icu' + url.pathname + url.search, { headers: { Authorization: req.headers.get('Authorization') } });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
```

Poi in Impostazioni → Proxy metti `https://<nome>.workers.dev/api/v1`.

## Usarla da iPhone

Pubblica la cartella su GitHub Pages o Netlify (gratis), aprila in Safari e scegli Condividi → Aggiungi a Home.
I dati restano su ogni dispositivo: con intervals basta premere Sincronizza anche sull'iPhone.

## Struttura

- `js/fit.js`: lettura dei file FIT
- `js/metrics.js`: NP, IF, TSS, curva di potenza, zone, CTL/ATL/TSB
- `js/intervals.js`: API intervals.icu
- `js/advice.js`: consigli basati su regole
- `js/app.js`: interfaccia, grafici, archivio locale (IndexedDB)

## Collegare Garmin Connect (facoltativo)

Kairos può leggere sonno, HRV, FC a riposo e uscite direttamente da Garmin con la **Garmin Connect Personal API**.
Il browser non può chiamare Garmin direttamente, quindi serve un piccolo Cloudflare Worker (gratis) che tiene la chiave Garmin come segreto.

1. Su Garmin Connect web crea la chiave: Impostazioni → Personal API Key → Create Key.
2. Su dash.cloudflare.com → Workers → Create → "Hello World", chiamalo per esempio `kairos-garmin`, poi **Edit code**: incolla tutto `worker/garmin-worker.js` e premi **Deploy**.
3. Nel Worker → Settings → Variables and Secrets aggiungi due segreti (tipo *Secret*):
   - `GARMIN_API_KEY` = la chiave Garmin
   - `KAIROS_KEY` = una parola d'ordine a tua scelta
4. In Kairos → Impostazioni → Garmin Connect metti l'indirizzo del Worker (`https://kairos-garmin.<nome>.workers.dev`) e la stessa parola d'ordine, poi premi Sincronizza.

Cosa succede: a ogni sincronizzazione (all'apertura dell'app se sono passati più di 10 minuti, o premendo il pulsante) Kairos chiede a Garmin gli ultimi 90 giorni.
Sonno, HRV e FC a riposo di Garmin prendono il posto di quelli di intervals negli stessi giorni; le uscite Garmin vengono aggiunte solo se intervals non ha già un'uscita che parte entro 10 minuti.
La chiave Garmin scade (30 giorni – 1 anno, a scelta): quando la rinnovi, aggiorna solo il segreto `GARMIN_API_KEY` nel Worker.
