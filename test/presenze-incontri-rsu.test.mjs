// INCONTRI RSU CON LA PRESIDENZA, VISTI A PARTE (27/11/2026, chiesto dall'utente).
// Il segno è la colonna incontro_rsu; la causale dice chi l'ha voluto (art. 17 CCNL FP).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contaIncontriRsu, notaIncontroRsu, sembraConPresidenza, chiIncontro } from '../js/presenze-doc.js';

const senzaCommenti = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const presenze = senzaCommenti(readFileSync(new URL('../js/presenze.js', import.meta.url), 'utf8'));

test('contano solo le righe col segno, non quelle che lo dicono nella nota', () => {
  const extra = [
    { id: 3, data: '2026-11-24', causale: 'Riunione', ore_min: 180, note: 'Riunione RSU Presidenza', incontro_rsu: true },
    { id: 1, data: '2026-09-24', causale: 'Permesso sindacale RSU', ore_min: 180, note: 'Richiesta n° 2', incontro_rsu: true },
    { id: 2, data: '2026-10-15', causale: 'Riunione', ore_min: 180, note: 'Riunione RSU Presidenza', incontro_rsu: true },
    { id: 4, data: '2026-07-21', causale: 'Riunione', ore_min: 180, note: 'riunione tecnici e presidenza', incontro_rsu: false },
    { id: 5, data: '2026-11-10', causale: 'Riunione sindacale', ore_min: 180, note: 'Assemblea', incontro_rsu: false },
  ];
  const c = contaIncontriRsu(extra);
  assert.deepEqual(c.righe.map((r) => r.id), [1, 2, 3], 'in ordine di data');
  assert.equal(c.totMin, 540);
  const ente = c.perChi.find((x) => x.causale === 'Riunione');
  const rsu = c.perChi.find((x) => x.causale === 'Permesso sindacale RSU');
  assert.deepEqual([ente.n, ente.totMin, rsu.n, rsu.totMin], [2, 360, 1, 180]);
  assert.match(ente.chi, /convocato dall’ente/);
  assert.match(rsu.chi, /chiesto dalla RSU/);
  assert.match(chiIncontro('Riunione sindacale'), /assemblea/);
  assert.deepEqual(contaIncontriRsu(null).righe, []);
});

test('la nota propone la spunta solo se dice RSU e Presidenza insieme', () => {
  assert.equal(notaIncontroRsu('RSU con Presidenza 09-13'), true);
  assert.equal(notaIncontroRsu('riunione tecnici e presidenza'), false);
  assert.equal(notaIncontroRsu('con Gobbo, preparazione RSU'), false);
  assert.equal(sembraConPresidenza('per riunione con presidenza'), true);
  assert.equal(sembraConPresidenza('Richiesta n° 2'), false);
});

test('il modulo del movimento salva la spunta e i contatori la leggono', () => {
  assert.match(presenze, /incontro_rsu: incontroRsu,/);
  assert.match(presenze, /const incontroRsu = CAUSALI_INCONTRO_RSU\.includes\(causale\) && \$\('#mv-incontro'\)\.checked/);
  assert.match(presenze, /select\('id, dipendente, data, causale, ore_min, pagato, recuperato, note, incontro_rsu'\)/);
  assert.match(presenze, /incontri: contaIncontriRsu\(extra\)/);
  assert.match(presenze, /Incontri RSU con la Presidenza<\/h4>/);
});

test('su una riga già salvata la nota non cambia la spunta da sola', () => {
  assert.match(presenze, /let incontroToccato = !!e;/);
  assert.match(presenze, /if \(!incontroToccato\) \$\('#mv-incontro'\)\.checked = notaIncontroRsu/);
});

test('un permesso RSU chiesto per un incontro con la Presidenza nasce col segno', () => {
  assert.match(presenze, /incontro_rsu: r\.tipo === 'permesso_rsu' && g\.causale === 'Permesso sindacale RSU' && sembraConPresidenza\(r\.motivo\)/);
});
