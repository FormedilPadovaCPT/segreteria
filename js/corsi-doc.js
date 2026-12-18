/* ============================================================
   I documenti del modulo formazione.

   1. ATTESTATO — veste «ciclo a griglia», scelta dall'utente l'11/09/2026
      fra quattro varianti: banda arancione a sinistra, logo in alto a
      destra, i campi del modello storico in due griglie a filetti («Dati
      del corso», «Dati del corsista») con in mezzo la frase di
      certificazione. I dati e le frasi sono quelli di prima, parola per
      parola: è cambiata la grafica, non il contenuto. Tre certificazioni:
      partecipazione (senza impresa) / regolare frequenza / frequenza +
      verifica finale. Numero della serie dedicata N/aaaa (decisa il
      01/09/2026), o «Prot.» storico in ristampa.
      ⚠️ Il logo blu della Regione va SOLO sui corsi riconosciuti
      (riconosciuto_regione): img/logo-regione.png, se presente. I corsi
      in progetti finanziati possono avere altri loghi (ctx.loghiExtra,
      byte immagine). Stanno in alto, a sinistra del logo Formedil.
      Pagina 2: argomenti trattati (giornate + interventi + crediti).

   2. REGISTRO PRESENZE — veste «ciclo», scelta dall'utente l'11/09/2026:
      la stessa della copertina del fascicolo di asseverazione. Copertina
      coi dati del corso, poi per ogni giornata i docenti con lo spazio
      firma, l'elenco dei partecipanti con firma entrata/uscita e la
      chiusura (note, totali, visto). Lo firma il RESPONSABILE DEL
      PROGETTO FORMATIVO (Balladore), non il Direttore.

   Attestato e registro disegnano la loro carta da sé (apriCiclo); il logo
   è img/logo-pdf.jpg (600 px, lo stesso della copertina asseverazione),
   con img/logo.png come riserva.

   3. LETTERA DI INCARICO DOCENZA — il contratto d'opera del
      modello storico (Prot. OUT nel registro unico), con i
      compiti del docente, i compensi e l'accordo quadro. Resta sulla
      carta intestata di segnalazioni-doc.js (apriCarta).
   ============================================================ */

import { apriCarta } from './segnalazioni-doc.js';
import { ENTE, COLORI } from './config.js';
import { dataIt, oggiIso, taglia, testoPdf } from './comune.js';
import { pdfLib, qrGen } from './cdn.js';
import { formattaCodice } from './attestati-verifica.js';
import { testoCompenso } from './corsi-compensi.js';
import { orarioGiornata } from './corsi-orari.js';
import { ETICHETTE_SCALA, mediaIt, perc } from './quest-riepilogo.js';

const SX = 57;
const DX = 538;
const A4 = [595.28, 841.89];
const salva = async (doc) => new Uint8Array(await doc.save());

/* dimensioni entro un riquadro SENZA deformare (proporzioni conservate) */
function adatta(img, maxW, maxH) {
  const scala = Math.min(maxW / img.width, maxH / img.height);
  return { width: img.width * scala, height: img.height * scala };
}

export function scaricaPdf(byte, nome) {
  const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const orario = (t) => (t ? String(t).slice(0, 5) : '');
const fascia = (dalle, alle) => [orario(dalle), orario(alle)].filter(Boolean).join('–');
const fasciaGiornata = (g) => orarioGiornata(g, fascia);
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const giornoSett = (iso) => (iso ? GIORNI[new Date(`${String(iso).slice(0, 10)}T12:00:00`).getDay()] : '');
const nome = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const QUALITA_DOCENTE = ['docente', 'codocente', 'relatore'];
const MODALITA = { aula: 'Corso in aula', cantiere: 'Corso in cantiere', impresa: 'Corso in impresa', videoconferenza: 'Corso in videoconferenza', mista: 'Corso in modalità mista' };
const tipologia = (corso) => (corso.tipo === 'conferenza_cantiere' ? 'Conferenza di Cantiere' : (MODALITA[corso.modalita] || 'Corso'));
const GDPR = 'Ai sensi degli artt. 13 e 14 del Regolamento Europeo n. 2016/679 (GDPR), ciascun firmatario esprime il consenso al trattamento dei propri dati personali da parte di Formedil Padova, Via Basilicata 10 — Padova, per le finalità e con le modalità contenute nell\'informativa, che conferma di aver ricevuto e della quale ha preso integrale visione.';
const righeEnte = () => [
  "FORMEDIL PADOVA — Ente Unico per la Formazione e la Sicurezza per il settore dell'Edilizia ed affini della Provincia di Padova",
  'ANCE PADOVA · FENEAL UIL · FILCA CISL · FILLEA CGIL — Accreditamento Regione Veneto L.R. N. 19 del 09.08.02 cod. A0119',
  `CF 80006850285 · P.IVA 02585760289 · CCIAA PD REA 294715 · ${ENTE.indirizzo} · tel. ${ENTE.tel} · ${ENTE.email}`,
];

/* QR a vettore, come il timbro (nitido in stampa, niente bitmap) */
function disegnaQr(pg, qrcode, testo, x, y, lato, colore) {
  const qr = qrcode(0, 'M');
  qr.addData(testo);
  qr.make();
  const n = qr.getModuleCount();
  const passo = lato / n;
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (!qr.isDark(r, col)) continue;
      pg.drawRectangle({ x: x + col * passo, y: y + lato - (r + 1) * passo, width: passo + 0.2, height: passo + 0.2, color: colore });
    }
  }
}

/* ── la carta «ciclo»: documento, font, colori e logo ── */
async function apriCiclo() {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const doc = await PDFDocument.create();
  const F = {
    r: await doc.embedFont(StandardFonts.Helvetica),
    b: await doc.embedFont(StandardFonts.HelveticaBold),
    i: await doc.embedFont(StandardFonts.HelveticaOblique),
  };
  const C = {
    arancio: rgb(...COLORI.arancio), grigio: rgb(...COLORI.grigio), bianco: rgb(1, 1, 1), nero: rgb(0.1, 0.1, 0.1),
    tenue: rgb(0.545, 0.569, 0.6), linea: rgb(0.835, 0.847, 0.863), bordo: rgb(0.62, 0.64, 0.67),
    zebra: rgb(0.965, 0.965, 0.97), alone: rgb(0.988, 0.863, 0.796), filigrana: rgb(0.945, 0.949, 0.953),
    etichetta: rgb(0.765, 0.784, 0.808),
  };
  /* il logo in alta risoluzione; se non si trova, quello della carta intestata; la carta regge anche senza */
  let logo = null;
  for (const [url, jpg] of [['img/logo-pdf.jpg', true], ['img/logo.png', false]]) {
    try {
      const byte = new Uint8Array(await (await fetch(url)).arrayBuffer());
      logo = jpg ? await doc.embedJpg(byte) : await doc.embedPng(byte);
      break;
    } catch { /* si prova il successivo */ }
  }
  const pagina = () => {
    const pg = doc.addPage(A4);
    pg.drawRectangle({ x: 0, y: 0, width: 34, height: A4[1], color: C.arancio });
    return pg;
  };
  return { doc, F, C, logo, pagina };
}

/* testo con allineamento e spaziatura delle lettere; restituisce la larghezza.
   Gli a capo si appiattiscono: pdf-lib non sa misurare «\n» (WinAnsi). */
function T(pg, s, x, y, size, f, color, o = {}) {
  const t = testoPdf(String(s ?? '')).replace(/\s*[\r\n\t]+\s*/g, ' ');
  const sp = o.sp || 0;
  const w = f.widthOfTextAtSize(t, size) + sp * Math.max(0, t.length - 1);
  let xx = o.al === 'r' ? x - w : o.al === 'c' ? x - w / 2 : x;
  if (!sp) pg.drawText(t, { x: xx, y, size, font: f, color });
  else for (const ch of t) { pg.drawText(ch, { x: xx, y, size, font: f, color }); xx += f.widthOfTextAtSize(ch, size) + sp; }
  return w;
}
/* a capo alla parola, misurando col font */
function righe(s, f, size, largo) {
  const out = [];
  let r = '';
  for (const p of testoPdf(String(s ?? '')).replace(/\s+/g, ' ').trim().split(' ')) {
    const prova = r ? `${r} ${p}` : p;
    if (r && f.widthOfTextAtSize(prova, size) > largo) { out.push(r); r = p; } else r = prova;
  }
  out.push(r || '—');
  return out;
}
const cut = (f, size, s, largo) => taglia(f, size, testoPdf(nome(s)), largo);
const linea = (pg, x1, y1, x2, y2, color, thickness = 0.6, dashArray) =>
  pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness, ...(dashArray ? { dashArray } : {}) });
const altLogo = (k, w) => (k.logo ? w * k.logo.height / k.logo.width : 0);
function logoIn(k, pg, x, y, w) {
  if (!k.logo) return 0;
  const h = altLogo(k, w);
  pg.drawImage(k.logo, { x, y, width: w, height: h });
  return h;
}
function enteBlocco(k, pg, x, y, largo) {
  let yy = y;
  righeEnte().forEach((s, i) => {
    const f = i === 0 ? k.F.b : k.F.r;
    for (const r of righe(s, f, 6.2, largo)) { T(pg, r, x, yy, 6.2, f, k.C.tenue); yy -= 8.2; }
  });
}
/* griglia a filetti: righe di celle [etichetta, valore, peso, corpo] */
function griglia(k, pg, X0, Wc, y, rows, { val = 10.5, verticali = false } = {}) {
  const { F, C } = k;
  linea(pg, X0, y, X0 + Wc, y, C.linea);
  for (const row of rows) {
    const tot = row.reduce((s, c) => s + (c[2] || 1), 0);
    let x = X0, hMax = 0;
    const celle = [];
    for (const [l, v, peso = 1, corpo = val] of row) {
      const w = Wc * peso / tot;
      const rr = righe(v ?? '—', F.b, corpo, w - 14);
      hMax = Math.max(hMax, 16 + corpo + 10 + (rr.length - 1) * (corpo + 3));
      celle.push([x, l, rr, corpo]);
      x += w;
    }
    celle.forEach(([cx, l, rr, corpo], i) => {
      const pad = verticali && i ? 7 : 0;
      T(pg, String(l).toUpperCase(), cx + pad, y - 12, 6.3, F.r, C.tenue, { sp: 1.1 });
      rr.forEach((r, j) => T(pg, r, cx + pad, y - 18 - corpo - j * (corpo + 3), corpo, F.b, C.grigio));
      if (verticali && i) linea(pg, cx, y, cx, y - hMax, C.linea);
    });
    y -= hMax;
    linea(pg, X0, y, X0 + Wc, y, C.linea);
  }
  return y;
}

/* ── 1. ATTESTATO ──
   iscritto: riga s_corsi_iscritti; anagrafica: {nato_luogo, nato_il} se agganciato;
   ctx: { numero, firmaByte, firmaNome, logoRegioneByte, loghiExtra: [byte], dataRilascio,
          verifica: { codice, url } | null — serie N/aaaa: il QR porta alla pagina pubblica } */
