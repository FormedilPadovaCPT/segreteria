// Pubblicazione differita della notizia nell'app servizi (07/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dataNotiziaProposta, statoNotizia, domandaNotizia } from '../js/notizia-programmata.js';

const dataIt = (d) => d.split('-').reverse().join('/');

test('la data proposta è «Da pubblicare il» se futura, altrimenti oggi', () => {
  assert.equal(dataNotiziaProposta('2026-12-09', '2026-12-07'), '2026-12-09');
  assert.equal(dataNotiziaProposta('2026-12-01', '2026-12-07'), '2026-12-07', 'una data passata non si propone');
  assert.equal(dataNotiziaProposta(null, '2026-12-07'), '2026-12-07');
  assert.equal(dataNotiziaProposta('09/12/2026', '2026-12-07'), '2026-12-07', 'forma sbagliata: oggi');
});

test('lo stato della notizia: nessuna, programmata, uscita', () => {
  assert.equal(statoNotizia(undefined, '2026-12-07'), 'nessuna');
  assert.equal(statoNotizia({ notizia_id: 5, at: 'x', programmata_per: '2026-12-09' }, '2026-12-07'), 'programmata');
  assert.equal(statoNotizia({ notizia_id: 5, at: 'x', programmata_per: '2026-12-09' }, '2026-12-09'), 'uscita', 'il giorno arrivato è uscita');
  assert.equal(statoNotizia({ notizia_id: 5, at: 'x' }, '2026-12-07'), 'uscita');
  assert.equal(statoNotizia({ at: 'x', manuale: true }, '2026-12-07'), 'uscita', 'segnata a mano');
});

test('la domanda dice se esce adesso o quel giorno', () => {
  assert.match(domandaNotizia('2026-12-07', '2026-12-07', dataIt), /ADESSO/);
  assert.match(domandaNotizia('2026-12-09', '2026-12-07', dataIt), /compare da sola il 09\/12\/2026/);
});

test('la funzione accetta la data, non la vuole nel passato, e una programmata non segna il post «pubblicato»', () => {
  const ts = readFileSync(new URL('../supabase/functions/redazione-social/index.ts', import.meta.url), 'utf8');
  assert.match(ts, /data_pubbl: dataPubbl,/, 'la notizia nasce con la data scelta');
  assert.match(ts, /non può essere nel passato/);
  assert.match(ts, /\.\.\.\(programmata \? \{\} : \{ stato: 'pubblicato'/, 'programmata: lo stato non cambia');
  assert.match(ts, /op === 'notizia_data'/, 'la data si sposta');
  assert.match(ts, /\.gt\('data_pubbl', oggiRoma\)/, 'si sposta solo una notizia non ancora uscita');
  assert.match(ts, /timeZone: 'Europe\/Rome'/, 'il giorno è quello italiano');
});

test('la pagina manda la data scelta e ha la nuvoletta del nuovo pulsante', () => {
  const js = readFileSync(new URL('../js/comunicazione.js', import.meta.url), 'utf8');
  assert.match(js, /op: 'notizia', id, data_pubbl: quando/);
  assert.match(js, /op: 'notizia_data'/);
  const aiuto = readFileSync(new URL('../js/aiuto.js', import.meta.url), 'utf8');
  assert.match(aiuto, /'pd-notizia-sposta':/);
});
