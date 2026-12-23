/* ============================================================
   I documenti del modulo Presenze.

   1. FOGLIO RILEVAZIONE PRESENZE del mese — ricalca la stampa
      Access che da sempre va all'Amministrazione (Patrizia):
      pagina 1 la griglia dei giorni (entrate/uscite/totale/
      motivazione), pagina 2 il riepilogo del mese per causale
      (straordinari, permessi, recuperi, ferie) dalla banca ore.
      Sigla REGP, deposito in
      2_AREE/Amministrazione/personale/fogli_presenze/.

   2. RICHIESTA DI FERIE O PERMESSI — ricalca il modulo Word
      dell'amministrazione: caselle permesso/ferie/recupero,
      monte ore, riquadro del nulla osta della Direzione.
      Con visto = il riquadro è compilato dall'app (come le
      autorizzazioni dei servizi CPT); senza visto = riquadro
      vuoto, per il giro cartaceo. Documento INTERNO: niente
      protocollo (regola del confine), vale il numero pratica.

   3. PROSPETTO PRESENZE DI UN PERIODO scelto a mano (più mesi):
      riepilogo per mese in testa, poi le sole giornate con
      presenza. Per chi fattura a trimestre (01/10/2026).
   ============================================================ */

import { apriCarta } from './segnalazioni-doc.js';
import { dataIt, spezza, taglia, testoPdf } from './comune.js';
import { pdfLib } from './cdn.js';
import { ENTE } from './config.js';

const SX = 57;
const DX = 538;

export const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

export const mm2hm = (min) => {
  const m = Math.abs(Math.round(min || 0));
  const s = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  return (min < 0 ? '-' : '') + s;
};

const salva = async (doc) => new Uint8Array(await doc.save());

/* LE NOTE SI LEGGONO INTERE (22/12/2026, chiesto dall'utente sul foglio di dicembre: «risulta
   troncato tutto il testo delle note, quindi si capisce poco niente»). Prima ogni nota si tagliava
   coi puntini alla larghezza della colonna. Ora va a capo quanto serve e la riga cresce in altezza.
   Una parola più larga della colonna (un indirizzo, un codice) si spezza: non si perde niente. */
export function righeNota(font, size, testo, larghezza) {
  const pezzi = [];
  for (const parola of testoPdf(testo).split(/\s+/).filter(Boolean)) {
    let t = parola;
    while (t.length > 1 && font.widthOfTextAtSize(t, size) > larghezza) {
      let n = t.length - 1;
      while (n > 1 && font.widthOfTextAtSize(t.slice(0, n), size) > larghezza) n -= 1;
      pezzi.push(t.slice(0, n));
      t = t.slice(n);
    }
    pezzi.push(t);
  }
  return spezza(font, size, pezzi.join(' '), larghezza, Infinity);
}
/* confini verticali della griglia: giorno|e1|u1|e2|u2|tot|note, uguali nel foglio del mese e nel
   prospetto. Le colonne delle ore sono strette quanto basta, per dare spazio alle note. */
const GRIGLIA = [SX, 136, 180, 224, 268, 312, 358, DX];
const PASSO_NOTA = 8.6;   /* distanza fra le righe di una nota nella griglia */
const eAssenza = (n) => /^[A-ZÀÈÌÒÙ' .]+$/.test(String(n || '').trim()) && String(n).trim().length >= 4;
/* la nota nella cella della griglia: assenze in arancio, il resto in corsivo grigio */
function notaGriglia(c, nota) {
  if (!nota) return { righe: [], extra: 0 };
  const forte = eAssenza(nota);
  const font = forte ? c.bold : c.italic;
  const size = forte ? 8 : 7.4;
  const righe = righeNota(font, size, nota, DX - GRIGLIA[6] - 10);
  return { righe, font, size, color: forte ? c.arancio : c.grigio, extra: Math.max(0, righe.length - 1) * PASSO_NOTA };
}
const scriviNota = (c, n) => n.righe.forEach((t, k) =>
  c.stato.pagina.drawText(t, { x: GRIGLIA[6] + 6, y: c.stato.y - k * PASSO_NOTA, size: n.size, font: n.font, color: n.color }));

/* Il PERMESSO SINDACALE (RSU o sindacale) è una RIPARTIZIONE dentro la giornata
   lavorativa, non un'ora in più o in meno (regola dell'utente, 24/09/2026): la sua
   riga si mostra, con le sue ore «di cui», ma NON si somma al totale. Prima il
   22/09 e il 24/09 contavano 5 ore in più. Vale per schermata, mail e PDF. */
/* La riga-ripartizione è quella della CAUSALE, scritta in maiuscolo come le assenze
   («PERMESSO SINDACALE RSU»); la riga della giornata può CITARE il permesso nella sua
   nota («Permesso sindacale RSU dalle 10 alle 12») e quella si somma, eccome. */
/* (30/11/2026) La riga-ripartizione è SOLO quella con la nota uguale alla causale in maiuscolo,
   come la scrive l'app («PERMESSO SINDACALE RSU», «RIUNIONE SINDACALE»). Prima bastava una nota
   tutta maiuscola con «SINDACAL» o «RSU», e una giornata di lavoro annotata così
   («08.00 - 10.00 ASSEMBLEA SINDACALE», 10/11/2026; «RSU 09.00 - 11.00» dall'import Access)
   diventava un «di cui» e usciva dal totale del mese. */
export const eRipartizione = (p) => {
  const n = String(p?.note || '').trim();
  return CAUSALI_DI_CUI.some((c) => n === c.toUpperCase());
};
export const totaleOre = (presenze) =>
  (presenze || []).reduce((s, p) => s + (eRipartizione(p) ? 0 : (p.tot_min || 0)), 0);

/* LE RICHIESTE APPROVATE E NON USATE NEL FOGLIO (27/11/2026, chiesto dall'utente:
   «quando una cosa non viene utilizzata, che si dica, in maniera che l'Amministrazione
   possa capirlo»). Il nulla osta della n° 45 (visita medica del 26/11) l'Amministrazione
   l'aveva visto: senza una riga nel foglio, l'ora mancante sembrava dimenticata.
   Si scrive in una sezione dopo i movimenti, con le date, il visto e il motivo.
   Il nome di chi ha dato il visto non serve: sta sul modulo della richiesta. */
const TIPO_BREVE = {
  ferie: 'ferie', permesso: 'permesso', permesso_rsu: 'permesso RSU', riunione_sindacale: 'assemblea',
  legge104: 'legge 104', recupero: 'recupero', visita_medica: 'visita medica', supplementari: 'ore supplementari',
};
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
export function nonUsateNelPeriodo(richieste, da, a) {
  return (richieste || [])
    .filter((r) => r.non_usata_il && r.aut_stato === 'approvata' && r.data_inizio
      && r.data_inizio <= a && (r.data_fine || r.data_inizio) >= da)
    .sort((p, q) => (p.data_inizio < q.data_inizio ? -1 : p.data_inizio > q.data_inizio ? 1 : (p.id || 0) - (q.id || 0)));
}
/* la riga del riquadro, colonne come i movimenti: data, ore, NON USATA, orario, visto e motivo */
export function rigaNonUsata(r) {
  const fine = r.data_fine && r.data_fine !== r.data_inizio ? r.data_fine : null;
  const orario = r.ora_dalle ? `dalle ${hhmm(r.ora_dalle)} alle ${hhmm(r.ora_alle)}` : '';
  return {
    data: r.data_inizio,
    ore_min: r.ore != null && r.ore !== '' ? Math.round(Number(r.ore) * 60) : null,
    quando: [fine ? `fino al ${dataIt(fine)}` : '', orario].filter(Boolean).join(' '),
    visto: `${r.data_autorizzazione ? `approvata il ${dataIt(r.data_autorizzazione)}` : 'approvata'}, segnata non usata il ${dataIt(String(r.non_usata_il).slice(0, 10))}`,
    motivo: r.non_usata_motivo ? `Motivo: ${r.non_usata_motivo}` : null,
    gruppo: String(r.etichetta || TIPO_BREVE[r.tipo] || r.tipo).replace(/\s*\(.*\)\s*$/, ''),
  };
}
/* Dopo i movimenti, nello stesso stile (chiesto dall'utente il 27/11/2026, sul foglio
   di prova: prima stava sotto i saldi, e una riga in più nella griglia del giorno,
   tolta perché non serviva). Banda grigia per tipo, una riga per richiesta. */
function sezioneNonUsate(c, sottotitolo, nonUsate) {
  if (!(nonUsate || []).length) return;
  if (c.stato.y - 100 < 70) c.nuovaPagina();
  else c.stato.y -= 14;
  c.serve(70);
  c.scrivi('RICHIESTE APPROVATE E NON USATE', c.bold, 14, c.nero);
  c.scrivi(sottotitolo, c.bold, 11, c.arancio);
  c.stato.y -= 8;
  const per = {};
  for (const r of nonUsate) { const x = rigaNonUsata(r); (per[x.gruppo] = per[x.gruppo] || []).push(x); }
  for (const [gruppo, righe] of Object.entries(per)) {
    c.serve(34);
    const tot = righe.reduce((t, x) => t + (x.ore_min || 0), 0);
    const yB = c.stato.y + 10;
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: DX - SX, height: 16, color: c.grigioChiaro });
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: 3.2, height: 16, color: c.arancio });
    c.stato.pagina.drawText(taglia(c.bold, 9, gruppo.toUpperCase(), DX - SX - 110), { x: SX + 10, y: yB - 10, size: 9, font: c.bold, color: c.nero });
    if (tot) {
      const totC = `${mm2hm(tot)} ore`;
      c.stato.pagina.drawText(totC, { x: DX - 8 - c.bold.widthOfTextAtSize(totC, 9), y: yB - 10, size: 9, font: c.bold, color: c.arancio });
    }
    c.stato.y = yB - 27;
    for (const x of righe) {
      const sotto = righeNota(c.italic, 7.4, [x.visto, x.motivo].filter(Boolean).join(' · '), DX - (SX + 116) - 4);
      c.serve(27 + (sotto.length - 1) * 9);
      c.stato.pagina.drawText(dataIt(x.data), { x: SX + 10, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
      if (x.ore_min != null) c.stato.pagina.drawText(mm2hm(x.ore_min), { x: SX + 76, y: c.stato.y, size: 8.5, font: c.bold, color: c.nero });
      c.stato.pagina.drawText('NON USATA', { x: SX + 116, y: c.stato.y, size: 7.6, font: c.bold, color: c.arancio });
      /* orario nella colonna delle note, come nei movimenti; visto e motivo nella riga sotto */
      if (x.quando) c.stato.pagina.drawText(taglia(c.font, 7.6, x.quando, DX - (SX + 244) - 4), { x: SX + 244, y: c.stato.y, size: 7.6, font: c.font, color: c.nero });
      c.stato.y -= 12;
      sotto.forEach((t, k) => {
        if (k) { c.stato.y -= 9; c.serve(6); }
        c.stato.pagina.drawText(t, { x: SX + 116, y: c.stato.y, size: 7.4, font: c.italic, color: c.grigio });
      });
      c.stato.pagina.drawLine({ start: { x: SX, y: c.stato.y - 4 }, end: { x: DX, y: c.stato.y - 4 }, thickness: 0.4, color: c.grigioChiaro });
      c.stato.y -= 13.5;
    }
    c.stato.y -= 4;
  }
  c.scrivi('Il nulla osta resta agli atti, ma la richiesta non è stata usata: queste ore non sono nel foglio né nei saldi.', c.italic, 7.5, c.grigio);
}

/* ── 1. foglio rilevazione presenze ──
   presenze = righe s_presenze del mese (ordinate per data),
   extra = righe s_presenze_extra del mese.
   Disegno «carta Formedil» come gli altri documenti dell'app:
   banda arancio d'intestazione, griglia con verticali, weekend
   ombreggiati, assenze in evidenza, totale in banda piena. */
