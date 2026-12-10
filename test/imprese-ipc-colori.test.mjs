// (10/12/2026, segnalato dall'utente sulla scheda della Sartorato) Nella scheda impresa, tabella «Visite in cantiere»,
// l'IPC usciva tutto verde come la pastiglia «prima»: il colore si sceglieva con Number(v), ma l'IPC è una parola
// (ALTO, MEDIO, BASSO, NR). Qui si esegue la funzione vera presa dal file, non una copia.
// Girano con `node --test test/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const leggi = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const imprese = leggi('../js/imprese.js');
const css = leggi('../css/app.css');

const riga = imprese.split('\n').find((r) => r.includes('const coloreIpc ='));
const coloreIpc = vm.runInNewContext(riga.trim().replace(/^const coloreIpc = /, '').replace(/;$/, ''));

test("ogni valore dell'IPC ha il suo colore, e nessuno è quello di «prima» o «successiva»", () => {
  assert.equal(coloreIpc('ALTO'), 'pill-ipc-alto');
  assert.equal(coloreIpc('medio'), 'pill-ipc-medio');
  assert.equal(coloreIpc('BASSO'), 'pill-ipc-basso');
  assert.equal(coloreIpc('NR'), 'pill-ipc-nr');
  assert.equal(coloreIpc(null), 'pill-ipc-nr');
  for (const v of ['ALTO', 'MEDIO', 'BASSO', 'NR', null]) {
    assert.ok(!['pill-prima', 'pill-succ'].includes(coloreIpc(v)), `IPC ${v}`);
  }
});

test('le classi dei colori esistono nel foglio di stile', () => {
  for (const c of ['pill-ipc-alto', 'pill-ipc-medio', 'pill-ipc-basso', 'pill-ipc-nr']) {
    assert.ok(css.includes('.' + c + '{'), c);
  }
});

test("la pastiglia mostra l'IPC scritto, e NR quando manca", () => {
  assert.ok(imprese.includes("${coloreIpc(v.ipc)}\">${esc(v.ipc || 'NR')}</span>"));
});
