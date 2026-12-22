// Le domande a Drive partono poche alla volta (22/12/2026).
// Un protocollo con 47 allegati faceva partire 47 richieste nello stesso istante,
// ognuna con il suo controllo dei permessi, e il database rallentava per tutte le app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const qui = path.dirname(fileURLToPath(import.meta.url));
const leggi = (f) => readFileSync(path.join(qui, '../js', f), 'utf8').replace(/\r\n/g, '\n');
const drive = leggi('drive.js');
const protocollo = leggi('protocollo.js');

const INSIEME = Number(drive.match(/export const DRIVE_INSIEME = (\d+);/)[1]);
const corpo = drive.match(/async function pochiAllaVolta[\s\S]*?\n}\n/)[0];
const pochiAllaVolta = new Function('DRIVE_INSIEME', corpo + '\nreturn pochiAllaVolta;')(INSIEME);
const respiro = () => new Promise((r) => setTimeout(r, 1));

test('47 allegati: mai più di 3 domande insieme, e risposta per tutti', async () => {
  let inCorso = 0, massimo = 0;
  const fatti = [];
  await pochiAllaVolta(Array.from({ length: 47 }, (_, i) => i), async (v) => {
    massimo = Math.max(massimo, ++inCorso);
    await respiro();
    inCorso--;
    fatti.push(v);
  });
  assert.equal(INSIEME, 3);
  assert.equal(massimo, 3);
  assert.deepEqual([...fatti].sort((a, b) => a - b), Array.from({ length: 47 }, (_, i) => i));
});

test('se il pannello si chiude le domande rimaste non partono', async () => {
  let aperto = true, partite = 0;
  await pochiAllaVolta(Array.from({ length: 47 }, (_, i) => i), async () => {
    if (++partite === 6) aperto = false;
    await respiro();
  }, { serve: () => aperto });
  assert.equal(partite, 6);
});

test('elenco vuoto o più corto del limite', async () => {
  let n = 0;
  await pochiAllaVolta([], async () => { n++; });
  assert.equal(n, 0);
  await pochiAllaVolta(['a', 'b'], async () => { n++; });
  assert.equal(n, 2);
});

test('il pannello del protocollo passa da pochiAllaVolta', () => {
  assert.match(protocollo, /pochiAllaVolta\(\$\$\('\[data-dove\]'\)/);
  assert.match(protocollo, /\{ serve: interessa \}/);
  assert.doesNotMatch(protocollo, /\$\$\('\[data-dove\]'\)\.forEach/);
});