export async function pdfFoglioPresenze({ dipendente, anno, mese, presenze, extra, matricola, livello, saldi, nonUsate, firma = null }) {
  const c = await apriCarta();
  /* LA FIRMA DEL DIPENDENTE SUL FOGLIO (30/11/2026, chiesto dall'utente: il foglio che va
     all'Amministrazione deve portare la firma, «prima di saldi a fine mese»). Stessa regola del
     modulo ferie: la firma scansionata la passa presenze.js solo per chi la possiede; per gli
     altri resta la riga da firmare a mano. Se l'immagine non si legge, il foglio esce lo stesso. */
  let firmaImg = null;
  if (firma) {
    try { try { firmaImg = await c.doc.embedPng(firma); } catch { firmaImg = await c.doc.embedJpg(firma); } }
    catch { firmaImg = null; }
  }

  c.scrivi('FOGLIO RILEVAZIONE PRESENZE', c.bold, 14, c.nero);
  c.scrivi(`${MESI[mese - 1].toUpperCase()} ${anno}`, c.bold, 11, c.arancio);
  c.stato.y -= 4;
  c.campo('Cognome / Nome', dipendente);
  c.campo('In servizio c/o', 'Padova, Via Basilicata, 10');
  if (matricola) c.campo('Matr.', String(matricola));
  if (livello) c.campo('Prof. / Liv.', String(livello));
  c.stato.y -= 8;

  /* colonne: confini verticali della griglia */
  const B = GRIGLIA;
  /* altezza riga (29/10/2026): griglia, totale e saldi devono stare nella pagina 1.
     (30/11/2026, scelta dell'utente: in pagina 1 solo la tabella del mese e la firma; i saldi
     vanno in testa alla pagina 2, quindi si riserva solo lo spazio della firma.)
     Con 13,6 fissi i saldi di un mese da 31 giorni scivolavano da soli su una pagina
     quasi vuota, e i movimenti su una terza. Si stringe fino a 11, non oltre. */
  const nRighe = (() => {
    const per = {};
    for (const p of presenze) per[p.data.slice(8, 10)] = (per[p.data.slice(8, 10)] || 0) + 1;
    let n = 0;
    for (let g = 1; g <= new Date(anno, mese, 0).getDate(); g++) n += Math.max(1, per[String(g).padStart(2, '0')] || 0);
    return n;
  })();
  const riservaFondo = ALTEZZA_FIRMA;
  /* le note su più righe (22/12/2026) prendono la loro altezza prima di dividere il resto fra i giorni */
  const altezzaNote = presenze.reduce((t, p) => t + notaGriglia(c, p.note).extra, 0);
  const RH = Math.max(11, Math.min(13.6, (c.stato.y - 3 - 37.5 - riservaFondo - 72 - altezzaNote) / nRighe));
  const biancoSporco = { r: 0.965, g: 0.965, b: 0.965 };
  const rgbOf = (o) => o; /* leggibilità */

  const intesta = () => {
    c.serve(26);
    const y0 = c.stato.y - 4;
    c.stato.pagina.drawRectangle({ x: SX, y: y0 - 2, width: DX - SX, height: 17, color: c.arancio });
    const lab = ['GIORNO', 'ENTRATA', 'USCITA', 'ENTRATA', 'USCITA', 'TOT. ORE', 'ASSENZA / NOTE'];
    for (let i = 0; i < lab.length; i++) {
      c.stato.pagina.drawText(lab[i], { x: B[i] + 6, y: y0 + 3, size: 7.5, font: c.bold, color: c.bianco });
    }
    c.stato.y = y0 - 2 - RH + 3;
  };
  intesta();

  const perGiorno = {};
  for (const p of presenze) {
    const g = Number(p.data.slice(8, 10));
    (perGiorno[g] = perGiorno[g] || []).push(p);
  }
  const nGiorni = new Date(anno, mese, 0).getDate();
  const oraTxt = (t) => (t ? String(t).slice(0, 5) : '');
  let totMese = 0;
  let giorniLavorati = 0;
  const contato = {};   /* un giorno si conta una volta, qualunque riga venga prima */

  const rigaGriglia = (yTop, h) => {
    /* verticali + fondo riga, tra yTop e yTop-h */
    for (const x of B) c.stato.pagina.drawLine({ start: { x, y: yTop }, end: { x, y: yTop - h }, thickness: 0.5, color: c.grigioChiaro });
    c.stato.pagina.drawLine({ start: { x: SX, y: yTop - h }, end: { x: DX, y: yTop - h }, thickness: 0.5, color: c.grigioChiaro });
  };

  for (let g = 1; g <= nGiorni; g++) {
    const dow = new Date(anno, mese - 1, g).getDay();
    const righe = perGiorno[g] || [null];
    const festivo = dow === 0 || dow === 6;
    for (let i = 0; i < righe.length; i++) {
      const p = righe[i];
      const nota = notaGriglia(c, p?.note);
      const h = RH + nota.extra;                         /* la riga cresce con la nota */
      if (c.stato.y - nota.extra < 84) { c.nuovaPagina(); intesta(); }
      const yTop = c.stato.y + RH - 3.5;                 /* bordo alto della cella */
      if (festivo) {
        c.stato.pagina.drawRectangle({ x: SX, y: yTop - h, width: DX - SX, height: h,
          color: { type: 'RGB', red: biancoSporco.r, green: biancoSporco.g, blue: biancoSporco.b } });
      }
      rigaGriglia(yTop, h);
      if (i === 0) {
        c.stato.pagina.drawText(String(g), { x: SX + 6, y: c.stato.y, size: 8.8, font: c.bold, color: festivo ? c.grigio : c.nero });
        c.stato.pagina.drawText(`${GIORNI[dow]} ${String(g).padStart(2, '0')}/${String(mese).padStart(2, '0')}`,
          { x: SX + 24, y: c.stato.y, size: 8.2, font: festivo ? c.italic : c.font, color: festivo ? c.grigio : c.nero });
      }
      if (p) {
        const ore = [oraTxt(p.entra1), oraTxt(p.esce1), oraTxt(p.entra2), oraTxt(p.esce2)];
        for (let k = 0; k < 4; k++) {
          if (ore[k]) c.stato.pagina.drawText(ore[k], { x: B[k + 1] + 11, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
        }
        if (p.tot_min && eRipartizione(p)) {
          /* quota della giornata, non un'ora in più: si legge, non si somma */
          c.stato.pagina.drawText(`di cui ${mm2hm(p.tot_min)}`, { x: B[5] + 4, y: c.stato.y, size: 7.6, font: c.italic, color: c.grigio });
        } else if (p.tot_min) {
          c.stato.pagina.drawText(mm2hm(p.tot_min), { x: B[5] + 11, y: c.stato.y, size: 8.5, font: c.bold, color: c.nero });
          totMese += p.tot_min;
        }
        scriviNota(c, nota);
        if ((p.tot_min || 0) > 0 && !eRipartizione(p) && !contato[g]) { contato[g] = true; giorniLavorati += 1; }
      }
      c.stato.y -= h;
    }
  }

  /* banda del totale, piena come l'intestazione */
  c.serve(30);
  const yT = c.stato.y + RH - 3.5;
  c.stato.pagina.drawRectangle({ x: SX, y: yT - 19, width: DX - SX, height: 19, color: c.arancio });
  c.stato.pagina.drawText('TOTALE ORE LAVORATE NEL MESE', { x: SX + 6, y: yT - 13, size: 9, font: c.bold, color: c.bianco });
  const totTxt = `${mm2hm(totMese)}   —   giorni con presenza: ${giorniLavorati}`;
  c.stato.pagina.drawText(totTxt, { x: DX - 8 - c.bold.widthOfTextAtSize(totTxt, 9.5), y: yT - 13, size: 9.5, font: c.bold, color: c.bianco });
  c.stato.y = yT - 34;

  /* la firma del dipendente, prima dei saldi (30/11/2026) */
  sezioneFirma(c, firmaImg);
  /* pagina 1: solo tabella del mese e firma (30/11/2026). Saldi, movimenti e richieste non usate
     cominciano a pagina 2; senza niente da aggiungere non si apre una pagina vuota. */
  if ((saldi || []).length || (extra || []).length || (nonUsate || []).length) c.nuovaPagina();
  /* i saldi a fine mese, come il «RESIDUO TOT.» della busta (02/10/2026) */
  sezioneSaldi(c, `SALDI A FINE ${MESI[mese - 1].toUpperCase()} ${anno}`, saldi);
  /* ── pagina 2: il riepilogo per causale, come la stampa Access ── */
  paginaMovimenti(c, `${MESI[mese - 1].toUpperCase()} ${anno} — ${dipendente}`, extra, 'TOTALE MOVIMENTI DEL MESE');
  sezioneNonUsate(c, `${MESI[mese - 1].toUpperCase()} ${anno} — ${dipendente}`, nonUsate);
  return salva(c.doc);
}

/* Movimenti di banca ore raggruppati per causale, su pagina nuova.
   Comune al foglio del mese e al prospetto del periodo. */
function paginaMovimenti(c, sottotitolo, extra, etichettaTotale) {
  /* due sezioni distinte (02/10/2026): i movimenti che toccano banca ore o
     monti, e il DETTAGLIO ATTIVITÀ, che dice soltanto come sono state spese
     ore già contate nelle presenze. Prima stavano insieme e il totale le
     sommava: riunioni + ferie + supplementari, un numero senza significato. */
  const movimenti = (extra || []).filter((e) => famigliaCausale(e.causale) !== 'dettaglio');
  const dettaglio = (extra || []).filter((e) => famigliaCausale(e.causale) === 'dettaglio');
  if (!movimenti.length && !dettaglio.length) return;
  /* pagina nuova solo se qui non c'è posto per titolo e prima causale (29/10/2026):
     prima saltava sempre, lasciando bianco mezzo foglio del prospetto */
  if (c.stato.y - 100 < 70) c.nuovaPagina();
  else c.stato.y -= 14;
  if (movimenti.length) sezioneCausali(c, 'STRAORDINARI, PERMESSI E RECUPERI', sottotitolo, movimenti, etichettaTotale, false);
  if (dettaglio.length) {
    if (movimenti.length) c.stato.y -= 10;
    sezioneCausali(c, 'DETTAGLIO ATTIVITÀ', `${sottotitolo} — ore già comprese nelle presenze`, dettaglio,
      'TOTALE DETTAGLIO (GIÀ NELLE ORE LAVORATE, NON SI SOMMA)', true);
  }
}

function sezioneCausali(c, titolo, sottotitolo, righeTutte, etichettaTotale, eDettaglio) {
  c.serve(70);
  c.scrivi(titolo, c.bold, 14, c.nero);
  c.scrivi(sottotitolo, c.bold, 11, c.arancio);
  c.stato.y -= 8;
  const perCausale = {};
  for (const e of righeTutte) (perCausale[e.causale] = perCausale[e.causale] || []).push(e);
  let totMov = 0;
  for (const [causale, righe] of Object.entries(perCausale)) {
    c.serve(34);
    const tot = righe.reduce((s, e) => s + (e.ore_min || 0), 0);
    totMov += tot;
    /* banda grigia con filo arancio a sinistra */
    const yB = c.stato.y + 10;
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: DX - SX, height: 16, color: c.grigioChiaro });
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: 3.2, height: 16, color: c.arancio });
    c.stato.pagina.drawText(taglia(c.bold, 9, causale.toUpperCase(), DX - SX - 110), { x: SX + 10, y: yB - 10, size: 9, font: c.bold, color: c.nero });
    const totC = `${mm2hm(tot)} ore`;
    c.stato.pagina.drawText(totC, { x: DX - 8 - c.bold.widthOfTextAtSize(totC, 9), y: yB - 10, size: 9, font: c.bold, color: c.arancio });
    c.stato.y = yB - 27;
    for (const e of righe) {
      /* nota corta accanto; se non ci sta in una riga, sotto e a tutta larghezza (22/12/2026) */
      const nota = e.note ? testoPdf(e.note).trim() : '';
      const accanto = !!nota && c.font.widthOfTextAtSize(nota.replace(/\s+/g, ' '), 7.6) <= DX - (SX + 244) - 4;
      const sotto = nota && !accanto ? righeNota(c.font, 7.6, nota, DX - (SX + 76) - 4) : [];
      /* il blocco sta insieme; una nota più lunga di mezza pagina si divide fra due pagine */
      c.serve(15 + Math.min(sotto.length * 9.4, 350));
      c.stato.pagina.drawText(dataIt(e.data), { x: SX + 10, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
      c.stato.pagina.drawText(mm2hm(e.ore_min), { x: SX + 76, y: c.stato.y, size: 8.5, font: c.bold, color: c.nero });
      let flag;
      if (eDettaglio) {
        /* il dettaglio non ha partite da chiudere; le spunte che lo storico Access
           gli aveva messo si dicono, non si nascondono e non si correggono */
        flag = [e.pagato ? 'segnata pagata (storico)' : null, e.recuperato ? 'segnata recuperata (storico)' : null].filter(Boolean).join(', ');
      } else {
        const stato = e.chiuso ? 'chiusa' : 'APERTA';
        c.stato.pagina.drawText(stato, { x: SX + 116, y: c.stato.y, size: 7.6,
          font: e.chiuso ? c.italic : c.bold, color: e.chiuso ? c.grigio : c.arancio });
        /* per le supplementari si dice sempre la scelta: da recuperare, da pagare,
           oppure recuperata con la data (24/09/2026: il prospetto diceva «recuperata»
           per un'ora ancora da recuperare, e taceva quando non c'era nessuna spunta) */
        const suppl = /suppl|straord/i.test(e.causale || '');
        flag = suppl
          ? (e.pagato ? 'da pagare (busta paga)'
            : e.recuperato ? `recuperata${e.recuperato_il ? ' il ' + dataIt(e.recuperato_il) : ''}`
            : 'da recuperare')
          : [e.pagato ? 'pagata' : null, e.recuperato ? `recuperata${e.recuperato_il ? ' il ' + dataIt(e.recuperato_il) : ''}` : null].filter(Boolean).join(', ');
      }
      if (flag) c.stato.pagina.drawText(flag, { x: SX + (eDettaglio ? 116 : 158), y: c.stato.y, size: 7.4, font: c.italic, color: c.grigio });
      if (accanto) c.stato.pagina.drawText(nota.replace(/\s+/g, ' '), { x: SX + 244, y: c.stato.y, size: 7.6, font: c.font, color: c.nero });
      sotto.forEach((t, k) => {
        c.stato.y -= k ? 9.4 : 10.4;
        c.serve(6);
        c.stato.pagina.drawText(t, { x: SX + 76, y: c.stato.y, size: 7.6, font: c.font, color: c.nero });
      });
      c.stato.pagina.drawLine({ start: { x: SX, y: c.stato.y - 4 }, end: { x: DX, y: c.stato.y - 4 }, thickness: 0.4, color: c.grigioChiaro });
      c.stato.y -= 13.5;
    }
    c.stato.y -= 8;
  }
  c.serve(26);
  const yT2 = c.stato.y + 10;
  c.stato.pagina.drawRectangle({ x: SX, y: yT2 - 16, width: DX - SX, height: 17, color: c.arancio });
  c.stato.pagina.drawText(etichettaTotale, { x: SX + 6, y: yT2 - 11, size: 8.5, font: c.bold, color: c.bianco });
  const t2 = `${righeTutte.length} ${eDettaglio ? 'righe' : 'movimenti'} — ${mm2hm(totMov)} ore`;
  c.stato.pagina.drawText(t2, { x: DX - 8 - c.bold.widthOfTextAtSize(t2, 9), y: yT2 - 11, size: 9, font: c.bold, color: c.bianco });
  c.stato.y = yT2 - 30;
}

/* ── 4. DETTAGLIO ATTIVITÀ e contatori ──
   Chiesto dall'utente il 02/10/2026: dentro le ore lavorate di una giornata
   si vuole dire che due ore erano una riunione o il lavoro sul progetto X,
   per avere dei CONTATORI (ore per progetto da rendicontare, quante riunioni,
   quanta formazione frequentata). Non sono straordinari né banca ore: sono un
   «di cui», come il permesso sindacale.

   L'ufficio lo faceva già da Access: 202 righe dal 2016 in Straordinari_Recuperi
   («Riunione», «Formazione», «Progettazione SPISAL (2021 AUDIT)»…), tutte
   chiuse. La famiglia si decide dalla CAUSALE, non da una spunta: così vale
   identica per lo storico e per le righe nuove, senza riscrivere niente.

   REGOLA per le ore oltre l'orario (dell'utente, 02/10/2026): il dettaglio
   conta TUTTE le ore spese sull'attività, comprese quelle in più; le ore in
   più si registrano ANCHE come «Ore supplementari», che dicono soltanto come
   vengono compensate. Lo storico è già scritto così (08/10/2021: AUDIT 7:00
   e 7:00 di supplementari). */

const BANCA = /suppl|straord/i;
const BANCA_ESATTE = /^(recupero|pagato)$/i;
const ASSENZE = /^(ferie|permesso|malattia|festivit[aà]|ex[ -]?festivit[aà]|rol|permessi legge 104\/92|permesso sindacale rsu|riunione sindacale|visita medica|sciopero)$/i;

/* 'banca' | 'assenza' | 'dettaglio' */
export function famigliaCausale(causale) {
  const c = String(causale || '').trim().replace(/\s+/g, ' ');
  if (!c) return 'banca';
  if (BANCA.test(c) || BANCA_ESATTE.test(c)) return 'banca';
  if (ASSENZE.test(c)) return 'assenza';
  return 'dettaglio';
}

const chiaveCausale = (c) => String(c || '').trim().replace(/\s+/g, ' ').toLowerCase();

/* I contatori di un periodo.
   extra    = righe s_presenze_extra (qualunque famiglia: si tiene il dettaglio,
              e delle supplementari si legge quante ce n'erano nel giorno);
   presenze = righe s_presenze degli stessi dipendenti e date.
   Restituisce le attività ordinate per ore, ognuna con le sue righe e, per
   riga, gli AVVISI sullo storico: si segnalano, non si correggono.
     'doppia'          stessa persona, giorno, attività e ore scritte due volte
     'oltre'           il dettaglio del giorno supera le ore lavorate registrate
     'senza-presenze'  quel giorno nel foglio presenze non c'è nessuna riga
     'spunte-storico'  la riga porta «pagata»/«recuperata», che al dettaglio non servono */
export function contaAttivita({ extra, presenze, collegamenti = [], nomiProgetti = {} }) {
  const perRiga = {};
  for (const l of collegamenti) (perRiga[l.extra_id] = perRiga[l.extra_id] || []).push({ id: l.progetto_id, nome: nomiProgetti[l.progetto_id] || `progetto ${l.progetto_id}`, quota: Number(l.quota) });
  const giorno = (dip, data) => `${dip}|${data}`;
  const lav = {};
  for (const p of presenze || []) {
    const k = giorno(p.dipendente, p.data);
    (lav[k] = lav[k] || []).push(p);
  }
  const lavMin = {};
  for (const [k, rr] of Object.entries(lav)) lavMin[k] = totaleOre(rr);
  const dettGiorno = {};
  const supplGiorno = {};
  const visti = {};
  const dettaglio = [];
  for (const e of extra || []) {
    const k = giorno(e.dipendente, e.data);
    const fam = famigliaCausale(e.causale);
    if (fam === 'dettaglio') {
      dettGiorno[k] = (dettGiorno[k] || 0) + (e.ore_min || 0);
      const kd = `${k}|${chiaveCausale(e.causale)}|${e.ore_min}`;
      visti[kd] = (visti[kd] || 0) + 1;
      dettaglio.push(e);
    } else if (BANCA.test(e.causale || '')) {
      supplGiorno[k] = (supplGiorno[k] || 0) + (e.ore_min || 0);
    }
  }
  const gruppi = {};
  for (const e of dettaglio) {
    const k = giorno(e.dipendente, e.data);
    const avvisi = [];
    if (visti[`${k}|${chiaveCausale(e.causale)}|${e.ore_min}`] > 1) avvisi.push('doppia');
    if (lav[k] === undefined) avvisi.push('senza-presenze');
    else if (dettGiorno[k] > lavMin[k]) avvisi.push('oltre');
    if (e.pagato || e.recuperato) avvisi.push('spunte-storico');
    const riga = { ...e, lavorateGiorno: lavMin[k] ?? null, supplGiorno: supplGiorno[k] || 0, dettaglioGiorno: dettGiorno[k], avvisi, progetti: perRiga[e.id] || [] };
    const g = (gruppi[chiaveCausale(e.causale)] = gruppi[chiaveCausale(e.causale)] || { grafie: {}, righe: [] });
    g.grafie[e.causale] = (g.grafie[e.causale] || 0) + 1;
    g.righe.push(riga);
  }
  return Object.values(gruppi).map((g) => {
    g.righe.sort((p, q) => (p.data < q.data ? -1 : p.data > q.data ? 1 : (p.id || 0) - (q.id || 0)));
    /* la grafia più usata dà il nome; le altre si dichiarano */
    const grafie = Object.entries(g.grafie).sort((a, b) => b[1] - a[1]).map(([t]) => t);
    return {
      causale: grafie[0],
      altreGrafie: grafie.slice(1),
      totMin: g.righe.reduce((s, r) => s + (r.ore_min || 0), 0),
      giorni: new Set(g.righe.map((r) => `${r.dipendente}|${r.data}`)).size,
      righe: g.righe,
      avvisi: g.righe.filter((r) => r.avvisi.some((a) => a !== 'senza-presenze')).length,
    };
  }).sort((a, b) => b.totMin - a.totMin || a.causale.localeCompare(b.causale));
}

