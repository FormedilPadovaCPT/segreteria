// node test/cnce-prefisso.test.mjs
// (04/12/2026, chiesto dall'utente) Il codice CNCE scritto nel modulo della visita si confronta con
// l'anagrafica dei cantieri, dove ha sempre il prefisso «CNCE». Il portale suggeriva «C9013755684»,
// senza prefisso: scritto così, il cantiere già in anagrafica non si ritrovava. Dati INVENTATI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cnceNormale, schedaDaModulo } from '../js/cantiere-incarico-regole.js';

assert.equal(cnceNormale(' c1234567890 '), 'CNCEC1234567890', 'C + 10 cifre: si aggiunge il prefisso');
assert.equal(cnceNormale('12345678901'), 'CNCE12345678901', '11 cifre: si aggiunge il prefisso');
assert.equal(cnceNormale('cncec1234567890'), 'CNCEC1234567890', 'già col prefisso: resta');
assert.equal(cnceNormale('CNCE 1234 5678 901'), 'CNCE12345678901', 'gli spazi si tolgono');
assert.equal(cnceNormale('PD'), 'PD', 'un testo che non è un codice resta com\'è scritto');
assert.equal(cnceNormale('C123'), 'C123', 'troppo corto: niente prefisso inventato');
assert.equal(cnceNormale(''), null);
assert.equal(cnceNormale(null), null);

// il cantiere nuovo creato dal modulo prende il codice col prefisso
assert.equal(schedaDaModulo({ cnce: 'c1234567890' }).cantiere_cnce, 'CNCEC1234567890');

// e la ricerca del cantiere già in anagrafica usa la stessa forma
const src = readFileSync(new URL('../js/cantiere-incarico.js', import.meta.url), 'utf8');
assert.match(src, /ilike\('cantiere_cnce', cnceNormale\(modulo\.cnce\)\)/, 'la ricerca per CNCE del modulo deve passare da cnceNormale');

console.log('cnce-prefisso: ok');
