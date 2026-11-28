/* La chiusura dell'ufficio nella ricevuta a chi compila un modulo del portale (28/11/2026).
   Chiesto dall'utente nel controllo d'insieme: la ricevuta diceva «vi contatterà a breve»
   anche quando l'ufficio è chiuso. Nel periodo qui sotto la frase perde «a breve» e sotto
   il testo compare un riquadro con la chiusura e la riapertura.
   Il periodo parte il lunedì dell'ultima settimana di lavoro: prima «a breve» è ancora vero.
   La chiusura è la stessa di FESTE_UFFICIO in js/firma.js (dal 24/12 al 07/01 compresi);
   l'ufficio lavora dal lunedì al giovedì, quindi si riapre LUNEDÌ 11 gennaio.
   La prova test/portale-ricevuta-chiusura.test.mjs controlla che la fine coincida.
   Modulo puro: niente import, lo caricano Deno e node. */

export const CHIUSURA_RICEVUTA = {
  dal: '2026-12-21',
  al: '2027-01-07',
  testo: "L'ufficio resta chiuso per le festività dal 24 dicembre 2026 al 7 gennaio 2027 compresi e riapre lunedì 11 gennaio. Le richieste che non si riescono a lavorare prima della chiusura le prendiamo in carico dalla riapertura.",
};

export function giornoRoma(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function inChiusura(d = new Date(), c = CHIUSURA_RICEVUTA) {
  const g = giornoRoma(d);
  return g >= c.dal && g <= c.al;
}

/* il riquadro, nei colori della ricevuta (arancio chiaro col filo arancione) */
export function riquadroChiusura(arancio, font, c = CHIUSURA_RICEVUTA) {
  const t = String(c.testo).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace('dal 24 dicembre 2026 al 7 gennaio 2027 compresi', '<strong>$&</strong>')
    .replace('lunedì 11 gennaio', '<strong>$&</strong>');
  return `<tr><td style="padding:18px 32px 0">
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td bgcolor="#fdf3ee" style="background:#fdf3ee;border-left:4px solid ${arancio};padding:13px 16px;font-family:${font};font-size:13.5px;color:#7a2c08;line-height:1.6">${t}</td>
    </tr></table>
  </td></tr>`;
}
