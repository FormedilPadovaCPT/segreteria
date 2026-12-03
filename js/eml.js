/* ============================================================
   Bozze .eml per Outlook, con allegati.

   La riga «X-Unsent: 1» fa aprire il file nella finestra di
   composizione invece che come messaggio ricevuto: si rilegge,
   si sceglie l'account (cpt@formedilpadova.it) e si preme Invia
   a mano. È il confine di sempre: quello che esce dall'ufficio
   lo manda una persona.

   Dal 03/09/2026 ogni bozza porta la firma vera dell'ufficio —
   logo, orari, servizi, nota privacy — in HTML, con la versione in
   righe accanto per chi non legge l'HTML. Il messaggio lo compone
   js/firma.js, che è lo stesso modulo usato dalle mail del
   protocollo (edge function send-protocollo): una firma sola.
   ============================================================ */

import { componiEml, FIRMA_SEGRETERIA } from './firma.js';
import { sb, toast } from './core.js';
import { noteDellaMail, unisciNote, avvisoProtocolloIncompleto } from './protocollo-testo-mail.js';
import { allarga, inLista, secondiIndirizzi } from './secondi-indirizzi.js';

export { FIRMA_SEGRETERIA };

/* Compone la bozza e la scarica. `allegati` = [{nome, byte, mime?}].
   Il corpo si scrive in righe; se un modulo ci ha già accodato
   FIRMA_SEGRETERIA non fa danno, viene riconosciuta e sostituita
   dalla firma completa. `firma: false` per una mail senza firma.
   `protocollo` (03/12/2026): il protocollo a cui la mail appartiene,
   {id, codice?, coda?}. Se c'è, il testo della mail va nelle note del
   protocollo (regola del 02/10/2026) e, se manca il testo o l'impresa,
   chi protocolla lo vede subito. */
export function scaricaEml({ to = '', cc = [], oggetto, corpo, html = '', allegati = [], nomeFile = 'bozza.eml', firma = true, protocollo = null }) {
  const dest = allargaDestinatari({ to, cc });
  const eml = componiEml({ to: dest.to, cc: dest.cc, oggetto, corpo, html, allegati, firma, unsent: true });
  scaricaTesto(eml, nomeFile);
  if (protocollo?.id) {
    testoNelProtocollo(protocollo, { to: dest.to, cc: dest.cc, oggetto, corpo, allegati })
      .catch((e) => toast(`Bozza scaricata, ma il testo della mail non è stato scritto nel protocollo: ${e.message}`, 'err'));
  }
}

/* Scrive il testo della mail nelle note del protocollo (unisciNote dice
   se sostituire, lasciare o accodare) e avvisa se il protocollo resta
   senza testo o senza impresa. Non tocca nient'altro. */
export async function testoNelProtocollo(protocollo, mail) {
  const { data: r, error } = await sb.from('s_protocollo').select('id, note, impresa_id').eq('id', protocollo.id).maybeSingle();
  if (error || !r) throw new Error(error?.message || `protocollo ${protocollo.id} non trovato`);
  const nuova = noteDellaMail({ ...mail, coda: protocollo.coda });
  const note = unisciNote(r.note, nuova);
  if (note !== unisciNote('', r.note)) {
    const cc = Array.isArray(mail.cc) ? mail.cc : [];
    const { error: eUp } = await sb.from('s_protocollo').update({
      note, mail_destinatari: [mail.to, cc.length ? 'cc ' + cc.join(', ') : ''].filter(Boolean).join('; '),
    }).eq('id', r.id);
    if (eUp) throw new Error(eUp.message);
  }
  const avviso = avvisoProtocolloIncompleto({ ...r, note }, protocollo.codice || '');
  if (avviso) setTimeout(() => toast(avviso, 'err'), 3800);
}

/* Chi non legge la casella d'ufficio riceve ogni bozza anche al secondo
   indirizzo (28/09/2026, js/secondi-indirizzi.js). Sta qui perché di qui
   passano tutte le bozze: i moduli non devono ricordarsi niente. Chi
   compone la mail da sé, per depositarla, passa da questa funzione. Se
   l'elenco non si è letto la bozza nasce come prima, e lo si dice. */
let avvisato = false;
export function allargaDestinatari({ to = '', cc = [] }) {
  const { mappa, stato, errore } = secondiIndirizzi();
  if (stato !== 'letti' && !avvisato) {
    avvisato = true;
    toast(`Non sono riuscito a leggere i secondi indirizzi (${errore || 'elenco non ancora caricato'}): controlla a mano i destinatari di chi non legge la casella d'ufficio.`, 'err');
  }
  const a = allarga(inLista(to), mappa);
  const copia = allarga(Array.isArray(cc) ? cc : inLista(cc), mappa, a);
  return { to: a.join(', '), cc: copia };
}

/* La mail «da doppio clic»: oggetto con data e ora, cc alla Direzione,
   corpo da completare — nata in persona.js per i campi email della
   persona, generalizzata il 03/09/2026 perché la stessa comodità serve
   in OGNI campo mail del gestionale (impresa, nomina, referente corso…),
   non solo lì. `chi` è il nome da mettere in oggetto e nel saluto: la
   persona, l'impresa, il referente — quel che ha senso nel contesto. */
export function bozzaMailRapida(indirizzo, chi) {
  const nome = chi || indirizzo;
  const ora = new Date();
  const zeri = (n) => String(n).padStart(2, '0');
  const quando = `${zeri(ora.getDate())}/${zeri(ora.getMonth() + 1)}/${ora.getFullYear()} ${zeri(ora.getHours())}:${zeri(ora.getMinutes())}:${zeri(ora.getSeconds())}`;
  scaricaEml({
    to: indirizzo,
    cc: ['direzione@formedilpadova.it'],
    oggetto: `FORMEDIL Padova -AREA SICUREZZA E SALUTE- Invio - del ${quando} - ${nome}.`,
    corpo: `Gent.le ${nome},
buongiorno,



Distinti saluti.`,
    nomeFile: `mail-${(indirizzo.split('@')[0] || 'destinatario')}.eml`,
  });
  toast(`Bozza scaricata per ${indirizzo}: aprila (Outlook parte in composizione) e premi Invia.`, 'ok');
}

/* Attacca il doppio clic a tutti i campi mail di una maschera in un
   colpo solo. Un campo si marca con `data-mail="1"` sull'<input>; il
   nome da usare in oggetto/saluto sta in `data-mail-chi` (facoltativo,
   altrimenti si usa l'indirizzo stesso). Va richiamata ogni volta che
   la maschera si ridisegna, come gli altri addEventListener. */
export function collegaDoppioClickMail(host) {
  host.querySelectorAll('input[data-mail]').forEach((inp) => {
    if (!inp.title) inp.title = 'Doppio clic per scrivere una mail';
    inp.addEventListener('dblclick', () => {
      const a = inp.value.trim();
      if (!a) return toast('Campo email vuoto.', 'err');
      bozzaMailRapida(a, inp.dataset.mailChi || '');
    });
  });
}

function scaricaTesto(eml, nomeFile) {
  const url = URL.createObjectURL(new Blob([new TextEncoder().encode(eml)], { type: 'message/rfc822' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
