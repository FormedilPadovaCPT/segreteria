/* ============================================================
   Il testo della mail nel protocollo — la parte senza browser
   (03/12/2026, controllo di coerenza, decisione 3 approvata
   dall'utente).

   Regola (REGISTRI di protocollo, 02/10 e 03/10/2026): ogni
   protocollo porta nel campo `note` il testo completo del documento
   — per una mail in uscita la prima riga è «Da:», poi A, Cc,
   Oggetto, Allegati, riga vuota, saluto e corpo, senza firma — e
   prende sempre `impresa_id`. Le lettere che i moduli protocollano
   da soli (lettera mensile e riepilogo ai tecnici, incarico di
   docenza, presa in carico, riscontri RLST/RLS/notifiche,
   attestazioni, cantieri critici) scrivevano un riassunto o il solo
   corpo, e spesso nessuna impresa.

   Ora la bozza la scrive scaricaEml (eml.js), che riceve il
   protocollo a cui la mail appartiene e ci copia il testo vero,
   nella forma di noteDaMail. Qui le regole pure:
   - noteDellaMail: il testo per le note, dall'oggetto e dal corpo
     così come vanno nella bozza;
   - unisciNote: che cosa resta nelle note quando ce n'è già;
   - avvisoProtocolloIncompleto: il messaggio per chi protocolla
     quando mancano il testo o l'impresa.
   ============================================================ */

import { noteDaMail, dividiLettera } from './bozza-protocollata-testo.js';
import { oggettoUfficio, senzaFirma } from './firma.js';

/* L'ente stesso: i documenti ai colleghi e ai collaboratori (tecnici,
   docenti) si collegano a FORMEDIL PADOVA, come fa la segreteria a mano
   (regola del 03/10/2026); «Invia protocollato» trova poi la persona dal
   nome scritto in «persona». */
export const ENTE = { impresa_id: '80006850285', impresa_nome: 'FORMEDIL PADOVA' };

/* La Cassa Edile (C.E.I.V.), a cui va l'esito delle visite che ha chiesto lei:
   la scheda col codice fiscale, quella che il registro usa di più. */
export const CASSA = { impresa_id: '80006710281', impresa_nome: 'CASSA EDILE di MUTUALITA’ e ASSISTENZA INTERPROVINCIALE del VENETO – C.E.I.V.' };

/* `allegati` può essere [{nome}] (quelli della bozza) o un elenco di nomi */
export function noteDellaMail({ to = '', cc = [], oggetto = '', corpo = '', allegati = [], coda = '' }) {
  const { saluto, messaggio } = dividiLettera(senzaFirma(corpo));
  const nomi = (allegati || []).map((a) => (typeof a === 'string' ? a : a?.nome)).filter(Boolean);
  const testo = noteDaMail({ to, cc, oggetto: oggettoUfficio(oggetto), allegati: nomi, saluto, messaggio });
  return String(coda || '').trim() ? `${testo}\n\n${String(coda).trim()}` : testo;
}

/* Le note che c'erano e la mail nuova:
   - vuote, o un riassunto / il solo corpo (non cominciano con «Da:»): vale la mail;
   - c'è già questa stessa mail (bozza scaricata di nuovo): restano come sono;
   - c'è già un'altra mail (integrazione, sollecito sullo stesso numero): si accoda. */
export const SEPARATORE_MAIL = '----- mail successiva sullo stesso protocollo -----';
export function unisciNote(vecchie, nuova) {
  const v = String(vecchie ?? '').replace(/\r\n/g, '\n').trim();
  const n = String(nuova ?? '').replace(/\r\n/g, '\n').trim();
  if (!n) return v;
  if (!v || !/^Da:/.test(v)) return n;
  if (v.includes(n)) return v;
  return `${v}\n\n${SEPARATORE_MAIL}\n\n${n}`;
}

/* Il messaggio per chi protocolla, o '' se il protocollo è completo. */
export function avvisoProtocolloIncompleto(p, codice = '') {
  if (!p) return '';
  const chi = codice ? `Il protocollo ${codice}` : 'Il protocollo';
  const mancano = [];
  if (!String(p.note ?? '').trim()) mancano.push('il testo nelle note');
  if (!p.impresa_id) mancano.push("l'impresa o l'ente dell'anagrafica");
  if (!mancano.length) return '';
  return `⚠️ ${chi} non ha ${mancano.join(' né ')}: ${!p.impresa_id
    ? '«Invia protocollato» proporrà gli indirizzi solo dal nome della persona. Se il destinatario è in anagrafica, collegalo dalla scheda del protocollo.'
    : 'scrivilo dalla scheda del protocollo.'}`;
}
