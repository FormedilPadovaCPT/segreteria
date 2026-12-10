/* ============================================================
   CANTIERI CRITICI — i testi che escono dall'ufficio
   (17/09/2026; testo della lettera validato dall'utente)

   La comunicazione all'impresa per il mancato accesso al cantiere
   sostituisce la stampa Access «Com_ins_CPT_PD_rev.04» (serie
   parallela NNN/aaaaINS, firmata dal Presidente). Da oggi:
   · la firma la SEGRETERIA e prende un protocollo OUT del registro;
   · va per MAIL ORDINARIA; nei casi più critici in più l'Amministrazione
     la inoltra dalla PEC aziendale alla PEC dell'impresa;
   · NON dice più che «la pratica sarà sottoposta agli organi dell'Ente»
     (tolto dall'utente): chiede di ricontattare entro il termine.

   Funzioni pure, senza browser né database: le prova
   test/cantieri-critici-doc.test.mjs.
   ============================================================ */

import { dataIt } from './comune.js';
import { ENTE } from './config.js';

export const TIPO_DOC_ACCESSO_NEGATO = 67;   /* s_tipo_doc */
/* dove stanno già le lettere della serie INS (81 file «…_Prot302-2019-ins»):
   la convenzione era nella cartella, non andava inventata una cartella nuova */
export const CARTELLA_VAULT = '2_AREE/Sopralluoghi/comunicazioni_imprese';

const ENTE_CHI_SIAMO =
  'Formedil Padova, ente paritetico costituito da ANCE Padova e da FeNEAL-UIL, FILCA-CISL e FILLEA-CGIL, ' +
  'cura la prevenzione degli infortuni nei cantieri edili della provincia.';

const persona = (d) => [d.presente_titolo, d.presente_nome, d.presente_cognome].filter(Boolean).join(' ');

/* che cosa è successo, detto all'impresa: solo quello che il tecnico ha scritto */
export function fraseMotivo(d) {
  if (d.motivo === 'nessuno_presente') return 'il cantiere era chiuso e non era presente nessuno';
  if (d.motivo === 'rifiutato') {
    const chi = persona(d);
    if (!chi && !d.presente_qualifica) return "l'accesso non è stato consentito";
    return "l'accesso non è stato consentito da " + (chi || 'una persona presente')
      + (d.presente_qualifica ? `, in qualità di ${d.presente_qualifica}` : '');
  }
  return 'non si sono determinate le condizioni per effettuare la visita';
}

const contatti = (o) => `la Segreteria (tel. ${ENTE.tel} int. 4, ${ENTE.email})`
  + (o.tecnico ? ` o il tecnico di zona (${o.tecnico}${o.tecnicoTel ? `, tel. ${o.tecnicoTel}` : ''})` : '');

export const oggettoLettera = (d) => `Tentativo di visita in cantiere del ${dataIt(d.data_evento)} — ${d.cantiere_breve || d.cantiere_desc}.`;

/* o = { tecnico, tecnicoTel, termine (iso) } */
export function paragrafiAccessoNegato(d, o = {}) {
  return [
    ENTE_CHI_SIAMO,
    `Nell'ambito delle visite programmate, il ${dataIt(d.data_evento)} il nostro tecnico${o.tecnico ? ' ' + o.tecnico : ''} `
      + `non ha potuto effettuare il sopralluogo nel Vs. cantiere di ${d.cantiere_breve || d.cantiere_desc}: ${fraseMotivo(d)}.`,
    `La visita è un'attività di assistenza all'impresa, non un'ispezione. Vi chiediamo di contattare ${contatti(o)} `
      + `entro il ${dataIt(o.termine)} per concordarla.`,
    'Distinti saluti.',
  ];
}

/* prec = { sigla, data_prot } del protocollo della comunicazione (o del sollecito) precedente */
export function paragrafiSollecito(d, prec, o = {}) {
  return [
    `Facendo seguito alla nostra comunicazione Prot. ${prec.sigla} del ${dataIt(prec.data_prot)}, relativa al tentativo di visita `
      + `del ${dataIt(d.data_evento)} nel Vs. cantiere di ${d.cantiere_breve || d.cantiere_desc}, non ci risultano a oggi Vostri contatti.`,
    `La visita è un'attività di assistenza all'impresa, non un'ispezione. Vi rinnoviamo l'invito a contattare ${contatti(o)} `
      + `entro il ${dataIt(o.termine)} per concordarla.`,
    'Distinti saluti.',
  ];
}

