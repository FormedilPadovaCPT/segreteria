/* ============================================================
   PIANO FERIE INDIVIDUALE: i conti e il modulo da consegnare.

   Il modulo è l'«Allegato 2» della lettera della Direzione del 21/12/2026,
   con le stesse sezioni (A situazione, B ferie oltre le chiusure, C rientro
   degli arretrati, D esigenze). Le chiusure dell'ente non sono nel modulo:
   stanno in un foglio a parte, perché lì si sceglie solo da quale monte scalarle.
   Qui niente letture dal database: funzioni pure e PDF, provate con node.
   ============================================================ */
import { apriCarta } from './segnalazioni-doc.js';
import { dataIt, testoPdf } from './comune.js';
import { giorniDaGenerare, saldoAData, CAUSALI_SALDO, MONTI_SALDO, oreCentesimi } from './presenze-doc.js';

export const MONTI_PIANO = [
  { monte: 'ex_festivita', nome: 'Ex festività', causale: 'Ex festività' },
  { monte: 'ferie', nome: 'Ferie', causale: 'Ferie' },
];
const causaleDi = (monte) => MONTI_PIANO.find((m) => m.monte === monte)?.causale || 'Ferie';

/* i periodi del piano → giorni di lavoro con ore e monte; chiusure prima, poi le richieste */
export function giorniDelPiano(piano, config, orario) {
  const periodi = [
    ...(config.chiusure || []).map((c) => ({ ...c, tipo: 'chiusura', monte: monteChiusura(piano, c.dal) })),
    ...(piano.richieste || []).filter((r) => r.dal).map((r) => ({ ...r, al: r.al || r.dal, tipo: 'richiesta' })),
  ];
  return periodi.flatMap((p) => giorniDaGenerare(p.dal, p.al, orario).filter((g) => !g.salta)
    .map((g) => ({ data: g.data, ore_min: g.ore_min, monte: p.monte, tipo: p.tipo })))
    .sort((a, b) => (a.data < b.data ? -1 : 1));
}
export function monteChiusura(piano, dal) {
  return (piano.chiusure || []).find((c) => c.dal === dal)?.monte || 'ex_festivita';
}

/* che cosa non va: un elenco di frasi, vuoto se il piano è a posto */
export function controllaPiano(piano, config, orario) {
  const out = [];
  for (const r of piano.richieste || []) {
    if (!r.dal) { out.push('C’è una riga senza la data di inizio.'); continue; }
    if (r.al && r.al < r.dal) out.push(`${dataIt(r.dal)}: la data di fine viene prima dell’inizio.`);
    if (String(r.dal).slice(0, 4) !== String(piano.anno) || String(r.al || r.dal).slice(0, 4) !== String(piano.anno)) out.push(`${dataIt(r.dal)}: il periodo non è nel ${piano.anno}.`);
  }
  if (out.length) return out;
  const visti = new Set();
  for (const g of giorniDelPiano(piano, config, orario)) {
    if (visti.has(g.data)) out.push(`${dataIt(g.data)} è in due periodi.`);
    visti.add(g.data);
  }
  return out;
}

/* I SALDI COL PIANO: alle righe già registrate si aggiungono i giorni del piano che
   non ci sono ancora. «scoperti» = i giorni in cui un monte andrebbe sotto zero. */
export function proiezione({ piano, config, orario, spettanze, righe }) {
  const registrati = new Map((righe || []).filter((r) => CAUSALI_SALDO.includes(r.causale)).map((r) => [r.data, r]));
  const giorni = giorniDelPiano(piano, config, orario);
  const tutte = [...(righe || []), ...giorni.filter((g) => !registrati.has(g.data)).map((g) => ({ data: g.data, causale: causaleDi(g.monte), ore_min: g.ore_min }))];
  const saldo = (monte, iso) => saldoAData((spettanze || []).filter((s) => s.monte === monte), tutte, monte, iso).saldo;
  const scoperti = [];
  for (const g of giorni) {
    const s = saldo(g.monte, g.data);
    if (s != null && s < -0.6 && !scoperti.some((x) => x.monte === g.monte)) scoperti.push({ data: g.data, monte: g.monte, saldo: s });
  }
  /* registrati con una causale diversa da quella scelta nel piano */
  const diversi = giorni.filter((g) => registrati.has(g.data) && registrati.get(g.data).causale !== causaleDi(g.monte)).map((g) => ({ ...g, causale: registrati.get(g.data).causale }));
  return { giorni, scoperti, diversi, daRegistrare: giorni.filter((g) => g.tipo === 'chiusura' && !registrati.has(g.data)),
    saldi: [config.smaltire_entro, `${piano.anno}-12-31`].filter(Boolean).map((al) => ({ al, ferie: saldo('ferie', al), ex_festivita: saldo('ex_festivita', al) })) };
}
export const righeDaRegistrare = (giorni) => giorni.map((g) => ({ data: g.data, causale: causaleDi(g.monte), ore_min: g.ore_min }));

