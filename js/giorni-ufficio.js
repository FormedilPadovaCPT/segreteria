/* ============================================================
   I GIORNI IN CUI L'UFFICIO È APERTO (04/12/2026, punto B17 del
   controllo di coerenza, approvato dall'utente)

   L'Area Sicurezza e Salute lavora dal LUNEDÌ al GIOVEDÌ (orari in
   FIRMA_DATI.orari di js/firma.js): una data che l'ufficio propone a
   qualcuno — «ricontattare entro», «risposta entro», una riapertura —
   non cade mai di venerdì, sabato o domenica, né in una chiusura.
   Prima i cantieri critici proponevano oggi + 15 giorni di calendario,
   che il 04/12/2026 dava sabato 19/12.

   Le chiusure stanno QUI, in un elenco solo: quando se ne decide una
   nuova si aggiunge una riga. ⚠️ Il testo della chiusura per le feste
   che esce nella firma delle mail sta in FESTE_UFFICIO.chiusura di
   js/firma.js: se cambiano le date, si cambiano tutte e due.
   ============================================================ */

export const GIORNI_APERTURA = [1, 2, 3, 4];   // lunedì-giovedì (getUTCDay)
export const CHIUSURE_UFFICIO = [
  { dal: '2026-12-24', al: '2027-01-07', motivo: 'chiusura per le festività (dal 24/12/2026 al 07/01/2027)' },
];

const NOMI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const giornoSett = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const piuUno = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const valida = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''));

/* null se l'ufficio è aperto quel giorno, altrimenti il perché è chiuso */
export function motivoChiusura(iso) {
  if (!valida(iso)) return null;
  const c = CHIUSURE_UFFICIO.find((x) => iso >= x.dal && iso <= x.al);
  if (c) return c.motivo;
  const g = giornoSett(iso);
  return GIORNI_APERTURA.includes(g) ? null : NOMI[g];
}

/* il primo giorno d'ufficio a partire da questa data (lei compresa) */
export function primoGiornoUfficio(iso) {
  if (!valida(iso)) return iso;
  let d = iso;
  for (let i = 0; i < 400 && motivoChiusura(d); i++) d = piuUno(d);
  return d;
}

/* «lunedì 21/12/2026» */
export function giornoLeggibile(iso) {
  if (!valida(iso)) return '';
  const [a, m, g] = iso.split('-');
  return `${NOMI[giornoSett(iso)]} ${g}/${m}/${a}`;
}

/* Il testo dell'avviso sotto un campo data: vuoto se il giorno va bene.
   Non blocca: avvisa, e dice qual è il primo giorno utile. */
export function avvisoChiusura(iso) {
  const m = motivoChiusura(iso);
  if (!m) return '';
  return `⚠️ Quel giorno l'ufficio è chiuso (${m}). Primo giorno d'ufficio: ${giornoLeggibile(primoGiornoUfficio(iso))}.`;
}

/* Aggancia l'avviso a un <input type="date"> già nella pagina */
export function collegaAvvisoChiusura(input) {
  if (!input) return;
  const nota = document.createElement('div');
  nota.className = 'hint';
  nota.style.cssText = 'color:#a01f00;margin-top:2px';
  input.insertAdjacentElement('afterend', nota);
  const aggiorna = () => { nota.textContent = avvisoChiusura(input.value); };
  input.addEventListener('input', aggiorna);
  input.addEventListener('change', aggiorna);
  aggiorna();
  return aggiorna;
}