/* il corpo della mail che accompagna la lettera */
export function corpoMail(d, o = {}, sollecito = false) {
  return `${o.saluto || 'Spett.le Impresa'},

si trasmette in allegato ${sollecito ? 'il sollecito relativo alla' : 'la'} comunicazione relativa al tentativo di visita del ${dataIt(d.data_evento)} nel cantiere di ${d.cantiere_breve || d.cantiere_desc}.

Vi chiediamo di contattarci entro il ${dataIt(o.termine)} per concordare la visita.`;
}

/* la richiesta all'Amministrazione di inoltrare dalla PEC aziendale (casi più critici) */
export function corpoRichiestaPec(d, prot, pec) {
  return `Ciao Patrizia,

ti chiedo di inoltrare dalla PEC aziendale la comunicazione allegata (${prot}), già inviata oggi per mail ordinaria.

Destinatario PEC: ${pec || '(da rilevare: PEC dell\'impresa non presente in anagrafica)'}
Impresa: ${d.impresa_nome}
Oggetto: FORMEDIL Padova -AREA SICUREZZA E SALUTE- ${oggettoLettera(d).replace(/\.$/, '')} ${prot}

Quando è partita fammi avere la ricevuta di consegna, che la metto agli atti.

Grazie.`;
}

/* dal testo libero del cantiere a una forma corta per nomi file */
export function slug(s, max = 40) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'x';
}

/* come i vicini di cartella: aaaa_mm_gg_COMU_<Impresa>_esito-visita-cantiere-<Comune>_Prot… —
   qui «accesso-negato-cantiere-<Comune>», più il n° del caso che lo rende unico.
   Il protocollo nel nome lo aggiunge il caricamento su Drive. */
export const nomeFileLettera = (d, dataIso, sollecito = false, comune = '') =>
  `${dataIso.replace(/-/g, '_')}_COMU_${slug(d.impresa_nome)}_${sollecito ? 'sollecito-' : ''}accesso-negato-cantiere-${comune ? slug(comune, 30) + '-' : ''}n${d.id}.pdf`;

/* ── TAPPA 3: decisioni e segnalazione agli organi di vigilanza ──
   Chi decide (deciso dall'utente il 05/10/2026): se segnalare a SPISAL
   e/o ITL lo decide il PRESIDENTE, legale rappresentante; DIRETTORE e
   COMMISSIONE SICUREZZA propongono, il coordinatore istruisce. La conferenza di cantiere è sempre una PROPOSTA:
   l'impresa non è obbligata. La Cassa Edile va in copia SOLO sulla
   segnalazione. Il merito di una segnalazione lo scrive il coordinatore:
   l'app mette lo scheletro e si rifiuta di far uscire il segnaposto. */

export const TIPO_DOC_SEGNALAZIONE = 68;        /* s_tipo_doc */
export const TIPO_DOC_CONFERENZA = 58;
export const SEGNAPOSTO_MERITO = '[DA SCRIVERE — a cura del coordinatore: le criticità riscontrate, che cosa è stato segnalato all\'impresa e che cosa non è stato sanato]';

/* a chi va: a = in «A», pc = per conoscenza. `contatti` = s_config.organi_vigilanza_contatti */
export const DESTINAZIONI = {
  spisal_pc_itl: ['SPISAL, e per conoscenza ITL', ['spisal'], ['itl']],
  itl_pc_spisal: ['ITL, e per conoscenza SPISAL', ['itl'], ['spisal']],
  spisal: ['solo SPISAL', ['spisal'], []],
  itl: ['solo ITL', ['itl'], []],
};
export function destinatariSegnalazione(scelta, contatti, conCeiv = true) {
  const [, a, pc] = DESTINAZIONI[scelta] || DESTINAZIONI.spisal_pc_itl;
  const mail = (k) => contatti?.[k]?.a || '';
  return {
    a: a.map(mail).filter(Boolean),
    cc: [...pc.map(mail), conCeiv ? mail('ceiv') : ''].filter(Boolean),
    intestazione: [...a.map((k) => `Spett.le ${contatti?.[k]?.ente || k.toUpperCase()},`),
      ...(pc.length ? ['e.p.c.', ...pc.map((k) => `Spett.le ${contatti?.[k]?.ente || k.toUpperCase()},`)] : [])].join('\n'),
    allaCa: contatti?.[a[0]]?.alla_ca || contatti?.[pc[0]]?.alla_ca || '',
  };
}