export async function pdfAttestato(corso, iscritto, anagrafica, giornate, interventi, ctx) {
  const k = await apriCiclo();
  const { doc, F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0;
  const numero = String(ctx.numero ?? '');
  const nTxt = numero.includes('/') ? `Attestato n. ${numero}` : `Prot.: ${numero}`;
  const tipoAtt = corso.tipo_attestato || 'frequenza';
  const partecipazione = tipoAtt === 'partecipazione';
  const titoloAtt = { partecipazione: 'Attestato di partecipazione', frequenza: 'Attestato di frequenza', frequenza_verifica: 'Attestato di frequenza e verifica finale' }[tipoAtt] || 'Attestato';
  const certificazione = {
    partecipazione: `Si certifica la partecipazione a ${corso.titolo} per il corsista:`,
    frequenza: 'Si certifica la regolare frequenza per il corsista:',
    frequenza_verifica: 'Si certifica la regolare frequenza e il superamento con esito positivo della verifica finale di apprendimento per il corsista:',
  }[tipoAtt];
  const dataRil = ctx.dataRilascio || oggiIso();
  const oreTot = corso.durata_ore ?? '—';
  const oreFreq = iscritto.ore_frequentate ?? oreTot;
  const perc = iscritto.perc_frequenza != null ? `${Math.round(iscritto.perc_frequenza)}%` : '100%';

  let pg = k.pagina();

  /* testata: logo Formedil a destra; a sinistra di questo il logo Regione
     (SOLO corsi riconosciuti) e gli eventuali loghi di progetto */
  const lw = 150, lh = altLogo(k, lw);
  logoIn(k, pg, X1 - lw, H - 46 - lh, lw);
  const loghi = [];
  if (corso.riconosciuto_regione && ctx.logoRegioneByte) loghi.push(ctx.logoRegioneByte);
  loghi.push(...(ctx.loghiExtra || []));
  let xLogo = X1 - (k.logo ? lw + 16 : 0);
  for (const byte of loghi) {
    let img;
    try { img = await doc.embedPng(byte); } catch { try { img = await doc.embedJpg(byte); } catch { continue; } }
    const h = 34, w = (img.width / img.height) * h;
    if (xLogo - w < X0 + 230) break;   /* non sopra il numero */
    pg.drawImage(img, { x: xLogo - w, y: H - 46 - (lh || h) / 2 - h / 2, width: w, height: h });
    xLogo -= w + 14;
  }
  T(pg, `${titoloAtt}  ·  ${tipologia(corso)}`.toUpperCase(), X0, H - 56, 7, F.r, C.arancio, { sp: 1.4 });
  T(pg, nTxt, X0, H - 79, 18, F.b, C.grigio);

  const barra = (testo, y) => {
    pg.drawRectangle({ x: X0, y: y - 18, width: Wc, height: 18, color: C.grigio });
    T(pg, testo.toUpperCase(), X0 + 8, y - 12, 7, F.b, C.bianco, { sp: 1.4 });
    return y - 18;
  };

  let y = barra('Dati del corso', H - 122);
  y = griglia(k, pg, X0, Wc, y, [
    [['Titolo del corso', corso.titolo, 2, 11.5], ['Sede', corso.sede || '—', 1, 9.5]],
    [['Anno formativo', corso.anno_formativo ?? '—'], ['Data inizio', dataIt(corso.data_inizio) || '—'], ['Data fine', dataIt(corso.data_fine || corso.data_inizio) || '—']],
    [['Totale ore corso', oreTot], ['Ore frequentate', oreFreq], ['Frequenza corsista', perc], ['Frequenza minima', `${corso.perc_freq_min ?? 90}%`]],
    [['Tipologia di corso', tipologia(corso)], ['Settore ATECO', corso.ateco_txt || '—', 2]],
    [['Il presente certificato è valido per', corso.validita_txt || 'Informazione']],
  ], { verticali: true });

  y -= 30;
  pg.drawRectangle({ x: X0, y: y - 6, width: 4, height: 20, color: C.arancio });
  righe(certificazione, F.b, 12.5, Wc - 16).forEach((r) => { T(pg, r, X0 + 14, y, 12.5, F.b, C.grigio); y -= 16; });
  y -= 18;

  y = barra('Dati del corsista', y);
  const corsista = [[['Nome e cognome', nome(iscritto.nominativo), 2, 17], ['Codice fiscale', iscritto.cf || '—', 1, 11]]];
  if (anagrafica?.nato_luogo || anagrafica?.nato_il) {
    corsista.push([['Luogo di nascita', anagrafica.nato_luogo || '—', 2], ['Data di nascita', anagrafica.nato_il ? dataIt(anagrafica.nato_il) : '—', 1]]);
  }
  corsista.push(partecipazione
    ? [['In qualità di', iscritto.ruolo || '—'], ['Ruolo aziendale', iscritto.mansione || '—']]
    : [['Ragione sociale', iscritto.impresa_txt || '—', 2], ['In qualità di', iscritto.ruolo || '—', 1], ['Ruolo aziendale', iscritto.mansione || '—', 1]]);
  y = griglia(k, pg, X0, Wc, y, corsista, { verticali: true });

  /* rilascio e QR a sinistra, firma del responsabile a destra */
  const yb = y - 30;
  T(pg, `Rilasciato a Padova il ${dataIt(dataRil)}`, X0, yb, 10, F.b, C.grigio);
  try {
    const qrcode = await qrGen();
    if (ctx.verifica?.url) {
      /* serie N/aaaa (17/09/2026): il QR porta alla pagina di verifica del
         portale servizi, e il codice è stampato anche per chi lo digita */
      disegnaQr(pg, qrcode, ctx.verifica.url, X0, yb - 72, 58, C.nero);
      T(pg, 'Verifica online: formedilpadovacpt.github.io/servizi/verifica', X0, yb - 82, 6.5, F.r, C.tenue);
      T(pg, `${nTxt}  ·  codice ${formattaCodice(ctx.verifica.codice)}`, X0, yb - 93, 8, F.b, C.grigio);
    } else {
      /* storico: testo, come prima. Il codice fiscale resta: è già stampato
         sull'attestato, e lega il QR alla persona */
      const testoQr = [
        'FORMEDIL PADOVA', nTxt, iscritto.nominativo, iscritto.cf ? `CF ${iscritto.cf}` : null,
        `Corso ${corso.id} — ${String(corso.titolo).slice(0, 60)}`,
        dataIt(dataRil) || '',
      ].filter(Boolean).join(' | ');
      disegnaQr(pg, qrcode, testoQr, X0, yb - 72, 58, C.nero);
      T(pg, 'Verifica integrità documento', X0, yb - 82, 6.5, F.r, C.tenue);
      T(pg, nTxt, X0, yb - 93, 8, F.b, C.grigio);
    }
  } catch {
    T(pg, nTxt, X0, yb - 16, 8, F.b, C.grigio);
  }
  const cf = X0 + Wc * 0.68;
  T(pg, 'Timbro e firma del responsabile del corso', cf, yb, 8, F.r, C.tenue, { al: 'c' });
  T(pg, `(${ctx.firmaNome || 'Il responsabile del progetto formativo'})`, cf, yb - 13, 10, F.b, C.grigio, { al: 'c' });
  if (ctx.firmaByte) {
    try {
      let img;
      try { img = await doc.embedPng(ctx.firmaByte); } catch { img = await doc.embedJpg(ctx.firmaByte); }
      const { width, height } = adatta(img, 175, 98);
      pg.drawImage(img, { x: cf - width / 2, y: yb - 18 - height, width, height });
    } catch { /* si firma a mano */ }
  }
  enteBlocco(k, pg, X0, 68, Wc);

  argomentiTrattati(k, corso, nome(iscritto.nominativo), nTxt, giornate, interventi);

  const pagine = doc.getPages();
  pagine.forEach((p, i) => {
    T(p, `Stampato a Padova il ${dataIt(dataRil)}`, X0, 24, 6.8, F.i, C.tenue);
    T(p, `Pagina ${i + 1} di ${pagine.length}`, X1, 24, 7.5, F.b, C.grigio, { al: 'r' });
  });
  return salva(doc);
}

/* pagina 2 dell'attestato: argomenti trattati, giornata per giornata */
function argomentiTrattati(k, corso, nominativo, nTxt, giornate, interventi) {
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545;
  let pg = k.pagina();
  const testa = (segue) => {
    T(pg, `Argomenti trattati  ·  ${nTxt}`.toUpperCase(), X0, H - 40, 7, F.r, C.arancio, { sp: 1.4 });
    T(pg, cut(F.b, 12, nominativo, X1 - X0), X0, H - 57, 12, F.b, C.grigio);
    T(pg, cut(F.r, 8.5, `${corso.titolo}${segue ? '  (segue)' : ''}`, X1 - X0), X0, H - 70, 8.5, F.r, C.tenue);
    linea(pg, X0, H - 82, X1, H - 82, C.linea, 0.8);
    return H - 112;
  };
  let y = testa(false);
  const serve = (h) => { if (y - h < 60) { pg = k.pagina(); y = testa(true); } };
  let crediti = 0;
  const intervento = (it) => {
    const tx = X0 + 84;
    const arg = it.argomenti ? righe(it.argomenti, F.i, 8.5, X1 - tx) : [];
    serve(30 + arg.length * 11);
    T(pg, fascia(it.dalle, it.alle) || '—', X0, y, 8.5, F.r, C.tenue);
    const q = it.qualita ? it.qualita.charAt(0).toUpperCase() + it.qualita.slice(1) : 'Docente';
    const wq = T(pg, `${q}  `, tx, y, 8.5, F.r, C.tenue);
    T(pg, cut(F.b, 10, it.nominativo, X1 - tx - wq - 100), tx + wq, y, 10, F.b, C.grigio);
    T(pg, `Crediti formativi  ${it.crediti ?? 0}`, X1, y, 8, F.i, C.tenue, { al: 'r' });
    y -= 12.5;
    if (it.materia) { T(pg, cut(F.r, 8, `Materia: ${it.materia}`, X1 - tx), tx, y, 8, F.r, C.tenue); y -= 11; }
    arg.forEach((r) => { T(pg, r, tx, y, 8.5, F.i, C.grigio); y -= 11; });
    y -= 10;
    crediti += Number(it.crediti || 0);
  };
  for (const g of giornate) {
    serve(64);
    const w = T(pg, dataIt(g.data), X0, y, 17, F.b, C.grigio);
    T(pg, giornoSett(g.data), X0 + w + 8, y, 9, F.r, C.tenue);
    T(pg, fasciaGiornata(g), X1, y + 1, 12, F.b, C.arancio, { al: 'r' });
    y -= 13;
    if (g.aula || g.sede) T(pg, cut(F.r, 8, g.aula || g.sede, 260), X1, y, 8, F.r, C.tenue, { al: 'r' });
    y -= 16;
    interventi.filter((x) => x.giornata_id === g.id).forEach(intervento);
    linea(pg, X0, y + 4, X1, y + 4, C.linea, 0.6);
    y -= 14;
  }
  const orfani = interventi.filter((x) => !x.giornata_id || !giornate.some((g) => g.id === x.giornata_id));
  if (orfani.length) { orfani.forEach(intervento); y -= 4; }
  serve(40);
  const bw = 190, bh = 34;
  pg.drawRectangle({ x: X1 - bw, y: y - bh, width: bw, height: bh, color: C.grigio });
  T(pg, 'TOTALE CREDITI', X1 - bw + 14, y - 21, 7, F.r, C.etichetta, { sp: 1.4 });
  T(pg, String(crediti), X1 - 14, y - 24, 16, F.b, C.bianco, { al: 'r' });
}

/* ── 2. REGISTRO PRESENZE ── */
/* pres (13/10/2026, lotto 4): { codice, link } delle firme di presenza dal QR —
   il QR va in copertina e il foglio da esporre in coda.
   ⚠️ Dal 14/10/2026 il codice personale NON si stampa più accanto al nome: il
   registro gira in aula, e chi lo leggeva poteva firmare o fare il test per un
   collega (verifica di legge del 14/10). Il codice si consegna sul biglietto
   personale (pdfBigliettiCodici) e alla firma si chiede anche l'anno di nascita. */
export async function pdfRegistro(corso, giornate, interventi, iscritti, conf, quest = null, test = null, pres = null) {
  const k = await apriCiclo();
  const { doc, F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0, FONDO = 50, RIGA = 22;
  const resp = corso.responsabile_formativo || conf.responsabile_formativo_nome || '';
  const legale = corso.rappresentante_legale || conf.presidente_nome || '—';
  const tipoTxt = tipologia(corso);
  const fine = corso.data_fine || corso.data_inizio;
  const dateTxt = corso.data_inizio === fine ? (dataIt(corso.data_inizio) || '—') : `${dataIt(corso.data_inizio) || '—'} – ${dataIt(fine) || '—'}`;
  const partecipanti = ordinaPerNome(iscritti.filter((i) => !['annullato', 'sostituito'].includes(i.esito)));
  const docentiDi = (g) => interventi.filter((x) => x.giornata_id === g.id && QUALITA_DOCENTE.includes(x.qualita));
  const docentiUnici = [...new Map(interventi.filter((x) => QUALITA_DOCENTE.includes(x.qualita)).map((x) => [nome(x.nominativo), x])).values()];
  /* ⚠️ La qualità si STAMPA, non si dà per scontata (22/09/2026, segnalato
     dall'utente): chi interviene come «relatore» o «codocente» non è un
     docente, e il registro che li chiama tutti così dice una cosa falsa —
     sul foglio che poi si firma e si archivia. L'intestazione segue le
     qualità che ci sono davvero. */
  const qual = (x) => (x.qualita ? x.qualita.charAt(0).toUpperCase() + x.qualita.slice(1) : 'Docente');
  const PLURALE = { docente: 'DOCENTI', codocente: 'CODOCENTI', relatore: 'RELATORI' };
  const qualitaPresenti = [...new Set(docentiUnici.map((x) => x.qualita || 'docente'))];
  const titoloDocenti = qualitaPresenti.length === 1
    ? (PLURALE[qualitaPresenti[0]] || 'DOCENTI')
    : 'DOCENTI E RELATORI';

  /* ── copertina ── */
  let pg = k.pagina();
  T(pg, String(corso.id), X1 + 4, 124, 118, F.b, C.filigrana, { al: 'r' });
  logoIn(k, pg, X1 - 150, H - 46 - altLogo(k, 150), 150);
  let y = 650;
  T(pg, `Registro presenze allievi  ·  ${tipoTxt}`.toUpperCase(), X0, y, 8, F.r, C.arancio, { sp: 1.4 });
  y -= 36;
  const tit = righe(corso.titolo, F.b, 27, Wc);
  tit.forEach((r, i) => T(pg, r, X0, y - i * 31, 27, F.b, C.grigio));
  y -= (tit.length - 1) * 31 + 21;
  const sede = righe(corso.sede || '—', F.r, 10.5, Wc);
  sede.forEach((r, i) => T(pg, r, X0, y - i * 14, 10.5, F.r, C.tenue));
  y -= (sede.length - 1) * 14 + 50;

  /* le giornate: una sola in chiaro, più d'una come tappe su una linea */
  if (giornate.length === 1) {
    const g = giornate[0];
    pg.drawEllipse({ x: X0 + 11, y: y + 4, xScale: 12, yScale: 12, color: C.alone });
    pg.drawEllipse({ x: X0 + 11, y: y + 4, xScale: 6.5, yScale: 6.5, color: C.arancio });
    const w1 = T(pg, `${giornoSett(g.data)} ${dataIt(g.data)}`, X0 + 34, y, 13, F.b, C.grigio);
    T(pg, cut(F.r, 10.5, `·  ${fasciaGiornata(g)}  ·  ${g.aula || g.sede || ''}`, Wc - w1 - 50), X0 + 42 + w1, y, 10.5, F.r, C.tenue);
    y -= 46;
  } else if (giornate.length > 1) {
    const cx = (i) => X0 + Wc * (2 * i + 1) / (2 * giornate.length);
    const fitte = giornate.length > 6;
    linea(pg, cx(0), y, cx(giornate.length - 1), y, C.grigio, 2.5);
    giornate.forEach((g, i) => {
      pg.drawEllipse({ x: cx(i), y, xScale: 6, yScale: 6, color: i === 0 ? C.arancio : C.grigio });
      T(pg, fitte ? String(dataIt(g.data)).slice(0, 5) : dataIt(g.data), cx(i), y - 20, fitte ? 7.5 : 8.5, F.b, C.grigio, { al: 'c' });
      if (!fitte) T(pg, fasciaGiornata(g), cx(i), y - 31, 7.5, F.r, C.tenue, { al: 'c' });
    });
    y -= 64;
  }

  /* banda grigia coi tre dati */
  const bh = 60;
  pg.drawRectangle({ x: X0, y: y - bh, width: Wc, height: bh, color: C.grigio });
  [['Codice corso', String(corso.id)], [giornate.length > 1 ? 'Date' : 'Data', dateTxt], ['Durata', `${corso.durata_ore ?? '—'} ore`]]
    .forEach(([l, v], i) => {
      const cx = X0 + 18 + i * (Wc / 3);
      T(pg, l.toUpperCase(), cx, y - 21, 7, F.r, C.etichetta, { sp: 1.4 });
      T(pg, v, cx, y - 43, F.b.widthOfTextAtSize(testoPdf(v), 15) > Wc / 3 - 24 ? 11 : 15, F.b, C.bianco);
    });
  y -= bh + 36;

  /* docenti a sinistra, responsabili e partecipanti a destra */
  const xR = X0 + Wc * 0.5;
  let yl = y;
  T(pg, titoloDocenti, X0, yl, 7.5, F.r, C.tenue, { sp: 1.4 });
  yl -= 18;
  const mostrati = docentiUnici.slice(0, 5);
  for (const it of mostrati) {
    T(pg, cut(F.b, 13.5, it.nominativo, xR - X0 - 12), X0, yl, 13.5, F.b, C.grigio);
    /* la qualità prima della materia: «Relatore · Nuova App» */
    const sotto = [qual(it), it.materia || ''].filter(Boolean).join('  ·  ');
    T(pg, cut(F.r, 8, sotto, xR - X0 - 16), X0, yl - 12, 8, F.r, C.tenue);
    yl -= 33;
  }
  if (docentiUnici.length > mostrati.length) T(pg, `e altri ${docentiUnici.length - mostrati.length}`, X0, yl + 8, 8.5, F.i, C.tenue);
  let yr = y;
  const campoR = (l, v, corpo = 11.5, colore = C.grigio) => {
    T(pg, l.toUpperCase(), xR, yr, 7.5, F.r, C.tenue, { sp: 1.4 });
    const rr = righe(v, F.b, corpo, X1 - xR);
    rr.forEach((r, i) => T(pg, r, xR, yr - 16 - i * (corpo + 3), corpo, F.b, colore));
    yr -= 16 + rr.length * (corpo + 3) + 12;
  };
  campoR('Responsabile del progetto formativo', resp || '—');
  campoR('Rappresentante legale', legale);
  campoR('Settore', corso.ateco_txt || '—', 9.5);
  campoR('Partecipanti', `Presenti n° ______ su ${partecipanti.length} iscritti`, 11, C.arancio);
  /* il QR delle firme di presenza, in copertina (deciso nel progetto del
     13/10/2026): solo se resta spazio sopra la nota delle pagine — altrimenti
     c'è comunque il foglio da esporre in coda */
  if (pres && pres.codice && pres.link && yr - 84 > 136) {
    const qrcode = await qrGen();
    const lato = 62;
    disegnaQr(pg, qrcode, pres.link, X1 - lato, yr - lato - 14, lato, C.nero);
    T(pg, 'FIRME DI PRESENZA', xR, yr, 7.5, F.r, C.tenue, { sp: 1.4 });
    righe('Inquadra il codice col telefono, scrivi il codice personale del tuo biglietto e il tuo anno di nascita.', F.r, 7.5, X1 - lato - 10 - xR)
      .forEach((r, i) => T(pg, r, xR, yr - 13 - i * 9.5, 7.5, F.r, C.grigio));
    T(pg, pres.codice, xR, yr - lato - 8, 8, F.b, C.arancio);
  }
  const yNota = 108;
  enteBlocco(k, pg, X0, 80, Wc);

  /* ── pagine delle giornate ── */
  const testata = (g, segue) => {
    const lh = altLogo(k, 88);
    logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
    T(pg, `REGISTRO PRESENZE  ·  CORSO ${corso.id}`, X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
    T(pg, cut(F.b, 10.5, corso.titolo, X1 - X0 - 104), X0, H - 49, 10.5, F.b, C.grigio);
    const yt = H - 30 - Math.max(lh, 28) - 36;
    const w = T(pg, dataIt(g.data), X0, yt, 22, F.b, C.grigio);
    T(pg, `${giornoSett(g.data)}${segue ? '  ·  segue' : ''}`, X0 + w + 9, yt, 10, F.r, C.tenue);
    T(pg, fasciaGiornata(g), X1, yt + 2, 15, F.b, C.arancio, { al: 'r' });
    T(pg, cut(F.r, 8.5, g.aula || g.sede || corso.sede || '', 220), X1, yt - 12, 8.5, F.r, C.tenue, { al: 'r' });
    linea(pg, X0, yt - 22, X1, yt - 22, C.linea, 0.8);
    return yt - 38;
  };
  /* ⚠️ Le colonne sono quelle dell'Allegato 2 dell'Ufficio Corsi (14/10/2026,
     chiesto dall'utente): N°, allievo, ora e firma di entrata, ora e firma di
     uscita. Il CODICE FISCALE NON sta sul registro, che gira in aula di mano in
     mano: sta nell'Allegato 1 (pdfAnagrafichePartecipanti).
     Dal 09/12/2026 (chiesto dall'utente) l'azienda non ha più una colonna sua,
     dove veniva tagliata: sta sotto COGNOME E NOME, in maiuscolo, scritta
     piccola, in corsivo e più chiara, su tutta la larghezza della colonna; e
     l'elenco va in ordine di cognome e nome. */
  const cols = [0.045, 0.455, 0.085, 0.165, 0.085, 0.165].map((p) => p * Wc);
  const xs = cols.map((_, i) => X0 + cols.slice(0, i).reduce((s, w) => s + w, 0));
  const INTESTA = [['N°'], ['Cognome e nome', "dell'allievo e azienda"], ['Ora', 'entrata'], ['Firma entrata'], ['Ora', 'uscita'], ['Firma uscita']];
  /* l'azienda sotto il nome: si rimpicciolisce un poco prima di tagliarla */
  const aziendaSotto = (s, largo) => {
    let c = 6.5;
    while (c > 5.4 && F.i.widthOfTextAtSize(testoPdf(s), c) > largo) c -= 0.2;
    return { c, s: cut(F.i, c, s, largo) };
  };
  /* ⚠️ La chiusura della giornata (note, presenti, ore, totale progressivo e
     visto del responsabile) NON va da sola su una pagina (09/12/2026, chiesto
     dall'utente: con 23 iscritti finiva sola in coda). Due misure: se tutto
     sta in una pagina stringendo le righe fino a RIGA_MIN, si stringono; e se
     l'elenco continua comunque su un'altra pagina, le ultime CODA righe
     passano con la chiusura. */
  const CHIUSURA = 122, RIGA_MIN = 18, CODA = 3;
  const intesta = (yy) => {
    pg.drawRectangle({ x: X0, y: yy - 24, width: Wc, height: 24, color: C.grigio });
    INTESTA.forEach((tt, i) => {
      const cx = xs[i] + cols[i] / 2;
      tt.forEach((t, j) => T(pg, t.toUpperCase(), cx, yy - (tt.length === 1 ? 14.5 : 10 + j * 8.5), 5.9, F.b, C.bianco, { sp: 0.3, al: 'c' }));
    });
    return yy - 24;
  };
  const turniDi = (g) => [[g.dalle, g.alle], [g.dalle2, g.alle2]].filter(([d, a]) => d && a);

  for (const g of giornate) {
    pg = k.pagina();
    y = testata(g, false);

    /* docenti della giornata, due per riga, con lo spazio firma */
    const lista = docentiDi(g);
    if (lista.length) {
      const gap = 20, cw = (Wc - gap) / 2;
      const qualitaGiornata = [...new Set(lista.map((x) => x.qualita || 'docente'))];
      T(pg, `${qualitaGiornata.length === 1 ? (PLURALE[qualitaGiornata[0]] || 'DOCENTI') : 'DOCENTI E RELATORI'} DELLA GIORNATA`,
        X0, y, 7, F.r, C.tenue, { sp: 1.4 });
      y -= 16;
      for (let i = 0; i < lista.length; i += 2) {
        if (y - 56 < FONDO + 40) { pg = k.pagina(); y = testata(g, true); }
        lista.slice(i, i + 2).forEach((it, j) => {
          const x = X0 + j * (cw + gap);
          T(pg, cut(F.b, 10.5, it.nominativo, cw), x, y, 10.5, F.b, C.grigio);
          /* qualità sempre in chiaro accanto all'orario: chi firma questa riga
             deve vedere scritto a che titolo è intervenuto */
          T(pg, cut(F.r, 7.5, [qual(it), fascia(it.dalle, it.alle), it.materia || ''].filter(Boolean).join('  ·  '), cw),
            x, y - 11, 7.5, F.r, C.tenue);
          if (it.argomenti) T(pg, cut(F.i, 7.5, it.argomenti, cw), x, y - 21, 7.5, F.i, C.grigio);
          T(pg, 'Firma', x, y - 40, 6.5, F.r, C.tenue);
          linea(pg, x + 24, y - 40, x + cw, y - 40, C.grigio, 0.7);
        });
        y -= 56;
      }
      y += 6;
    }
    y -= 12;

    /* partecipanti: una tabella per turno, come nel modello (ogni turno ha
       la sua entrata e la sua uscita) */
    const turni = turniDi(g);
    const blocchi = turni.length > 1 ? turni : [null];
    const altezza = (r) => blocchi.reduce((s, _, b) => s + (b ? 10 : 0) + 8 + 24 + partecipanti.length * r, 0);
    let riga = RIGA;
    if (partecipanti.length && y - altezza(RIGA) - CHIUSURA < FONDO) {
      const r = Math.floor(((y - CHIUSURA - FONDO - altezza(0)) / (blocchi.length * partecipanti.length)) * 10) / 10;
      if (r >= RIGA_MIN) riga = r;
    }
    blocchi.forEach((turno, b) => {
      if (turno) {
        if (y - 22 - 2 * riga < FONDO) { pg = k.pagina(); y = testata(g, true); }
        if (b) y -= 10;
        T(pg, `ELENCO ALLIEVI  ·  ${b ? 'SECONDO' : 'PRIMO'} TURNO  ${fascia(turno[0], turno[1])}`, X0, y, 7, F.b, C.arancio, { sp: 1.2 });
        y -= 8;
      } else {
        T(pg, 'ELENCO ALLIEVI', X0, y, 7, F.b, C.arancio, { sp: 1.2 });
        y -= 8;
      }
      y = intesta(y);
      const ultimo = b === blocchi.length - 1;
      partecipanti.forEach((p, n) => {
        const restanti = partecipanti.length - n;
        const coda = ultimo && n > 0 && restanti === Math.min(CODA, partecipanti.length)
          && y - restanti * riga >= FONDO && y - restanti * riga - CHIUSURA < FONDO;
        if (y - riga < FONDO || coda) { pg = k.pagina(); y = testata(g, true) - 6; y = intesta(y); }
        if (n % 2) pg.drawRectangle({ x: X0, y: y - riga, width: Wc, height: riga, color: C.zebra });
        linea(pg, X0, y - riga, X1, y - riga, C.linea, 0.5);
        [2, 3, 4, 5].forEach((i) => linea(pg, xs[i], y, xs[i], y - riga, C.linea, 0.5));
        const azienda = String(p.impresa_txt || '').trim();
        const yNome = azienda ? y - riga * 0.46 : y - riga / 2 - 2.8;
        T(pg, String(n + 1), xs[0] + cols[0] / 2, yNome, 7.5, F.r, C.tenue, { al: 'c' });
        T(pg, cut(F.b, 8, String(p.nominativo || '').toLocaleUpperCase('it'), cols[1] - 8), xs[1] + 4, yNome, 8, F.b, C.grigio);
        if (azienda) {
          const a = aziendaSotto(azienda, cols[1] - 8);
          T(pg, a.s, xs[1] + 4, y - riga * 0.82, a.c, F.i, C.tenue);
        }
        /* né codice fiscale né codice personale (14/10/2026): il CF sta
           nell'Allegato 1, il codice personale sul biglietto */
        y -= riga;
      });
    });

    /* chiusura della giornata */
    if (y - 122 < FONDO) { pg = k.pagina(); y = testata(g, true); }
    y -= 16;
    T(pg, 'Note (entrate in ritardo, uscite anticipate, variazioni di orario rispetto al calendario)', X0, y, 7, F.r, C.tenue);
    linea(pg, X0, y - 16, X1, y - 16, C.bordo, 0.6, [1.2, 2.2]);
    y -= 38;
    ['Presenti del giorno', 'Ore del giorno', 'Totale progressivo ore'].forEach((l, i) => {
      const bx = X0 + i * 88;
      T(pg, l, bx, y, 6.5, F.r, C.tenue);
      pg.drawRectangle({ x: bx, y: y - 27, width: 80, height: 21, borderColor: C.bordo, borderWidth: 0.7 });
    });
    const vx = X1 - 196;
    T(pg, 'Visto del responsabile del progetto formativo', vx, y, 6.5, F.r, C.tenue);
    T(pg, resp, vx, y - 11, 8.5, F.b, C.grigio);
    linea(pg, vx, y - 31, X1, y - 31, C.grigio, 0.7);
    y -= 46;
    righe(GDPR, F.r, 5.8, Wc).forEach((r, i) => T(pg, r, X0, y - i * 7.4, 5.8, F.r, C.tenue));
  }

  /* piè di pagina e numero di pagine, ora che il totale è noto */
  const pagine = doc.getPages();
  const stampa = dataIt(oggiIso());
  pagine.forEach((p, i) => {
    T(p, `Registro presenze allievi · corso ${corso.id} · stampato a Padova il ${stampa}`, X0, 26, 6.8, F.r, C.tenue);
    T(p, `Pagina ${i + 1} di ${pagine.length}`, X1, 26, 7.5, F.b, C.grigio, { al: 'r' });
  });
  const nota = `Il presente registro di formazione è composto di n° ${pagine.length} pagine progressivamente numerate dal n° 1 al n° ${pagine.length}`;
  righe(nota, F.i, 8.5, Wc).forEach((r, i) => T(pagine[0], r, X0, yNota - i * 11.5, 8.5, F.i, C.grigio));

  /* ⚠️ Il foglio del questionario si aggiunge QUI, dopo la numerazione e dopo
     la nota che conta le pagine: è l'ultima pagina, non numerata e fuori dal
     conteggio — il registro delle firme resta quello che era. In copertina no,
     per scelta dell'utente (18/09/2026). */
  if (quest && quest.codice) await foglioQuestionario(k, corso, quest);
  if (test && test.codice) await foglioTest(k, corso, test);
  if (pres && pres.codice) await foglioPresenze(k, corso, pres);
  return salva(doc);
}

/* ── per l'analisi aula (18/12/2026) ── */
const ESITI_PRESENTE = ['presente', 'presente_online'];
const SIGLE = new Set(['RSPP', 'ASPP', 'RLS', 'RLST', 'CSE', 'CSP', 'CEIV', 'SGI', 'HSE', 'DL', 'RSU', 'INL', 'ITL', 'SPISAL']);
/* «COORDINATORE PER LA SICUREZZA» → «Coordinatore per la sicurezza», le sigle restano */
export function etichettaRuolo(r) {
  const s = String(r || '').trim();
  if (!s || s === '—') return '';
  const parole = s.split(/(\s+|\/|-)/).map((w) => {
    const u = w.toUpperCase().replace(/\./g, '');
    return SIGLE.has(u) ? u : w.toLocaleLowerCase('it');
  }).join('');
  return parole.charAt(0).toLocaleUpperCase('it') + parole.slice(1);
}
/* ruolo e mansione in una cella; la mansione non si ripete se dice lo stesso */
export function ruoloMansione(p) {
  const r = etichettaRuolo(p.ruolo);
  const m = String(p.mansione || '').trim();
  if (!m) return r;
  if (!r || r === 'Altro' || r.toLowerCase() === m.toLowerCase()) return m;
  return `${r} · ${m}`;
}
const PRESENZA = {
  presente: 'presente', presente_online: 'presente online', assente: 'assente',
  non_presentato: 'non presentato', freq_insufficiente: 'frequenza insufficiente',
};
export function presenzaDi(p) {
  return { t: PRESENZA[p.esito] || '—', ok: ESITI_PRESENTE.includes(p.esito) };
}

/* il registro presenze in ordine di cognome e nome (09/12/2026, chiesto
   dall'utente): l'azienda sta sotto il nome, non apre più la riga */
function ordinaPerNome(lista) {
  return [...lista].sort((a, b) => nome(a.nominativo).localeCompare(nome(b.nominativo), 'it', { numeric: true }));
}

/* in ordine di azienda, poi di cognome e nome: l'elenco degli allievi del
   modello dell'Ufficio Corsi (14/10/2026), che resta nell'analisi aula */
function ordinaPerAzienda(lista) {
  const az = (p) => nome(p.impresa_txt || '').toLocaleUpperCase('it') || '\uffff';
  return [...lista].sort((a, b) => az(a).localeCompare(az(b), 'it', { numeric: true })
    || nome(a.nominativo).localeCompare(nome(b.nominativo), 'it', { numeric: true }));
}

/* ── 2-bis. ALLEGATO 1 E ANALISI AULA (14/10/2026) ───────────────────────────
   Chiesto dall'utente sul modello dell'Ufficio Corsi: il registro che gira in
   aula NON porta i codici fiscali; li porta un foglio a parte, l'Allegato 1
   «Dati anagrafici dei partecipanti» (N°, cognome e nome, codice fiscale), con
   i dati del corso e le firme del docente e del responsabile del progetto
   formativo. Segue la pagina «Analisi aula discenti» (azienda, cognome e nome,
   mansione), quella dell'Allegato 3: per i corsi con la tipologia la firma
   l'RPF nel progetto formativo dell'edizione, qui è il foglio da stampare. */
export async function pdfAnagrafichePartecipanti(corso, giornate, interventi, iscritti, conf) {
  const k = await apriCiclo();
  const { doc, F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0, FONDO = 74, RIGA = 20;
  const resp = corso.responsabile_formativo || conf.responsabile_formativo_nome || '';
  const fine = corso.data_fine || corso.data_inizio;
  const partecipanti = ordinaPerAzienda(iscritti.filter((i) => !['annullato', 'sostituito'].includes(i.esito || '')));
  const docenti = [...new Map(interventi.filter((x) => QUALITA_DOCENTE.includes(x.qualita)).map((x) => [nome(x.nominativo), x])).values()];
  const sedeTxt = corso.sede || (giornate[0] && (giornate[0].aula || giornate[0].sede)) || '—';

  let pg;
  const testata = (sigla, titolo) => {
    pg = k.pagina();
    const lh = altLogo(k, 88);
    logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
    T(pg, `FASCICOLO DEL CORSO  ·  ${sigla}`, X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
    T(pg, titolo, X0, H - 56, 17, F.b, C.grigio);
    const tt = righe(corso.titolo || '', F.r, 9, X1 - X0 - 100);
    tt.slice(0, 3).forEach((r, i) => T(pg, r, X0, H - 72 - i * 11, 9, F.r, C.tenue));
    const yy = Math.min(H - 30 - Math.max(lh, 28) - 14, H - 72 - (Math.min(tt.length, 3) - 1) * 11 - 14);
    linea(pg, X0, yy, X1, yy, C.linea, 0.8);
    return yy - 16;
  };
  const tabella = (y, col, intest, rigaDi, ricomincia) => {
    const xs = col.map((_, i) => X0 + col.slice(0, i).reduce((s, w) => s + w, 0));
    const testa = (yy) => {
      pg.drawRectangle({ x: X0, y: yy - 18, width: Wc, height: 18, color: C.grigio });
      intest.forEach((t, i) => T(pg, t.toUpperCase(), i ? xs[i] + 5 : xs[0] + col[0] / 2, yy - 12, 6.2, F.b, C.bianco, { sp: 0.5, al: i ? undefined : 'c' }));
      return yy - 18;
    };
    y = testa(y);
    partecipanti.forEach((p, n) => {
      /* (18/12/2026) una cella che non sta in una riga va a capo su due, a
         corpo più piccolo, invece di finire coi puntini */
      const celle = rigaDi(p).map(([testo, font, colore], i) => {
        const w = col[i + 1] - 10, t = testo || '—';
        if (font.widthOfTextAtSize(t, 8) <= w) return { r: [t], s: 8, font, colore };
        const due = righe(t, font, 7, w);
        return { r: due.length > 2 ? [due[0], cut(font, 7, due.slice(1).join(' '), w)] : due, s: 7, font, colore };
      });
      const h = celle.some((c) => c.r.length > 1) ? 26 : RIGA;
      if (y - h < FONDO) { y = testa(ricomincia()); }
      if (n % 2) pg.drawRectangle({ x: X0, y: y - h, width: Wc, height: h, color: C.zebra });
      linea(pg, X0, y - h, X1, y - h, C.linea, 0.5);
      T(pg, String(n + 1), xs[0] + col[0] / 2, y - h / 2 - 2.5, 7.5, F.r, C.tenue, { al: 'c' });
      celle.forEach((c, i) => {
        const y0 = c.r.length > 1 ? y - 10.5 : y - h / 2 - 2.5;
        c.r.forEach((r, j) => T(pg, r, xs[i + 1] + 5, y0 - j * 8.5, c.s, c.font, c.colore));
      });
      y -= h;
    });
    if (!partecipanti.length) { T(pg, 'Nessun iscritto.', X0, y - 14, 9, F.i, C.tenue); y -= 22; }
    return y;
  };
  /* (18/12/2026) i nomi dei docenti vanno a capo invece di tagliarsi:
     «Battaglia Dott.ssa Donatella, De Padova Dott...» non si leggeva */
  const firme = (y, voci) => {
    const w = (Wc - 30) / 2;
    const nomi = voci.slice(0, 2).map(([, chi]) => righe(chi || '', F.b, 9.5, w).slice(0, 3));
    const extra = (Math.max(1, ...nomi.map((r) => r.length)) - 1) * 12;
    if (y - 70 - extra < FONDO) { pg = k.pagina(); y = H - 80; }
    y -= 30;
    voci.slice(0, 2).forEach(([etichetta], i) => {
      const x = X0 + i * (w + 30);
      T(pg, etichetta, x, y, 7, F.r, C.tenue);
      nomi[i].forEach((r, j) => T(pg, r, x, y - 13 - j * 12, 9.5, F.b, C.grigio));
      linea(pg, x, y - 40 - extra, x + w, y - 40 - extra, C.grigio, 0.7);
    });
    return y - 50 - extra;
  };

  /* il riquadro «Composizione dell'aula» (18/12/2026): quanti presenti su
     quanti iscritti e i presenti per ruolo, la prima cosa che chiede chi
     legge (l'ITL l'ha chiesta per rendicontare il convegno del 15/12) */
  const presenti = partecipanti.filter((p) => ESITI_PRESENTE.includes(p.esito));
  const riepilogoAula = (y) => {
    const conta = new Map();
    presenti.forEach((p) => { const r = etichettaRuolo(p.ruolo) || 'ruolo non indicato'; conta.set(r, (conta.get(r) || 0) + 1); });
    /* il ruolo che manca va in fondo, qualunque sia il suo numero */
    const NON = 'ruolo non indicato';
    const voci = [...conta.entries()].sort((a, b) => (a[0] === NON) - (b[0] === NON) || b[1] - a[1] || a[0].localeCompare(b[0], 'it'));
    const testo = voci.map(([r, n]) => `${r} ${n}`).join('  ·  ');
    const rr = righe(testo || 'nessun presente registrato', F.r, 8.5, Wc - 24);
    const alto = 40 + rr.length * 11.5;
    const assenti = partecipanti.length - presenti.length;
    pg.drawRectangle({ x: X0, y: y - alto, width: Wc, height: alto, color: C.zebra, borderColor: C.linea, borderWidth: 0.6 });
    T(pg, 'COMPOSIZIONE DELL\'AULA', X0 + 12, y - 15, 6.5, F.b, C.arancio, { sp: 1.2 });
    T(pg, `${presenti.length} presenti su ${partecipanti.length} iscritti${assenti ? `  ·  ${assenti} non present${assenti === 1 ? 'e' : 'i'}` : ''}  ·  presenti per ruolo:`, X0 + 12, y - 28, 8.5, F.b, C.grigio);
    rr.forEach((r, i) => T(pg, r, X0 + 12, y - 41 - i * 11.5, 8.5, F.r, C.grigio));
    return y - alto - 14;
  };

  /* ── Allegato 1 ── */
  const nPart = partecipanti.some((p) => p.esito && p.esito !== 'in_attesa')
    ? `${partecipanti.length} iscritti · ${presenti.length} presenti` : String(partecipanti.length);
  let y = testata('ALLEGATO 1', 'Dati anagrafici dei partecipanti');
  y = griglia(k, pg, X0, Wc, y, [
    [['Ente attuatore', `${ENTE.nome} ${ENTE.sotto}`, 2], ['Codice corso', `${corso.id}${corso.codice_socrate ? ` · Socrate ${corso.codice_socrate}` : ''}`, 1]],
    [['Sede di svolgimento', sedeTxt, 2], ['Numero partecipanti', nPart, 1]],
    [['Data inizio corso', dataIt(corso.data_inizio) || '—', 1], ['Data fine corso', dataIt(fine) || '—', 1], ['Durata', `${corso.durata_ore ?? '—'} ore`, 1]],
  ], { val: 9.5, verticali: true });
  y -= 18;
  y = tabella(y, [0.06, 0.52, 0.42].map((p) => p * Wc), ['N°', 'Cognome e nome partecipante', 'Codice fiscale'],
    (p) => [[p.nominativo, F.b, C.grigio], [p.cf || '—', F.r, C.grigio]],
    () => testata('ALLEGATO 1 · segue', 'Dati anagrafici dei partecipanti'));
  firme(y, [[docenti.length > 1 ? 'I docenti' : 'Il docente', docenti.map((d) => nome(d.nominativo)).join(', ')],
    ['Il responsabile del progetto formativo', resp]]);

  /* ── Analisi aula discenti ──
     (18/12/2026, chiesto dall'utente dopo il convegno ITL, corso 332) Ruolo e
     mansione insieme: nel modulo del portale sono tutti e due facoltativi, e
     chi ha scelto il ruolo spesso ha lasciato vuota la mansione. Se mancano
     tutti e due si legge «non indicato» (non l'ha scritto all'iscrizione), in
     grigio: «da indicare» in arancione sembrava un lavoro lasciato a metà.
     A corso svolto, la colonna della presenza e un riepilogo dell'aula. */
  const svolto = partecipanti.some((p) => p.esito && p.esito !== 'in_attesa');
  y = testata('ANALISI AULA', 'Analisi aula discenti');
  righe('Per ogni partecipante l\'azienda, il ruolo e la mansione indicati all\'iscrizione: servono a giudicare la pertinenza del corso al ruolo che ciascuno riveste (Accordo Stato-Regioni del 17/04/2025, parte IV punto 2.6). «Non indicato»: il dato non è stato scritto nel modulo d\'iscrizione.', F.i, 8, Wc)
    .forEach((r, i) => T(pg, r, X0, y - i * 10, 8, F.i, C.tenue));
  y -= 36;
  if (svolto) y = riepilogoAula(y);
  const colAula = svolto ? [0.06, 0.27, 0.27, 0.27, 0.13] : [0.06, 0.31, 0.31, 0.32];
  y = tabella(y, colAula.map((p) => p * Wc),
    ['N°', 'Azienda partecipante', 'Cognome e nome partecipante', 'Ruolo e mansione'].concat(svolto ? ['Presenza'] : []),
    (p) => {
      const rm = ruoloMansione(p);
      const cella = [[p.impresa_txt || 'non indicata', p.impresa_txt ? F.r : F.i, p.impresa_txt ? C.grigio : C.tenue],
        [p.nominativo, F.b, C.grigio], [rm || 'non indicato', rm ? F.r : F.i, rm ? C.grigio : C.tenue]];
      if (svolto) { const pr = presenzaDi(p); cella.push([pr.t, pr.ok ? F.r : F.i, pr.ok ? C.grigio : C.tenue]); }
      return cella;
    },
    () => testata('ANALISI AULA · segue', 'Analisi aula discenti'));
  firme(y, [['Il responsabile del progetto formativo', resp]]);

  const pagine = doc.getPages();
  const stampa = dataIt(oggiIso());
  pagine.forEach((p, i) => {
    righe(GDPR, F.r, 5.4, Wc).forEach((r, j) => T(p, r, X0, 58 - j * 6.8, 5.4, F.r, C.tenue));
    T(p, `Allegato 1 e analisi aula · corso ${corso.id} · stampato a Padova il ${stampa}`, X0, 20, 6.8, F.r, C.tenue);
    T(p, `Pagina ${i + 1} di ${pagine.length}`, X1, 20, 7.5, F.b, C.grigio, { al: 'r' });
  });
  return salva(doc);
}

/* ── 2-quinquies. IL FOGLIO DELLE FIRME DI PRESENZA (13/10/2026) ─────────────
   Da esporre in aula: il QR grande, il codice del corso per chi non inquadra,
   e la regola in due righe — entrata o uscita le decide il server sull'ora di
   arrivo, ci vuole il codice personale. Non numerato, come gli altri fogli. */
async function foglioPresenze(k, corso, pres) {
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0;
  const pg = k.pagina();
  const qrcode = await qrGen();

  const lh = altLogo(k, 88);
  logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
  T(pg, `FIRME DI PRESENZA · CORSO ${corso.id}`, X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
  T(pg, cut(F.b, 10.5, corso.titolo || '', X1 - X0 - 104), X0, H - 49, 10.5, F.b, C.grigio);
  linea(pg, X0, H - 62, X1, H - 62, C.linea, 0.8);

  let y = H - 190;
  T(pg, 'FIRMA DI PRESENZA', X0 + Wc / 2, y, 9, F.b, C.arancio, { sp: 2, al: 'c' });
  y -= 42;
  T(pg, 'Si firma col telefono', X0 + Wc / 2, y, 30, F.b, C.grigio, { al: 'c' });
  y -= 28;
  righe('Inquadrate il codice all\'entrata e all\'uscita di ogni turno e scrivete il VOSTRO codice personale, '
      + 'quello del biglietto che vi ha dato il docente, e il vostro anno di nascita.', F.r, 12.5, 380)
    .forEach((r, i) => T(pg, r, X0 + Wc / 2, y - i * 17, 12.5, F.r, C.tenue, { al: 'c' }));
  y -= 62;

  const lato = 165, qx = X0 + (Wc - lato) / 2;
  pg.drawRectangle({ x: qx - 16, y: y - lato - 16, width: lato + 32, height: lato + 32,
    borderColor: C.linea, borderWidth: 1 });
  disegnaQr(pg, qrcode, pres.link || '', qx, y - lato, lato, C.nero);
  y -= lato + 40;

  T(pg, 'oppure ' + (pres.link || '').replace(/^https?:\/\//, '').split('?')[0]
      + '  ·  codice ' + (pres.codice || ''), X0 + Wc / 2, y, 10, F.r, C.tenue, { al: 'c' });
  y -= 30;

  const righeInfo = [
    'Entrata o uscita le riconosce il servizio dall\'ora in cui la firma arriva: non c\'è niente da scegliere.',
    'Senza rete si firma lo stesso: la firma parte quando torna la connessione. Chi non ha il telefono firma sul registro.',
    'Le firme le conferma il docente sul registro della giornata.',
  ];
  righeInfo.forEach((r, i) => righe(r, i ? F.i : F.b, 9.5, Wc - 40)
    .forEach((rr, j) => T(pg, rr, X0 + Wc / 2, y - i * 26 - j * 12, 9.5, i ? F.i : F.b, i ? C.tenue : C.grigio, { al: 'c' })));

  enteBlocco(k, pg, X0, 72, Wc);
  T(pg, 'foglio delle firme · non numerato', X1, 44, 7, F.i, C.tenue, { al: 'r' });
}

/* il foglio da solo, quando il registro è già stato stampato */
export async function pdfFoglioPresenze(corso, pres) {
  const k = await apriCiclo();
  await foglioPresenze(k, corso, pres);
  return salva(k.doc);
}

/* ── 2-sexies. IL FOGLIO DELLA REGISTRAZIONE IN SALA (18/11/2026) ───────────
   Da esporre all'ingresso di un convegno, accanto a quello delle firme: chi
   non si è iscritto inquadra questo e si registra (pagina ?sala= del
   portale). La presenza la conferma la segreteria dopo l'evento. */
async function foglioSala(k, corso, link) {
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0;
  const pg = k.pagina();
  const qrcode = await qrGen();

  const lh = altLogo(k, 88);
  logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
  T(pg, `REGISTRAZIONE IN SALA · EVENTO ${corso.id}`, X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
  T(pg, cut(F.b, 10.5, corso.titolo || '', X1 - X0 - 104), X0, H - 49, 10.5, F.b, C.grigio);
  linea(pg, X0, H - 62, X1, H - 62, C.linea, 0.8);

  /* (18/11/2026, dall'utente) la domanda è il titolo, e si legge da lontano */
  let y = H - 160;
  const domanda = 'Non ti sei iscritto?';
  let corpo = 44;
  while (corpo > 30 && F.b.widthOfTextAtSize(domanda, corpo) > Wc) corpo -= 2;
  T(pg, domanda, X0 + Wc / 2, y, corpo, F.b, C.arancio, { al: 'c' });
  y -= 40;
  T(pg, 'Registrati qui', X0 + Wc / 2, y, 24, F.b, C.grigio, { al: 'c' });
  y -= 30;
  righe('Inquadra il codice col telefono e scrivi nome, cognome, codice fiscale, ente e ruolo. '
      + 'Quando vai via inquadralo di nuovo e premi «Sto andando via».', F.r, 12.5, 380)
    .forEach((r, i) => T(pg, r, X0 + Wc / 2, y - i * 17, 12.5, F.r, C.tenue, { al: 'c' }));
  y -= 62;

  const lato = 165, qx = X0 + (Wc - lato) / 2;
  pg.drawRectangle({ x: qx - 16, y: y - lato - 16, width: lato + 32, height: lato + 32,
    borderColor: C.linea, borderWidth: 1 });
  disegnaQr(pg, qrcode, link || '', qx, y - lato, lato, C.nero);
  y -= lato + 40;

  T(pg, 'oppure ' + (link || '').replace(/^https?:\/\//, '').split('?')[0], X0 + Wc / 2, y, 10, F.r, C.tenue, { al: 'c' });
  y -= 30;

  const righeInfo = [
    'Se ti sei già iscritto non serve: usa il QR delle firme col tuo codice personale.',
    'La presenza la conferma la segreteria dopo l\'evento. Chi non ha il telefono si registra al banco.',
  ];
  righeInfo.forEach((r, i) => righe(r, i ? F.i : F.b, 9.5, Wc - 40)
    .forEach((rr, j) => T(pg, rr, X0 + Wc / 2, y - i * 26 - j * 12, 9.5, i ? F.i : F.b, i ? C.tenue : C.grigio, { al: 'c' })));

  enteBlocco(k, pg, X0, 72, Wc);
  T(pg, 'foglio della registrazione in sala · non numerato', X1, 44, 7, F.i, C.tenue, { al: 'r' });
}

export async function pdfFoglioSala(corso, link) {
  const k = await apriCiclo();
  await foglioSala(k, corso, link);
  return salva(k.doc);
}

/* ── 2-bis. IL FOGLIO DEL QUESTIONARIO ──────────────────────────────────────
   Una pagina sola, in coda al registro: il QR grande, e sotto l'indirizzo
   scritto col codice corto per chi non inquadra (o per quando il codice si
   proietta in aula). Niente nomi: è anonimo. */
function quandoChiude(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const g = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'][d.getDay()];
  const ora = String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0');
  return `${g} ${dataIt(d.toISOString().slice(0, 10))}, ore ${ora}`;
}

async function foglioQuestionario(k, corso, quest) {
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0;
  const pg = k.pagina();
  const qrcode = await qrGen();

  /* testata come le altre pagine del registro, ma senza numero */
  const lh = altLogo(k, 88);
  logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
  T(pg, `REGISTRO PRESENZE · CORSO ${corso.id}`, X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
  T(pg, cut(F.b, 10.5, corso.titolo || '', X1 - X0 - 104), X0, H - 49, 10.5, F.b, C.grigio);
  linea(pg, X0, H - 62, X1, H - 62, C.linea, 0.8);

  let y = H - 210;
  T(pg, 'PRIMA DI ANDARE', X0 + Wc / 2, y, 9, F.b, C.arancio, { sp: 2, al: 'c' });
  y -= 44;
  T(pg, "Com'è andata?", X0 + Wc / 2, y, 38, F.b, C.grigio, { al: 'c' });
  y -= 30;
  righe('Inquadrate il codice con la fotocamera del telefono: poche domande, un minuto, in forma anonima.',
    F.r, 13, 360).forEach((r, i) => T(pg, r, X0 + Wc / 2, y - i * 18, 13, F.r, C.tenue, { al: 'c' }));
  y -= 70;

  /* il QR, dentro la sua cornice */
  const lato = 190, qx = X0 + (Wc - lato) / 2;
  pg.drawRectangle({ x: qx - 18, y: y - lato - 18, width: lato + 36, height: lato + 36,
    borderColor: C.linea, borderWidth: 1 });
  disegnaQr(pg, qrcode, quest.link || '', qx, y - lato, lato, C.nero);
  y -= lato + 46;

  T(pg, 'oppure andate su', X0 + Wc / 2, y, 10, F.r, C.tenue, { al: 'c' });
  T(pg, (quest.link || '').replace(/^https?:\/\//, '').split('?')[0], X0 + Wc / 2, y - 16, 11.5, F.b, C.grigio, { al: 'c' });
  T(pg, 'e scrivete il codice', X0 + Wc / 2, y - 34, 10, F.r, C.tenue, { al: 'c' });
  T(pg, quest.codice, X0 + Wc / 2, y - 54, 15, F.b, C.grigio, { al: 'c', sp: 1.6 });
  y -= 86;

  const chiude = quandoChiude(quest.chiuso_il);
  if (chiude) {
    const testo = `Il codice risponde fino a ${chiude}`;
    const w = F.r.widthOfTextAtSize(testoPdf(testo), 10.5) + 36;
    pg.drawRectangle({ x: X0 + (Wc - w) / 2, y: y - 8, width: w, height: 26,
      color: C.alone, borderColor: C.arancio, borderWidth: 0.8 });
    T(pg, testo, X0 + Wc / 2, y, 10.5, F.r, C.arancio, { al: 'c' });
  }

  enteBlocco(k, pg, X0, 72, Wc);
  T(pg, 'foglio del questionario · non numerato', X1, 44, 7, F.i, C.tenue, { al: 'r' });
}

/* ── 2-quater. IL FOGLIO DEL TEST ───────────────────────────────────────────
   Somiglia a quello del questionario, ma dice il contrario: qui NON si è
   anonimi. Serve il codice personale, che sta sul registro accanto al proprio
   nome, e l'esito finisce sull'attestato. Due fogli distinti perché le due
   cose si fanno in momenti diversi e non si devono confondere. */
async function foglioTest(k, corso, test) {
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0;
  const pg = k.pagina();
  const qrcode = await qrGen();

  const lh = altLogo(k, 88);
  logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
  /* col test per modulo in testa si scrive di quale verifica si tratta:
     in un corso con più moduli i fogli si somigliano tutti (19/09/2026) */
  T(pg, test && test.titolo ? `VERIFICA DI MODULO · CORSO ${corso.id}` : `VERIFICA FINALE · CORSO ${corso.id}`,
    X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
  T(pg, cut(F.b, 10.5, (test && test.titolo ? test.titolo + ' — ' : '') + (corso.titolo || ''), X1 - X0 - 104),
    X0, H - 49, 10.5, F.b, C.grigio);
  linea(pg, X0, H - 62, X1, H - 62, C.linea, 0.8);

  let y = H - 190;
  T(pg, test && test.titolo ? cut(F.b, 9, test.titolo.toUpperCase(), Wc) : 'TEST DI VERIFICA',
    X0 + Wc / 2, y, 9, F.b, C.arancio, { sp: 2, al: 'c' });
  y -= 42;
  T(pg, 'Il test si fa col telefono', X0 + Wc / 2, y, 30, F.b, C.grigio, { al: 'c' });
  y -= 28;
  righe('Inquadrate il codice e scrivete il VOSTRO codice personale, quello del biglietto '
      + 'che vi ha dato il docente.', F.r, 12.5, 380)
    .forEach((r, i) => T(pg, r, X0 + Wc / 2, y - i * 17, 12.5, F.r, C.tenue, { al: 'c' }));
  y -= 62;

  const lato = 165, qx = X0 + (Wc - lato) / 2;
  pg.drawRectangle({ x: qx - 16, y: y - lato - 16, width: lato + 32, height: lato + 32,
    borderColor: C.linea, borderWidth: 1 });
  disegnaQr(pg, qrcode, test.link || '', qx, y - lato, lato, C.nero);
  y -= lato + 40;

  T(pg, 'oppure ' + (test.link || '').replace(/^https?:\/\//, '').split('?')[0]
      + '  ·  codice ' + (test.codice || ''), X0 + Wc / 2, y, 10, F.r, C.tenue, { al: 'c' });
  y -= 30;

  const righeInfo = [
    `${test.domande ? test.domande.length + ' domande' : 'Le domande'}`
      + (corso.test_minuti ? ` · ${corso.test_minuti} minuti` : '')
      + (corso.test_soglia ? ` · si supera con il ${Math.round(corso.test_soglia)}%` : ''),
    "La prova è nominativa: l’esito viene convalidato dal docente e finisce sull’attestato.",
  ];
  righeInfo.forEach((r, i) => T(pg, r, X0 + Wc / 2, y - i * 15, 9.5, i ? F.i : F.b, i ? C.tenue : C.grigio, { al: 'c' }));

  enteBlocco(k, pg, X0, 72, Wc);
  T(pg, 'foglio del test · non numerato', X1, 44, 7, F.i, C.tenue, { al: 'r' });
}

export async function pdfFoglioTest(corso, test) {
  const k = await apriCiclo();
  await foglioTest(k, corso, test);
  return salva(k.doc);
}

/* il foglio da solo, quando il registro è già stato stampato */
export async function pdfFoglioQuestionario(corso, quest) {
  const k = await apriCiclo();
  await foglioQuestionario(k, corso, quest);
  return salva(k.doc);
}

/* ── 2-ter. IL QUESTIONARIO DA STAMPARE ─────────────────────────────────────
   In cantiere non tutti hanno il telefono: il docente consegna questo foglio e
   lo riporta in segreteria, che lo trascrive. Le domande sono le stesse della
   pagina online — vengono dalla stessa fonte, non si riscrivono a mano. */
export async function pdfQuestionarioCartaceo(corso, quest) {
  const k = await apriCiclo();
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0, FONDO = 96;
  let pg = k.pagina();

  const lh = altLogo(k, 88);
  logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
  T(pg, 'QUESTIONARIO DI GRADIMENTO · ANONIMO', X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
  T(pg, cut(F.b, 13, corso.titolo || '', Wc - 104), X0, H - 54, 13, F.b, C.grigio);
  T(pg, [dataIt(corso.data_inizio), corso.sede].filter(Boolean).join(' · '), X0, H - 70, 9, F.r, C.tenue);
  linea(pg, X0, H - 82, X1, H - 82, C.linea, 0.8);

  let y = H - 108;
  righe('Non scrivete il vostro nome: le risposte sono anonime e servono a noi per fare meglio la prossima volta. '
      + 'Consegnate il foglio al docente.', F.r, 9.5, Wc)
    .forEach((r, i) => T(pg, r, X0, y - i * 12, 9.5, F.r, C.tenue));
  y -= 40;

  const casella = (x, yy, lato = 11) => pg.drawRectangle({ x, y: yy, width: lato, height: lato,
    borderColor: C.bordo, borderWidth: 0.9 });

  for (const d of (quest.domande || [])) {
    const testoD = righe(d.testo || '', F.b, 11.5, Wc);
    const alto = testoD.length * 15 + (d.tipo === 'scala' ? 46
      : d.tipo === 'testo' ? 62
      : (d.opzioni || []).length * 20 + 8);
    if (y - alto < FONDO) { pg = k.pagina(); y = H - 80; }

    testoD.forEach((r, i) => T(pg, r, X0, y - i * 15, 11.5, F.b, C.grigio));
    y -= testoD.length * 15 + 6;

    if (d.tipo === 'scala') {
      const passo = 74;
      ['per niente', 'poco', 'così così', 'utile', 'molto'].forEach((et, i) => {
        const cx = X0 + i * passo;
        casella(cx, y - 16, 14);
        T(pg, String(i + 1), cx + 20, y - 13, 11, F.b, C.grigio);
        T(pg, et, cx, y - 30, 6.8, F.r, C.tenue);
      });
      y -= 48;
    } else if (d.tipo === 'testo') {
      linea(pg, X0, y - 18, X1, y - 18, C.bordo, 0.6, [1.5, 2.5]);
      linea(pg, X0, y - 40, X1, y - 40, C.bordo, 0.6, [1.5, 2.5]);
      y -= 58;
    } else {
      (d.opzioni || []).forEach((o) => {
        casella(X0, y - 13, 11);
        T(pg, cut(F.r, 10.5, String(o), Wc - 26), X0 + 18, y - 11, 10.5, F.r, C.grigio);
        y -= 20;
      });
      if (d.tipo === 'multipla') { T(pg, '(si può barrare più di una casella)', X0, y - 2, 7, F.i, C.tenue); y -= 12; }
      y -= 6;
    }
    y -= 10;
  }

  const pagine = k.doc.getPages();
  pagine.forEach((p) => {
    T(p, `Questionario anonimo · corso ${corso.id} · ${quest.codice || ''}`, X0, 40, 6.8, F.r, C.tenue);
    T(p, 'da consegnare al docente', X1, 40, 6.8, F.i, C.tenue, { al: 'r' });
  });
  return salva(k.doc);
}

/* ── 2-quater. IL RIEPILOGO DELLE RISPOSTE (15/12/2026) ───────────────────────
   Che cosa hanno risposto, domanda per domanda: media e voti per le scale,
   conteggi per le scelte, i commenti per esteso (in ordine alfabetico: vedi
   quest-riepilogo.js). Il conto lo fa riepilogoRisposte; qui solo la pagina.
   `info`: { codice, chiuso_il, presenti, relatori[] }. */
export async function pdfRiepilogoQuestionario(corso, rie, info = {}) {
  const k = await apriCiclo();
  const { F, C } = k;
  const H = A4[1], X0 = 70, X1 = 545, Wc = X1 - X0, FONDO = 70;
  let pg = k.pagina();
  let y;
  const spazio = (alto) => { if (y - alto < FONDO) { pg = k.pagina(); y = H - 60; } };

  const lh = altLogo(k, 88);
  logoIn(k, pg, X1 - 88, H - 30 - lh, 88);
  T(pg, 'QUESTIONARIO DI GRADIMENTO · RIEPILOGO DELLE RISPOSTE', X0, H - 34, 7, F.r, C.arancio, { sp: 1.4 });
  const tit = righe(corso.titolo || '', F.b, 13, Wc - 104).slice(0, 3);
  tit.forEach((r, i) => T(pg, r, X0, H - 54 - i * 16, 13, F.b, C.grigio));
  y = H - 54 - tit.length * 16;
  T(pg, [dataIt(corso.data_inizio), corso.sede].filter(Boolean).join(' · '), X0, y - 2, 9, F.r, C.tenue);
  y -= 14;
  if ((info.relatori || []).length) {
    righe(`Relatori: ${info.relatori.join(', ')}`, F.r, 9, Wc).forEach((r) => { T(pg, r, X0, y - 2, 9, F.r, C.tenue); y -= 12; });
  }
  y -= 4;
  linea(pg, X0, y, X1, y, C.linea, 0.8);
  y -= 22;

  /* il quadro: quante risposte, da dove, su quanti presenti */
  const quante = `${rie.totale} ${rie.totale === 1 ? 'risposta' : 'risposte'}`;
  T(pg, quante, X0, y, 16, F.b, C.arancio);
  const dett = [rie.carta ? `${rie.online} online e ${rie.carta} su carta` : (rie.totale ? 'tutte online' : ''),
    info.presenti ? `su ${info.presenti} presenti` : ''].filter(Boolean).join(' · ');
  if (dett) T(pg, dett, X0 + F.b.widthOfTextAtSize(quante, 16) + 10, y + 1, 9.5, F.r, C.grigio);
  y -= 16;
  const avvisi = [];
  if (rie.fuori) avvisi.push(`${rie.fuori} ${rie.fuori === 1 ? 'risposta arrivata' : 'risposte arrivate'} oltre il tetto o fuori dalla finestra: ${rie.fuori === 1 ? 'è conservata' : 'sono conservate'} ma non ${rie.fuori === 1 ? 'è contata' : 'sono contate'} qui.`);
  if (info.chiuso_il && new Date(info.chiuso_il) > new Date()) {
    const d = new Date(info.chiuso_il);
    const giorno = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
    const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).replace(':', '.');
    avvisi.push(`Il questionario è ancora aperto fino al ${dataIt(giorno)} alle ${ora}: questo riepilogo è parziale.`);
  }
  avvisi.push('Il questionario è anonimo: i commenti sono riportati come sono stati scritti, in ordine alfabetico.');
  for (const a of avvisi) righe(a, F.i, 8.5, Wc).forEach((r) => { T(pg, r, X0, y, 8.5, F.i, C.tenue); y -= 11; });
  y -= 12;

  const LBL = 205, BX = X0 + LBL + 8, BW = 190;
  const barra = (testo, n, su, max, evid) => {
    const et = righe(testo, F.r, 9.5, LBL);
    spazio(et.length * 12 + 4);
    et.forEach((r, i) => T(pg, r, X0, y - i * 12, 9.5, F.r, C.grigio));
    pg.drawRectangle({ x: BX, y: y - 3, width: BW, height: 10, color: C.zebra });
    if (n) pg.drawRectangle({ x: BX, y: y - 3, width: Math.max(2, BW * n / (max || 1)), height: 10, color: evid ? C.arancio : C.bordo });
    T(pg, `${n}`, BX + BW + 10, y - 1, 9.5, F.b, C.grigio);
    T(pg, `${perc(n, su)}%`, X1, y - 1, 9, F.r, C.tenue, { al: 'r' });
    y -= et.length * 12 + 6;
  };

  rie.domande.forEach((d, idx) => {
    const tit2 = righe(`${idx + 1}. ${d.testo || ''}`, F.b, 11, Wc);
    /* la domanda resta intera sulla sua pagina (i commenti lunghi possono andare a capo pagina) */
    const corpo = d.tipo === 'scala' ? 5 * 13 + 8
      : d.tipo === 'testo' ? (d.testi[0] ? righe(d.testi[0], F.r, 9.5, Wc - 14).length * 12 + 5 : 14)
      : d.scelte.reduce((h, x) => h + righe(x.testo, F.r, 9.5, LBL).length * 12 + 6, 2);
    spazio(tit2.length * 14 + 18 + corpo);
    tit2.forEach((r, i) => T(pg, r, X0, y - i * 14, 11, F.b, C.grigio));
    y -= tit2.length * 14;
    const tipoTxt = d.tipo === 'scala' ? 'voto da 1 a 5' : d.tipo === 'multipla' ? 'più risposte possibili: le percentuali non fanno 100'
      : d.tipo === 'scelta' ? 'una sola risposta' : 'testo libero';
    T(pg, `${tipoTxt} · ${d.risposero} su ${rie.totale} hanno risposto`, X0, y - 2, 8, F.i, C.tenue);
    y -= 18;

    if (d.tipo === 'scala') {
      T(pg, d.media == null ? '—' : `${mediaIt(d.media)} / 5`, X0, y - 4, 18, F.b, C.arancio);
      T(pg, 'media', X0, y - 16, 7.5, F.r, C.tenue);
      const max = Math.max(...d.conti.map((c) => c.n));
      const xs = X0 + 90;
      d.conti.slice().reverse().forEach((c, i) => {
        const yy = y - i * 13;
        T(pg, `${c.voto} · ${ETICHETTE_SCALA[c.voto]}`, xs, yy, 8.5, F.r, C.grigio);
        pg.drawRectangle({ x: xs + 85, y: yy - 2, width: 200, height: 8, color: C.zebra });
        if (c.n) pg.drawRectangle({ x: xs + 85, y: yy - 2, width: Math.max(2, 200 * c.n / (max || 1)), height: 8, color: c.voto >= 4 ? C.arancio : C.bordo });
        T(pg, String(c.n), xs + 295, yy, 8.5, F.b, C.grigio);
      });
      y -= 5 * 13 + 8;
    } else if (d.tipo === 'scelta' || d.tipo === 'multipla') {
      const max = Math.max(1, ...d.scelte.map((s) => s.n));
      for (const s of d.scelte) barra(s.fuoriElenco ? `${s.testo} (non più fra le opzioni)` : s.testo, s.n, d.risposero, max, s.n === max && s.n > 0);
      y -= 2;
    } else if (!d.testi.length) {
      T(pg, 'Nessun commento.', X0, y, 9.5, F.i, C.tenue);
      y -= 14;
    } else {
      for (const t of d.testi) {
        const rr = righe(`«${t}»`, F.r, 9.5, Wc - 14);
        spazio(rr.length * 12 + 4);
        T(pg, '–', X0, y, 9.5, F.r, C.arancio);
        rr.forEach((r, i) => T(pg, r, X0 + 12, y - i * 12, 9.5, F.r, C.nero));
        y -= rr.length * 12 + 5;
      }
    }
    y -= 14;
  });

  if (!rie.domande.length) T(pg, 'Il questionario non ha domande.', X0, y, 10, F.i, C.tenue);

  const pagine = k.doc.getPages();
  const oggi = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
  pagine.forEach((p, i) => {
    T(p, `Riepilogo del questionario anonimo · corso ${corso.id}${info.codice ? ` · ${info.codice}` : ''} · stampato il ${dataIt(oggi)}`, X0, 40, 6.8, F.r, C.tenue);
    T(p, `pagina ${i + 1} di ${pagine.length}`, X1, 40, 6.8, F.i, C.tenue, { al: 'r' });
  });
  return salva(k.doc);
}

/* ── 3. LETTERA DI INCARICO DOCENZA (contratto d'opera) ── */
/* Dal 04/10/2026 la firma del Presidente NON si stampa più da sola: la
   lettera nasce senza, va al Presidente da firmare nell'app
   (firme-presidente.js) e la firma la appone la funzione firma-presidente
   nel riquadro che questa funzione scrive in `esito.riquadro`.
   `firmaByte` resta per chi rigenera una lettera vecchia, ma corsi.js passa null. */
export async function pdfLetteraIncarico(corso, incarico, mieiInterventi, conf, protocolloTxt, firmaByte, anagDocente, esito = {}) {
  const c = await apriCarta();
  c.scrivi('CONFERIMENTO INCARICO DOCENZA CORSO DI FORMAZIONE', c.bold, 12, c.arancio);
  c.scrivi('PER LA SALUTE E LA SICUREZZA NEI LUOGHI DI LAVORO — Contratto d\'opera', c.bold, 9.5, c.grigio);
  c.stato.y -= 6;
  c.campo('Protocollo', protocolloTxt || '—');
  c.campo('Data', dataIt(incarico.data_incarico) || dataIt(new Date().toISOString().slice(0, 10)));
  c.campo('Ufficio', 'Segreteria Area Sicurezza e Salute');
  c.stato.y -= 8;
  c.scrivi(`Egr. ${incarico.nominativo}`, c.bold, 10.5);
  c.stato.y -= 2;
  c.scrivi('Con riferimento alle intese intercorse Le confermiamo l\'incarico professionale per la seguente attività formativa:', c.font, 9.5);
  c.stato.y -= 4;
  c.campo('Oggetto del corso', corso.titolo);
  c.campo('Sede corso', corso.sede);
  const gg = [...new Set(mieiInterventi.map((i) => i.giornata_data).filter(Boolean))];
  c.campo('Data', gg.length ? gg.map(dataIt).join(', ') : dataIt(corso.data_inizio));
  const fasce = mieiInterventi.map((i) => fascia(i.dalle, i.alle)).filter(Boolean);
  c.campo('Orario', fasce.join(' / ') || '—');
  c.campo('Ore complessive', incarico.ore != null ? String(incarico.ore) : '—');
  c.campo('Argomenti', mieiInterventi.map((i) => i.argomenti).filter(Boolean).join('; ') || corso.titolo);
  c.stato.y -= 6;

  c.scrivi('MODALITÀ DI SVOLGIMENTO DELL\'ATTIVITÀ DI DOCENZA — il Docente dovrà attenersi ai seguenti compiti:', c.bold, 9.5);
  for (const r of [
    'Effettuare attività di docenza con lavoro proprio a norma dell\'art. 2222 del Codice Civile secondo il programma e i contenuti previsti dal progetto di riferimento;',
    'Fatta salva la libertà di docenza, per un alto standard formativo dovrà basarsi sulla didattica del D.Lgs 81/08 integrando le nozioni suggerite dalla propria professionalità;',
    'Compilare e firmare di propria responsabilità il registro presenze e tutti i relativi documenti gestionali e didattici predisposti da Formedil Padova;',
    'Collaborare con il responsabile del progetto formativo, nonché con il gestore della sede formativa, al fine di applicare le strategie didattiche dell\'ente;',
    'Comunicare con congruo anticipo eventuali assenze, ritardi o problematiche e/o proporre un idoneo sostituto con capacità equipollenti;',
    'Proporre al responsabile del progetto formativo eventuali modifiche e/o migliorie del programma;',
    'Redigere tutti i test di verifica, nonché procedere alle valutazioni e all\'attestazione dell\'apprendimento dei discenti presenti al corso;',
    'Far pervenire alla segreteria di FORMEDIL PADOVA tutta la documentazione relativa al corso svolto;',
    'Osservare tutte le indicazioni di sicurezza e comportamentali contenute nel progetto;',
    'Compiere la docenza a regola d\'arte e rispettare i massimi standard di sicurezza propria, dei discenti e di terzi, specie nelle prove pratiche delle attrezzature di lavoro.',
  ]) c.scrivi('•  ' + r, c.font, 8.5, c.nero, 6);
  c.stato.y -= 6;

  c.scrivi('Compensi e condizioni di pagamento', c.bold, 9.5);
  /* ⚠️ a forfait non si scrive «per ogni ora di docenza»: direbbe una
     cosa che non è stata pattuita (testoCompenso in corsi-compensi.js) */
  c.scrivi(testoCompenso(incarico), c.font, 9);
  c.scrivi('Le spettanze saranno liquidate a mezzo bonifico bancario a 60 giorni fine mese data fattura, a conclusione del regolare termine di chiusura della docenza e a seguito di presentazione di fattura o equivalente documento fiscale, su cui il Docente avrà cura di indicare il tipo, le date e il numero del corso svolto.', c.font, 9);
  c.stato.y -= 10;

  /* firme */
  c.serve(80);
  const yF = c.stato.y;
  c.stato.pagina.drawText('PER ACCETTAZIONE — il Docente', { x: SX, y: yF, size: 8.5, font: c.font, color: c.grigio });
  c.stato.pagina.drawText(incarico.nominativo, { x: SX, y: yF - 12, size: 9.5, font: c.bold, color: c.nero });
  c.stato.pagina.drawLine({ start: { x: SX, y: yF - 40 }, end: { x: SX + 180, y: yF - 40 }, thickness: 0.7, color: c.grigio });
  c.stato.pagina.drawText('FORMEDIL PADOVA — il Legale Rappresentante', { x: 320, y: yF, size: 8.5, font: c.font, color: c.grigio });
  c.stato.pagina.drawText(corso.rappresentante_legale || conf.presidente_nome || '', { x: 320, y: yF - 12, size: 9.5, font: c.bold, color: c.nero });
  /* dove va la firma del Presidente (coordinate PDF, pagina contata da 0):
     lo stesso spazio in cui fino al 04/10/2026 si stampava da sola */
  esito.riquadro = { pagina: c.doc.getPages().indexOf(c.stato.pagina), x: 330, y: yF - 16 - 60, w: 130, h: 60 };
  /* (14/10/2026) e dove firma il docente «per accettazione», dopo il
     Presidente: sopra la riga che fino a oggi si firmava a mano */
  esito.riquadroDocente = { pagina: c.doc.getPages().indexOf(c.stato.pagina), x: SX, y: yF - 16 - 60, w: 150, h: 60 };
  if (firmaByte) {
    try {
      let img;
      try { img = await c.doc.embedPng(firmaByte); } catch { img = await c.doc.embedJpg(firmaByte); }
      const { width, height } = adatta(img, 130, 60);
      c.stato.pagina.drawImage(img, { x: 330, y: yF - 16 - height, width, height });
    } catch { /* firma a mano */ }
  }
  c.stato.y -= 86;

  /* accordo quadro (testo standard dell'ente) */
  c.nuovaPagina();
  c.scrivi('ACCORDO PER DOCENZE CON COMPENSO A PRESTAZIONE', c.bold, 11, c.arancio);
  c.stato.y -= 4;
  const anag = anagDocente
    ? ` nato a ${anagDocente.nato_luogo || '—'} il ${anagDocente.nato_il ? dataIt(anagDocente.nato_il) : '—'}${anagDocente.cf ? `, C.F. ${anagDocente.cf}` : ''}`
    : '';
  c.scrivi(`Oggi ${dataIt(incarico.data_incarico) || dataIt(new Date().toISOString().slice(0, 10))}, a Padova, tra FORMEDIL PADOVA, in persona del suo Legale Rappresentante ${corso.rappresentante_legale || conf.presidente_nome || ''}, domiciliato c/o Formedil Padova in Via Basilicata 10, Padova — di seguito, per brevità: «Committente» — e ${incarico.nominativo}${anag} — di seguito, per brevità: «Docente» — le Parti formalizzano termini e condizioni delle intese già raggiunte e stipulano quanto segue:`, c.font, 9);
  c.stato.y -= 4;
  for (const [n, t] of [
    ['1.1', 'Il presente Accordo regola il conferimento di incarichi di docenza per la tenuta di corsi di formazione generali e specifici nelle materie inerenti la salute e la sicurezza sul lavoro, e di corsi abilitanti l\'uso di attrezzature di lavoro specifiche come da D.Lgs 81/08, organizzati dal Committente.'],
    ['1.2', 'Il Docente si impegna a confermare via e-mail la propria disponibilità alle docenze di volta in volta assegnate, tempestivamente e comunque non oltre le 48 ore; senza risposta l\'incarico si ritiene annullato. Qualora il Docente, accettato l\'incarico, fosse impossibilitato, il Committente si impegna a reperire in tempo utile un idoneo sostituto equipollente per capacità, requisiti e competenze.'],
    ['1.3', 'Il Docente si impegna a svolgere le attività di docenza in armonia con le direttive e il codice etico dell\'Ente, nel rispetto dei criteri tecnici approvati e degli standard formativi di legge, e delle vigenti leggi e regolamenti (D.Lgs 81/2008); l\'incaricato della formazione è tenuto a osservare gli obblighi dell\'art. 19 D.Lgs 81/2008 in quanto «preposto» per le attività formative di cui al presente incarico.'],
    ['1.4', 'L\'incarico verrà svolto previa conferma del Committente solo in caso di raggiungimento del numero minimo di iscritti. Il Committente invierà al Docente la conferma di effettuazione del corso entro 5 giorni prima della data di inizio.'],
    ['1.5', 'Orari e sede della formazione verranno indicati dal Committente. Il Docente ha l\'obbligo di compiere le formalità di attestazione delle presenze, dei programmi svolti, dei contenuti e delle valutazioni, e di firmare il registro per la parte di competenza, secondo le buone prassi e le leggi vigenti.'],
    ['1.6', 'Il Docente svolgerà la propria opera con lavoro proprio, senza vincolo di subordinazione, senza obbligo disciplinare né osservanza di orario di lavoro; resta in capo al Committente la definizione di luoghi, orari di inizio e modalità di accesso alle sedi corsuali.'],
    ['1.7', 'Nell\'espletamento dell\'incarico il Docente, salva la libera determinazione delle modalità di esecuzione, si atterrà alle indicazioni del Committente sui criteri tecnici; sarà libero di utilizzare il proprio materiale nei modi e con le finalità previste dalla legge.'],
    ['1.8', 'Ogni incarico ha natura di contratto d\'opera occasionale a sé stante; il Docente dichiara di essere in regola e di occuparsi in proprio degli adempimenti fiscali, previdenziali e assistenziali cui è tenuto.'],
    ['1.9', 'Al Committente spetta il diritto di vigilanza sull\'intera attività.'],
    ['2.0', 'Tutti i dati e le informazioni di cui il Docente entri in possesso sono da considerarsi riservati: ne è vietata qualsiasi divulgazione. Il Docente si obbliga al più rigoroso riserbo e segreto professionale.'],
    ['2.1', 'Il Docente si obbliga ad astenersi, durante l\'attività di docenza, da qualsiasi forma diretta o indiretta di pubblicità o promozione della propria persona o attività professionale, e a non promuovere terzi; in caso di trasgressione il Committente si riserva gli opportuni provvedimenti, compresa l\'immediata risoluzione del rapporto.'],
    ['2.2', 'Qualsiasi controversia sul presente contratto sarà oggetto, ad istanza della parte più diligente, di un tentativo preliminare di conciliazione secondo il regolamento dell\'organismo di mediazione della CCIAA di Padova, con gli effetti del D.Lgs 28/2010.'],
  ]) c.scrivi(`${n}  ${t}`, c.font, 8.5, c.nero);
  c.stato.y -= 14;
  /* (28/10/2026) anche sotto l'accordo le firme si mettono nell'app: fino a
     oggi qui restavano vuote, perché il riquadro c'era solo sotto la lettera.
     Stessa impaginazione del blocco di sopra; i riquadri vanno in `altri`. */
  c.serve(90);
  const yA = c.stato.y;
  c.stato.pagina.drawText('PER ACCETTAZIONE — il Docente', { x: SX, y: yA, size: 8.5, font: c.font, color: c.grigio });
  c.stato.pagina.drawText(incarico.nominativo, { x: SX, y: yA - 12, size: 9.5, font: c.bold, color: c.nero });
  c.stato.pagina.drawLine({ start: { x: SX, y: yA - 40 }, end: { x: SX + 180, y: yA - 40 }, thickness: 0.7, color: c.grigio });
  c.stato.pagina.drawText('FORMEDIL PADOVA — il Legale Rappresentante', { x: 320, y: yA, size: 8.5, font: c.font, color: c.grigio });
  c.stato.pagina.drawText(corso.rappresentante_legale || conf.presidente_nome || '', { x: 320, y: yA - 12, size: 9.5, font: c.bold, color: c.nero });
  const pagA = c.doc.getPages().indexOf(c.stato.pagina);
  esito.riquadro.altri = [{ pagina: pagA, x: 330, y: yA - 16 - 60, w: 130, h: 60 }];
  esito.riquadroDocente.altri = [{ pagina: pagA, x: SX, y: yA - 16 - 60, w: 150, h: 60 }];
  if (firmaByte) {
    try {
      let img;
      try { img = await c.doc.embedPng(firmaByte); } catch { img = await c.doc.embedJpg(firmaByte); }
      const { width, height } = adatta(img, 130, 60);
      c.stato.pagina.drawImage(img, { x: 330, y: yA - 16 - height, width, height });
    } catch { /* firma a mano */ }
  }
  return salva(c.doc);
}

/* ── 2-sexies. I BIGLIETTI DEI CODICI PERSONALI (14/10/2026) ─────────────────
   Dalla verifica di legge del 14/10: il codice personale stampato accanto al
   nome sul registro lo leggeva chiunque avesse il foglio in mano. Ora si
   consegna così: un biglietto per persona, da ritagliare e dare in mano a
   ciascuno il primo giorno. Dieci per pagina, linee tratteggiate per il taglio.
   Niente codice fiscale sul biglietto: nome, corso, codice e a che cosa serve. */
export async function pdfBigliettiCodici(corso, iscritti, { pres = false, test = false } = {}) {
  const k = await apriCiclo();
  const { doc, F, C } = k;
  const [W, H] = A4;
  const lista = (iscritti || []).filter((i) => i.test_codice && !['annullato', 'sostituito'].includes(i.esito || ''))
    .sort((a, b) => String(a.nominativo).localeCompare(String(b.nominativo), 'it'));
  const M = 28, COL = 2, RIG = 5;
  const bw = (W - 2 * M) / COL, bh = (H - 2 * M) / RIG;
  const usi = [pres ? 'firmare la presenza dal QR' : '', test ? 'fare il test' : ''].filter(Boolean).join(' e ') || 'firmare la presenza e fare il test';
  let pg = null;
  lista.forEach((p, n) => {
    const pos = n % (COL * RIG);
    if (pos === 0) {
      pg = doc.addPage(A4);
      /* le linee di taglio */
      for (let c = 1; c < COL; c++) linea(pg, M + c * bw, M, M + c * bw, H - M, C.bordo, 0.5, [3, 3]);
      for (let r = 0; r <= RIG; r++) linea(pg, M, M + r * bh, W - M, M + r * bh, C.bordo, 0.5, [3, 3]);
      for (const x of [M, W - M]) linea(pg, x, M, x, H - M, C.bordo, 0.5, [3, 3]);
    }
    const x = M + (pos % COL) * bw + 14, top = H - M - Math.floor(pos / COL) * bh - 18, larg = bw - 28;
    T(pg, `CORSO ${corso.id}`, x, top, 6.5, F.b, C.arancio, { sp: 1.2 });
    T(pg, cut(F.r, 7.5, corso.titolo || '', larg), x, top - 11, 7.5, F.r, C.tenue);
    T(pg, cut(F.b, 11, p.nominativo, larg), x, top - 28, 11, F.b, C.grigio);
    T(pg, 'IL TUO CODICE PERSONALE', x, top - 46, 6.3, F.r, C.tenue, { sp: 1.1 });
    T(pg, String(p.test_codice), x, top - 72, 26, F.b, C.nero, { sp: 4 });
    righe(`Serve per ${usi}. Alla firma ti chiediamo anche il tuo anno di nascita. È come la tua firma: non darlo a nessuno.`, F.r, 7.2, larg)
      .slice(0, 3).forEach((r, i) => T(pg, r, x, top - 92 - i * 9, 7.2, F.r, C.grigio));
  });
  if (!lista.length) {
    pg = doc.addPage(A4);
    T(pg, 'Nessun iscritto con il codice personale: apri le firme dal QR o il test.', 60, H - 80, 11, F.b, C.grigio);
  }
  return salva(doc);
}