/* Le ORE SINDACALI E LO SCIOPERO nei contatori (27/11/2026, chiesto dall'utente).
   Sono assenze, non dettaglio di ore lavorate, quindi contaAttivita non le vede:
   qui si contano a parte, dalle righe vere di banca ore, e si elencano SEMPRE
   tutte e tre (anche a zero), perché chi apre i contatori veda che esistono.
   ⚠️ Le causali restano identiche allo storico: «Riunione sindacale» è
   l'assemblea dell'art. 17 B (12 ore retribuite per anno formativo, il cui
   contatore vero sta nella scheda Ferie, s_assemblea_ore); il permesso RSU ha il
   suo monte; lo sciopero non è retribuito. Si mostra il consumato del periodo
   scelto, mai un residuo. */
export const CONTATORI_SINDACALI = [
  { causale: 'Riunione sindacale', etichetta: 'Assemblea sindacale dei lavoratori (riunione sindacale)',
    nota: 'solo l’assemblea degli operatori indetta da RSU o sindacati: 12 ore retribuite per anno formativo (art. 17 B CCNL). Il contatore delle 12 ore è nella scheda Ferie e permessi' },
  { causale: 'Permesso sindacale RSU', etichetta: 'Permesso sindacale RSU',
    nota: 'mandato RSU: riunioni della RSU e incontri con la Presidenza chiesti dalla RSU (art. 17 A: 8 ore mensili in media per anno formativo per componente, usabili da uno o più RSU: non è un tetto personale)' },
  { causale: 'Sciopero', etichetta: 'Sciopero', nota: 'non retribuito: trattenuta in busta paga' },
];
/* ASSEMBLEA, PERMESSO RSU, INCONTRO CONVOCATO DALL'ENTE (27/11/2026, chiarito dall'utente).
   Art. 17 del CCNL FP 2024-2027: le 12 ore della lettera B sono per l'ASSEMBLEA
   DEGLI OPERATORI; le 8 ore mensili della lettera A sono il mandato della RSU,
   e un incontro con la Presidenza CHIESTO DALLA RSU sta lì. Se è L'ENTE a
   convocare la RSU (tavolo, informazione, consultazione) è tempo di lavoro: non
   scala nessun monte, causale «Riunione». Il 15/10 e il 25/11/2026 due
   «Riunione RSU Presidenza» erano finite sulla causale dell'assemblea e
   mangiavano le 12 ore. Questa funzione riconosce la nota che parla di un
   incontro RSU, per avvisare prima di salvarla come assemblea. */
export function sembraIncontroRsu(testo) {
  const t = String(testo || '').toLowerCase();
  if (!t.trim()) return false;
  return /\brsu\b|presiden|direzion|direttor|incontro con|tavolo|contrattazion|consultazion/.test(t);
}

/* GLI INCONTRI RSU CON LA PRESIDENZA, VISTI A PARTE (27/11/2026, chiesto dall'utente).
   Il segno è la colonna s_presenze_extra.incontro_rsu, non la nota: la nota serve solo
   a PROPORRE la spunta su una riga nuova. La causale dice chi l'ha voluto (art. 17 CCNL):
   «Riunione» = convocato dall'ente, orario di lavoro; «Permesso sindacale RSU» = chiesto
   dalla RSU. Su «Riunione sindacale» (l'assemblea) un incontro non dovrebbe stare. */
export const CAUSALI_INCONTRO_RSU = ['Riunione', 'Permesso sindacale RSU', 'Riunione sindacale'];
export function sembraConPresidenza(testo) {
  return /presiden|direzion|direttor|tavolo|contrattazion|consultazion|incontro con/.test(String(testo || '').toLowerCase());
}
export function notaIncontroRsu(testo) {
  return /\brsu\b/.test(String(testo || '').toLowerCase()) && sembraConPresidenza(testo);
}
const CHI_INCONTRO = {
  'Riunione': 'convocato dall’ente — orario di lavoro',
  'Permesso sindacale RSU': 'chiesto dalla RSU — permesso RSU',
  'Riunione sindacale': '⚠ registrato come assemblea: va corretto',
};
export function chiIncontro(causale) { return CHI_INCONTRO[causale] || causale; }
export function contaIncontriRsu(extra) {
  const righe = (extra || []).filter((e) => e.incontro_rsu)
    .sort((p, q) => (p.data < q.data ? -1 : p.data > q.data ? 1 : (p.id || 0) - (q.id || 0)))
    .map((e) => ({ ...e, chi: chiIncontro(e.causale) }));
  const perChi = {};
  for (const r of righe) {
    const k = r.causale;
    perChi[k] ||= { causale: k, chi: r.chi, totMin: 0, n: 0 };
    perChi[k].totMin += r.ore_min || 0;
    perChi[k].n += 1;
  }
  return { righe, perChi: Object.values(perChi), totMin: righe.reduce((s2, r) => s2 + (r.ore_min || 0), 0) };
}

/* L'ANNO FORMATIVO che contiene una data (dal 1° settembre, s_config
   presenze_assemblea_inizio_anno). Serve al riferimento del permesso RSU, che
   il CCNL dà «in media per anno formativo» (art. 17 A c.3), non per anno
   solare. `mesi` sono i mesi già cominciati alla data. */
export function annoFormativo(dataIso, inizio = '09-01') {
  const [mI, gI] = String(inizio || '09-01').split('-').map(Number);
  const [y, m, g] = String(dataIso).slice(0, 10).split('-').map(Number);
  const primo = m > mI || (m === mI && g >= gI) ? y : y - 1;
  const pad = (n) => String(n).padStart(2, '0');
  const da = `${primo}-${pad(mI)}-${pad(gI)}`;
  const fine = new Date(Date.UTC(primo + 1, mI - 1, gI - 1));
  const a = fine.toISOString().slice(0, 10);
  const mesi = (y - primo) * 12 + (m - mI) + 1;
  return { da, a, etichetta: `${primo}-${String(primo + 1).slice(2)}`, mesi: Math.min(Math.max(mesi, 1), 12) };
}

export function contaSindacali(extra) {
  return CONTATORI_SINDACALI.map((c) => {
    const righe = (extra || []).filter((e) => chiaveCausale(e.causale) === chiaveCausale(c.causale))
      .sort((p, q) => (p.data < q.data ? -1 : p.data > q.data ? 1 : (p.id || 0) - (q.id || 0)));
    return { ...c, totMin: righe.reduce((s, r) => s + (r.ore_min || 0), 0),
      giorni: new Set(righe.map((r) => `${r.dipendente}|${r.data}`)).size, righe };
  });
}

/* Le stesse righe viste dal lato dei PROGETTI (02/10/2026): ore con la quota
   applicata — una riga divisa fra due progetti dà metà ore a ciascuno — e,
   in coda, le ore di dettaglio che non sono collegate a nessun progetto. */
export function contaProgetti(attivita) {
  const per = {};
  let senza = 0;
  for (const a of attivita) {
    for (const r of a.righe) {
      if (!r.progetti?.length) { senza += r.ore_min || 0; continue; }
      for (const pr of r.progetti) {
        const g = (per[pr.id] = per[pr.id] || { id: pr.id, nome: pr.nome, totMin: 0, righe: [] });
        g.totMin += (r.ore_min || 0) * pr.quota;
        g.righe.push({ ...r, quota: pr.quota, attivita: a.causale });
      }
    }
  }
  return {
    progetti: Object.values(per).map((g) => ({ ...g, totMin: Math.round(g.totMin) })).sort((a, b) => b.totMin - a.totMin),
    senzaProgettoMin: senza,
  };
}

export const TESTO_AVVISO = {
  doppia: 'forse scritta due volte (stesso giorno, attività e ore)',
  oltre: 'il dettaglio del giorno supera le ore lavorate',
  'senza-presenze': 'giornata non registrata nel foglio presenze',
  'spunte-storico': 'porta «pagata/recuperata» dallo storico',
};

/* Contatori in CSV per Excel italiano: punto e virgola, BOM, ore decimali con la virgola */
export function csvContatori(attivita, { tutti } = {}) {
  const q = (v) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const dec = (min) => (Math.round((min || 0) / 60 * 100) / 100).toFixed(2).replace('.', ',');
  const testa = [...(tutti ? ['Dipendente'] : []), 'Attività', 'Data', 'Ore (hh:mm)', 'Ore (decimali)', 'Ore lavorate nel giorno', 'Supplementari nel giorno', 'Progetto', 'Note', 'Avvisi'];
  const righe = [testa.join(';')];
  for (const a of attivita) {
    for (const r of a.righe) {
      righe.push([...(tutti ? [r.dipendente] : []), a.causale, dataIt(r.data), mm2hm(r.ore_min), dec(r.ore_min),
        r.lavorateGiorno == null ? '' : mm2hm(r.lavorateGiorno), r.supplGiorno ? mm2hm(r.supplGiorno) : '',
        (r.progetti || []).map((x) => (x.quota < 1 ? `${x.nome} (${Math.round(x.quota * 100)}%)` : x.nome)).join(' + '),
        r.note || '', r.avvisi.map((x) => TESTO_AVVISO[x]).join(', ')].map(q).join(';'));
    }
  }
  return '﻿' + righe.join('\r\n') + '\r\n';
}

/* PDF dei contatori: riepilogo per attività in testa, poi le righe di ognuna */
export async function pdfContatori({ chi, da, a, attivita, tutti }) {
  const c = await apriCarta();
  const tot = attivita.reduce((s, x) => s + x.totMin, 0);
  c.scrivi('CONTATORI DELLE ATTIVITÀ', c.bold, 14, c.nero);
  c.scrivi(etichettaPeriodo(da, a).toUpperCase(), c.bold, 11, c.arancio);
  c.stato.y -= 4;
  c.campo('Dipendente', chi);
  c.campo('Periodo', `dal ${dataIt(da)} al ${dataIt(a)}`);
  c.campo('Che cosa conta', 'Ore di dettaglio delle attività: sono già comprese nelle ore lavorate e non si sommano. Le ore oltre l’orario compaiono anche come ore supplementari.');
  c.stato.y -= 8;
  const RH = 13.6;
  const C = [SX, 330, 400, 460, DX];
  const banda = (lab) => {
    c.serve(26);
    const y0 = c.stato.y - 4;
    c.stato.pagina.drawRectangle({ x: SX, y: y0 - 2, width: DX - SX, height: 17, color: c.arancio });
    lab.forEach(([t, x]) => c.stato.pagina.drawText(t, { x: x + 6, y: y0 + 3, size: 7.5, font: c.bold, color: c.bianco }));
    c.stato.y = y0 - 2 - RH + 3;
  };
  const filo = () => c.stato.pagina.drawLine({ start: { x: SX, y: c.stato.y - 4 }, end: { x: DX, y: c.stato.y - 4 }, thickness: 0.5, color: c.grigioChiaro });
  banda([['ATTIVITÀ', C[0]], ['ORE', C[1]], ['GIORNATE', C[2]], ['AVVISI', C[3]]]);
  for (const x of attivita) {
    c.serve(RH + 4);
    c.stato.pagina.drawText(taglia(c.font, 9, x.causale, C[1] - C[0] - 12), { x: C[0] + 6, y: c.stato.y, size: 9, font: c.font, color: c.nero });
    c.stato.pagina.drawText(mm2hm(x.totMin), { x: C[1] + 6, y: c.stato.y, size: 9, font: c.bold, color: c.nero });
    c.stato.pagina.drawText(String(x.giorni), { x: C[2] + 6, y: c.stato.y, size: 9, font: c.font, color: c.nero });
    if (x.avvisi) c.stato.pagina.drawText(`${x.avvisi} da guardare`, { x: C[3] + 6, y: c.stato.y, size: 8, font: c.italic, color: c.arancio });
    filo();
    c.stato.y -= RH;
  }
  c.serve(24);
  const yR = c.stato.y + RH - 3.5;
  c.stato.pagina.drawRectangle({ x: SX, y: yR - 19, width: DX - SX, height: 19, color: c.arancio });
  c.stato.pagina.drawText('TOTALE DETTAGLIO NEL PERIODO', { x: SX + 6, y: yR - 13, size: 9, font: c.bold, color: c.bianco });
  const tt = `${mm2hm(tot)} ore`;
  c.stato.pagina.drawText(tt, { x: DX - 8 - c.bold.widthOfTextAtSize(tt, 9.5), y: yR - 13, size: 9.5, font: c.bold, color: c.bianco });
  c.stato.y = yR - 40;

  /* per progetto: le ore con la quota, per la rendicontazione */
  const { progetti, senzaProgettoMin } = contaProgetti(attivita);
  if (progetti.length) {
    banda([['PROGETTO', C[0]], ['ORE', C[1]], ['RIGHE', C[2]]]);
    for (const g of progetti) {
      c.serve(RH + 4);
      c.stato.pagina.drawText(taglia(c.font, 8.5, g.nome, C[1] - C[0] - 12), { x: C[0] + 6, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
      c.stato.pagina.drawText(mm2hm(g.totMin), { x: C[1] + 6, y: c.stato.y, size: 9, font: c.bold, color: c.nero });
      c.stato.pagina.drawText(String(g.righe.length), { x: C[2] + 6, y: c.stato.y, size: 9, font: c.font, color: c.nero });
      filo();
      c.stato.y -= RH;
    }
    c.serve(RH + 4);
    c.stato.pagina.drawText(`non collegate a un progetto: ${mm2hm(senzaProgettoMin)} ore`, { x: C[0] + 6, y: c.stato.y, size: 8, font: c.italic, color: c.grigio });
    c.stato.y -= RH + 14;
  }

  for (const x of attivita) {
    c.serve(60);
    const yB = c.stato.y + 10;
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: DX - SX, height: 16, color: c.grigioChiaro });
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: 3.2, height: 16, color: c.arancio });
    c.stato.pagina.drawText(taglia(c.bold, 9, x.causale.toUpperCase(), DX - SX - 130), { x: SX + 10, y: yB - 10, size: 9, font: c.bold, color: c.nero });
    const sub = `${mm2hm(x.totMin)} ore — ${x.giorni} ${x.giorni === 1 ? 'giornata' : 'giornate'}`;
    c.stato.pagina.drawText(sub, { x: DX - 8 - c.bold.widthOfTextAtSize(sub, 9), y: yB - 10, size: 9, font: c.bold, color: c.arancio });
    c.stato.y = yB - 27;
    if (x.altreGrafie.length) {
      c.stato.pagina.drawText(taglia(c.italic, 7.4, `scritta anche: ${x.altreGrafie.join(' / ')}`, DX - SX - 20), { x: SX + 10, y: c.stato.y, size: 7.4, font: c.italic, color: c.grigio });
      c.stato.y -= 12;
    }
    for (const r of x.righe) {
      c.serve(15);
      let xx = SX + 10;
      if (tutti) {
        c.stato.pagina.drawText(taglia(c.font, 7.6, r.dipendente, 90), { x: xx, y: c.stato.y, size: 7.6, font: c.font, color: c.nero });
        xx += 96;
      }
      c.stato.pagina.drawText(dataIt(r.data), { x: xx, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
      c.stato.pagina.drawText(mm2hm(r.ore_min), { x: xx + 64, y: c.stato.y, size: 8.5, font: c.bold, color: c.nero });
      const extraTxt = r.supplGiorno ? `+ ${mm2hm(r.supplGiorno)} suppl. nel giorno` : '';
      if (extraTxt) c.stato.pagina.drawText(extraTxt, { x: xx + 100, y: c.stato.y, size: 7.2, font: c.italic, color: c.grigio });
      const av = r.avvisi.filter((v) => v !== 'senza-presenze').map((v) => TESTO_AVVISO[v]).join('; ');
      const testo = [av ? `! ${av}` : null, r.note].filter(Boolean).join(' — ');
      if (testo) c.stato.pagina.drawText(taglia(c.font, 7.4, testo, DX - (xx + 190) - 4), { x: xx + 190, y: c.stato.y, size: 7.4, font: av ? c.bold : c.font, color: av ? c.arancio : c.nero });
      c.stato.pagina.drawLine({ start: { x: SX, y: c.stato.y - 4 }, end: { x: DX, y: c.stato.y - 4 }, thickness: 0.4, color: c.grigioChiaro });
      c.stato.y -= 13.5;
    }
    c.stato.y -= 8;
  }
  return salva(c.doc);
}

