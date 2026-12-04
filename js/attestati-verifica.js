/* ============================================================
   VERIFICA PUBBLICA DEGLI ATTESTATI (17/09/2026, deciso dall'utente)

   Ogni attestato della serie N/aaaa porta un CODICE DI VERIFICA e un
   QR che punta alla pagina del portale servizi
   https://formedilpadovacpt.github.io/servizi/verifica/?n=12-2026&c=ABCDEFGHJK
   Chi lo inquadra vede se l'attestato è valido o revocato, con i soli
   dati minimi (iniziali, corso, ore, date).

   - Il codice nasce QUI, quando si genera l'attestato, perché deve
     finire dentro il QR. Dieci caratteri da un alfabeto senza 0/O/1/I
     (32 simboli, 50 bit): non si indovina, e si detta senza equivoci.
   - I dati li copia sul progetto Servizi la funzione attestati-verifica
     (vedi aggiornaVerificaPubblica in corsi-attestati.js); il codice in chiaro non
     esce mai, va solo la sua impronta.
   - Gli attestati storici (numero senza «/») non hanno codice né pagina:
     il loro QR resta testo, e senza codice fiscale.
   ============================================================ */

export const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const URL_VERIFICA_PREDEFINITA = 'https://formedilpadovacpt.github.io/servizi/verifica/';

/* rng(n) → Uint8Array di n byte casuali (iniettabile nei test) */
export function generaCodice(rng = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const byte = rng(10);
  let out = '';
  for (let i = 0; i < 10; i++) out += ALFABETO[byte[i] % 32];   // 256 è multiplo di 32: nessuno sbilanciamento
  return out;
}

/* «ABCDEFGHJK» → «ABCDE-FGHJK», come si stampa */
export function formattaCodice(codice) {
  const c = String(codice || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 10 ? `${c.slice(0, 5)}-${c.slice(5)}` : c;
}

export function serieVerificabile(numero) {
  return /^\d{1,6}\/\d{4}$/.test(String(numero || ''));
}

export function urlVerifica(numero, codice, base = URL_VERIFICA_PREDEFINITA) {
  const b = base.endsWith('/') ? base : `${base}/`;
  return `${b}?n=${encodeURIComponent(String(numero).replace('/', '-'))}&c=${encodeURIComponent(String(codice).toUpperCase())}`;
}

/* Il numero nel NOME DEL FILE dell'attestato (04/10/2026, deciso
   dall'utente). L'attestato ha il suo contatore e non e' un protocollo:
   la serie nuova N/aaaa prende «_n1-2026», la stessa forma con cui il
   vault scrive il numero di un documento nella sua serie (le circolari:
   «_n56-2026»). «_Prot_» resta solo agli storici, il cui numero Access
   si chiamava davvero «Prot.». Si protocolla l'invio, non l'attestato. */
export function suffissoNumeroFile(numero) {
  const n = String(numero ?? '').trim();
  return n.includes('/') ? `_n${n.replace('/', '-')}` : `_Prot_${n}`;
}

/* IL NOME DEL FILE DELL'ATTESTATO, uno solo per tutta l'app (04/12/2026,
   punto B11 del controllo di coerenza, data decisa dall'utente). Prima il
   deposito su Drive e il pacchetto del fascicolo lo scrivevano ognuno a modo
   suo: date diverse, spazi e titoli nel nominativo («Barellas Ing. Eros»).
     aaaa-mm-gg_Attestato_Cognome-Nome_CODICEFISCALE_n1-2026.pdf
   - la data è quella del CORSO (la fine, per i corsi su più giorni), non del
     rilascio: è la regola con cui le rianalisi R060-R061 hanno nominato gli
     attestati del vault, e le cartelle vanno per anno del corso;
   - Cognome-Nome dall'anagrafica della persona; senza anagrafica, il
     nominativo senza i titoli;
   - il codice fiscale solo se c'è: non si inventa. */
/* i titoli che l'anagrafica usa davvero (persone.titolo, 04/12/2026); una parola
   si toglie solo se è un titolo E porta il punto, tranne «Sig» e «Geom» che
   compaiono anche senza: così un cognome come «For» o «Ing» resta */
const TITOLI_NOMINATIVO = new Set(['sig', 'sigra', 'sigg', 'sigdr', 'geom', 'ing', 'arch', 'dott', 'dottssa', 'dr', 'avv', 'rag',
  'ragra', 'pi', 'prof', 'profssa', 'agr', 'for', 'cav', 'tdp', 'per', 'ind', 'spettle']);
const SENZA_PUNTO = new Set(['sig', 'geom']);
const pezzoFile = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const eTitolo = (w) => {
  const k = w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
  return TITOLI_NOMINATIVO.has(k) && (w.includes('.') || SENZA_PUNTO.has(k));
};
export function cognomeNomeFile(persona, nominativo) {
  const cog = pezzoFile(persona?.cognome), nom = pezzoFile(persona?.nome);
  if (cog && nom) return `${cog}-${nom}`;
  const parole = String(nominativo || '').split(/\s+/).filter((w) => w && !eTitolo(w));
  return pezzoFile(parole.join(' ')).slice(0, 60).replace(/-+$/, '') || 'nominativo-non-indicato';
}
export function nomeFileAttestato(corso, iscritto, persona) {
  const data = String(corso?.data_fine || corso?.data_inizio || '').slice(0, 10) || 'data-corso-non-indicata';
  const cf = String(iscritto?.cf || '').trim().toUpperCase();
  return `${data}_Attestato_${cognomeNomeFile(persona, iscritto?.nominativo)}${cf ? `_${cf}` : ''}${suffissoNumeroFile(iscritto?.attestato_numero)}.pdf`;
}
