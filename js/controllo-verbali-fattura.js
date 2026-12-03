/* ============================================================
   CONTROLLO DEI VERBALI DI UNA FATTURA — dalla segreteria (03/12/2026)

   Il caso: la fattura 61 di Caon era ferma nella Zona Coordinatore per
   sei verbali che il controllo segnala e su cui nessuno aveva deciso, ma
   qui «Approva» era acceso. Il controllo dei verbali sta nel browser, nel
   gestionale (controllo-verbale.js, riepilogo-verbali.js, una sola copia
   dei controlli), e il database non lo vedeva; fino al 02/12 girava al
   clic del Coordinatore su «Approva», e dal 02/12 approva la segreteria.

   Qui si caricano GLI STESSI FILE dal gestionale pubblicato (stesso
   dominio) e si esegue lo stesso controllo, che ne scrive l'esito nel
   database (visite_controllo_esiti). Da lì fattura_questioni_aperte conta
   anche il verbale segnalato e mai deciso, e il trigger rifiuta
   l'approvazione se un verbale non ha un controllo registrato dopo la
   sua ultima modifica. Nessuna copia dei controlli in questa app.

   Se il controllo non riesce lo si dice: chi chiama tiene «Approva» spento.
   ============================================================ */

import { sb } from './core.js';

export const GESTIONALE_FILE = 'https://formedilpadovacpt.github.io/gestionale-visite/';
/* in quest'ordine: questioni-verbali usa RiepilogoVerbali, che usa ControlloVerbale */
const FILE = ['controllo-verbale.js', 'riepilogo-verbali.js', 'questioni-verbali.js'];

let caricati = null;
function carica() {
  if (caricati) return caricati;
  caricati = (async () => {
    /* i moduli del gestionale leggono il database da window.sb: è lo stesso progetto Supabase */
    if (!window.sb) window.sb = sb;
    /* la versione serve a non prendere dalla cache del browser una copia vecchia dei controlli */
    const v = Date.now().toString(36);
    for (const f of FILE) {
      await new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = `${GESTIONALE_FILE}${f}?s=${v}`;
        s.onload = ok;
        s.onerror = () => ko(new Error(`non sono riuscito a caricare ${f} dal gestionale`));
        document.head.appendChild(s);
      });
    }
    if (!window.QuestioniVerbali || !window.QuestioniVerbali.controllaFattura) throw new Error('il gestionale pubblicato non ha il controllo delle fatture');
  })();
  /* se il caricamento fallisce, al prossimo tentativo si riprova da capo */
  caricati.catch(() => { caricati = null; });
  return caricati;
}

/* esegue il controllo dei verbali della fattura e ne registra l'esito; lancia un errore se non ci riesce */
export async function controllaVerbaliFattura(fatturaId) {
  await carica();
  return window.QuestioniVerbali.controllaFattura(fatturaId, 'segreteria');
}
