// (03/12/2026, controllo di coerenza) Le chiavi «json:» della mappa di portale-richieste passano INTERE.
// Prima soloNote le tagliava a 4.000 caratteri come un testo qualunque: il JSON tagliato non si leggeva più e la
// colonna restava vuota. Un'iscrizione a un evento oltre le 12-13 persone arrivava senza l'elenco.
// Qui si esegue il codice vero della funzione (tipi tolti con node:module), non una copia.
// Dati INVENTATI: il repository è pubblico.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';

const ts = fs.readFileSync(new URL('../supabase/functions/portale-richieste/index.ts', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n');

/* un pezzo del sorgente, dall'inizio della riga che comincia con `da` fino alla riga «}» che lo chiude */
const pezzo = (da) => {
  const i = ts.indexOf(da);
  assert.ok(i >= 0, `trovo «${da}» nel sorgente`);
  const fine = ts.indexOf('\n}\n', i);
  return ts.slice(i, fine + 3);
};
const riga = (da) => {
  const i = ts.indexOf(da);
  assert.ok(i >= 0, `trovo «${da}» nel sorgente`);
  return ts.slice(i, ts.indexOf('\n', i) + 1);
};

const sorgente = [
  'type Dati = Record<string, unknown>\n',
  riga('type Spec = string'),
  'type Modulo = { colonne: Record<string, Spec>; campi: [string, Spec][]; file?: { base: string }[]; foto?: boolean }\n',
  riga('const MAX_TESTO = '),
  pezzo('function parti('),
  riga("const CHIAVI_SEMPRE = "),
  riga('const MAX_CHIAVI_EXTRA = '),
  riga('const MAX_TESTO_EXTRA = '),
  riga('const MAX_ELENCO_JSON = '),
  riga('const MAX_JSON = '),
  riga('const chiaviCache = '),
  riga('const chiaviJsonCache = '),
  pezzo('function chiaviJson('),
  pezzo('function chiaviNote('),
  pezzo('function soloNote('),
  'globalThis.__soloNote = soloNote; globalThis.__MAX_JSON = MAX_JSON\n',
].join('');

const ctx = vm.createContext({});
vm.runInContext(stripTypeScriptTypes(sorgente), ctx);
const soloNote = ctx.__soloNote;

/* la mappa dell'iscrizione com'è nel modulo «isc» (le chiavi che contano qui) */
const isc = {
  colonne: { ragione_sociale: 'ragione_sociale', email: 'email', persone: 'json:persone', note: 'note' },
  campi: [['PROGRESSIVO', '#prog'], ['RAGIONE SOCIALE', 'ragione_sociale'], ['PERSONE', 'persone'], ['NOTE', 'note']],
};
const persone = Array.from({ length: 30 }, (_, i) => ({
  cognome: `Cognome${i}`, nome: `Nome${i}`, cf: `XXXYYY80A01G224${String.fromCharCode(65 + (i % 26))}`,
  email: `persona${i}@esempio.invalid`, mansione: 'Operaio specializzato', telefono: '0490000000',
}));

test('un\'iscrizione di 30 persone arriva con l\'elenco intero', () => {
  const testo = JSON.stringify(persone);
  assert.ok(testo.length > 4000, 'la prova supera davvero i 4.000 caratteri di prima');
  const d = soloNote({ tipo_modulo: 'isc', ragione_sociale: 'Impresa di prova', persone: testo }, isc);
  assert.equal(d.persone, testo, 'il JSON passa intero');
  assert.equal(JSON.parse(d.persone).length, 30, 'e si legge ancora');
});

test('un testo qualunque resta tagliato a 4.000 caratteri', () => {
  const d = soloNote({ note: 'x'.repeat(6000) }, isc);
  assert.equal(d.note.length, 4000);
});

test('oltre il limite del JSON non passa niente, invece di un JSON spezzato', () => {
  const troppo = '[' + '"x",'.repeat(ctx.__MAX_JSON) + '"x"]';
  const d = soloNote({ persone: troppo }, isc);
  assert.equal(d.persone, undefined);
});

test('una chiave «json» che la mappa non conosce resta fuori', () => {
  const d = soloNote({ inventata_json: '[1]', altra: JSON.stringify(persone) }, isc);
  assert.equal(d.inventata_json, undefined);
  assert.ok(String(d.altra).length <= 300, 'le chiavi fuori mappa restano corte');
});

test('il limite è uno solo, nello spec «json» e in soloNote', () => {
  assert.match(ts, /case 'json': \{\n\s+if \(typeof v !== 'string' \|\| v\.length > MAX_JSON\) return null/);
  assert.ok(!/v\.length > 20000/.test(ts), 'niente più il numero scritto a mano');
});
