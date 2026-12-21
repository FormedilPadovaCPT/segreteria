// Caricamento su Drive a pezzi per i file grandi (21/12/2026).
// La funzione caricaAPezzi si estrae dal sorgente (drive.js importa core.js, del browser)
// e gira contro un Drive finto, che a volte riceve meno di quanto mandato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const qui = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(qui, '../js/drive.js'), 'utf8').replace(/\r\n/g, '\n');
const fun = readFileSync(path.join(qui, '../supabase/functions/allegati-protocollo/index.ts'), 'utf8');

const costante = (n) => Number(eval(src.match(new RegExp(`export const ${n} = ([^;]+);`))[1]));
const PEZZO_BYTE = costante('PEZZO_BYTE');
const corpo = src.match(/async function caricaAPezzi[\s\S]*?\n}\n/)[0];

function prepara(drive) {
  const chiamate = [];
  const chiama = async (c) => { chiamate.push(c); return drive(c); };
  const b64 = (u) => Buffer.from(u).toString('base64');
  const codiceProtocollo = (p) => p || '';
  const f = new Function('chiama', 'b64', 'codiceProtocollo', 'PEZZO_BYTE', corpo + '\nreturn caricaAPezzi;')(chiama, b64, codiceProtocollo, PEZZO_BYTE);
  return { f, chiamate };
}

/* Drive finto: tiene i byte ricevuti; `scarta(n)` dice quanti byte del pezzo n perde */
function driveFinto(totale, scarta = () => 0) {
  let ricevuto = 0, n = 0;
  return (c) => {
    if (c.action === 'upload_inizia') return { ok: true, sessione: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=x', file_name: c.filename, in_attesa: false };
    assert.equal(c.action, 'upload_pezzo');
    assert.equal(c.offset, ricevuto, 'ogni pezzo riparte da dove Drive è arrivato');
    const lung = Buffer.from(c.base64, 'base64').length;
    ricevuto += Math.max(0, lung - scarta(n++));
    if (ricevuto >= totale) return { ok: true, finito: true, drive_file_id: 'ID', drive_url: 'URL', dimensione: totale };
    return { ok: true, finito: false, ricevuti: ricevuto };
  };
}

test('un file di 15 MB parte in 4 pezzi e torna con id e nome', async () => {
  const tot = 15 * 1024 * 1024;
  const { f, chiamate } = prepara(driveFinto(tot));
  const r = await f(null, 'pacchetto.zip', new Uint8Array(tot), 'application/zip', 'CARTELLA');
  assert.equal(r.drive_file_id, 'ID');
  assert.equal(r.file_name, 'pacchetto.zip');
  assert.equal(chiamate[0].parent_id, 'CARTELLA');
  assert.equal(chiamate.filter((c) => c.action === 'upload_pezzo').length, 4);
});

test('se Drive riceve meno del pezzo, si riparte da dove dice lui', async () => {
  const tot = 10 * 1024 * 1024;
  const { f, chiamate } = prepara(driveFinto(tot, (n) => (n === 0 ? 256 * 1024 : 0)));
  const r = await f(null, 'a.pdf', new Uint8Array(tot), 'application/pdf', null);
  assert.equal(r.drive_file_id, 'ID');
  assert.equal(chiamate[2].offset, PEZZO_BYTE - 256 * 1024);
});

test('se Drive non va avanti, ci si ferma con un errore invece di girare a vuoto', async () => {
  const tot = 10 * 1024 * 1024;
  const { f } = prepara(driveFinto(tot, () => PEZZO_BYTE));
  await assert.rejects(f(null, 'a.pdf', new Uint8Array(tot), 'application/pdf', null), /non va avanti/);
});

test('i pezzi sono multipli di 256 KiB e il tetto è salito oltre i 12 MB', () => {
  assert.equal(PEZZO_BYTE % (256 * 1024), 0);
  assert.ok(costante('LIMITE_MB') > 12);
  assert.ok(costante('SOGLIA_PEZZI_MB') * 1024 * 1024 >= PEZZO_BYTE);
});

test('la funzione accetta solo sessioni di Drive e ha le due azioni nuove', () => {
  const re = new RegExp(fun.match(/const SESSIONE_RE = \/(.+)\/\n/)[1]);
  assert.ok(re.test('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=ABC-12_x'));
  assert.ok(!re.test('https://esempio.it/upload/drive/v3/files?upload_id=ABC'));
  assert.ok(!re.test('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable'));
  assert.match(fun, /action === 'upload_inizia'/);
  assert.match(fun, /action === 'upload_pezzo'/);
  assert.match(fun, /AZIONI_AMMINISTRAZIONE = \[[^\]]*'upload_pezzo'/);
});