export const oggettoSegnalazione = (d) => `Invio Segnalazione criticità cantiere ${d.cantiere_breve || d.cantiere_desc} – Impresa ${d.impresa_nome}`;

/* verbali = [{nr_verbale, data_visita}] scelti fra quelli del cantiere.
   `merito` = il testo scritto dal coordinatore nel gestionale visite
   (s_cantieri_critici.testo_merito): se c'è prende il posto del segnaposto. */
export function scheletroSegnalazione(d, verbali, intestazione, merito = '') {
  const n = verbali.length;
  const elenco = verbali.map((v) => `${v.nr_verbale} del ${dataIt(v.data_visita)}`).join(', ');
  return `${intestazione}
buongiorno,

in allegato trasmetto ${n === 1 ? 'la relazione relativa al sopralluogo effettuato' : `le relazioni relative ai ${n} sopralluoghi effettuati`} nel cantiere di ${d.cantiere_breve || d.cantiere_desc}${elenco ? ` (${n === 1 ? 'verbale' : 'verbali'} ${elenco})` : ''}, impresa ${d.impresa_nome}.

${String(merito || '').trim() || SEGNAPOSTO_MERITO}

Alla luce di quanto sopra, si ritiene opportuno trasmettere formalmente ${n === 1 ? 'la relazione' : 'le relazioni'} per le valutazioni e gli eventuali provvedimenti del caso.

Resto a disposizione per ogni chiarimento.

Distinti saluti.`;
}

export function corpoUlterioreVisita(d, nome, indicazioni) {
  return `Ciao ${nome || ''},

per il cantiere di ${d.cantiere_breve || d.cantiere_desc} (impresa ${d.impresa_nome}), caso n° ${d.id} del ${dataIt(d.data_evento)}, si è deciso di fare un'ulteriore visita.
${indicazioni ? `\n${indicazioni}\n` : ''}
A visita fatta il verbale si aggancia da solo al caso; se l'accesso viene negato di nuovo, segnalalo dal gestionale.`;
}

export function corpoPropostaConferenza(d, o = {}) {
  return `${o.saluto || 'Spett.le Impresa'},

in relazione al Vs. cantiere di ${d.cantiere_breve || d.cantiere_desc}, Formedil Padova Vi propone una conferenza di cantiere: un incontro di informazione sulla sicurezza tenuto da un nostro tecnico direttamente in cantiere, per i Vostri lavoratori, sui rischi delle lavorazioni in corso.

È una proposta: l'adesione è libera. Se siete interessati Vi chiediamo di contattare la Segreteria (tel. ${ENTE.tel} int. 4, ${ENTE.email})${o.termine ? ` entro il ${dataIt(o.termine)}` : ''} per concordare data e argomenti.

Distinti saluti.`;
}

