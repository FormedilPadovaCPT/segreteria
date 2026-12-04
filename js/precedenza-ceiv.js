/* ============================================================
   PRECEDENZA C.E.I.V. NELLE LISTE DEI SERVIZI (04/12/2026, punto B12
   del controllo di coerenza, deciso dall'utente)

   La regola del 07/08/2026: nell'assegnazione e nella programmazione
   dei servizi CPT si dà precedenza alle imprese iscritte alla Cassa
   Edile; l'esito C.E.I.V. «è il dato che determina l'ordine di
   lavorazione, non la data di arrivo». Le liste di visite su
   richiesta, consulenze e conferenze di cantiere erano invece ordinate
   solo per arrivo, e l'esito restava un'etichetta.

   Ora, nelle liste di lavoro (tutto tranne «Tutte» e «Chiuse», dove si
   cerca lo storico): prima le iscritte, poi quelle da verificare, poi
   le non iscritte; dentro ogni gruppo resta l'ordine di arrivo con cui
   le righe arrivano dal database (le più recenti prima).

   «iscritta» è già solo l'impresa ATTIVA in Cassa: la sospesa è
   iscritta ma non agevolata (regola del 03/12/2026), e l'esito che
   l'app propone dall'anagrafica la mette fra le non iscritte.
   ============================================================ */

const RANGO = { iscritta: 0, da_verificare: 1, non_iscritta: 2 };

export const NOTA_PRECEDENZA =
  'Prima le imprese iscritte C.E.I.V., poi da verificare, poi non iscritte; in ogni gruppo per data di arrivo.';

/* i filtri in cui si lavora, e quindi conta la precedenza */
export const filtroDiLavoro = (filtro) => !['tutte', 'chiuse'].includes(filtro);

/* ordinamento stabile: un esito sconosciuto o vuoto vale «da verificare» */
export function ordinaPerPrecedenza(righe) {
  return (righe || [])
    .map((p, i) => [p, RANGO[p?.esito_ceiv] ?? 1, i])
    .sort((a, b) => a[1] - b[1] || a[2] - b[2])
    .map(([p]) => p);
}

/* la riga sopra la tabella, solo dove l'ordine è questo */
export const notaPrecedenzaHtml = (filtro) => filtroDiLavoro(filtro)
  ? `<p class="hint" style="margin:0 0 6px">↕ ${NOTA_PRECEDENZA}</p>` : '';
