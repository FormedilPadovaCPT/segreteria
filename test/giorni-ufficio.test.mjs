// I GIORNI IN CUI L'UFFICIO È APERTO (04/12/2026, punto B17)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { motivoChiusura, primoGiornoUfficio, avvisoChiusura, giornoLeggibile } = await import('../js/giorni-ufficio.js');

// lunedì-giovedì aperto, venerdì-domenica chiuso
assert.equal(motivoChiusura('2026-12-14'), null, 'lunedì');
assert.equal(motivoChiusura('2026-12-17'), null, 'giovedì');
assert.equal(motivoChiusura('2026-12-18'), 'venerdì');
assert.equal(motivoChiusura('2026-12-19'), 'sabato');
assert.equal(motivoChiusura('2026-12-20'), 'domenica');
// la chiusura per le feste, estremi compresi
assert.match(motivoChiusura('2026-12-24'), /festività/);
assert.match(motivoChiusura('2027-01-07'), /festività/);

// il caso del 04/12/2026: oggi + 15 = sabato 19/12 → lunedì 21/12
assert.equal(primoGiornoUfficio('2026-12-19'), '2026-12-21');
assert.equal(primoGiornoUfficio('2026-12-18'), '2026-12-21', 'il venerdì non è un giorno d\'ufficio');
assert.equal(primoGiornoUfficio('2026-12-16'), '2026-12-16', 'un giorno aperto resta');
// dentro le feste: si riapre lunedì 11 gennaio, non venerdì 8
assert.equal(primoGiornoUfficio('2026-12-24'), '2027-01-11');
assert.equal(primoGiornoUfficio('2026-12-28'), '2027-01-11');
assert.equal(primoGiornoUfficio(''), '', 'un campo vuoto resta vuoto');

assert.equal(giornoLeggibile('2026-12-21'), 'lunedì 21/12/2026');
assert.equal(avvisoChiusura('2026-12-16'), '');
assert.match(avvisoChiusura('2026-12-18'), /chiuso \(venerdì\).*lunedì 21\/12\/2026/);

// i cantieri critici propongono solo giorni d'ufficio e avvisano sui campi data
const src = readFileSync(new URL('../js/cantieri-critici.js', import.meta.url), 'utf8');
assert.ok(!/fra\(GIORNI_TERMINE\)/.test(src.replace(/const termineProposto = [^\n]*/, '')),
  'cantieri-critici.js propone ancora oggi + 15 giorni di calendario');
assert.match(src, /const termineProposto = \(\) => primoGiornoUfficio\(fra\(GIORNI_TERMINE\)\)/);
for (const id of ['cc-termine', 'cm-termine', 'mk-termine']) {
  assert.match(src, new RegExp(`collegaAvvisoChiusura\\(\\$\\('#${id}'\\)\\)`), `manca l'avviso sotto #${id}`);
}
console.log('giorni-ufficio: ok');