/* il fascicolo per chi decide: Presidenza o Commissione Sicurezza. Interno: niente protocollo. */
export function corpoDemanda(d, eventi, verbali, a) {
  const crono = (eventi || []).filter((e) => e.tipo !== 'stato').map((e) => `- ${dataIt(String(e.created_at).slice(0, 10))} — ${e.testo || e.tipo}`).join('\n');
  const vv = (verbali || []).map((v) => `- ${v.nr_verbale} del ${dataIt(v.data_visita)}${v.ipc ? ` — IPC ${v.ipc}` : ''}${v.segnalazione ? ' — il tecnico propone la segnalazione' : ''}`).join('\n');
  return `${a === 'commissione' ? 'Alla Commissione Sicurezza' : 'Al Presidente'},

si sottopone il caso n° ${d.id} del registro dei cantieri critici, ${a === 'commissione' ? 'per la vostra proposta su' : 'per la Sua decisione su'} se e come procedere (ulteriori visite, proposta di conferenza di cantiere, segnalazione a SPISAL e/o ITL).

Cantiere: ${d.cantiere_breve || d.cantiere_desc}
Impresa: ${d.impresa_nome}
Origine: ${d.origine === 'proposta_segnalazione' ? 'il tecnico propone nel verbale la segnalazione agli organi di vigilanza' : 'accesso al cantiere negato al tecnico'} — ${dataIt(d.data_evento)}
Tecnico: ${d.tecnico_nome || '—'}
Note del tecnico: ${d.note || '—'}
${vv ? `\nVerbali sul cantiere:\n${vv}\n` : ''}${crono ? `\nChe cosa è stato fatto finora:\n${crono}\n` : ''}
${a === 'commissione' ? 'La proposta verrà registrata nel caso; la decisione sulla segnalazione agli organi di vigilanza spetta al Presidente.' : 'La decisione verrà registrata nel caso; la segnalazione agli organi di vigilanza esce solo con la Sua decisione.'}`;
}

/* i pezzi comuni alle tre mail che chiedono di decidere o di proporre (Presidenza, Direttore,
   Commissione Sicurezza; 10/12/2026): il motivo, i verbali, che cosa è stato fatto finora */
function pezziCaso(d, eventi, verbali, premessa, titoloPerche) {
  const vv = (verbali || []).map((v) => `- ${v.nr_verbale} del ${dataIt(v.data_visita)}${v.ipc ? ` — IPC ${v.ipc}` : ''}${v.segnalazione ? ' — il tecnico propone la segnalazione' : ''}`).join('\n');
  const crono = (eventi || []).filter((e) => !['stato', 'apertura', 'demandata'].includes(e.tipo))
    .map((e) => `- ${dataIt(String(e.created_at).slice(0, 10))} — ${e.testo || e.tipo}`).join('\n');
  const origine = d.origine === 'proposta_segnalazione'
    ? `Il tecnico ${d.tecnico_nome || ''} propone nel verbale del ${dataIt(d.data_evento)} la segnalazione agli organi di vigilanza.`.replace(/\s+/g, ' ')
    : `Al tecnico ${d.tecnico_nome || ''} è stato negato l'accesso al cantiere il ${dataIt(d.data_evento)}.`.replace(/\s+/g, ' ');
  const note = String(premessa || '').trim();
  /* la nota del caso, se c'è, dice già da dove nasce (la scrive il verbale): non si ripete l'origine */
  const base = String(d.note || '').trim() || origine;
  const perche = `**${titoloPerche}**

${note ? `${note}\n\n` : ''}${base}`;
  const coda = `${vv ? `\n**Verbali sul cantiere**\n\n${vv}\n` : ''}${crono ? `\n**Che cosa è stato fatto finora**\n\n${crono}\n` : ''}`;
  return { cantiere: d.cantiere_breve || d.cantiere_desc || '', perche, coda };
}

/* la versione in righe: la riga >>>> diventa il pulsante in evidenza; senza link resta il testo dell'azione */
function inRighe(sopra, azione, link, perche, sotto) {
  const blocco = link
    ? `>>>> ${azione.etichetta} (${azione.titolo.replace(/^👉 /, '')}):\n${link}\n\n${azione.testo}`
    : `${azione.titolo.replace(/^👉 /, '')}\n${azione.testo}`;
  return `${sopra}\n\n${blocco}\n\n${perche}\n\n${sotto}`.replace(/\*\*/g, '');
}

/* (10/12/2026, chiesto dall'utente dopo il caso 256) la mail che porta il caso al PRESIDENTE e al
   Vicepresidente, sul modello di quelle che chiedono di autorizzare o firmare (il mandato per Patrizia):
   prima la domanda in una riga, poi il pulsante in evidenza con come si risponde, poi il motivo (le note
   scritte dalla segreteria o dal coordinatore e quelle del tecnico), che cosa succede con ciascuna
   decisione, i verbali. Il vecchio testo unico si leggeva solo ingrandendo il carattere.
   Restituisce i pezzi in testo: l'HTML lo compone cantieri-critici.js con firma.js.
   Stessa veste, lo stesso giorno, per il Direttore (mailDirettore) e la Commissione (mailCommissione). */
