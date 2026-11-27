/* ============================================================
   LA FIRMA DELLA POSTA D'UFFICIO — una sola, per tutte le mail
   che l'app prepara.

   Fino al 03/09/2026 le bozze .eml uscivano in testo semplice, senza
   logo né grafica: la firma era una manciata di righe in fondo. Da
   qui nasce ogni mail in DUE versioni dentro lo stesso messaggio:
   - text/plain, con la firma in righe (FIRMA_SEGRETERIA) per i client
     che non mostrano l'HTML;
   - text/html, col logo dell'ente, la barra arancione, gli orari, il
     bottone dei servizi, l'accreditamento e la nota privacy — la firma
     disegnata in «Firma Area Sicurezza e Salute» (Claude Design,
     03/09/2026), che è la stessa configurata in Outlook.

   ⚠️ Il logo viaggia come immagine INLINE (Content-ID, `cid:`), non
   come data-URI nel corpo: Outlook desktop non rende le immagini
   data:, mentre le inline le mostra. È la ragione per cui la mail è
   un multipart/related e non un semplice text/html.

   Questo modulo è usato dal browser (js/eml.js) E dalla edge function
   send-protocollo, che ne tiene una COPIA in
   supabase/functions/send-protocollo/ (Deno non può leggere fuori
   dalla cartella della funzione al deploy). La copia si rigenera con
   `npm run firma-sync`; `strumenti/verifica-firma.mjs` fallisce se le
   due divergono. Non usa DOM: gira uguale in browser, Node e Deno.
   ============================================================ */

import { LOGO_FIRMA_B64, LOGO_FIRMA_MIME, LOGO_FIRMA_LARGHEZZA, LOGO_FIRMA_ALTEZZA } from './firma-logo.js';

export const LOGO_FIRMA_CID = 'logo-formedil-padova@segreteria';

/* I dati della firma, in un posto solo: le due versioni (righe e HTML)
   si scrivono da qui. */
export const FIRMA_DATI = {
  nome: 'Renato Squizzato',
  area: 'Area Sicurezza e Salute',
  ente: 'Formedil Padova',
  indirizzo: 'Via Basilicata 10 · 35127 Padova (PD)',
  tel: '+39 049761168',
  telLink: '+39049761168',
  interno: 'int. 4',
  email: 'cpt@formedilpadova.it',
  email2: 'cptpd@did.formedilpadova.it',
  sito: 'www.formedilpadova.it',
  sitoUrl: 'https://www.formedilpadova.it',
  serviziUrl: 'https://formedilpadovacpt.github.io/servizi/',
  serviziTesto: 'Richiesta sopralluoghi in cantiere · RLST · Asseverazione Sicurezza',
  orari: [
    ['Lunedì', 'dalle 09:00 alle 13:00 e dalle 14:00 alle 16:00'],
    ['Martedì', 'dalle 09:00 alle 13:00 e dalle 14:00 alle 18:00'],
    ['Mercoledì', 'dalle 09:00 alle 13:00 e dalle 14:00 alle 18:00'],
    ['Giovedì', 'dalle 09:00 alle 13:00 e dalle 14:00 alle 18:00'],
  ],
  accreditamento: [
    'Organismo Accreditato Regione Veneto',
    '› per la formazione L.R. n. 19 del 09.08.02 cod. AO119',
    '› per i servizi al lavoro codice L236',
  ],
  privacy: 'Ai sensi del Regolamento (UE) 2016/679 (GDPR) relativo alla protezione delle persone fisiche con riguardo al trattamento dei dati personali, la presente e-mail è destinata unicamente alle persone sopra indicate e le informazioni in essa contenute sono da considerarsi strettamente riservate. Se avete ricevuto questo messaggio per errore, siete pregati di rispedirlo al mittente, distruggendo qualunque copia in Vostro possesso, grazie.',
};

