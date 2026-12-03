// (03/12/2026, controllo di coerenza, punto B2) Le prestazioni si agganciano solo a una fattura ancora aperta
// (ricevuta, attesa, verificata, stand-by). Prima «🔗 Aggancia prestazioni aperte» compariva anche sulle fatture
// approvate, in mandato e pagate, e la tendina della prestazione le offriva tutte: un clic cambiava l'imponibile di
// una fattura già pagata. Ora il pulsante non c'è, la funzione si ferma, la tendina le spegne e il database rifiuta.
// Qui si esegue il codice vero di opzioniFattura (presa dal file), non una copia. Dati INVENTATI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const leggi = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fatture = leggi('../js/fatture-tecnici-fatture.js');
const prest = leggi('../js/fatture-tecnici-prestazioni.js');
const sql = leggi('../supabase/sql/2026_12_03_prestazioni_solo_su_fattura_aperta.sql');

const APERTE = "['ricevuta', 'attesa', 'verificata', 'standby']";

test('il pulsante «Aggancia» compare solo sulle fatture aperte, e la funzione si ferma sulle altre', () => {
  assert.ok(fatture.includes(`const FATTURA_APERTA = ${APERTE};`), 'l\'elenco degli stati aperti');
  assert.match(fatture, /\$\{FATTURA_APERTA\.includes\(f\.stato\) \? '<button[^']*id="df-aggancia">/, 'pulsante condizionato');
  const i = fatture.indexOf('async function agganciaPrestazioni(');
  assert.ok(i > 0, 'trovo agganciaPrestazioni');
  const prima = fatture.slice(i, fatture.indexOf('\n', fatture.indexOf('\n', i) + 1));
  assert.match(prima, /if \(!FATTURA_APERTA\.includes\(f\.stato\)\) return toast\(/, 'prima riga: si ferma se chiusa');
});

/* opzioniFattura vera, con esc e dataIt minimi */
const i = prest.indexOf('const FATTURA_APERTA = ');
assert.ok(i > 0, 'trovo FATTURA_APERTA nelle prestazioni');
const src = prest.slice(i, prest.indexOf('\n}\n', prest.indexOf('function opzioniFattura(')) + 3);
const ctx = vm.createContext({
  esc: (s) => String(s ?? ''),
  dataIt: (d) => String(d),
});
vm.runInContext(src + '\nglobalThis.__f = opzioniFattura; globalThis.__A = FATTURA_APERTA;', ctx);
const opz = ctx.__f;

const ff = [
  { id: 10, numero: '5', data_fattura: '2026-11-30', stato: 'verificata' },
  { id: 9, numero: '4', data_fattura: '2026-10-31', stato: 'pagata' },
  { id: 8, numero: '3', data_fattura: '2026-09-30', stato: 'approvata' },
  { id: 7, numero: '2', data_fattura: '2026-08-31', stato: 'mandato' },
  { id: 6, numero: '1', data_fattura: '2026-07-31', stato: 'standby' },
];
const riga = (html, id) => html.split('</option>').find((r) => r.includes(`value="${id}"`)) || '';

test('nella tendina le fatture chiuse sono spente, le aperte no', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.__A)), ['ricevuta', 'attesa', 'verificata', 'standby']);
  const h = opz(ff, null);
  assert.ok(!riga(h, 10).includes('disabled'), 'verificata: si sceglie');
  assert.ok(!riga(h, 6).includes('disabled'), 'stand-by: si sceglie');
  for (const id of [9, 8, 7]) assert.ok(riga(h, id).includes(' disabled'), `fattura ${id} chiusa: spenta`);
});

test('la fattura a cui la prestazione è già collegata resta scelta, anche se chiusa: aprire e salvare non la stacca', () => {
  const h = opz(ff, { fattura_id: 9 });
  assert.ok(riga(h, 9).includes('selected'), 'selezionata');
  assert.ok(!riga(h, 9).includes('disabled'), 'e non spenta');
});

test('una fattura collegata fuori dalle ultime 40 compare lo stesso', () => {
  const h = opz(ff, { fattura_id: 2 });
  assert.ok(riga(h, 2).includes('selected'), 'aggiunta e selezionata');
  assert.ok(riga(h, 2).includes('già collegata'));
});

test('il database rifiuta l\'aggancio a una fattura chiusa e il distacco da una approvata o pagata', () => {
  assert.match(sql, /create or replace function public\.s_tg_prestazione_fattura_aperta\(\)/);
  assert.match(sql, /before insert or update of fattura_id on public\.s_prestazioni/);
  assert.match(sql, /'ricevuta', 'attesa', 'verificata', 'standby'/);
  assert.match(sql, /'approvata', 'mandato', 'pagata'/);
  assert.match(sql, /auth\.uid\(\) is null/, 'chiave di servizio e SQL dell\'amministratore passano');
  assert.match(sql, /errcode = '42501'/);
});