export function mailPresidenza(d, eventi, verbali, link, premessa = '') {
  const { cantiere, perche, coda } = pezziCaso(d, eventi, verbali, premessa, 'Perché Vi chiediamo di decidere');
  const sopra = `Gentile Presidente, gentile Vicepresidente,

Vi chiediamo di decidere se segnalare agli organi di vigilanza (SPISAL e/o ITL) il cantiere di **${cantiere}**, impresa **${d.impresa_nome}**: è il caso n° ${d.id} del registro dei cantieri critici.`;
  const azione = {
    titolo: `👉 Caso n° ${d.id}: decisione sulla segnalazione`,
    etichetta: '⚖️ Apri il caso e decidi',
    testo: "Si apre il caso nel gestionale, con i verbali e tutta la cronologia. Il Presidente preme «✅ Decido di segnalare» oppure «⛔ Decido di non segnalare»; il Vicepresidente dà il suo parere con «✅ Parere: segnalare» oppure «⛔ Parere: non segnalare». Accanto ai pulsanti c'è uno spazio per una nota.",
  };
  const sotto = `**Che cosa succede dopo**

- Se il Presidente decide di segnalare, la segreteria prepara la segnalazione a SPISAL e/o ITL, la protocolla e la manda.
- Se decide di non segnalare, il caso resta aperto e l'Area continua a seguirlo con gli altri strumenti: nuove visite, proposta di conferenza di cantiere all'impresa.
- La decisione spetta al Presidente; il parere del Vicepresidente resta scritto nella cronologia del caso.
${coda}
Grazie per l'attenzione. Cordiali saluti.`;
  return { oggetto: `Da decidere: segnalazione agli organi di vigilanza — ${cantiere} — ${d.impresa_nome}`, sopra, azione, perche, sotto, corpo: inRighe(sopra, azione, link, perche, sotto) };
}

/* (10/12/2026) la richiesta di proposta al DIRETTORE nella stessa veste: il suo ingresso è limitato,
   vede il caso e può solo proporre di segnalare o no; la proposta porta da sola il caso al Presidente */
export function mailDirettore(d, eventi, verbali, link, premessa = '') {
  const { cantiere, perche, coda } = pezziCaso(d, eventi, verbali, premessa, 'Perché Le chiediamo la proposta');
  const decisioni = (eventi || []).filter((e) => e.tipo === 'decisione_organo' && !(e.dati && e.dati.valore === 'parere')).map((e) => `- ${e.testo}`).join('\n');
  const sopra = `Gentile Direttore,

Le chiediamo la Sua proposta sulla segnalazione agli organi di vigilanza (SPISAL e/o ITL) del cantiere di **${cantiere}**, impresa **${d.impresa_nome}**: è il caso n° ${d.id} del registro dei cantieri critici.`;
  const azione = {
    titolo: `👉 Caso n° ${d.id}: la Sua proposta`,
    etichetta: '✍️ Apri il caso e fai la proposta',
    testo: "Si apre il caso nel gestionale, con i verbali e tutta la cronologia. Prema «✅ Propongo di segnalare» oppure «⛔ Propongo di non segnalare»; accanto ai pulsanti c'è uno spazio per una nota.",
  };
  const sotto = `**Che cosa succede dopo**

- La Sua proposta porta da sola il caso al Presidente e al Vicepresidente, che ricevono l'avviso nel gestionale.
- Decide il Presidente: se decide di segnalare, la segreteria prepara la segnalazione a SPISAL e/o ITL, la protocolla e la manda; se no, il caso resta aperto e l'Area continua a seguirlo.
- Se preferisce, può anche rispondere a questa mail: la segreteria registra la proposta e porta il caso al Presidente.
${decisioni ? `\n**Decisione del Presidente già registrata**\n\n${decisioni}\n` : ''}${coda}
Grazie per l'attenzione. Cordiali saluti.`;
  return { oggetto: `Proposta richiesta: segnalazione agli organi di vigilanza — ${cantiere} — ${d.impresa_nome}`, sopra, azione, perche, sotto, corpo: inRighe(sopra, azione, link, perche, sotto) };
}