/* ── LA VESTE DELLE FESTE (27/11/2026, scelta dell'utente: proposta C con la riga 2,
      fascia sopra il timbro, riquadro della chiusura prima degli orari) ──
   Nel periodo:
     - in OGNI mail con la firma dell'ufficio, subito prima di «Orari uff.», il riquadro
       con la chiusura dell'ufficio (firmaHtml e firmaTesto);
     - nelle mail del protocollo verso fuori (send-protocollo, «protocollato» e «avviso»)
       anche la fascia «Buone Feste» in testa, sopra il timbro, e la riga d'augurio prima
       dei saluti: le mette send-protocollo, che scarica la fascia come il logo.
   Fuori dal periodo tutto torna com'era da solo. Il giorno si legge sull'ora di Roma.
   Proposte e grafiche: 5_MEDIA/PUBBLICAZIONI/2026_11_Natale-mail-ufficio/.
   ⚠️ L'ufficio lavora dal lunedì al giovedì: chiuso dal 24/12 al 07/01 compresi
   vuol dire che si riapre LUNEDÌ 11 gennaio, non venerdì 8. */
export const FESTE_UFFICIO = {
  dal: '2026-11-27',
  al: '2027-01-07',
  chiusura: "L'ufficio resta chiuso per le festività dal 24 dicembre 2026 al 7 gennaio 2027 compresi e riapre lunedì 11 gennaio.",
  riga: "Con l'occasione, l'Area Sicurezza e Salute di FORMEDIL PADOVA augura a Voi e ai Vostri cari un sereno Natale e un felice anno nuovo.",
  /* la fascia: file nel sito (img/natale-2026-ufficio.jpg), scaricato e controllato con lo SHA-256 */
  fascia: {
    url: 'https://formedilpadovacpt.github.io/segreteria/img/natale-2026-ufficio.jpg',
    sha256: 'ceb1ac616dd12f9255709482c5ad2f0a23fc469e9fe492789ee300b21c11c521',
    cid: 'natale-ufficio@segreteria',
    larghezza: 552,
    altezza: 100,
    alt: "Buone Feste dall'Area Sicurezza e Salute di FORMEDIL PADOVA",
  },
};