/* ── 3. prospetto presenze di un PERIODO ──
   Chiesto dall'utente il 01/10/2026: chi fattura a trimestre (Nicola De Marco)
   ha bisogno delle presenze di più mesi in un foglio solo, e il periodo non è
   sempre un trimestre di calendario — con la scuola chiusa ad agosto si manda
   giugno-settembre. Il periodo si sceglie a mano, da una data a un'altra.
   Si elencano SOLO i giorni con presenza (quattro mesi di griglia piena
   sarebbero dieci pagine quasi vuote); ogni mese del periodo compare
   comunque, anche senza righe, con «nessuna presenza registrata», perché un
   mese che sparisce dal prospetto non si distingue da un mese dimenticato. */

/* i mesi toccati dal periodo, in ordine: [{ anno, mese }] */
export function mesiDelPeriodo(da, a) {
  const out = [];
  let [y, m] = String(da).slice(0, 7).split('-').map(Number);
  const [y2, m2] = String(a).slice(0, 7).split('-').map(Number);
  if (!y || !m || !y2 || !m2) return out;
  while (y < y2 || (y === y2 && m <= m2)) {
    out.push({ anno: y, mese: m });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
    if (out.length > 120) break;   /* periodo sbagliato a mano: non si gira all'infinito */
  }
  return out;
}

/* presenze del periodo divise per mese, con totale e giorni di ogni mese.
   Il permesso sindacale resta fuori dal totale, come nel foglio del mese. */
export function raggruppaPeriodo(presenze, da, a) {
  const mesi = mesiDelPeriodo(da, a).map((x) => ({ ...x, righe: [], totMin: 0, giorni: 0 }));
  const indice = Object.fromEntries(mesi.map((x, i) => [`${x.anno}-${String(x.mese).padStart(2, '0')}`, i]));
  for (const p of presenze || []) {
    if (!p?.data || p.data < da || p.data > a) continue;
    const i = indice[p.data.slice(0, 7)];
    if (i != null) mesi[i].righe.push(p);
  }
  for (const x of mesi) {
    x.righe.sort((p, q) => (p.data < q.data ? -1 : p.data > q.data ? 1 : (p.id || 0) - (q.id || 0)));
    x.totMin = totaleOre(x.righe);
    x.giorni = new Set(x.righe.filter((p) => (p.tot_min || 0) > 0 && !eRipartizione(p)).map((p) => p.data)).size;
  }
  return mesi;
}

/* «giugno – settembre 2026», «dicembre 2026 – febbraio 2027», «dal 10/06/2026 al 20/09/2026» */
export function etichettaPeriodo(da, a) {
  const interi = da.slice(8, 10) === '01'
    && Number(a.slice(8, 10)) === new Date(Number(a.slice(0, 4)), Number(a.slice(5, 7)), 0).getDate();
  if (!interi) return `dal ${dataIt(da)} al ${dataIt(a)}`;
  const [ya, ma] = [Number(da.slice(0, 4)), Number(da.slice(5, 7))];
  const [yb, mb] = [Number(a.slice(0, 4)), Number(a.slice(5, 7))];
  if (ya === yb && ma === mb) return `${MESI[ma - 1]} ${ya}`;
  if (ya === yb) return `${MESI[ma - 1]} – ${MESI[mb - 1]} ${ya}`;
  return `${MESI[ma - 1]} ${ya} – ${MESI[mb - 1]} ${yb}`;
}

export async function pdfPresenzePeriodo({ dipendente, da, a, presenze, extra, nonUsate }) {
  const c = await apriCarta();
  const mesi = raggruppaPeriodo(presenze, da, a);
  const totPeriodo = mesi.reduce((s, x) => s + x.totMin, 0);
  const giorniPeriodo = mesi.reduce((s, x) => s + x.giorni, 0);

  c.scrivi('PROSPETTO PRESENZE DEL PERIODO', c.bold, 14, c.nero);
  c.scrivi(etichettaPeriodo(da, a).toUpperCase(), c.bold, 11, c.arancio);
  c.stato.y -= 4;
  c.campo('Cognome / Nome', dipendente);
  c.campo('Periodo', `dal ${dataIt(da)} al ${dataIt(a)}`);
  c.campo('In servizio c/o', 'Padova, Via Basilicata, 10');
  c.stato.y -= 8;

  /* riepilogo per mese in testa: è la parte che serve a chi fattura */
  const RH = 13.6;
  const C = [SX, 250, 360, DX];   /* mese | giorni | ore */
  const bandaTesta = (lab) => {
    c.serve(26);
    const y0 = c.stato.y - 4;
    c.stato.pagina.drawRectangle({ x: SX, y: y0 - 2, width: DX - SX, height: 17, color: c.arancio });
    lab.forEach(([t, x]) => c.stato.pagina.drawText(t, { x: x + 6, y: y0 + 3, size: 7.5, font: c.bold, color: c.bianco }));
    c.stato.y = y0 - 2 - RH + 3;
  };
  const filo = () => c.stato.pagina.drawLine({ start: { x: SX, y: c.stato.y - 4 }, end: { x: DX, y: c.stato.y - 4 }, thickness: 0.5, color: c.grigioChiaro });
  bandaTesta([['MESE', C[0]], ['GIORNI CON PRESENZA', C[1]], ['ORE', C[2]]]);
  for (const x of mesi) {
    c.serve(RH + 4);
    c.stato.pagina.drawText(`${MESI[x.mese - 1]} ${x.anno}`, { x: C[0] + 6, y: c.stato.y, size: 9, font: c.font, color: c.nero });
    if (x.righe.length) {
      c.stato.pagina.drawText(String(x.giorni), { x: C[1] + 6, y: c.stato.y, size: 9, font: c.font, color: c.nero });
      c.stato.pagina.drawText(mm2hm(x.totMin), { x: C[2] + 6, y: c.stato.y, size: 9, font: c.bold, color: c.nero });
    } else {
      c.stato.pagina.drawText('nessuna presenza registrata', { x: C[1] + 6, y: c.stato.y, size: 8.5, font: c.italic, color: c.grigio });
    }
    filo();
    c.stato.y -= RH;
  }
  c.serve(24);
  const yR = c.stato.y + RH - 3.5;
  c.stato.pagina.drawRectangle({ x: SX, y: yR - 19, width: DX - SX, height: 19, color: c.arancio });
  c.stato.pagina.drawText('TOTALE ORE NEL PERIODO', { x: SX + 6, y: yR - 13, size: 9, font: c.bold, color: c.bianco });
  const totTxt = `${mm2hm(totPeriodo)}   —   giorni con presenza: ${giorniPeriodo}`;
  c.stato.pagina.drawText(totTxt, { x: DX - 8 - c.bold.widthOfTextAtSize(totTxt, 9.5), y: yR - 13, size: 9.5, font: c.bold, color: c.bianco });
  c.stato.y = yR - 40;

  /* dettaglio: le sole giornate con presenza, mese per mese */
  c.serve(40);
  c.scrivi('DETTAGLIO DELLE GIORNATE', c.bold, 11, c.nero);
  c.stato.y -= 2;
  const B = GRIGLIA;
  const intesta = () => bandaTesta(['DATA', 'ENTRATA', 'USCITA', 'ENTRATA', 'USCITA', 'TOT. ORE', 'ASSENZA / NOTE'].map((t, i) => [t, B[i]]));
  const oraTxt = (t) => (t ? String(t).slice(0, 5) : '');
  intesta();
  for (const x of mesi) {
    /* banda grigia del mese con filo arancio, come le causali */
    if (c.stato.y < 110) { c.nuovaPagina(); intesta(); }
    const yB = c.stato.y + 10;
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: DX - SX, height: 16, color: c.grigioChiaro });
    c.stato.pagina.drawRectangle({ x: SX, y: yB - 15, width: 3.2, height: 16, color: c.arancio });
    c.stato.pagina.drawText(`${MESI[x.mese - 1].toUpperCase()} ${x.anno}`, { x: SX + 10, y: yB - 10, size: 9, font: c.bold, color: c.nero });
    const sub = x.righe.length ? `${mm2hm(x.totMin)} ore — ${x.giorni} ${x.giorni === 1 ? 'giorno' : 'giorni'}` : 'nessuna presenza registrata';
    c.stato.pagina.drawText(sub, { x: DX - 8 - c.bold.widthOfTextAtSize(sub, 9), y: yB - 10, size: 9, font: c.bold, color: x.righe.length ? c.arancio : c.grigio });
    c.stato.y = yB - 27;
    for (const p of x.righe) {
      const nota = notaGriglia(c, p.note);
      if (c.stato.y - nota.extra < 84) { c.nuovaPagina(); intesta(); }
      const dow = new Date(Number(p.data.slice(0, 4)), Number(p.data.slice(5, 7)) - 1, Number(p.data.slice(8, 10))).getDay();
      c.stato.pagina.drawText(`${GIORNI[dow]} ${dataIt(p.data)}`, { x: B[0] + 6, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
      const ore = [oraTxt(p.entra1), oraTxt(p.esce1), oraTxt(p.entra2), oraTxt(p.esce2)];
      for (let k = 0; k < 4; k++) {
        if (ore[k]) c.stato.pagina.drawText(ore[k], { x: B[k + 1] + 11, y: c.stato.y, size: 8.5, font: c.font, color: c.nero });
      }
      if (p.tot_min && eRipartizione(p)) {
        c.stato.pagina.drawText(`di cui ${mm2hm(p.tot_min)}`, { x: B[5] + 4, y: c.stato.y, size: 7.6, font: c.italic, color: c.grigio });
      } else if (p.tot_min) {
        c.stato.pagina.drawText(mm2hm(p.tot_min), { x: B[5] + 11, y: c.stato.y, size: 8.5, font: c.bold, color: c.nero });
      }
      scriviNota(c, nota);
      c.stato.y -= nota.extra;
      filo();
      c.stato.y -= RH;
    }
    c.stato.y -= 6;
  }

  paginaMovimenti(c, `${etichettaPeriodo(da, a).toUpperCase()} — ${dipendente}`, extra, 'TOTALE MOVIMENTI DEL PERIODO');
  sezioneNonUsate(c, `${etichettaPeriodo(da, a).toUpperCase()} — ${dipendente}`, nonUsate);
  return salva(c.doc);
}

/* ── 2. richiesta di ferie / permessi / recupero ──
   Veste «Modulo + tessera» (20/10/2026). Scelta dall'utente con le indicazioni di Patrizia, che riceve
   e gestisce i permessi dopo il Direttore: le sezioni numerate del modulo Word Formedil del 2026, che
   sono «la più immediata, di facile lettura»; in testa la card col residuo in grande e «ancora
   disponibili»; il riquadro tutto verde della richiesta approvata. Proposte e banco di prova in
   proposte_grafiche/2026_10_19_richiesta-ferie-permessi/.
   r = riga s_ferie_richieste; visto = null (giro di carta: caselle vuote e righe per le firme) oppure
   { esito, nome, data_ora, utente, note }; firmaByte = png/jpg o null; saldo = saldo del monte di ferie
   o ex festività (oggetto di saldoRichiestaDati, o la fotografia r.saldo_foto) o null;
   et = { tipo, monte } etichette leggibili, dalle tabelle di presenze.js;
   firmaDip = byte png/jpg della firma scansionata del dipendente che chiede, o null (22/10/2026). */

const minHm = (min) => mm2hm(min || 0);
const giorniTxt = (g) => (g === '' || g == null ? '' : String(g));

/* la card in testa, per ogni tipo di richiesta. Pura: la usa il PDF e la prova il test.
   ⚠️ Per i permessi sindacali NON si calcola un residuo (regola del 22/09/2026: il monte RSU è del
   gruppo, non un tetto della persona): la card dice le ore richieste e basta. */
export function cardRichiesta(r, saldo, et = {}) {
  const oreRich = minutiRichiesta(r);
  if (r.tipo === 'recupero') {
    const b = bancaRichiesta(r);
    if (b && b.scelte && b.prima != null && b.chiesti != null) {
      return { titolo: 'BANCA ORE DOPO QUESTA RICHIESTA', grande: minHm(b.dopo),
        sotto: b.dopo < 0 ? 'ore di recupero anticipato' : 'ore ancora disponibili', sotto2: '',
        richiesta: `${minHm(b.chiesti)} ore dalla banca ore`, quota: b.prima > 0 ? b.chiesti / b.prima : 1,
        nota: 'non scala ferie né permessi del contratto' };
    }
    return { titolo: 'RECUPERO RICHIESTO', grande: minHm(oreRich), sotto: 'ore dalla banca ore', sotto2: '',
      richiesta: 'saldo della banca ore non indicato', quota: 0, nota: 'la richiesta non dice da quali ore si recupera' };
  }
  if (r.tipo === 'visita_medica') {
    const v = r.visita_foto;
    if (v && v.residuoMin != null && v.chiestaMin != null) {
      return { titolo: 'VISITE MEDICHE: ORE RIMASTE DOPO', grande: minHm(v.dopoMin), sotto: `ore ancora nelle ${minHm(v.tettoMin ?? VISITE_TETTO_MIN)} del ${v.anno}`, sotto2: '',   /* «già usate» sta nella sezione 4 (correzione dell'Amministrazione, 22/10/2026) */
        richiesta: `${minHm(v.chiestaMin)} ore di visita medica`, quota: v.residuoMin > 0 ? Math.min(1, v.chiestaMin / v.residuoMin) : 1,
        nota: v.oltreMin > 0 ? `${minHm(v.oltreMin)} ore oltre le ${minHm(v.tettoMin ?? VISITE_TETTO_MIN)} annue: da recuperare (art. 45 c.3)` : 'contatore a parte (art. 45 c.4): non scala ferie, permessi né banca ore' };
    }
    return { titolo: 'PERMESSO PER VISITA MEDICA', grande: oreRich != null ? minHm(oreRich) : '—', sotto: 'ore richieste', sotto2: '',
      richiesta: 'contatore delle ore di visita non letto', quota: 0, nota: 'art. 45 c.4 del CCNL' };
  }
  if (r.tipo === 'supplementari') {
    return { titolo: 'ORE SUPPLEMENTARI RICHIESTE', grande: minHm(oreRich), sotto: 'ore da fare', sotto2: '',
      richiesta: r.compenso === 'paga' ? 'da pagare in busta paga' : r.compenso === 'recupero' ? 'da recuperare: vanno in banca ore' : 'scelta del lavoratore non indicata',
      quota: 0, nota: 'scelta del lavoratore, concordata col Direttore' };
  }
  const conSaldo = saldo && saldo.oggiMin != null && ['ferie', 'ex_festivita'].includes(saldo.monte);
  if (conSaldo) {
    const ferie = saldo.monte === 'ferie';
    return { titolo: ferie ? 'FERIE DOPO QUESTA RICHIESTA' : 'EX FESTIVITÀ E PERMESSI DOPO QUESTA RICHIESTA',
      grande: giorniTxt(saldo.dopoG) || oreCentesimi(saldo.dopoMin), sotto: saldo.dopoG !== '' && saldo.dopoG != null ? 'giorni ancora disponibili' : 'ore ancora disponibili',
      sotto2: saldo.dopoG !== '' && saldo.dopoG != null ? `${oreCentesimi(saldo.dopoMin)} ore` : '',
      richiesta: saldo.registrata ? 'già registrata nei saldi'
        : ferie ? `${saldo.chiestaG ? `${saldo.chiestaG} giorni di ferie ` : ''}(${oreCentesimi(saldo.chiestaMin)} ore)`
          : `${minHm(saldo.chiestaMin)} ore di ${String(et.tipo || 'permesso').toLowerCase()}`,
      quota: saldo.oggiMin > 0 ? saldo.chiestaMin / saldo.oggiMin : 1,
      nota: ferie ? (r.data_fine && r.data_fine !== r.data_inizio ? `dal ${dataIt(r.data_inizio)} al ${dataIt(r.data_fine)}` : `il ${dataIt(r.data_inizio)}`)
        : 'scala le ex festività, come in busta paga' };
  }
  const sindacale = ['permesso_rsu', 'riunione_sindacale'].includes(r.tipo);
  return { titolo: String(et.tipo || 'Richiesta').toUpperCase(), grande: oreRich != null ? minHm(oreRich) : '—', sotto: 'ore richieste', sotto2: '',
    richiesta: et.monte ? `dal monte: ${et.monte}` : '',
    quota: 0, nota: sindacale ? 'monte del gruppo RSU: non si calcola un residuo personale'
      : ['ferie', 'permesso'].includes(r.tipo) ? 'saldo non calcolabile: manca la spettanza dalla busta paga' : '' };
}