/* (10/12/2026) la mail alla COMMISSIONE SICUREZZA nella stessa veste. I componenti entrano nel gestionale
   (Mappa e Statistiche) e dal pulsante aprono il caso: ognuno dà il suo PARERE, come il Vicepresidente;
   decide solo il Presidente (deciso dall'utente lo stesso giorno). Presidente e Vicepresidente sono anche
   componenti: dallo stesso pulsante trovano i loro, «Decido» e «Parere». */
export function mailCommissione(d, eventi, verbali, link, premessa = '') {
  const { cantiere, perche, coda } = pezziCaso(d, eventi, verbali, premessa, 'Perché Vi chiediamo il parere');
  const sopra = `Gentili componenti della Commissione Sicurezza,

Vi chiediamo il Vostro parere sulla segnalazione agli organi di vigilanza (SPISAL e/o ITL) del cantiere di **${cantiere}**, impresa **${d.impresa_nome}**: è il caso n° ${d.id} del registro dei cantieri critici.`;
  const azione = {
    titolo: `👉 Caso n° ${d.id}: il Vostro parere`,
    etichetta: '💬 Apri il caso e dai il parere',
    testo: "Si apre il caso nel gestionale, con le Vostre credenziali, con i verbali e tutta la cronologia. Ciascuno preme «✅ Parere: segnalare» oppure «⛔ Parere: non segnalare»; accanto ai pulsanti c'è uno spazio per una nota. Il Presidente decide dallo stesso caso.",
  };
  const sotto = `**Che cosa succede dopo**

- Ogni parere resta nella cronologia del caso col nome di chi l'ha dato, e il Presidente lo vede prima di decidere.
- La decisione sulla segnalazione agli organi di vigilanza spetta solo al Presidente: se decide di segnalare, la segreteria prepara la segnalazione, la protocolla e la manda; se no, il caso resta aperto e l'Area continua a seguirlo.
${coda}
Grazie per l'attenzione. Cordiali saluti.`;
  return { oggetto: `Parere richiesto: segnalazione agli organi di vigilanza — ${cantiere} — ${d.impresa_nome}`, sopra, azione, perche, sotto, corpo: inRighe(sopra, azione, link, perche, sotto) };
}

/* la richiesta di proposta al Direttore, col link che apre il caso nell'app
   (il suo ingresso è limitato: vede il caso e può solo proporre di segnalare o no;
   la proposta porta il caso al Presidente, che decide — 16/11/2026) */
export function corpoRichiestaConferma(d, eventi, verbali, link) {
  const decisioni = (eventi || []).filter((e) => e.tipo === 'decisione_organo' && !(e.dati && e.dati.valore === 'parere')).map((e) => `- ${e.testo}`).join('\n');
  const vv = (verbali || []).map((v) => `- ${v.nr_verbale} del ${dataIt(v.data_visita)}${v.ipc ? ` — IPC ${v.ipc}` : ''}${v.segnalazione ? ' — il tecnico propone la segnalazione' : ''}`).join('\n');
  return `Egr. Direttore,

si chiede la Sua proposta sulla segnalazione agli organi di vigilanza (SPISAL e/o ITL) del cantiere di ${d.cantiere_breve || d.cantiere_desc}, impresa ${d.impresa_nome} — caso n° ${d.id} del registro dei cantieri critici. La segnalazione la decide il Presidente: la Sua proposta gli porta il caso.
${decisioni ? `\nDecisione del Presidente:\n${decisioni}\n` : '\nIn cronologia non è ancora registrata la decisione del Presidente.\n'}${vv ? `\nVerbali sul cantiere:\n${vv}\n` : ''}
>>>> ✅ Apri il caso e fai la tua proposta (si apre nell'app con tutta la cronologia):
${link}

In alternativa basta rispondere a questa mail: la proposta verrà registrata dalla segreteria, che porterà il caso al Presidente.`;
}
