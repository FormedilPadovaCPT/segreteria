// (05/12/2026, controllo di coerenza, sezione C gruppo 4) Il rientro della lettera di incarico
// legge l'IPC come il database (fp_regola_giorni: upper(trim())): «medio» o « ALTO » valgono
// MEDIO e ALTO. Prima davano «nessun rientro».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// fatture-tecnici.js tocca la pagina appena caricato: la funzione si legge dal sorgente
const js = readFileSync(new URL('../js/fatture-tecnici.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i = js.indexOf('function rientroFormedil(');
assert.ok(i >= 0, 'rientroFormedil in fatture-tecnici.js: non trovata');
const rientroFormedil = new Function(js.slice(i, js.indexOf('\n}', i) + 2) + '\nreturn rientroFormedil;')();

const giorni = (d) => (d ? Math.round((d - new Date('2026-12-01T00:00:00')) / 86400000) : null);

test('IPC in minuscolo o con spazi vale come quello canonico', () => {
  for (const ipc of ['ALTO', 'MEDIO', 'BASSO', 'NR']) {
    for (let n = 1; n <= 4; n++) {
      for (const v of [ipc.toLowerCase(), ` ${ipc} `]) {
        assert.equal(giorni(rientroFormedil('2026-12-01', n, v)), giorni(rientroFormedil('2026-12-01', n, ipc)), `${n}ª visita, IPC ${JSON.stringify(v)}`);
      }
    }
  }
  assert.equal(giorni(rientroFormedil('2026-12-01', 1, ' alto ')), 3);
  assert.equal(giorni(rientroFormedil('2026-12-01', 2, 'medio')), 22);
  assert.equal(rientroFormedil('2026-12-01', 3, 'medio'), null);
});