export async function pdfRichiestaFerie(r, visto, firmaByte, saldo, et = {}, firmaDip = null) {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const b = await doc.embedFont(StandardFonts.HelveticaBold);
  const it = await doc.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89;
  const pg = doc.addPage([W, H]);
  const C = {
    arancio: rgb(0.906, 0.314, 0.059), grigio: rgb(0.337, 0.361, 0.4), tenue: rgb(0.545, 0.569, 0.6),
    linea: rgb(0.835, 0.847, 0.863), zebra: rgb(0.965, 0.965, 0.97), pietra: rgb(0.953, 0.949, 0.941),
    bianco: rgb(1, 1, 1), nero: rgb(0.137, 0.153, 0.18), verde: rgb(0.153, 0.588, 0.333), verdeChiaro: rgb(0.906, 0.965, 0.925),
    rosso: rgb(0.78, 0.16, 0.12), rossoChiaro: rgb(0.99, 0.92, 0.91),
  };
  const larg = (s, font, size, sp = 0) => font.widthOfTextAtSize(s, size) + sp * Math.max(0, s.length - 1);
  const T = (s, x, y, size, font, color, o = {}) => {
    s = testoPdf(s);
    const w = larg(s, font, size, o.sp || 0);
    let xx = o.al === 'r' ? x - w : o.al === 'c' ? x - w / 2 : x;
    if (!o.sp) { pg.drawText(s, { x: xx, y, size, font, color }); return w; }
    for (const ch of s) { pg.drawText(ch, { x: xx, y, size, font, color }); xx += font.widthOfTextAtSize(ch, size) + o.sp; }
    return w;
  };
  const P = (s, x, y, size, font, color, maxW) => {
    let riga = '';
    for (const w of testoPdf(s).split(/\s+/).filter(Boolean)) {
      const prova = riga ? riga + ' ' + w : w;
      if (font.widthOfTextAtSize(prova, size) > maxW && riga) { pg.drawText(riga, { x, y, size, font, color }); y -= size * 1.35; riga = w; } else riga = prova;
    }
    if (riga) { pg.drawText(riga, { x, y, size, font, color }); y -= size * 1.35; }
    return y;
  };
  const R_ = (x, y, w, h, o) => pg.drawRectangle({ x, y, width: w, height: h, ...o });
  const L_ = (x1, y1, x2, y2, color = C.linea, thickness = 0.6) => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness });
  const casella = (x, y, piena) => {
    R_(x, y - 1.5, 9, 9, { borderColor: piena ? C.arancio : C.tenue, borderWidth: 0.9, color: piena ? C.arancio : undefined });
    if (piena) T('X', x + 2.1, y + 0.2, 7.5, b, C.bianco);
  };

  /* testata: logo a sinistra, riquadro arancione a destra */
  try {
    const logo = await doc.embedPng(new Uint8Array(await (await fetch('img/logo.png')).arrayBuffer()));
    const lw = 120, lh = lw * logo.height / logo.width;
    pg.drawImage(logo, { x: 40, y: H - 38 - lh, width: lw, height: lh });
  } catch { T(ENTE.nome, 40, H - 60, 12, b, C.arancio); }
  R_(W - 260, H - 82, 220, 44, { color: C.arancio });
  T(r.tipo === 'supplementari' ? 'RICHIESTA DI ORE SUPPLEMENTARI' : 'RICHIESTA FERIE / PERMESSI / RECUPERO', W - 150, H - 58, 8.5, b, C.bianco, { al: 'c', sp: 0.4 });
  T(`Personale dipendente · n° ${r.id} del ${dataIt((r.created_at || '').slice(0, 10))}`, W - 150, H - 72, 8, f, C.bianco, { al: 'c' });

  /* la card. RIORDINATA IL 22/10/2026 dalla scansione corretta a mano dall'utente (richiesta n° 17):
     in alto resta solo «Questa richiesta», al posto dove c'era il numero grande; il saldo dopo la
     richiesta scende nella riga del periodo (sezione 3), accanto alle ore. */
  const card = cardRichiesta(r, saldo, et);
  const cardSaldo = /DOPO/.test(card.titolo);   /* la card dice un saldo (ferie, ex festività, banca ore, visite) */
  let y = H - 104;
  const ch = 62;
  R_(40, y - ch, W - 80, ch, { color: C.pietra });
  R_(40, y - 3, W - 80, 3, { color: C.arancio });
  const xd = 54, wd = W - 80 - 28;
  T('QUESTA RICHIESTA', xd, y - 18, 7, b, C.tenue, { sp: 0.9 });
  if (card.richiesta) P(card.richiesta, xd, y - 33, 11, b, C.nero, wd);
  if (card.quota > 0) { R_(xd, y - 45, wd, 6, { color: C.zebra }); R_(xd, y - 45, wd * Math.min(1, card.quota), 6, { color: C.arancio }); }
  if (card.nota) P(card.nota, xd, y - 56, 7.5, f, C.grigio, wd);

  y -= ch + 22;
  /* le sezioni si numerano da sole: se una manca (la 4 per i permessi sindacali) non resta il buco */
  let nSez = 0;
  const sezione = (_num, titolo) => {
    nSez += 1;
    R_(40, y - 4, W - 80, 17, { color: C.pietra });
    R_(40, y - 4, 22, 17, { color: C.grigio });
    T(String(nSez), 51, y + 1, 9, b, C.bianco, { al: 'c' });
    T(titolo, 70, y + 1, 8.5, b, C.grigio, { sp: 0.8 });
    y -= 26;
  };
  const campo = (x, et2, val, w) => {
    T(et2, x, y + 10, 6.5, b, C.tenue, { sp: 0.6 });
    T(val || '—', x, y - 3, 10, b, C.nero);
    L_(x, y - 8, x + w, y - 8, C.linea);
  };
  const oreTot = minutiRichiesta(r) ?? (saldo && saldo.chiestaMin) ?? null;
  const oreTxt = oreTot != null ? minHm(oreTot) : '—';
  const piuGiorni = r.data_fine && r.data_fine !== r.data_inizio;

  sezione(1, 'DATI DEL RICHIEDENTE');
  /* solo il nome: le ore sono quelle del periodo, la data della richiesta va dopo «Padova, lì» (22/10/2026) */
  campo(40, 'COGNOME E NOME', r.dipendente, 250);
  y -= 30;

  sezione(2, 'TIPO DI RICHIESTA');
  const quattro = [['FERIE', 'ferie'], ['PERMESSO RETRIBUITO', 'permesso'], ['RECUPERO ORE', 'recupero'], ['ORE SUPPLEMENTARI', 'supplementari']];
  quattro.forEach(([s, t], k) => { const on = r.tipo === t, x = 40 + k * 130; casella(x, y, on); T(s, x + 14, y, 8.5, on ? b : f, on ? C.nero : C.grigio); });
  if (!quattro.some(([, t]) => t === r.tipo)) { y -= 18; casella(40, y, true); T(`ALTRO: ${String(et.tipo || r.tipo).toUpperCase()}`, 54, y, 8.5, b, C.nero); }
  y -= 30;

  sezione(3, 'PERIODO RICHIESTO');
  const hm = (t) => (t ? String(t).slice(0, 5) : '');
  campo(40, piuGiorni ? 'DAL' : 'DATA', dataIt(r.data_inizio), 95);
  if (piuGiorni) campo(150, 'AL', dataIt(r.data_fine), 135);
  else { campo(150, 'DALLE ORE', hm(r.ora_dalle), 60); campo(225, 'ALLE ORE', hm(r.ora_alle), 60); }
  campo(300, 'N. ORE', oreTxt, 50);
  campo(365, 'N. GIORNI', piuGiorni && saldo && saldo.chiestaG ? String(saldo.chiestaG) : '', 60);
  /* il riquadro arancione del saldo dopo la richiesta; yy = riga di base, alto da yy+20 a yy-36 */
  const riquadroSaldo = (yy) => {
    const xb = 440, wb = W - 40 - xb;
    R_(xb, yy - 36, wb, 56, { color: C.pietra });
    R_(xb, yy + 17, wb, 3, { color: C.arancio });
    T('DOPO LA RICHIESTA', xb + 8, yy + 8, 6.5, b, C.tenue, { sp: 0.6 });
    T(card.grande, xb + 8, yy - 11, 19, b, C.arancio);
    P(card.sotto + (card.sotto2 ? ` · ${card.sotto2}` : ''), xb + 8, yy - 21, 6.5, f, C.grigio, wb - 14);
  };
  /* IL RIQUADRO DEL SALDO STA AL PUNTO 4, PER TUTTI I TIPI (terza scansione dell'utente, 22/10/2026):
     a destra del dettaglio, che si stringe a XMAX; la riga del periodo resta una riga sola. Il punto 4
     è alto almeno quanto il riquadro. */
  const XMAX = cardSaldo ? 430 : W - 40;
  const chiudiSez4 = (y4) => { if (cardSaldo) y = Math.min(y, y4 - 58); };
  y -= 30;

  /* 4: da dove vengono le ore (recupero), il saldo del monte (ferie e permessi), la scelta (supplementari) */
  if (r.tipo === 'recupero') {
    sezione(4, 'DETTAGLIO RECUPERO ORE — DA DOVE VENGONO');
    const y4 = y;
    if (cardSaldo) riquadroSaldo(y - 6);
    const banca = bancaRichiesta(r);
    if (banca && banca.scelte && banca.righe.length) {
      R_(40, y - 4, XMAX - 40, 14, { color: C.zebra });
      [['Maturate il', 48], ['N. ore', 120], ['Riga', 165], ['Riferimento / note', 205]].forEach(([s, x]) => T(s, x, y, 7.5, b, C.grigio));
      y -= 18;
      for (const e of banca.righe) {
        T(dataIt(e.data), 48, y, 9, f, C.nero); T(minHm(e.ore_min), 120, y, 9, b, C.nero); T(String(e.id), 165, y, 9, f, C.grigio);
        y = P(e.note || '—', 205, y, 8.5, it, C.grigio, XMAX - 210) - 2;
        L_(40, y + 6, XMAX, y + 6);
      }
      T(`TOTALE ORE RECUPERO: ${oreTxt}`, XMAX - 4, y - 8, 8.5, b, C.nero, { al: 'r' });
      if (banca.prima != null) T(`Banca ore: ${minHm(banca.prima)} prima della richiesta.`, 40, y - 8, 7.5, f, C.tenue);
      y -= 34;
    } else {
      y = P(banca && banca.scelte ? 'Recupero anticipato: nessuna ora supplementare da recuperare collegata (le ore si maturano dopo).'
        : 'La richiesta non dice da quali ore supplementari si recupera.', 40, y + 2, 9, it, C.grigio, XMAX - 40) - 16;
    }
    chiudiSez4(y4);
  } else if (card.titolo.endsWith('DOPO QUESTA RICHIESTA') && saldo) {
    sezione(4, 'SALDO DEL MONTE ORE');
    const y4 = y;
    /* «Dopo la richiesta» non è più una colonna: è il riquadro arancione a destra (terza scansione) */
    if (cardSaldo) riquadroSaldo(y - 6);
    const fmt = (min, g) => `${giorniTxt(g) ? `${g} giorni (${oreCentesimi(min)} h)` : `${oreCentesimi(min)} h`}`;
    R_(40, y - 4, XMAX - 40, 14, { color: C.zebra });
    [['Monte', 48], ['Disponibili oggi', 160], ['Questa richiesta', 300]].forEach(([s, x]) => T(s, x, y, 7.5, b, C.grigio));
    y -= 18;
    T(saldo.nome || '', 48, y, 9, b, C.nero); T(fmt(saldo.oggiMin, saldo.oggiG), 160, y, 9, f, C.nero);
    T(saldo.registrata ? 'già registrata' : fmt(saldo.chiestaMin, saldo.chiestaG), 300, y, 9, f, C.nero);
    L_(40, y - 8, XMAX, y - 8);
    y = P(`Residuo al 1° gennaio dalla busta paga, più il maturato a oggi, meno il goduto; un giorno vale le ore dell’orario.${saldo.al ? ` Saldo al ${saldo.al}.` : ''}`, 40, y - 22, 7.5, f, C.tenue, XMAX - 40) - 14;
    chiudiSez4(y4);
  } else if (r.tipo === 'visita_medica') {
    sezione(4, 'VISITA MEDICA — DICHIARAZIONE (ART. 45 C.4 CCNL)');
    const v = r.visita_foto || {};
    const y4 = y;
    if (cardSaldo) riquadroSaldo(y - 6);   /* a destra delle quattro caselle */
    [[v.per_se, 'la visita è per me (non per un familiare)'],
      [v.ssn, 'visita specialistica o esame prescritto dal SSN o in struttura convenzionata'],
      [v.fuori_orario_no, 'per comprovati motivi non si può fare fuori dall’orario di lavoro'],
      [v.urgente, 'prescrizione con carattere di urgenza']].forEach(([on, s]) => {
      casella(40, y, !!on); T(s, 54, y, 8.5, on ? b : f, C.nero); y -= 13;
    });
    y -= 4;
    if (v.usateMin != null) {
      /* «ne restano» dice le ore DOPO questa richiesta: una cifra sola (correzione dell'Amministrazione, 22/10/2026) */
      y = P(`Contatore ${v.anno}: ${minHm(v.usateMin)} già usate su ${testoTetto(v)}, ne restano ${minHm(v.chiestaMin != null ? v.dopoMin : v.residuoMin)}.${v.oltreMin > 0 ? ` ${minHm(v.oltreMin)} ore vanno oltre le ${minHm(v.tettoMin ?? VISITE_TETTO_MIN)} annue e si recuperano come i permessi brevi (art. 45 c.3).` : ''}`, 40, y, 8.5, f, C.nero, W - 80);
    }
    y = P('Il tempo comprende il viaggio di andata e ritorno dalla sede. Si conserva l’attestazione di presenza del medico o della struttura; come e a chi consegnarla lo dice l’ufficio personale.', 40, y, 7.5, it, C.grigio, W - 80) - 13;
    chiudiSez4(y4);
  } else if (r.tipo === 'supplementari') {
    sezione(4, 'SCELTA DEL LAVORATORE');
    casella(40, y, r.compenso === 'recupero'); T('le ore saranno RECUPERATE: alimentano la BANCA ORE', 54, y, 8.5, r.compenso === 'recupero' ? b : f, C.nero);
    y -= 16;
    casella(40, y, r.compenso === 'paga'); T('chiede che le ore siano PAGATE in busta paga', 54, y, 8.5, r.compenso === 'paga' ? b : f, C.nero);
    y -= 30;
  }

  sezione(5, 'UTILIZZO MONTE ORE');
  const monteEff = r.monte || (r.tipo === 'recupero' ? 'banca_ore' : r.tipo === 'ferie' ? 'ferie' : null);
  const tre = [['Monte ore FERIE', 'ferie'], ['Monte ore PERMESSI RETRIBUITI', 'permessi'], ['Ore di RECUPERO maturate / da maturare', 'banca_ore']];
  tre.forEach(([s, m], k) => { const on = monteEff === m, x = 40 + k * 165; casella(x, y, on); T(s, x + 14, y, 8, on ? b : f, on ? C.nero : C.grigio); });
  if (monteEff && !tre.some(([, m]) => m === monteEff)) { y -= 18; casella(40, y, true); T(`ALTRO MONTE: ${et.monte || monteEff}`, 54, y, 8, b, C.nero); }
  y -= 22;
  /* LA FIRMA DEL DIPENDENTE CHE CHIEDE (22/10/2026, chiesto dall'utente): sul modulo Word era in
     fondo, «Firma del dipendente» accanto a quella del Direttore. Qui sta a destra delle note, prima
     dell'esito: è la firma di chi chiede, non la presa visione dell'esito (che resta in fondo, nel giro
     di carta). Con la firma scansionata la mette l'app, senza resta la riga da firmare a mano. */
  const yNote = y;
  const xf = W - 40 - 170, yl = yNote - 30;
  const dopoNote = P('Note: ' + (r.motivo || '—'), 40, y, 9, f, C.grigio, xf - 20 - 40);
  if (firmaDip) {
    try {
      let img; try { img = await doc.embedPng(firmaDip); } catch { img = await doc.embedJpg(firmaDip); }
      const sc = Math.min(150 / img.width, 34 / img.height);
      pg.drawImage(img, { x: xf + 6, y: yl + 1, width: img.width * sc, height: img.height * sc });
    } catch { /* senza firma grafica resta la riga da firmare */ }
  }
  L_(xf, yl, W - 40, yl, C.nero, 0.7);
  T('Firma del dipendente', xf, yl - 11, 7.5, f, C.tenue);
  y = Math.min(dopoNote, yl - 11) - 22;

  sezione(6, 'ESITO DELLA DIREZIONE');
  const esito = visto ? visto.esito : null;
  [['APPROVATA', 'approvata'], ['NON APPROVATA', 'respinta'], ['APPROVATA CON CONDIZIONI', '']].forEach(([s, e], k) => {
    const on = !!e && esito === e, x = 40 + k * 140; casella(x, y, on);
    T(s, x + 14, y, 8.5, on ? b : f, on ? (e === 'approvata' ? C.verde : C.rosso) : C.grigio);
  });
  y -= 24;
  T('La Direzione, con il nulla osta della Presidenza FORMEDIL PADOVA', 40, y, 8, f, C.tenue);
  if (visto) {
    /* il riquadro tutto verde (o rosso se respinta), con la firma a destra */
    const ok = esito === 'approvata';
    const hh = 62, y0 = y - 10 - hh;
    R_(40, y0, W - 80, hh, { borderColor: ok ? C.verde : C.rosso, borderWidth: 1.2, color: ok ? C.verdeChiaro : C.rossoChiaro });
    T(ok ? 'RICHIESTA APPROVATA' : 'RICHIESTA NON APPROVATA', 54, y0 + hh - 16, 11, b, ok ? C.verde : C.rosso, { sp: 0.8 });
    T(`${visto.nome} — Direttore`, 54, y0 + hh - 30, 10, b, C.nero);
    if (visto.data_ora) T(`Padova, ${visto.data_ora}`, 54, y0 + hh - 42, 8.5, f, C.grigio);
    T(visto.riga || `Visto registrato nell’app Segreteria da ${visto.utente}`, 54, y0 + hh - 53, 7, f, C.tenue);
    if (visto.note) T(taglia(f, 7.5, `Note: ${visto.note}`, W - 80 - 170), 300, y0 + hh - 16, 7.5, f, C.grigio);
    if (firmaByte) {
      try {
        let img; try { img = await doc.embedPng(firmaByte); } catch { img = await doc.embedJpg(firmaByte); }
        const sc = Math.min(110 / img.width, (hh - 22) / img.height);
        pg.drawImage(img, { x: W - 40 - 14 - img.width * sc, y: y0 + 8, width: img.width * sc, height: img.height * sc });
      } catch { /* senza firma grafica il visto vale lo stesso */ }
    }
  } else {
    /* il giro di carta: motivazioni e firme a mano */
    y -= 18;
    T('Motivazioni o condizioni', 40, y, 7.5, b, C.tenue);
    L_(150, y - 2, W - 40, y - 2, C.tenue); y -= 16;
    L_(40, y - 2, W - 40, y - 2, C.tenue);
    y -= 26;
    T('Padova, lì', 40, y + 2, 9, f, C.nero); L_(88, y, 170, y, C.nero, 0.7);
    T(dataIt((r.created_at || '').slice(0, 10)), 92, y + 3, 9, b, C.nero);   /* la data della richiesta (22/10/2026) */
    L_(200, y, 360, y, C.nero, 0.7); T('Firma del Direttore', 200, y - 12, 7.5, f, C.tenue);
    L_(390, y, W - 40, y, C.nero, 0.7); T('Firma del dipendente (presa visione)', 390, y - 12, 7.5, f, C.tenue);
    /* «sempre la mia che richiedo» (terza scansione, 22/10/2026): anche qui la firma di chi chiede, in automatico */
    if (firmaDip) {
      try {
        let img; try { img = await doc.embedPng(firmaDip); } catch { img = await doc.embedJpg(firmaDip); }
        const sc = Math.min(130 / img.width, 30 / img.height);
        pg.drawImage(img, { x: 396, y: y + 1, width: img.width * sc, height: img.height * sc });
      } catch { /* resta la riga */ }
    }
  }

  L_(40, 46, W - 40, 46);
  T(visto ? 'Documento interno: non prende numero di protocollo. La pratica è identificata dal numero di richiesta.'
    : 'Documento interno: non prende numero di protocollo. Si firma e si consegna all’Amministrazione, che ne tiene l’originale.', 40, 34, 7, f, C.tenue);
  T(`${ENTE.nome} · ${ENTE.sotto} · ${ENTE.indirizzo} · tel. ${ENTE.tel} · ${ENTE.email} · ${ENTE.web}`, 40, 24, 6.3, f, C.tenue);
  return salva(doc);
}

