/* ============================================================
   ORE E TARIFFA SULL'INCARICO DI UN SERVIZIO A CORRISPETTIVO
   (19/12/2026, dalla consulenza m11 Vittadello).

   La chiusura del mese paga gli incarichi dei servizi leggendo
   `incarichi.ore` e `incarichi.corrispettivo` (parte c di
   s_prestazioni_calcola_interna: «servizi con corrispettivo»). Ma
   all'autorizzazione l'app creava l'incarico senza quei due campi,
   che restavano solo sulla pratica: la consulenza m11 (3 h × 50 €)
   e la consulenza 6 (2 h × 50 €, da settembre) non comparivano mai
   fra le attività da fatturare.

   Si copiano solo per consulenze e conferenze di cantiere, e solo se
   la spesa è «a corrispettivo»: lì il tecnico è pagato a ore e non
   c'è un verbale. Le richieste di visita restano fuori: la visita si
   paga dal verbale, e una tariffa sull'incarico la farebbe contare
   due volte. Con la spesa ordinaria l'incarico non porta tariffa.
   ============================================================ */

export const TABELLE_A_CORRISPETTIVO = ['s_consulenze', 's_conferenze_cantiere'];

/* { ore, corrispettivo } da scrivere sull'incarico della pratica */
export function corrispettivoIncarico(tabella, pratica) {
  const vuoto = { ore: null, corrispettivo: null };
  if (!TABELLE_A_CORRISPETTIVO.includes(tabella) || !pratica) return vuoto;
  if (pratica.spesa_ordinaria !== false) return vuoto;
  const tariffa = Number(pratica.corrispettivo);
  if (!(tariffa > 0)) return vuoto;
  const ore = Number(pratica.ore);
  return { ore: ore > 0 ? ore : null, corrispettivo: tariffa };
}

/* l'incarico dice già quello che dice la pratica? */
export function corrispettivoUguale(incarico, valori) {
  const n = (v) => (v == null || v === '' ? null : Number(v));
  return n(incarico?.ore) === n(valori.ore) && n(incarico?.corrispettivo) === n(valori.corrispettivo);
}
