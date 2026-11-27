// ASSEMBLEA, PERMESSO RSU, INCONTRO CONVOCATO DALL'ENTE (27/11/2026, chiarito dall'utente).
// Art. 17 CCNL FP 2024-2027: lett. B = 12 ore per l'assemblea degli operatori; lett. A c.3 =
// 8 ore mensili in media per anno formativo per componente RSU. Caso vero: il 15/10 e il 25/11/2026
// due «Riunione RSU Presidenza» erano finite sulla causale dell'assemblea.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sembraIncontroRsu, annoFormativo, CONTATORI_SINDACALI } from '../js/presenze-doc.js';

const senzaCommenti = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const presenze = senzaCommenti(readFileSync(new URL('../js/presenze.js', import.meta.url), 'utf8'));

test('la nota di un incontro RSU si riconosce, quella di un’assemblea no', () => {
  for (const t of ['Riunione RSU Presidenza', 'RSU con Presidenza 09-13', 'incontro con la direzione', 'riunione con presidenza 10-13'])
    assert.equal(sembraIncontroRsu(t), true, t);
  for (const t of ['Assemblea Sindacale dalle 08.00 alle 11.00', 'Assemblea sindacale 10.30 12.30', '', null, 'Richiesta n° 7'])
    assert.equal(sembraIncontroRsu(t), false, String(t));
});

test('l’anno formativo parte il 1° settembre e conta i mesi cominciati', () => {
  assert.deepEqual(annoFormativo('2026-11-27'), { da: '2026-09-01', a: '2027-08-31', etichetta: '2026-27', mesi: 3 });
  assert.deepEqual(annoFormativo('2026-08-31'), { da: '2025-09-01', a: '2026-08-31', etichetta: '2025-26', mesi: 12 });
  assert.deepEqual(annoFormativo('2026-09-01'), { da: '2026-09-01', a: '2027-08-31', etichetta: '2026-27', mesi: 1 });
  assert.equal(annoFormativo('2027-02-15').mesi, 6);
});

test('l’assemblea e il permesso RSU dicono quale delle due sono', () => {
  const ass = CONTATORI_SINDACALI.find((c) => c.causale === 'Riunione sindacale');
  const rsu = CONTATORI_SINDACALI.find((c) => c.causale === 'Permesso sindacale RSU');
  assert.match(ass.etichetta, /assemblea/i);
  assert.match(ass.nota, /17 B/);
  assert.match(rsu.nota, /17 A/);
  assert.match(rsu.nota, /chiesti dalla RSU/);
});

test('prima di salvare un incontro RSU come assemblea si chiede conferma, nel movimento e nella richiesta', () => {
  assert.match(presenze, /causale === 'Riunione sindacale' && \(incontroRsu \|\| sembraIncontroRsu\(\$\('#mv-note'\)\.value\)\) && !confirm\(AVVISO_ASSEMBLEA_RSU\)/);
  assert.match(presenze, /sembraIncontroRsu\(\$\('#fr-motivo'\)\.value\) && !confirm\(AVVISO_ASSEMBLEA_RSU\)/);
});

test('i monti sindacali si contano sull’anno formativo, le visite mediche sull’anno solare', () => {
  assert.match(presenze, /cs\.includes\(x\.causale\) && x\.data >= af\.da && x\.data <= af\.a/);
  assert.match(presenze, /contatoreVisite\(righeVisite,/);
  assert.ok(!/mesiTrascorsi/.test(presenze), 'il riferimento RSU non si conta più sui mesi dell’anno solare');
});