/* il testo del saldo per la finestra della richiesta (prima era il ritorno di saldoRichiesta) */
export function testoSaldoRichiesta(s) {
  if (!s) return '';
  const fmt = (min, g) => `${g ? `${g} giorni, ` : ''}${oreCentesimi(min)} h`;
  return `${String(s.nome || '').toLowerCase()} a oggi ${fmt(s.oggiMin, s.oggiG)}${s.registrata ? ' · la richiesta è già registrata' : ` · dopo questa richiesta ${fmt(s.dopoMin, s.dopoG)}`}`;
}

/* ── 5. SALDI di ferie e permessi (02/10/2026) ──
   L'utente vuole un'idea del saldo, come per la banca ore. Le ore SPETTANTI
   non erano agli atti: si scrivono dalla busta paga in s_presenze_spettanze
   (una riga per dipendente, anno e monte) e non si ricavano a stima dal
   contratto. Il GODUTO si conta dalle righe vere di s_presenze_extra con la
   causale del monte, come i monti sindacali: una richiesta approvata ma non
   ancora generata non ha scalato niente, e si mostra a parte.
   saldo = residuo al 1° gennaio + spettanza dell'anno − goduto dell'anno.
   Residuo non scritto = si riporta il saldo calcolato dell'anno prima, se
   l'anno prima ha la sua spettanza; altrimenti si dice che manca. */
/* I monti sono quelli del riquadro «Riposi» della busta paga (agosto 2026):
   FERIE, EX FESTIVITÀ, ROL/PAR. Le ex festività si usano anche a ore
   (l'utente, 02/10/2026), e in busta il «Permesso» registrato in ufficio
   scala proprio le ex festività: nel 2026 di Renato Squizzato il ROL/PAR è
   vuoto e le ex festività godute sono 11 h (9 h di «Permesso» del 2026 più,
   con ogni probabilità, le 2 h del 29/12/2025 passate sul cedolino di gennaio).
   «Festività» NON è un monte: sono i festivi veri (Pasquetta, 2 giugno). */
export const MONTI_SALDO = [
  { monte: 'ferie', nome: 'Ferie', causali: ['Ferie'] },
  { monte: 'ex_festivita', nome: 'Ex festività', causali: ['Ex festività', 'Permesso'] },
  { monte: 'rol', nome: 'ROL / PAR', causali: ['ROL'] },
];
export const CAUSALI_SALDO = MONTI_SALDO.flatMap((m) => m.causali);

export function godutoPerAnno(righe, monte) {
  const causali = (MONTI_SALDO.find((m) => m.monte === monte)?.causali || []).map((c) => c.toLowerCase());
  const per = {};
  for (const r of righe || []) {
    if (!causali.includes(String(r.causale || '').trim().toLowerCase())) continue;
    const anno = Number(String(r.data).slice(0, 4));
    per[anno] = (per[anno] || 0) + (r.ore_min || 0);
  }
  return per;
}

/* spettanze = righe s_presenze_spettanze di UN dipendente e UN monte */
export function saldoMonte(anno, spettanze, godute, profondita = 0) {
  const sp = (spettanze || []).find((s) => Number(s.anno) === Number(anno));
  const goduto = (godute || {})[anno] || 0;
  if (!sp) return { anno, spettanza: null, residuoIniziale: null, residuoDa: null, goduto, saldo: null };
  /* numeric(10,2) arriva dal database come TESTO («9597.60»): senza Number()
     il saldo concatenerebbe le cifre invece di sommarle */
  let residuo = sp.residuo_iniziale_min == null ? null : Number(sp.residuo_iniziale_min);
  let residuoDa = residuo != null ? 'busta-paga' : null;
  if (residuo == null && profondita < 50) {
    const prec = saldoMonte(anno - 1, spettanze, godute, profondita + 1);
    if (prec.saldo != null) { residuo = prec.saldo; residuoDa = 'anno-prima'; }
  }
  return {
    anno, spettanza: Number(sp.spettanza_min), residuoIniziale: residuo, residuoDa, goduto,
    saldo: (residuo ?? 0) + Number(sp.spettanza_min) - goduto,
    fonte: sp.fonte || null,
  };
}

/* «176», «176,5», «176:30», «8.30» → minuti; vuoto → null; non valido → NaN.
   Punto con due cifre = ore e minuti, come nel resto della scheda presenze
   («8.30» sono 8 ore e mezza); la virgola è il decimale («176,5»).
   Con { centesimi: true } — le ore della BUSTA PAGA, scritte in centesimi
   («152,58» = 152 ore e 58 centesimi, non 58 minuti) — anche il punto è
   decimale, e solo i due punti dicono ore e minuti. */