const num = (v) => (v === '' || v == null ? '' : Number(v).toFixed(2).replace('.', ','));
export function totaleSituazione(s) {
  const t = (k) => ['ferie', 'ex_festivita', 'banca'].reduce((x, m) => x + Number(s?.[m]?.[k] || 0), 0);
  return { ore: t('ore'), giorni: t('giorni') };
}

export async function pdfPianoFerie({ piano, config, orario, firma = null, data = '' }) {
  const c = await apriCarta();
  const SX = 57, DX = 538;
  const T = (s, x, y, size = 9, f = c.font, col = c.nero) => c.stato.pagina.drawText(testoPdf(String(s ?? '')), { x, y, size, font: f, color: col });
  const titolo = (t) => { c.serve(40); c.stato.y -= 8; c.scrivi(t, c.bold, 11, c.arancio); c.stato.y -= 2; };
  const tabella = (col, testa, righe) => {
    const riga = (celle, f, fondo) => {
      /* l'ultima colonna va a capo: le note possono essere lunghe */
      const largo = DX - col[col.length - 1] - 10;
      const pezzi = [''];
      for (const w of testoPdf(String(celle[celle.length - 1] ?? '')).split(/\s+/).filter(Boolean)) {
        const p = pezzi[pezzi.length - 1] ? `${pezzi[pezzi.length - 1]} ${w}` : w;
        if (f.widthOfTextAtSize(p, 9) > largo && pezzi[pezzi.length - 1]) pezzi.push(w); else pezzi[pezzi.length - 1] = p;
      }
      const h = 6 + 11 * pezzi.length;
      c.serve(h + 4);
      const y = c.stato.y + 10;
      c.stato.pagina.drawRectangle({ x: SX, y: y - h, width: DX - SX, height: h, borderColor: c.grigio, borderWidth: 0.4, ...(fondo ? { color: c.grigioChiaro } : {}) });
      celle.forEach((t, i) => {
        if (i) c.stato.pagina.drawLine({ start: { x: col[i], y }, end: { x: col[i], y: y - h }, thickness: 0.4, color: c.grigio });
        (i === celle.length - 1 ? pezzi : [t]).forEach((x, k) => T(x, col[i] + 5, y - 12 - 11 * k, 9, f));
      });
      c.stato.y -= h;
    };
    riga(testa, c.bold, true);
    righe.forEach((r) => riga(r, c.font, false));
    c.stato.y -= 8;
  };
  const casella = (piena, testo) => {
    c.serve(16);
    c.stato.pagina.drawRectangle({ x: SX, y: c.stato.y - 1, width: 8, height: 8, borderColor: c.nero, borderWidth: 0.8 });
    if (piena) T('X', SX + 1.4, c.stato.y, 7.5, c.bold);
    c.scrivi(testo, c.font, 9.5, c.nero, 15);
    c.stato.y -= 2;
  };
  const giorniDi = (r) => giorniDaGenerare(r.dal, r.al || r.dal, orario).filter((g) => !g.salta);

  c.scrivi(`Piano ferie individuale ${piano.anno} e piano di rientro`, c.bold, 14);
  c.scrivi(`Da restituire alla Direzione entro il ${dataIt(config.entro)}.${piano.stato === 'bozza' ? '  BOZZA' : ''}`, c.italic, 9, c.grigio);
  c.stato.y -= 6;
  c.campo('Nome e cognome', piano.dipendente);
  c.campo('Area / ufficio', piano.area || '—');

  titolo(`A. La tua situazione al ${dataIt(config.situazione_al)} (come da prospetto fornito dalla Direzione)`);
  const s = piano.situazione || {}; const tot = totaleSituazione(s);
  tabella([SX, 300, 420], ['', 'Ore', 'Giorni'], [
    ['Ferie residue', num(s.ferie?.ore), num(s.ferie?.giorni)], ['Ex festività residue', num(s.ex_festivita?.ore), num(s.ex_festivita?.giorni)],
    ['Banca ore residua', num(s.banca?.ore), num(s.banca?.giorni)], ['Totale', num(tot.ore), num(tot.giorni)]]);

  titolo(`B. Ferie che chiedi nel ${piano.anno}, oltre alle chiusure`);
  const rich = (piano.richieste || []).filter((r) => r.dal);
  tabella([SX, 130, 203, 270], ['Dal', 'Al', 'Giorni', 'Note'], rich.length ? rich.map((r) => {
    const g = giorniDi(r);
    return [dataIt(r.dal), dataIt(r.al || r.dal), String(g.length), [`${MONTI_PIANO.find((m) => m.monte === r.monte)?.nome || 'Ferie'}, ${oreCentesimi(g.reduce((t, x) => t + x.ore_min, 0))} ore`, r.note].filter(Boolean).join(' - ')];
  }) : [['—', '—', '—', 'Nessuna richiesta']]);

  titolo('C. Piano di rientro degli arretrati (solo se hai arretrati)');
  const r = piano.rientro || {};
  const per = (x) => `dal ${x?.dal ? dataIt(x.dal) : '________'} al ${x?.al ? dataIt(x.al) : '________'}`;
  if (config.arretrati) casella(r.arretrati, `Uso la settimana dal ${dataIt(config.arretrati.dal)} al ${dataIt(config.arretrati.al)}`);
  casella(r.finestra?.si, `Uso la finestra della mia area: ${per(r.finestra)}`);
  casella(r.settimanale?.si, `Un giorno di ferie a settimana: ${r.settimanale?.giorno || '________'} ${per(r.settimanale)}`);
  casella(!!r.altri, `Altri periodi: ${r.altri || '______________________________'}`);

  titolo('D. Esigenze da segnalare (facoltativo)');
  c.scrivi(piano.esigenze || '—', c.font, 9.5);

  c.serve(90);
  c.stato.y -= 34;
  T(`Data ${data ? dataIt(data) : '______________'}`, SX, c.stato.y, 9.5);
  T('Firma', 330, c.stato.y, 9.5);
  c.stato.pagina.drawLine({ start: { x: 362, y: c.stato.y - 2 }, end: { x: DX, y: c.stato.y - 2 }, thickness: 0.6, color: c.nero });
  if (firma) {
    let img = null;
    try { try { img = await c.doc.embedPng(firma); } catch { img = await c.doc.embedJpg(firma); } } catch { img = null; }
    if (img) { const k = Math.min(150 / img.width, 34 / img.height); c.stato.pagina.drawImage(img, { x: 368, y: c.stato.y - 1, width: img.width * k, height: img.height * k }); }
  }
  c.stato.y -= 26;
  c.scrivi('Riservato alla Direzione:  [  ] approvato   [  ] da rivedere - note: ______________________   data ________', c.font, 8.5, c.grigio);

  /* foglio a parte: le chiusure e da quale monte si scalano */
  c.nuovaPagina();
  c.scrivi(`Chiusure dell’Ente nel ${piano.anno}: da quale residuo le scalo`, c.bold, 13);
  c.scrivi(`${piano.dipendente}. Ore sull’orario di lavoro; festivi e giorni di riposo non si contano.`, c.italic, 9, c.grigio);
  c.stato.y -= 14;
  let totale = 0;
  const righe = (config.chiusure || []).map((x) => {
    const g = giorniDi(x); const m = g.reduce((t, y) => t + y.ore_min, 0); totale += m;
    return [x.nome, `${dataIt(x.dal)} - ${dataIt(x.al)}`, String(g.length), oreCentesimi(m), MONTI_SALDO.find((y) => y.monte === monteChiusura(piano, x.dal))?.nome || ''];
  });
  tabella([SX, 160, 300, 355, 415], ['Periodo', 'Date', 'Giorni', 'Ore', 'Si scala da'], [...righe, ['Totale', '', '', oreCentesimi(totale), '']]);
  return new Uint8Array(await c.doc.save());
}
