// LE RICHIESTE APPROVATE E NON USATE NEL FOGLIO PRESENZE (27/11/2026, chiesto dall'utente:
// «quando una cosa non viene utilizzata, che si dica, in maniera che l'Amministrazione possa capirlo»).
// Caso vero: richiesta n° 45, visita medica del 26/11 dalle 9 alle 10, approvata il 18/11, non usata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nonUsateNelPeriodo, rigaNonUsata } from '../js/presenze-doc.js';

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

test('la riga della sezione dice data, ore, orario, visto e motivo', () => {
  assert.deepEqual(rigaNonUsata(n45), {
    data: '2026-11-26', ore_min: 60, quando: 'dalle 09:00 alle 10:00',
    visto: 'approvata il 18/11/2026, segnata non usata il 27/11/2026',
    motivo: 'Motivo: arrivato al lavoro in orario', gruppo: 'Permesso per visita medica',
  });
  const lunga = rigaNonUsata({ ...n45, tipo: 'permesso_rsu', etichetta: 'Permesso sindacale RSU (mandato, riunioni RSU, incontri chiesti dalla RSU)',
    data_inizio: '2026-11-02', data_fine: '2026-11-03', ora_dalle: null, ore: null, non_usata_motivo: null });
  assert.equal(lunga.gruppo, 'Permesso sindacale RSU');
  assert.equal(lunga.quando, 'fino al 03/11/2026');
  assert.equal(lunga.ore_min, null);
  assert.equal(lunga.motivo, null);
});

test('foglio del mese e prospetto leggono le non usate, e la lettura fallita ferma il foglio', () => {
  assert.match(presenze, /\.not\('non_usata_il', 'is', null\)/);
  assert.match(presenze, /if \(error\) throw new Error\('Non sono riuscito a leggere le richieste non usate/);
  assert.match(presenze, /pdfFoglioPresenze\(\{ dipendente, anno, mese, presenze, extra, saldi, nonUsate, firma \}\)/);
  assert.match(presenze, /pdfPresenzePeriodo\(\{ dipendente, da, a, presenze, extra: extra \|\| \[\], nonUsate \}\)/);
  assert.equal((presenze.match(/Richieste approvate e non usate/g) || []).length, 2, 'nelle due mail ad Amministrazione');
});

test('nel PDF: sezione dopo i movimenti, nel foglio e nel prospetto, e niente righe in più nella griglia', () => {
  assert.match(doc, /paginaMovimenti\(c, `\$\{MESI\[mese - 1\]\.toUpperCase\(\)\} \$\{anno\} — \$\{dipendente\}`, extra, 'TOTALE MOVIMENTI DEL MESE'\);\s*sezioneNonUsate\(c, /);
  assert.match(doc, /'TOTALE MOVIMENTI DEL PERIODO'\);\s*sezioneNonUsate\(c, /);
  assert.equal((doc.match(/sezioneNonUsate\(c, `/g) || []).length, 2);
  assert.ok(!/nonUsata: r|NON USATA —/.test(doc), 'la griglia del giorno non ha la riga «NON USATA»');
});