export function oreInMinuti(testo, { centesimi = false } = {}) {
  const t = String(testo ?? '').trim();
  if (!t) return null;
  let m = centesimi ? t.match(/^(\d{1,4}):(\d{2})$/) : t.match(/^(\d{1,4})[:.](\d{2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  /* dalla busta: niente arrotondamento al minuto, o il saldo perde un centesimo
     (106,64 h = 6398,4 minuti); si tengono due decimali di minuto */
  const minDec = (x) => Math.round(x * 60 * 100) / 100;
  if (centesimi && /^-?\d{1,4}([.,]\d{1,2})?$/.test(t)) return minDec(Number(t.replace(',', '.')));
  m = t.match(/^-?\d{1,4}([.,]\d{1,2})?$/);
  if (m) return Math.round(Number(t.replace(',', '.')) * 60);
  m = t.match(/^-(\d{1,4}):(\d{2})$/);
  if (m) return -(Number(m[1]) * 60 + Number(m[2]));
  return NaN;
}

/* minuti → ore in centesimi, come sulla busta paga: 4238 → «70,63» */
export const oreCentesimi = (min) => (Math.round((min || 0) / 60 * 100) / 100).toFixed(2).replace('.', ',');

/* ── 6. Le ore IN GIORNI, sull'orario vero del dipendente (02/10/2026) ──
   Chiesto dall'utente: vedere le ferie anche in giorni. I giorni non sono tutti
   uguali (part-time verticale: lunedì 6 h, martedì-giovedì 8 h) e l'utente ha
   scelto di contarli SUL SUO ORARIO, non a 8 h fisse né col divisore della
   busta. Un giorno = ore della settimana ÷ giorni lavorati nella settimana
   (30 h ÷ 4 = 7,5 h), e si dice anche in settimane piene più il resto, che è
   la lettura che serve quando si prenotano le ferie. */
export const GIORNI_ORARIO = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

/* l'orario in vigore a quella data: la riga con il «dal» più recente non dopo la data */
export function orarioValido(orari, data) {
  return (orari || []).filter((o) => String(o.dal) <= String(data))
    .sort((a, b) => (String(a.dal) < String(b.dal) ? 1 : -1))[0] || null;
}

export function misuraOrario(orario) {
  if (!orario) return null;
  const ore = GIORNI_ORARIO.map((g) => Number(orario[`${g}_min`] || 0));
  const settimana = ore.reduce((t, x) => t + x, 0);
  const giorni = ore.filter((x) => x > 0).length;
  if (!settimana || !giorni) return null;
  return { settimana, giorni, media: settimana / giorni };
}

/* minuti → { giorni, settimane, restoMin } sull'orario; null se l'orario manca */
export function inGiorni(min, orario) {
  const m = misuraOrario(orario);
  if (!m || min == null) return null;
  const segno = min < 0 ? -1 : 1;
  const a = Math.abs(min);
  return {
    giorni: segno * a / m.media,
    settimane: segno * Math.floor(a / m.settimana),
    restoMin: segno * (a % m.settimana),
    media: m.media,
  };
}

const unDecimale = (x) => (Math.round(x * 10) / 10).toFixed(1).replace('.', ',').replace(',0', '');

/* «≈ 13,3 giorni (3 settimane e 10:00 h)»; '' se l'orario manca */
export function testoGiorni(min, orario) {
  const g = inGiorni(min, orario);
  if (!g) return '';
  const n = unDecimale(g.giorni);
  const giorni = `≈ ${n} ${n === '1' || n === '-1' ? 'giorno' : 'giorni'}`;
  if (Math.abs(g.settimane) < 1) return giorni;
  const sett = `${Math.abs(g.settimane)} ${Math.abs(g.settimane) === 1 ? 'settimana' : 'settimane'}`;
  return `${giorni} (${g.settimane < 0 ? '−' : ''}${sett}${g.restoMin ? ` e ${mm2hm(Math.abs(g.restoMin))} h` : ''})`;
}

/* ── 7. TOTALE delle giornate disponibili (02/10/2026) ──
   Chiesto dall'utente: ferie + ex festività in un numero solo. Si sommano i
   soli monti con la spettanza scritta (un monte senza spettanza non ha un
   saldo, e sommarlo come zero sarebbe falso: si dice quali mancano). La banca
   ore resta fuori: sono ore da recuperare, non giornate di ferie.
   «a oggi» = residuo + maturato a mesi conclusi − goduto, come per ogni monte. */
export function totaleSaldi(saldi, mesiConclusi) {
  const con = (saldi || []).filter((x) => x.saldo?.spettanza != null);
  const senza = (saldi || []).filter((x) => x.saldo?.spettanza == null && x.saldo?.goduto).map((x) => x.nome);   /* un monte vuoto (ROL a zero) non si cita */
  if (!con.length) return null;
  const aOggi = (x) => (x.saldo.residuoIniziale ?? 0) + maturatoMesi(x.saldo.spettanza, mesiConclusi) - x.saldo.goduto;
  return {
    nomi: con.map((x) => x.nome),
    senza,
    saldo: con.reduce((t, x) => t + x.saldo.saldo, 0),
    aOggi: mesiConclusi && mesiConclusi < 12 ? con.reduce((t, x) => t + aOggi(x), 0) : null,
  };
}

/* ── 8. Aiuti per le TESSERE dei saldi (variante B, scelta il 02/10/2026) ──
   Il numero grande della tessera è in giorni: «13,3», senza «≈» e senza
   settimane, che stanno nella riga sotto. '' se l'orario manca. */
export function giorniNumero(min, orario) {
  const g = inGiorni(min, orario);
  return g ? unDecimale(g.giorni) : '';
}

/* «7 settimane e 1,5 giorni», «2 settimane», «3 giorni»; '' se l'orario manca */
export function settimaneGiorni(min, orario) {
  const m = misuraOrario(orario);
  if (!m || min == null) return '';
  const giorni = Math.abs(min) / m.media;
  const sett = Math.floor(giorni / m.giorni + 1e-9);
  const resto = Math.round((giorni - sett * m.giorni) * 10) / 10;
  const r = resto ? `${unDecimale(resto)} ${resto === 1 ? 'giorno' : 'giorni'}` : '';
  if (!sett) return r || '0 giorni';
  const sTxt = `${sett} ${sett === 1 ? 'settimana' : 'settimane'}`;
  return `${min < 0 ? '−' : ''}${sTxt}${r ? ` e ${r}` : ''}`;
}

/* ── 9. Calendario, inserimento unico, riscontro con la busta, scadenze (02/10/2026) ──
   Dopo il confronto con 20 buste paga l'utente ha approvato tutte le proposte:
   gli errori trovati nascevano (a) dalle ferie scritte nella griglia ma non in
   banca ore, (b) da festivi registrati come ferie, (c) dai giorni generati a
   8 ore dal lunedì al venerdì anche per chi ha un altro orario. */

/* Pasqua (algoritmo anonimo gregoriano) → 'aaaa-mm-gg' */
export function pasqua(anno) {
  const a = anno % 19; const b = Math.floor(anno / 100); const c = anno % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31); const giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
}

const isoDi = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* I festivi in cui non si lavora: nazionali, Pasqua e Pasquetta, il patrono di
   Padova (Sant'Antonio, 13 giugno). Il 4 novembre NON c'è: in busta è una
   «festività non goduta» pagata, ma si lavora. */
export function festivi(anno) {
  const p = pasqua(anno);
  const lun = new Date(`${p}T12:00`); lun.setDate(lun.getDate() + 1);
  return new Map([
    [`${anno}-01-01`, 'Capodanno'], [`${anno}-01-06`, 'Epifania'],
    [p, 'Pasqua'], [isoDi(lun), 'Lunedì dell’Angelo'],
    [`${anno}-04-25`, 'Liberazione'], [`${anno}-05-01`, 'Festa del lavoro'],
    [`${anno}-06-02`, 'Festa della Repubblica'], [`${anno}-06-13`, 'Sant’Antonio, patrono di Padova'],
    [`${anno}-08-15`, 'Ferragosto'], [`${anno}-11-01`, 'Ognissanti'],
    /* festa nazionale dal 2026 (L. 8 ottobre 2025, n. 151, art. 1) */
    ...(anno >= 2026 ? [[`${anno}-10-04`, 'San Francesco']] : []),
    [`${anno}-12-08`, 'Immacolata'], [`${anno}-12-25`, 'Natale'], [`${anno}-12-26`, 'Santo Stefano'],
  ]);
}
const cacheFestivi = new Map();
export function festivoDi(iso) {
  const anno = Number(String(iso).slice(0, 4));
  if (!cacheFestivi.has(anno)) cacheFestivi.set(anno, festivi(anno));
  return cacheFestivi.get(anno).get(String(iso).slice(0, 10)) || null;
}

/* minuti di lavoro previsti in quel giorno dall'orario (null se l'orario manca) */
export function oreOrarioGiorno(orario, iso) {
  if (!misuraOrario(orario)) return null;
  const dow = new Date(`${String(iso).slice(0, 10)}T12:00`).getDay();   /* 0 = domenica */
  return Number(orario[`${GIORNI_ORARIO[(dow + 6) % 7]}_min`] || 0);
}

/* I giorni da generare per una richiesta approvata, sull'orario vero: le ore di
   ogni giorno sono quelle dell'orario; i festivi e i giorni di riposo si saltano
   e si dice perché. Senza orario: lunedì-venerdì a 8 ore, come prima. */
export function giorniDaGenerare(da, a, orario) {
  const out = [];
  const fine = a || da;
  for (let d = new Date(`${da}T12:00`); isoDi(d) <= fine; d.setDate(d.getDate() + 1)) {
    const iso = isoDi(d);
    const festa = festivoDi(iso);
    const dow = d.getDay();
    const ore = orario && misuraOrario(orario) ? oreOrarioGiorno(orario, iso) : (dow === 0 || dow === 6 ? 0 : 480);
    if (festa) out.push({ data: iso, ore_min: 0, salta: `festivo (${festa})` });
    else if (!ore) out.push({ data: iso, ore_min: 0, salta: 'giorno di riposo' });
    else out.push({ data: iso, ore_min: ore, salta: null });
  }
  return out;
}

/* La causale di banca ore che corrisponde alla nota scritta nella griglia.
   I permessi sindacali e le riunioni non c'entrano: sono ripartizioni o
   dettaglio, con i loro monti. «FERIE ex festività» sono ex festività. */
export function causaleDaNota(nota) {
  const n = String(nota || '').trim().toLowerCase();
  if (!n || /sindacal|\brsu\b/.test(n)) return null;
  if (/^ferie\b.*ex[ -]?festivit/.test(n) || /^ex[ -]?festivit/.test(n)) return 'Ex festività';
  if (/^ferie\b/.test(n)) return 'Ferie';
  if (/^festivit/.test(n)) return 'Festività';
  if (/^visit[ae] medic/.test(n)) return 'Visita medica';
  if (/^permess/.test(n)) return 'Permesso';
  if (/^malattia\b/.test(n)) return 'Malattia';
  if (/^recupero\b/.test(n)) return 'Recupero';
  if (/^rol\b/.test(n)) return 'ROL';
  if (/^sciopero\b/.test(n)) return 'Sciopero';
  return null;
}

/* le causali che scalano un saldo (un monte o la banca ore) e quindi vanno sia
   nella griglia sia in banca ore. Malattia e festività stanno nella sola griglia:
   non scalano niente, e pretenderle in banca ore darebbe solo falsi allarmi.
   SCIOPERO (27/11/2026, chiesto dall'utente) non scala un monte ma è una
   trattenuta in busta: l'Amministrazione deve conoscerne le ore, quindi sta in
   tutte e due come le altre assenze. */
export const CAUSALI_ASSENZA_GIORNO = ['Ferie', 'Ex festività', 'Permesso', 'ROL', 'Recupero', 'Visita medica', 'Sciopero'];
export const CAUSALI_NON_SU_FESTIVO = ['Ferie', 'Ex festività', 'Permesso', 'ROL', 'Visita medica'];

/* Le incongruenze di un mese fra griglia presenze e banca ore.
   'manca-movimento'  la griglia dice un'assenza, la banca ore no (con le ore
                      proposte dall'orario se la giornata è intera)
   'manca-griglia'    la banca ore ha un'assenza, la griglia di quel giorno no
   'su-festivo'       ferie/ex festività/permesso registrati su un festivo
   'su-riposo'        … su un giorno di riposo dell'orario
   Si segnalano e basta: decide la persona. */
export function incongruenzeMese({ presenze, extra, orario }) {
  const out = [];
  const perGiorno = {};
  for (const p of presenze || []) (perGiorno[p.data] = perGiorno[p.data] || []).push(p);
  const extraGiorno = {};
  for (const e of extra || []) (extraGiorno[e.data] = extraGiorno[e.data] || []).push(e);
  for (const [data, righe] of Object.entries(perGiorno)) {
    for (const p of righe) {
      const causale = causaleDaNota(p.note);
      if (!causale || !CAUSALI_ASSENZA_GIORNO.includes(causale)) continue;
      const ha = (extraGiorno[data] || []).some((e) => String(e.causale).toLowerCase() === causale.toLowerCase());
      if (ha) continue;
      const intera = !(p.tot_min > 0) && !righe.some((q) => q !== p && q.tot_min > 0);
      const ore = intera ? oreOrarioGiorno(orario, data) : null;
      out.push({ data, tipo: 'manca-movimento', causale, ore_min: ore || null,
        testo: `nella griglia «${p.note}», in banca ore manca «${causale}»` });
    }
  }
  for (const e of extra || []) {
    if (!CAUSALI_ASSENZA_GIORNO.includes(e.causale)) continue;
    const righe = perGiorno[e.data] || [];
    const coerente = righe.some((p) => (causaleDaNota(p.note) || '').toLowerCase() === String(e.causale).toLowerCase());
    if (!righe.length) out.push({ data: e.data, tipo: 'manca-griglia', causale: e.causale, id: e.id, testo: `in banca ore «${e.causale}», nella griglia nessuna riga` });
    else if (!coerente && !['Recupero', 'Permesso'].includes(e.causale)) {
      out.push({ data: e.data, tipo: 'manca-griglia', causale: e.causale, id: e.id, testo: `in banca ore «${e.causale}», la griglia dice «${righe.map((p) => p.note || mm2hm(p.tot_min || 0)).join(', ')}»` });
    }
    if (CAUSALI_NON_SU_FESTIVO.includes(e.causale)) {
      const festa = festivoDi(e.data);
      if (festa) out.push({ data: e.data, tipo: 'su-festivo', causale: e.causale, id: e.id, testo: `«${e.causale}» su un festivo (${festa}): in busta è festività goduta` });
      else if (oreOrarioGiorno(orario, e.data) === 0) out.push({ data: e.data, tipo: 'su-riposo', causale: e.causale, id: e.id, testo: `«${e.causale}» su un giorno di riposo dell'orario` });
    }
  }
  return out.sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : 0));
}

/* Il maturato COME LA BUSTA: una quota al mese arrotondata al centesimo
   (ferie 160 h → 13,33 h; ex festività 26,68 h → 2,22 h), conguaglio a
   dicembre. Così il saldo a fine mese coincide col cedolino (agosto 2026:
   106,64 e 17,76, non 106,67 e 17,79). */
export function maturatoMesi(spettanzaMin, mesi) {
  if (spettanzaMin == null) return 0;
  const s = Number(spettanzaMin);
  if (mesi >= 12) return s;
  if (mesi <= 0) return 0;
  const quotaOre = Math.round((s / 60 / 12) * 100) / 100;
  return Math.round(quotaOre * mesi * 60 * 100) / 100;
}

/* goduto di un monte dall'inizio dell'anno alla fine del mese indicato (1-12) */
export function godutoFinoAlMese(righe, monte, anno, mese) {
  const causali = (MONTI_SALDO.find((m) => m.monte === monte)?.causali || []).map((c) => c.toLowerCase());
  const fine = `${anno}-${String(mese).padStart(2, '0')}-31`;
  return (righe || []).filter((r) => String(r.data) >= `${anno}-01-01` && String(r.data) <= fine
    && causali.includes(String(r.causale || '').trim().toLowerCase())).reduce((t, r) => t + (r.ore_min || 0), 0);
}

/* il saldo di un monte a fine mese, come il «RESIDUO TOT.» della busta di quel mese */
export function saldoAlMese(spettanze, righe, monte, anno, mese) {
  const godute = godutoPerAnno(righe, monte);
  const s = saldoMonte(anno, spettanze, godute);
  if (s.spettanza == null) return null;
  const goduto = godutoFinoAlMese(righe, monte, anno, mese);
  return { residuoIniziale: s.residuoIniziale, maturato: maturatoMesi(s.spettanza, mese), goduto,
    residuo: (s.residuoIniziale ?? 0) + maturatoMesi(s.spettanza, mese) - goduto };
}

/* I SALDI A UNA DATA (23/12/2026, chiesto dalla segreteria per confrontarli col
   prospetto dell'Amministrazione «residui al 30 novembre»). */

/* mesi maturati alla data: quello in corso conta solo se la data è il suo ultimo giorno */
export function mesiConclusiAl(iso) {
  const [a, m, g] = String(iso).split('-').map(Number);
  return g === new Date(Date.UTC(a, m, 0)).getUTCDate() ? m : m - 1;
}

/* spettanze = righe di UN monte. «goduto» si ferma alla data; «dopo» sono le ore
   già registrate nello stesso anno dopo la data, che qui non si tolgono */
export function saldoAData(spettanze, righe, monte, iso) {
  const anno = Number(String(iso).slice(0, 4));
  const s = saldoMonte(anno, spettanze, godutoPerAnno(righe, monte));
  const goduto = godutoPerAnno((righe || []).filter((r) => String(r.data) <= iso), monte)[anno] || 0;
  const maturato = maturatoMesi(s.spettanza, mesiConclusiAl(iso));
  return { ...s, goduto, dopo: s.goduto - goduto, maturato,
    saldo: s.spettanza == null ? null : (s.residuoIniziale ?? 0) + maturato - goduto };
}

/* la banca ore com'era alla data: una partita chiusa era ancora aperta se il recupero
   (recuperato_il) è venuto dopo. Le chiuse senza data non si possono collocare: fuori dal
   conto. Le ore da pagare sono solo quelle ancora aperte adesso: la data del pagamento non c'è. */
export function bancaAData(righe, iso) {
  const r = { supplementari: 0, recuperi: 0, pagate: 0, saldo: 0 };
  for (const e of righe || []) {
    if (String(e.data) > iso) continue;
    const c = String(e.causale || '').toLowerCase();
    const min = e.ore_min || 0;
    const aperta = !e.chiuso || (!!e.recuperato_il && String(e.recuperato_il) > iso);
    if (/suppl|straord/.test(c)) {
      if (e.pagato) { if (!e.chiuso) r.pagate += min; }
      else if (aperta) r.supplementari += min;
    } else if (/recupero/.test(c) && aperta) r.recuperi += min;
  }
  r.saldo = r.supplementari - r.recuperi;
  return r;
}

/* RISCONTRO con la busta: per ogni mese scritto dalla busta (goduto «A.C.» e,
   se c'è, «RESIDUO TOT.») le stesse cifre secondo l'app e la differenza.
   busta = righe s_presenze_busta di un dipendente; spettanze e righe come sopra. */
export function riscontroBusta(busta, spettanze, righe) {
  return (busta || []).map((b) => {
    const app = godutoFinoAlMese(righe, b.monte, b.anno, b.mese);
    const sp = (spettanze || []).filter((s) => s.monte === b.monte);
    const sal = saldoAlMese(sp, righe, b.monte, b.anno, b.mese);
    const godBusta = Number(b.goduto_ac_min);
    const resBusta = b.residuo_tot_min == null ? null : Number(b.residuo_tot_min);
    const diffGoduto = Math.round((app - godBusta) * 100) / 100;
    const diffResiduo = resBusta == null || !sal ? null : Math.round((sal.residuo - resBusta) * 100) / 100;
    /* un centesimo d'ora è 0,6 minuti: sotto, è arrotondamento */
    const ok = Math.abs(diffGoduto) < 0.6 && (diffResiduo == null || Math.abs(diffResiduo) < 0.6);
    return { ...b, godutoApp: app, godutoBusta: godBusta, diffGoduto, residuoApp: sal ? sal.residuo : null, residuoBusta: resBusta, diffResiduo, ok };
  }).sort((x, y) => (x.anno - y.anno) || (x.mese - y.mese) || String(x.monte).localeCompare(String(y.monte)));
}

/* SCADENZE delle ferie (d.lgs. 66/2003, art. 10): quelle maturate in un anno si
   godono entro il 30 giugno del secondo anno dopo. Le ferie godute consumano
   prima il residuo degli anni prima (come la busta, che azzera prima il
   «RESIDUO A.P.»). Il residuo al 1° gennaio si considera tutto dell'anno prima:
   la busta non dice da quale anno venga. */
export function scadenzeFerie(s, anno) {
  if (!s || s.spettanza == null) return [];
  const residuo = Math.max(0, s.residuoIniziale ?? 0);
  const restoVecchio = Math.max(0, residuo - s.goduto);
  const restoNuovo = Math.max(0, s.saldo - restoVecchio);
  const out = [];
  if (restoVecchio > 0) out.push({ ore_min: restoVecchio, origine: anno - 1, scadenza: `${anno + 1}-06-30` });
  if (restoNuovo > 0) out.push({ ore_min: restoNuovo, origine: anno, scadenza: `${anno + 2}-06-30` });
  return out;
}

/* la firma del dipendente nel foglio presenze (30/11/2026): a destra, riga e «Firma del
   dipendente» come nel modulo ferie; sopra la riga l'immagine, se c'è */
/* occupa 49 punti; se ne riservano 60 nel calcolo dell'altezza delle righe, che è approssimato:
   con 52 i saldi di novembre (3 monti) finivano a pagina 2 per 4 punti */
const ALTEZZA_FIRMA = 60;
function sezioneFirma(c, firmaImg) {
  c.serve(49);
  const xf = DX - 170, yl = c.stato.y - 28;
  if (firmaImg) {
    const sc = Math.min(150 / firmaImg.width, 34 / firmaImg.height);
    c.stato.pagina.drawImage(firmaImg, { x: xf + 6, y: yl + 1, width: firmaImg.width * sc, height: firmaImg.height * sc });
  }
  c.stato.pagina.drawLine({ start: { x: xf, y: yl }, end: { x: DX, y: yl }, thickness: 0.7, color: c.nero });
  c.stato.pagina.drawText('Firma del dipendente', { x: xf, y: yl - 11, size: 7.5, font: c.font, color: c.grigio });
  c.stato.y = yl - 11 - 10;
}

/* i saldi a fine mese nel foglio presenze: «saldi» = [{ nome, residuo_min, giorni }] */
function sezioneSaldi(c, titolo, saldi) {
  if (!(saldi || []).length) return;
  c.serve(40 + saldi.length * 14);
  c.scrivi(titolo, c.bold, 10, c.nero);
  c.stato.y -= 2;
  for (const x of saldi) {
    c.serve(14);
    c.stato.pagina.drawText(x.nome, { x: SX + 6, y: c.stato.y, size: 9, font: c.font, color: c.nero });
    const v = `${oreCentesimi(x.residuo_min)} h${x.giorni ? `  (≈ ${x.giorni} giorni)` : ''}`;
    c.stato.pagina.drawText(v.replace('≈', '~'), { x: DX - 8 - c.bold.widthOfTextAtSize(v.replace('≈', '~'), 9), y: c.stato.y, size: 9, font: c.bold, color: c.nero });
    c.stato.pagina.drawLine({ start: { x: SX, y: c.stato.y - 4 }, end: { x: DX, y: c.stato.y - 4 }, thickness: 0.4, color: c.grigioChiaro });
    c.stato.y -= 14;
  }
  c.scrivi('Da confrontare col «RESIDUO TOT.» del riquadro «Riposi» della busta dello stesso mese.', c.italic, 7.5, c.grigio);
}


/* ── 6. RECUPERO: da quali ore si scala (19/10/2026) ──
   Dai due rilievi del Direttore sulla richiesta n° 3: «manca il riferimento a
   quando sono maturate le ore da scalare, oppure l'ammontare della banca ore».
   Il vecchio modulo di carta lo scriveva a mano («ID 1207 un'ora effettuata il
   16.02.2026»), l'app no. Ora la richiesta porta una FOTOGRAFIA delle righe di
   ore supplementari da cui si recupera e del saldo (colonne banca_righe e
   banca_saldo_prima_min): sta sulla richiesta perché il Direttore e
   l'Amministrazione le tabelle delle presenze non le leggono.
   banca_righe null = mai scelte; [] = scelto di non collegarne nessuna
   (recupero anticipato di ore «da effettuarsi», come prevedeva il modulo). */

const eSupplCausale = (c) => /suppl|straord/i.test(String(c || ''));
const eRecuperoCausale = (c) => /recupero/i.test(String(c || ''));
export const minutiRichiesta = (r) => (r?.ore != null && r.ore !== '' ? Math.round(Number(r.ore) * 60) : null);

/* le ore supplementari ancora da recuperare, dalla più vecchia: aperte e non pagate */
export function righeDaRecuperare(aperte) {
  return (aperte || [])
    .filter((e) => !e.chiuso && !e.pagato && eSupplCausale(e.causale) && (e.ore_min || 0) > 0)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)) || (a.id || 0) - (b.id || 0));
}

