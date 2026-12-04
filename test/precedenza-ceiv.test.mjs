// PRECEDENZA C.E.I.V. NELLE LISTE DEI SERVIZI (04/12/2026, punto B12)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { ordinaPerPrecedenza, filtroDiLavoro, notaPrecedenzaHtml } = await import('../js/precedenza-ceiv.js');

// le righe arrivano dal database per id decrescente (le più recenti prima)
const righe = [
  { id: 9, esito_ceiv: 'non_iscritta' },
  { id: 8, esito_ceiv: 'iscritta' },
  { id: 7, esito_ceiv: 'da_verificare' },
  { id: 6, esito_ceiv: 'iscritta' },
  { id: 5, esito_ceiv: null },
  { id: 4, esito_ceiv: 'non_iscritta' },
];
assert.deepEqual(ordinaPerPrecedenza(righe).map((r) => r.id), [8, 6, 7, 5, 9, 4],
  'iscritte, poi da verificare (anche l\'esito vuoto), poi non iscritte; in ogni gruppo l\'ordine di arrivo');
assert.deepEqual(righe.map((r) => r.id), [9, 8, 7, 6, 5, 4], 'non tocca l\'elenco che riceve');
assert.deepEqual(ordinaPerPrecedenza(null), []);

assert.ok(filtroDiLavoro('aperte') && filtroDiLavoro('autorizzare') && filtroDiLavoro('coordinatore'));
assert.ok(!filtroDiLavoro('tutte') && !filtroDiLavoro('chiuse'), 'lo storico resta per data');
assert.match(notaPrecedenzaHtml('aperte'), /iscritte C\.E\.I\.V\., poi da verificare, poi non iscritte/);
assert.equal(notaPrecedenzaHtml('chiuse'), '');

// le tre liste ordinano davvero così e lo dicono sopra la tabella
for (const f of ['visite.js', 'consulenze.js', 'conferenze.js']) {
  const src = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
  assert.match(src, /from '\.\/precedenza-ceiv\.js'/, `${f} non usa la precedenza C.E.I.V.`);
  assert.match(src, /const visibili = \(filtroDiLavoro\(filtro\) \? ordinaPerPrecedenza :/, `${f} non ordina per precedenza`);
  assert.match(src, /notaPrecedenzaHtml\(filtro\)/, `${f} non dice come è ordinata la lista`);
}
console.log('precedenza-ceiv: ok');
