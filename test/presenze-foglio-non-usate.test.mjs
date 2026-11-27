// LE RICHIESTE APPROVATE E NON USATE NEL FOGLIO PRESENZE (27/11/2026, chiesto dall'utente:
// «quando una cosa non viene utilizzata, che si dica, in maniera che l'Amministrazione possa capirlo»).
// Caso vero: richiesta n° 45, visita medica del 26/11 dalle 9 alle 10, approvata il 18/11, non usata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nonUsateNelPeriodo, nonUsatePerGiorno, etichettaNonUsataGiorno, righeNonUsata } from '../js/presenze-doc.js';

const senzaCommenti = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const presenze = senzaCommenti(readFileSync(new URL('../js/presenze.js', import.meta.url), 'utf8'));
const doc = senzaCommenti(readFileSync(new URL('../js/presenze-doc.js', import.meta.url), 'utf8'));

const n45 = { id: 45, tipo: 'visita_medica', data_inizio: '2026-11-26', data_fine: '2026-11-26', ora_dalle: '09:00:00',
  ora_alle: '10:00:00', ore: '1', aut_stato: 'approvata', data_autorizzazione: '2026-11-18',
  non_usata_il: '2026-11-27 07:51:38.687341+00', non_usata_motivo: 'arrivato al lavoro in orario',
  etichetta: 'Permesso per visita medica' };

test('entrano solo le approvate non usate che toccano il periodo', () => {
  const altre = [
    n45,
    { ...n45, id: 46, non_usata_il: null },                                   /* usata */
    { ...n45, id: 47, aut_stato: 'respinta' },                                /* non approvata */
    { ...n45, id: 48, data_inizio: '2026-10-30', data_fine: '2026-11-02' },   /* a cavallo del mese */
    { ...n45, id: 49, data_inizio: '2026-10-05', data_fine: '2026-10-05' },   /* fuori dal mese */
  ];
  assert.deepEqual(nonUsateNelPeriodo(altre, '2026-11-01', '2026-11-30').map((r) => r.id), [48, 45]);
  assert.deepEqual(nonUsateNelPeriodo(null, '2026-11-01', '2026-11-30'), []);
});

test('la riga del giorno e il riquadro dicono «non usata», le date e il visto', () => {
  assert.equal(etichettaNonUsataGiorno(n45), 'NON USATA — richiesta n° 45: permesso per visita medica dalle 09:00 alle 10:00');
  assert.match(etichettaNonUsataGiorno({ ...n45, tipo: 'permesso_rsu', etichetta: 'Permesso sindacale RSU (mandato, riunioni RSU, incontri chiesti dalla RSU)', ora_dalle: null }),
    /richiesta n° 45: permesso sindacale RSU$/);
  const per = nonUsatePerGiorno([n45, { ...n45, id: 48, data_inizio: '2026-10-30', data_fine: '2026-11-02', ora_dalle: null }], 2026, 11);
  assert.deepEqual(Object.keys(per).map(Number), [1, 2, 26]);
  const [titolo, dettaglio, motivo] = righeNonUsata(n45);
  assert.equal(titolo, 'Richiesta n° 45 — Permesso per visita medica');
  assert.equal(dettaglio, 'il 26/11/2026 dalle 09:00 alle 10:00, 1 ora · approvata il 18/11/2026 · segnata NON USATA il 27/11/2026');
  assert.equal(motivo, 'Motivo: arrivato al lavoro in orario');
  assert.equal(righeNonUsata({ ...n45, non_usata_motivo: null })[2], null);
});

test('foglio del mese e prospetto leggono le non usate, e la lettura fallita ferma il foglio', () => {
  assert.match(presenze, /\.not\('non_usata_il', 'is', null\)/);
  assert.match(presenze, /if \(error\) throw new Error\('Non sono riuscito a leggere le richieste non usate/);
  assert.match(presenze, /pdfFoglioPresenze\(\{ dipendente, anno, mese, presenze, extra, saldi, nonUsate \}\)/);
  assert.match(presenze, /pdfPresenzePeriodo\(\{ dipendente, da, a, presenze, extra: extra \|\| \[\], nonUsate \}\)/);
  assert.equal((presenze.match(/Richieste approvate e non usate/g) || []).length, 2, 'nelle due mail ad Amministrazione');
});

test('nel PDF: una riga sul giorno e il riquadro, nel foglio e nel prospetto', () => {
  assert.match(doc, /\.\.\.\(nuGiorno\[g\] \|\| \[\]\)\.map\(\(r\) => \(\{ nonUsata: r \}\)\)/);
  assert.match(doc, /etichettaNonUsataGiorno\(nu\)/);
  assert.equal((doc.match(/sezioneNonUsate\(c, nonUsate\);/g) || []).length, 2);
});