/* proposta: le più vecchie, finché coprono le ore chieste (si scala prima ciò che è maturato prima) */
export function proponiRighe(righe, minuti) {
  const ids = [];
  let coperti = 0;
  for (const e of righe || []) {
    if (minuti != null && coperti >= minuti) break;
    ids.push(e.id);
    coperti += e.ore_min || 0;
  }
  return ids;
}

/* Il saldo della banca ore PRIMA di questa richiesta. Se il recupero è già
   stato scritto a mano in banca ore (succede: il 19/10/2026 la riga 1283 è
   nata prima del nulla osta), quella riga non si conta, altrimenti il «prima»
   sarebbe già il «dopo». Si escludono i recuperi aperti nei giorni della
   richiesta che non appartengono a un'altra richiesta. */
export function saldoPrimaDellaRichiesta(aperte, r) {
  const da = r.data_inizio; const a = r.data_fine || r.data_inizio;
  let saldo = 0;
  for (const e of aperte || []) {
    if (e.chiuso) continue;
    if (eSupplCausale(e.causale)) { if (!e.pagato) saldo += e.ore_min || 0; continue; }
    if (!eRecuperoCausale(e.causale)) continue;
    const altra = String(e.note || '').match(/Richiesta n° (\d+)/);
    const suoGiorno = e.data >= da && e.data <= a;
    if (altra ? Number(altra[1]) === Number(r.id) : suoGiorno) continue;
    saldo -= e.ore_min || 0;
  }
  return saldo;
}

export function fotografiaBanca(righe, ids, saldoPrimaMin) {
  const scelte = (righe || []).filter((e) => (ids || []).includes(e.id));
  return {
    banca_righe: scelte.map((e) => ({ id: e.id, data: e.data, ore_min: e.ore_min || 0, note: e.note || null })),
    banca_saldo_prima_min: Math.round(saldoPrimaMin || 0),
    banca_fotografia_il: new Date().toISOString(),
  };
}

/* quello che si legge sulla richiesta, nel PDF, nella mail e nella pagina
   dell'Amministrazione: tutto dalla fotografia, niente letture */
export function bancaRichiesta(r) {
  if (!r || r.tipo !== 'recupero') return null;
  const chiesti = minutiRichiesta(r);
  if (r.banca_righe == null) return { scelte: false, chiesti, righe: [], coperti: 0, prima: null, dopo: null };
  const righe = r.banca_righe || [];
  const coperti = righe.reduce((t, e) => t + (e.ore_min || 0), 0);
  const prima = r.banca_saldo_prima_min ?? null;
  return { scelte: true, chiesti, righe, coperti, prima, dopo: prima != null && chiesti != null ? prima - chiesti : null };
}

const corta = (t, n = 70) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export function righeTestoBanca(b) {
  if (!b) return [];
  if (!b.scelte) return ['⚠ La richiesta non dice da quali ore supplementari si recupera.'];
  const out = [];
  if (b.prima != null) out.push(`Banca ore da recuperare: prima di questa richiesta ${mm2hm(b.prima)}${b.dopo != null ? `, dopo ${mm2hm(b.dopo)}` : ''}`);
  if (!b.righe.length) out.push('Recupero anticipato: nessuna ora supplementare da recuperare collegata (le ore si maturano dopo).');
  for (const e of b.righe) out.push(`Si scalano le ore supplementari del ${dataIt(e.data)}: ${mm2hm(e.ore_min)} (riga ${e.id})${e.note ? ` — «${corta(e.note)}»` : ''}`);
  if (b.righe.length && b.chiesti != null && b.coperti !== b.chiesti) {
    out.push(b.coperti < b.chiesti
      ? `⚠ Le righe scelte coprono ${mm2hm(b.coperti)} su ${mm2hm(b.chiesti)}: il resto è un recupero anticipato.`
      : `Le righe scelte valgono ${mm2hm(b.coperti)}, il recupero ${mm2hm(b.chiesti)}: ne resta una parte da recuperare.`);
  }
  return out;
}

/* A recupero registrato si chiudono le partite, come in Access («ID 1248+1246»):
   solo se le righe collegate sono ancora aperte e coprono esattamente le ore
   del recupero. Altrimenti si lascia tutto aperto: il saldo resta giusto lo
   stesso, perché si calcola sulle righe aperte. */
export function chiusuraRecupero(minutiRecupero, collegateOra) {
  const righe = collegateOra || [];
  if (!righe.length) return { chiudi: false, motivo: 'nessuna riga collegata' };
  if (righe.some((e) => e.chiuso || e.pagato)) return { chiudi: false, motivo: 'una delle righe collegate non è più aperta' };
  const tot = righe.reduce((t, e) => t + (e.ore_min || 0), 0);
  if (tot !== minutiRecupero) return { chiudi: false, motivo: `le righe collegate valgono ${mm2hm(tot)}, il recupero ${mm2hm(minutiRecupero)}` };
  return { chiudi: true, motivo: null };
}

/* Le righe di banca ore nate da una richiesta: la nota comincia con «Richiesta n° N»
   seguito da qualcosa che non è una cifra (la n° 4 non deve prendere la n° 45).
   Serve a «Non usata» (27/11/2026) per togliere le righe già generate. */
export function righeDellaRichiesta(righe, id) {
  const sua = new RegExp(`Richiesta n° ${Number(id)}(\\D|$)`);
  return (righe || []).filter((e) => sua.test(e.note || ''));
}

export const notaRecupero = (r) => `Richiesta n° ${r.id}${(r.banca_righe || []).length ? ` — recupera ID ${r.banca_righe.map((e) => e.id).join('+')}` : ''}`;

/* ── 7. La riga «di cui» del permesso sindacale a ore (19/10/2026) ──
   «Genera le righe» scrive nella griglia una riga col nome della causale in
   maiuscolo. Per il permesso sindacale RSU e la riunione sindacale chiesti A ORE
   (un giorno solo, ore scritte) quella riga è la quota «di cui» della giornata
   (regola del 24/09): si mostra e non si somma. Le ore le scriveva poi la
   segreteria a mano (22/09 e 24/09/2026, mezzo minuto dopo): ora le scrive l'app.
   Per tutte le altre causali la riga resta a zero: «PERMESSO» o «RECUPERO» con
   delle ore verrebbero SOMMATE come lavorate. */
export const CAUSALI_DI_CUI = ['Permesso sindacale RSU', 'Riunione sindacale'];
export const totaleRigaGenerata = (causale, oreMin, aOre) =>
  (aOre && CAUSALI_DI_CUI.includes(causale) ? oreMin : 0);

/* ── 8. Il permesso per VISITA MEDICA (22/10/2026, chiesto dall'utente dopo la ricerca RSU) ──
   CCNL Formazione Professionale 2024-2027, art. 45 c.4 (pag. 52 del testo ufficiale in
   3_RISORSE/Normativa): le visite specialistiche e gli esami clinici e di controllo prescritti
   dal SSN o in strutture convenzionate che, per comprovati motivi, non si possono fare fuori
   orario hanno un permesso retribuito per il tempo necessario e il viaggio di andata e ritorno
   dalla sede; «per le ore eventualmente impiegate oltre le 18 annuali» si usa il recupero del
   comma 3 (entro il mese successivo, altrimenti trattenuta o banca ore), e questi permessi non
   stanno nel tetto di 36 ore del comma 1. Quindi è un CONTATORE A PARTE: non scala ferie, ex
   festività, permessi né banca ore. Si conta per anno solare dalle righe vere di banca ore con
   la causale «Visita medica». Superate le 18 ore non si blocca niente: le ore in più diventano
   un «Recupero» in banca ore, che la segreteria può poi trattare diversamente. */
export const CAUSALE_VISITA = 'Visita medica';
export const VISITE_TETTO_MIN = 18 * 60;
/* IL PART-TIME (22/10/2026, deciso dall'utente: «deve essere riproporzionato al part-time»): il tetto è
   18 ore per chi fa il tempo pieno, che per il CCNL è di 36 ore settimanali (Titolo «Orario», premessa).
   Per il part-time si riproporziona sull'orario settimanale: 30 ore su 36 → 15 ore l'anno. L'art. 45 non
   lo dice per le visite; il principio è quello dell'art. 23 c.10 («fatto salvo il rapporto proporzionale»).
   L'orario è quello della persona alla data (s_presenze_orari); senza orario vale il tetto pieno. */
export const SETTIMANA_PIENA_MIN = 36 * 60;
export function tettoVisite(orario) {
  const m = misuraOrario(orario);
  if (!m) return { tettoMin: VISITE_TETTO_MIN, settimanaMin: null };
  return { tettoMin: Math.round(VISITE_TETTO_MIN * Math.min(1, m.settimana / SETTIMANA_PIENA_MIN)), settimanaMin: m.settimana };
}
/* «15:00 (18 ore in proporzione all'orario di 30:00 su 36:00 settimanali)», oppure «18:00» */
export function testoTetto(v) {
  const t = mm2hm(v?.tettoMin ?? VISITE_TETTO_MIN);
  return v?.settimanaMin && v.settimanaMin < SETTIMANA_PIENA_MIN
    ? `${t} (18 ore in proporzione all’orario di ${mm2hm(v.settimanaMin)} su 36:00 settimanali)` : t;
}

/* righe = s_presenze_extra del dipendente (si filtrano qui causale e anno); chiestaMin = minuti della richiesta;
   tetto = il risultato di tettoVisite (vuoto = tempo pieno) */
export function contatoreVisite(righe, anno, chiestaMin, tetto = {}) {
  const tettoMin = tetto.tettoMin ?? VISITE_TETTO_MIN;
  const usate = (righe || [])
    .filter((e) => String(e.causale || '').trim().toLowerCase() === CAUSALE_VISITA.toLowerCase()
      && Number(String(e.data || '').slice(0, 4)) === Number(anno))
    .reduce((t, e) => t + (e.ore_min || 0), 0);
  const residuo = Math.max(0, tettoMin - usate);
  const chiesta = chiestaMin != null ? Math.max(0, Math.round(chiestaMin)) : null;
  const dentro = chiesta != null ? Math.min(chiesta, residuo) : null;
  return { anno: Number(anno), tettoMin, settimanaMin: tetto.settimanaMin ?? null, usateMin: usate, residuoMin: residuo,
    chiestaMin: chiesta, dentroMin: dentro, oltreMin: chiesta != null ? chiesta - dentro : null,
    dopoMin: dentro != null ? residuo - dentro : null };
}

/* le righe di banca ore dei giorni: prima le ore che stanno nel tetto dell'anno, il resto «Recupero» */
export function ripartisciVisita(giorni, dentroMin) {
  let resta = Math.max(0, dentroMin || 0);
  const out = [];
  for (const g of giorni || []) {
    const dentro = Math.min(g.ore_min || 0, resta);
    resta -= dentro;
    if (dentro > 0) out.push({ data: g.data, causale: CAUSALE_VISITA, ore_min: dentro });
    if ((g.ore_min || 0) - dentro > 0) out.push({ data: g.data, causale: 'Recupero', ore_min: (g.ore_min || 0) - dentro });
  }
  return out;
}

/* quello che si legge sulla richiesta, nel PDF, nella mail e nella pagina dell'Amministrazione:
   tutto dalla fotografia r.visita_foto, niente letture */
export function righeTestoVisita(v) {
  if (!v) return [];
  const out = [];
  out.push(`Dichiara che la visita è per sé: ${v.per_se ? 'sì' : 'NO'}; prescritta dal SSN o in struttura convenzionata: ${v.ssn ? 'sì' : 'NO'}; non si può fare fuori orario: ${v.fuori_orario_no ? 'sì' : 'NO'}${v.urgente ? '; prescrizione urgente' : ''}.`);
  if (v.usateMin != null) {
    out.push(`Visite mediche nel ${v.anno}: ${mm2hm(v.usateMin)} già usate su ${testoTetto(v)}, ne restano ${mm2hm(v.residuoMin)}${v.chiestaMin != null ? `; dopo questa richiesta ${mm2hm(v.dopoMin)}` : ''}.`);
    if (v.oltreMin > 0) out.push(`⚠ ${mm2hm(v.oltreMin)} ore vanno oltre le ${mm2hm(v.tettoMin ?? VISITE_TETTO_MIN)} annue: si recuperano come i permessi brevi (art. 45 c.3, entro il mese successivo), in banca ore come «Recupero».`);
    if (v.oltreMin > 0 && v.urgente) out.push('La prescrizione è urgente: il CCNL dice che le prescrizioni urgenti «non sono soggette a limitazioni». Come si contano lo dice l’ufficio personale.');
  } else out.push('⚠ Il contatore delle ore di visita non si è letto: va ricontrollato prima di generare le righe.');
  return out;
}
