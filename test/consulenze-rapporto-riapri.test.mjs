// (19/12/2026, chiesto dall'utente) Il rapporto di consulenza del gestionale: la pratica lo mostra, la segreteria
// lo può riaprire col motivo (consulenza_riapri) e il tecnico lo rimanda come rettifica dal gestionale.
// Il quesito girato a un tecnico diventa un incarico. Controllo sul testo del modulo: il giro vero passa dal database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../js/consulenze.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('la pratica legge il rapporto del gestionale, anche riaperto e rettificato', () => {
  assert.match(js, /from\('consulenze_rapporti'\)\s*\n?\s*\.select\('[^']*riaperto_il, motivo_riapertura'\)/);
  assert.match(js, /rapp\.stato === 'riaperto' \? `<p class="hint"/);
  assert.match(js, /\(rettifica, versione ' \+ rapp\.versione \+ '\)'/);
  assert.match(js, /rappErr \? '<p class="hint"[^']*Non sono riuscito a leggere il rapporto/, 'una lettura fallita si dice');
});

test('«Riapri» chiede il motivo e lo passa al database, che decide chi può', () => {
  assert.match(js, /id="cn-rapp-riapri"/);
  assert.match(js, /if \(motivo\.trim\(\)\.length < 5\)/);
  assert.match(js, /sb\.rpc\('consulenza_riapri', \{ p_id: rapp\.id, p_motivo: motivo\.trim\(\) \}\)/);
  assert.match(js, /if \(error\) throw new Error\(error\.message\);\n\s*toast\('Riaperto/, 'un errore non diventa «riaperto»');
});

test('il quesito girato a un tecnico è un incarico, non una mail', () => {
  assert.match(js, /tipo: 'Quesito tecnico'/);
  assert.match(js, /creaIncaricoDaPratica/);
});