export function giornoRoma(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function inFesteUfficio(d = new Date(), f = FESTE_UFFICIO) {
  const g = giornoRoma(d);
  return g >= f.dal && g <= f.al;
}

/* ── la firma in righe: la versione text/plain, e quella che i moduli
      accodano al corpo (vedi eml.js) ── */
export const FIRMA_SEGRETERIA = `${FIRMA_DATI.nome}
${FIRMA_DATI.area} | ${FIRMA_DATI.ente.toUpperCase()}

${FIRMA_DATI.indirizzo.replace(' · ', '\n')}
Tel. ${FIRMA_DATI.tel} (${FIRMA_DATI.interno})
email: ${FIRMA_DATI.email} · ${FIRMA_DATI.email2}
URL: ${FIRMA_DATI.sitoUrl}

Orari uff. ${FIRMA_DATI.area}
${FIRMA_DATI.orari.map(([g, o]) => `${g} ${o}`).join('\n')}

App Servizi CPT — ${FIRMA_DATI.serviziTesto}
${FIRMA_DATI.serviziUrl}

${FIRMA_DATI.accreditamento.join('\n')}

__________________________________________________________________________

${FIRMA_DATI.privacy}`;

/* La firma in righe che va nel messaggio: nel periodo delle feste con la riga della
   chiusura prima degli orari. FIRMA_SEGRETERIA resta fissa, perché senzaFirma la cerca
   così com'è nei corpi che i moduli hanno già accodato. */
export function firmaTesto(d = new Date()) {
  if (!inFesteUfficio(d)) return FIRMA_SEGRETERIA;
  return FIRMA_SEGRETERIA.replace(`\n\nOrari uff. `, `\n\n${FESTE_UFFICIO.chiusura}\n\nOrari uff. `);
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FONT = "Barlow,'Segoe UI',Arial,Helvetica,sans-serif";
const ARANCIO = '#E7500F';
const ARANCIO_SCURO = '#A83A0B';   /* il rilievo dei pulsanti (21/09/2026) */
const GRIGIO = '#565C66';
const SCURO = '#3F444C';
const CHIARO = '#8A9099';

/* ── la firma HTML: tabella a larghezza fissa, stili inline, nessun
      CSS esterno — è quello che regge in Outlook ──
   Dal 23/09/2026 gli indirizzi e-mail e il sito sono in carattere
   normale, non più in grassetto (chiesto dall'utente): restano
   arancioni, ed è il colore a dire che sono collegamenti. */
export function firmaHtml(quando = new Date()) {
  const d = FIRMA_DATI;
  const cella = (extra = '') => `font-family:${FONT};${extra}`;
  /* il riquadro della chiusura per le feste, prima degli orari (27/11/2026) */
  const chiusura = inFesteUfficio(quando) ? `
<tr>
<td width="552" style="width:552px;padding:16px 0 0 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="552" style="width:552px;border-collapse:collapse;">
<tr><td width="552" bgcolor="#F4F5F7" style="width:552px;background-color:#F4F5F7;border-left:4px solid ${ARANCIO};padding:10px 14px;${cella(`font-size:13px;line-height:19px;mso-line-height-rule:exactly;color:${SCURO};`)}">${esc(FESTE_UFFICIO.chiusura).replace('dal 24 dicembre 2026 al 7 gennaio 2027 compresi', '<b>$&</b>')}</td></tr>
</table>
</td>
</tr>` : '';
  const righeOrari = d.orari.map(([g, o], i) => `
<tr>
<td width="14" valign="top" style="width:14px;padding:${i ? 3 : 0}px 0 0 0;${cella(`font-size:12px;line-height:17px;mso-line-height-rule:exactly;color:${ARANCIO};`)}">&rsaquo;</td>
<td width="96" valign="top" style="width:96px;padding:${i ? 3 : 0}px 0 0 0;${cella(`font-size:12px;line-height:17px;mso-line-height-rule:exactly;font-weight:600;color:${GRIGIO};`)}">${esc(g)}</td>
<td valign="top" style="padding:${i ? 3 : 0}px 0 0 0;${cella(`font-size:12px;line-height:17px;mso-line-height-rule:exactly;color:${CHIARO};`)}">${esc(o)}</td>
</tr>`).join('');

  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="552" style="width:552px;border-collapse:collapse;${cella(`color:${GRIGIO};`)}">
<tr>
<td width="552" style="width:552px;padding:0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="552" style="width:552px;border-collapse:collapse;">
<tr>
<td width="250" valign="top" style="width:250px;padding:0 20px 0 0;">
<img src="cid:${LOGO_FIRMA_CID}" width="${LOGO_FIRMA_LARGHEZZA}" height="${LOGO_FIRMA_ALTEZZA}" alt="Formedil Padova — Scuola Costruzioni Giuseppe Jappelli" style="display:block;width:${LOGO_FIRMA_LARGHEZZA}px;height:${LOGO_FIRMA_ALTEZZA}px;border:0;outline:none;text-decoration:none;">
</td>
<td width="279" valign="top" style="width:279px;border-left:3px solid ${ARANCIO};padding:0 0 0 20px;${cella(`font-size:14px;line-height:20px;mso-line-height-rule:exactly;color:${GRIGIO};`)}">
<div style="font-size:19px;line-height:24px;mso-line-height-rule:exactly;font-weight:600;color:${SCURO};">${esc(d.nome)}</div>
<div style="padding-top:2px;font-size:11px;line-height:16px;mso-line-height-rule:exactly;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${ARANCIO};">${esc(d.area)}</div>
<div style="padding-top:1px;font-size:11px;line-height:16px;mso-line-height-rule:exactly;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${GRIGIO};">${esc(d.ente)}</div>
<div style="padding-top:10px;font-size:13px;line-height:19px;mso-line-height-rule:exactly;color:${GRIGIO};">${esc(d.indirizzo)}</div>
<div style="padding-top:4px;font-size:13px;line-height:19px;mso-line-height-rule:exactly;color:${GRIGIO};">Tel. <a href="tel:${esc(d.telLink)}" style="color:${GRIGIO};text-decoration:none;">${esc(d.tel)}</a> (${esc(d.interno).replace(' ', '&nbsp;')})</div>
<div style="padding-top:4px;font-size:13px;line-height:19px;mso-line-height-rule:exactly;color:${GRIGIO};">email: <a href="mailto:${esc(d.email)}" style="color:${ARANCIO};text-decoration:none;">${esc(d.email)}</a> &middot; <a href="mailto:${esc(d.email2)}" style="color:${ARANCIO};text-decoration:none;">${esc(d.email2)}</a></div>
<div style="padding-top:4px;font-size:13px;line-height:19px;mso-line-height-rule:exactly;color:${GRIGIO};"><a href="${esc(d.sitoUrl)}" style="color:${ARANCIO};text-decoration:none;">${esc(d.sito)}</a></div>
</td>
</tr>
</table>
</td>
</tr>${chiusura}
<tr>
<td width="552" style="width:552px;padding:16px 0 0 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="552" style="width:552px;border-collapse:collapse;">
<tr>
<td width="552" style="width:552px;padding:0 0 7px 0;${cella(`font-size:11px;line-height:16px;mso-line-height-rule:exactly;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${SCURO};`)}">Orari uff. ${esc(d.area)}</td>
</tr>
<tr>
<td width="552" style="width:552px;padding:0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="552" style="width:552px;border-collapse:collapse;">${righeOrari}
</table>
</td>
</tr>
</table>
</td>
</tr>
<tr>
<td width="552" style="width:552px;padding:18px 0 0 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
<tr>
<td bgcolor="${ARANCIO}" style="background-color:${ARANCIO};border-radius:6px;border-bottom:3px solid ${ARANCIO_SCURO};padding:9px 18px;white-space:nowrap;${cella('font-size:13px;line-height:17px;mso-line-height-rule:exactly;font-weight:600;')}">
<a href="${esc(d.serviziUrl)}" style="display:block;color:#FFFFFF;text-decoration:none;font-weight:600;white-space:nowrap;">Vai ai Servizi &nbsp;&rsaquo;</a>
</td>
<td style="padding-left:14px;${cella(`font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:${SCURO};`)}"><span style="font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:${GRIGIO};">App Servizi CPT</span> — ${esc(d.serviziTesto)}</td>
</tr>
</table>
</td>
</tr>
<tr>
<td width="552" style="width:552px;padding:16px 0 0 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="552" style="width:552px;border-collapse:collapse;">
<tr><td width="552" height="1" bgcolor="#DDDDDD" style="width:552px;height:1px;background-color:#DDDDDD;font-size:0;line-height:0;padding:0;">&nbsp;</td></tr>
</table>
</td>
</tr>
<tr>
<td width="552" style="width:552px;padding:12px 0 0 0;${cella(`font-size:11px;line-height:17px;mso-line-height-rule:exactly;color:${CHIARO};`)}">
${d.accreditamento.map(esc).join('<br>\n')}
</td>
</tr>
<tr>
<td width="552" style="width:552px;padding:14px 0 0 0;${cella('font-size:10px;line-height:15px;mso-line-height-rule:exactly;color:#9AA0A8;')}">
${esc(d.privacy)}
</td>
</tr>
</table>`;
}

/* ── il testo di una mail scritto dai moduli, reso in HTML che Outlook
      rende come lo si è scritto ──
   Riga vuota = nuovo paragrafo; a capo semplice = a capo nel paragrafo;
   indirizzi web e di posta cliccabili. Dal 25/09/2026 (chiesto
   dall'utente: «elenchi, spaziature e a capo» erano da risistemare a
   mano in Outlook) capisce anche una FORMATTAZIONE LEGGERA, con i segni
   che si usano ovunque:
     - riga · • riga           → elenco puntato
     1. riga  1) riga          → elenco numerato
     **testo**                 → grassetto
     _testo_  *testo*          → corsivo
   Tutto il resto resta testo: `<` e `>` scritti nel messaggio si vedono
   come tali. La versione in righe della mail (text/plain) porta i segni
   così come sono, e si legge lo stesso.
   ⚠️ Perché paragrafi e <br> e non `white-space:pre-line`: Outlook per
   Windows disegna le mail col motore di Word, che IGNORA white-space —
   tutti gli a capo finivano su una riga sola. Elenchi e paragrafi veri
   li rende ovunque.
   `stile` (facoltativo): { font, colore, interlinea } per le lettere che
   hanno un carattere proprio (la mail protocollata). */
export function testoInHtml(testo, stile = {}) {
  const font = stile.font || FONT;
  const colore = stile.colore || '#1F2933';
  const interlinea = stile.interlinea || '21px';
  const linkifica = (s) => s
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:)])/g, `<a href="$1" style="color:${ARANCIO};">$1</a>`)
    .replace(/(^|[\s(])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, `$1<a href="mailto:$2" style="color:${ARANCIO};">$2</a>`);
  /* grassetto e corsivo: il segno di apertura sta a inizio parola (dopo
     spazio, parentesi o inizio riga) e quello di chiusura a fine parola,
     così «mario_rossi@…» e «2 * 3 * 4» restano come sono */
  const enfasi = (s) => s
    .replace(/\*\*(\S(?:[^*\n]*?\S)?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(>])_(\S(?:[^_\n]*?\S)?)_(?=$|[\s.,;:!?)<])/g, '$1<em>$2</em>')
    .replace(/(^|[\s(>])\*(\S(?:[^*\n]*?\S)?)\*(?=$|[\s.,;:!?)<])/g, '$1<em>$2</em>');
  const inline = (righe) => righe.map((r) => enfasi(linkifica(esc(r)))).join('<br>\n');
  const P = `style="margin:0 0 12px;font-family:${font};font-size:14px;line-height:${interlinea};color:${colore};"`;
  const LI = `style="margin:0 0 4px;font-family:${font};font-size:14px;line-height:${interlinea};color:${colore};"`;

  const out = [];
  let par = [];            // le righe del paragrafo in corso
  let lista = null;        // { tag: 'ul'|'ol', voci: [[riga, riga…]] }
  const chiudiPar = () => { if (par.length) out.push(`<p ${P}>${inline(par)}</p>`); par = []; };
  const chiudiLista = () => {
    if (!lista) return;
    out.push(`<${lista.tag} style="margin:0 0 12px;padding-left:24px;">\n${
      lista.voci.map((v) => `<li ${LI}>${inline(v)}</li>`).join('\n')}\n</${lista.tag}>`);
    lista = null;
  };
  for (const grezza of String(testo ?? '').replace(/\r\n/g, '\n').split('\n')) {
    const r = grezza.replace(/\s+$/, '');
    const punto = /^\s*[-•·]\s+(.*)$/.exec(r) || /^\s*\*\s+(.*)$/.exec(r);
    const numero = /^\s*\d{1,3}[.)]\s+(.*)$/.exec(r);
    if (punto || numero) {
      chiudiPar();
      const tag = punto ? 'ul' : 'ol';
      if (lista && lista.tag !== tag) chiudiLista();
      if (!lista) lista = { tag, voci: [] };
      lista.voci.push([(punto || numero)[1].trim()]);
      continue;
    }
    if (!r.trim()) { chiudiPar(); chiudiLista(); continue; }
    /* una riga rientrata sotto una voce di elenco continua quella voce */
    if (lista && /^\s{2,}/.test(grezza)) { lista.voci[lista.voci.length - 1].push(r.trim()); continue; }
    chiudiLista();
    par.push(r.trim());
  }
  chiudiPar(); chiudiLista();
  return out.join('\n');
}

/* ══════════════════════════════════════════════════════════════════
   IL PULSANTE DELLE MAIL (21/09/2026, scelta dell'utente: la «7»)

   Un indirizzo scritto nel testo non si vede, e un rettangolo pieno di
   colore «sembra un riquadro qualunque»: che si possa premere va detto.
   Il rilievo è fatto con un BORDO INFERIORE PIENO, non con un'ombra
   sfumata. ⚠️ Outlook per Windows disegna le mail col motore di Word:
   ignora box-shadow e border-radius, mentre un bordo lo rende ovunque.
   Un'ombra morbida in più non farebbe danno — nei client che la sanno
   fare si somma, negli altri sparisce — ma da sola non reggerebbe
   proprio dove leggono le imprese.

   ⚠️ Sotto al pulsante va SEMPRE l'indirizzo scritto per esteso: qualche
   programma di posta blocca i link dentro i riquadri colorati, e senza
   l'indirizzo la persona resta ferma.

   La stessa forma è ricopiata a mano nella funzione send-verbale del
   gestionale visite (Deno, altro repo, non può importare da qui): se
   cambia qui, va cambiata anche lì.
   ══════════════════════════════════════════════════════════════════ */
const CARTA_AZIONE = '#FAF8F4';
const BORDO_AZIONE = '#E2DFD6';

/* Il tasto da solo, per chi compone l'HTML a mano.
     larga: true → occupa tutta la riga (la «6» delle proposte: più
     facile da premere dal telefono, che è come si leggono queste mail
     in cantiere). */
export function bottoneMail({ href = '', testo = 'Apri', larga = false } = {}) {
  const a = `<a href="${esc(href)}" style="display:${larga ? 'block' : 'inline-block'};padding:${larga ? '16px 20px' : '13px 26px'};font-family:${FONT};font-size:${larga ? '15px' : '14px'};line-height:20px;mso-line-height-rule:exactly;font-weight:700;color:#FFFFFF;text-decoration:none;">${esc(testo)} &rarr;</a>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${larga ? ' width="100%" style="width:100%;border-collapse:collapse;"' : ' style="border-collapse:collapse;"'}>
<tr><td align="center" bgcolor="${ARANCIO}" style="background:${ARANCIO};border-radius:${larga ? 8 : 6}px;border-bottom:${larga ? 4 : 3}px solid ${ARANCIO_SCURO};">${a}</td></tr>
</table>`;
}

/* Il blocco completo: riquadro chiaro, quel che c'è da sapere, il tasto
   e l'indirizzo di riserva. È la forma che l'utente ha scelto per TUTTE
   le mail che chiedono di fare qualcosa. Titolo e testo sono
   facoltativi: dove la mail ha già spiegato tutto, resta il solo tasto. */
export function bloccoAzioneMail({ titolo = '', testo = '', href = '', etichetta = 'Apri', larga = false } = {}) {
  const p = (t, extra = '') => `<p style="margin:0 0 ${extra ? '0' : '12px'};font-family:${FONT};font-size:14px;line-height:21px;color:#1F2933;${extra}">${esc(t)}</p>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;margin:0 0 16px;">
<tr><td bgcolor="${CARTA_AZIONE}" style="background:${CARTA_AZIONE};border:1px solid ${BORDO_AZIONE};border-radius:8px;padding:18px 20px;">
${titolo ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:15px;line-height:21px;font-weight:700;color:${SCURO};">${esc(titolo)}</p>` : ''}
${testo ? p(testo) : ''}
${bottoneMail({ href, testo: etichetta, larga })}
<p style="margin:12px 0 0;font-family:${FONT};font-size:12px;line-height:17px;color:${CHIARO};">Se il pulsante non si apre, copiate questo indirizzo nel browser:<br><a href="${esc(href)}" style="color:${ARANCIO};">${esc(href)}</a></p>
</td></tr>
</table>`;
}

/* ── Le mail dei moduli si scrivono in RIGHE, non in HTML: perché
      prendano il pulsante senza doverle riscrivere una per una, una
      riga nella forma

        >>> Etichetta del tasto (cosa succede premendolo):
        https://indirizzo

      diventa il blocco qui sopra nella versione HTML, e resta com'è
      scritta nella versione in righe. È l'unica forma interpretata:
      tutto il resto del testo resta testo (vedi testoInHtml).
      (12/10/2026) Con QUATTRO segni, «>>>> Etichetta (nota):», il blocco
      esce IN EVIDENZA: pulsante a tutta riga dentro un riquadro col bordo
      arancione. È per le mail che chiedono a Direttore, Presidente e
      Amministrazione di decidere o firmare (chiesto da Patrizia): lì il
      pulsante normale si perdeva. ── */
const AZIONE_RE = /^[ \t]*>>>(>?)[ \t]*([^\n(]{2,60}?)[ \t]*(?:\(([^)\n]{0,160})\))?[ \t]*:?[ \t]*\r?\n[ \t]*(https?:\/\/[^\s<]+)[ \t]*$/gm;

/* il riquadro col bordo arancione che mette in evidenza un blocco */
export function riquadroEvidenza(html) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;margin:0 0 16px;">
<tr><td style="border:3px solid ${ARANCIO};border-radius:10px;padding:6px 6px 0;">${html}</td></tr></table>`;
}

export function corpoInHtml(testo) {
  const s = String(testo ?? '').replace(/\r\n/g, '\n');
  const pezzi = [];
  let da = 0;
  AZIONE_RE.lastIndex = 0;
  for (let m = AZIONE_RE.exec(s); m; m = AZIONE_RE.exec(s)) {
    const prima = s.slice(da, m.index).trim();
    if (prima) pezzi.push(testoInHtml(prima));
    const forte = m[1] === '>';
    const nota = (m[3] || '').trim();
    /* in evidenza la nota diventa il titolo del riquadro, con la freccia */
    const blocco = forte
      ? bloccoAzioneMail({ titolo: nota ? `👉 ${nota.charAt(0).toUpperCase()}${nota.slice(1)}` : '', href: m[4], etichetta: m[2].trim(), larga: true })
      : bloccoAzioneMail({ testo: nota, href: m[4], etichetta: m[2].trim() });
    pezzi.push(forte ? riquadroEvidenza(blocco) : blocco);
    da = m.index + m[0].length;
  }
  const resto = s.slice(da).trim();
  if (resto) pezzi.push(testoInHtml(resto));
  return pezzi.join('\n');
}

/* ── una pagina HTML completa: corpo + firma ── */
export function paginaHtml(corpoHtml, { firma = true } = {}) {
  return `<!DOCTYPE html><html lang="it"><head><meta charset="UTF-8"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:18px 20px;background:#FFFFFF;">
${corpoHtml}
${firma ? `<div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>\n${firmaHtml()}` : ''}
</body></html>`;
}

/* ── MIME ── */
const b64 = (byte) => {
  let s = '';
  const PEZZO = 0x8000;
  for (let i = 0; i < byte.length; i += PEZZO) s += String.fromCharCode(...byte.subarray(i, i + PEZZO));
  return btoa(s);
};
const b64testo = (s) => b64(new TextEncoder().encode(s));
const aRighe = (s) => s.replace(/(.{76})/g, '$1\r\n');

export const codificaOggetto = (s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?utf-8?B?${b64testo(s)}?=`;

/* ── l'oggetto di OGNI mail dell'ufficio comincia così (regola dell'utente,
      14/09/2026): «FORMEDIL Padova -AREA SICUREZZA E SALUTE-». Le forme che
      giravano prima («Formedil Padova - Area Sicurezza e Salute -»,
      «FORMEDIL PADOVA - Area…», «Formedil Padova - …») si riconoscono e si
      riscrivono: la regola sta qui, e nessun modulo deve ricordarsene ── */
export const OGGETTO_UFFICIO = 'FORMEDIL Padova -AREA SICUREZZA E SALUTE-';
/* (06/11/2026) il prefisso si toglie TUTTE le volte che c'è in testa, non una sola: send-protocollo mette
   il suo davanti a un oggetto che può già averlo, e il Prot_26-27_0114 è uscito con il prefisso due volte. */
const PREFISSO_UFFICIO = /^formedil\s+padova\b(\s*[-–—]\s*area\s+sicurezza\s+e\s+salute\b)?\s*[-–—]?\s*/i;
export function oggettoUfficio(oggetto) {
  let resto = String(oggetto ?? '').replace(/[\r\n]+/g, ' ').trim();
  while (PREFISSO_UFFICIO.test(resto)) resto = resto.replace(PREFISSO_UFFICIO, '');
  return resto ? `${OGGETTO_UFFICIO} ${resto}` : OGGETTO_UFFICIO;
}

/* Toglie dal corpo la firma in righe, se un modulo l'ha già accodata:
   nel messaggio ci pensa componiEml a metterla, in tutte e due le
   versioni. */
export function senzaFirma(corpo) {
  const c = String(corpo ?? '').replace(/\r\n/g, '\n');
  const i = c.indexOf(FIRMA_SEGRETERIA);
  return (i >= 0 ? c.slice(0, i) : c).replace(/\s+$/, '');
}

/* Compone il messaggio completo e lo restituisce come testo RFC 822.
     to, cc, oggetto      — intestazioni
     corpo                — il testo in righe (con o senza firma in coda)
     html                 — facoltativo: un corpo HTML già pronto (le mail
                            del protocollo); se manca si ricava dal corpo
     allegati             — [{nome, byte: Uint8Array, mime?}]
     firma                — false per una mail senza firma
     unsent               — true: «X-Unsent: 1», Outlook la apre in bozza
     from                 — facoltativo (le bozze prendono l'account di Outlook)
     replyTo              — facoltativo: dove tornano le risposte, se diverso da from
     inline               — facoltativo: altre immagini inline [{cid, mime, byte, nome?}]
                            (es. il QR del timbro), referenziate nell'HTML come cid:…
   Struttura:
     multipart/mixed
       multipart/alternative
         text/plain
         multipart/related
           text/html
           image/jpeg (il logo, cid:)
       allegati…                                                       */
export function componiEml({ from = '', replyTo = '', to = '', cc = [], oggetto = '', corpo = '', html = '', allegati = [], inline = [], firma = true, unsent = true }) {
  const testo = senzaFirma(corpo);
  const plain = firma ? `${testo}\n\n${firmaTesto()}` : testo;
  const pagina = html || paginaHtml(corpoInHtml(testo), { firma });
  const conLogo = pagina.includes(`cid:${LOGO_FIRMA_CID}`);
  const immaginiInline = (inline || []).filter((i) => i && i.cid && i.byte && pagina.includes(`cid:${i.cid}`));
  const stampo = Date.now().toString(36);
  const B_MIX = `=_mix_${stampo}`;
  const B_ALT = `=_alt_${stampo}`;
  const B_REL = `=_rel_${stampo}`;
  const ccList = Array.isArray(cc) ? cc.filter(Boolean) : (cc ? [cc] : []);

  const parteHtml = [
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    aRighe(b64testo(pagina)),
  ];
  const htmlEventualmenteConLogo = (conLogo || immaginiInline.length) ? [
    `Content-Type: multipart/related; boundary="${B_REL}"; type="text/html"`,
    '',
    `--${B_REL}`,
    ...parteHtml,
    '',
    ...(conLogo ? [
      `--${B_REL}`,
      `Content-Type: ${LOGO_FIRMA_MIME}; name="logo-formedil-padova.jpg"`,
      'Content-Transfer-Encoding: base64',
      `Content-ID: <${LOGO_FIRMA_CID}>`,
      /* X-Attachment-Id (13/11/2026): senza, Gmail apre la bozza creata
         via API e all'invio lascia fuori le immagini cid:, sostituite da
         link interni alla bozza che il destinatario non vede. */
      `X-Attachment-Id: ${LOGO_FIRMA_CID}`,
      'Content-Disposition: inline; filename="logo-formedil-padova.jpg"',
      '',
      aRighe(LOGO_FIRMA_B64),
      '',
    ] : []),
    ...immaginiInline.flatMap((i) => [
      `--${B_REL}`,
      `Content-Type: ${i.mime || 'image/png'}; name="${i.nome || i.cid}"`,
      'Content-Transfer-Encoding: base64',
      `Content-ID: <${i.cid}>`,
      `X-Attachment-Id: ${i.cid}`,
      `Content-Disposition: inline; filename="${i.nome || i.cid}"`,
      '',
      aRighe(b64(i.byte)),
      '',
    ]),
    `--${B_REL}--`,
  ] : parteHtml;

  return [
    ...(unsent ? ['X-Unsent: 1'] : []),
    ...(from ? [`From: ${from}`] : []),
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `To: ${to}`,
    ...(ccList.length ? [`Cc: ${ccList.join(', ')}`] : []),
    `Subject: ${codificaOggetto(oggettoUfficio(oggetto))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${B_MIX}"`,
    '',
    `--${B_MIX}`,
    `Content-Type: multipart/alternative; boundary="${B_ALT}"`,
    '',
    `--${B_ALT}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    aRighe(b64testo(plain)),
    '',
    `--${B_ALT}`,
    ...htmlEventualmenteConLogo,
    '',
    `--${B_ALT}--`,
    '',
    ...allegati.flatMap((a) => [
      `--${B_MIX}`,
      `Content-Type: ${a.mime || 'application/pdf'}; name="${a.nome}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${a.nome}"`,
      '',
      aRighe(b64(a.byte)),
      '',
    ]),
    `--${B_MIX}--`,
    '',
  ].join('\r\n');
}
