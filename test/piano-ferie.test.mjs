// Piano ferie individuale 2027 (23/12/2026): i conti sul caso vero, part-time 30 ore su quattro giorni.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { giorniDelPiano, controllaPiano, proiezione, righeDaRegistrare } from '../js/piano-ferie-doc.js';
import { festivoDi } from '../js/presenze-doc.js';

const sql = readFileSync(new URL('../supabase/sql/2026_12_23_piani_ferie.sql', import.meta.url), 'utf8');
const config = JSON.parse(sql.match(/'(\{"situazione_al".*\})'/)[1]);
const orario = { dal: '2020-01-01', lun_min: 360, mar_min: 480, mer_min: 480, gio_min: 480, ven_min: 0, sab_min: 0, dom_min: 0 };
const pieno = { ...orario, lun_min: 480, ven_min: 480 };
const base = { anno: 2027, dipendente: 'X', chiusure: [], richieste: [] };
const spettanze = [
  { anno: 2026, monte: 'ferie', spettanza_min: 9600, residuo_iniziale_min: 5640 }, { anno: 2026, monte: 'ex_festivita', spettanza_min: 1600.8, residuo_iniziale_min: 9154.8 },
  { anno: 2027, monte: 'ferie', spettanza_min: 9600, residuo_iniziale_min: null }, { anno: 2027, monte: 'ex_festivita', spettanza_min: 1600.8, residuo_iniziale_min: null }];
const righe = [{ data: '2026-08-31', causale: 'Ferie', ore_min: 9240 }, { data: '2026-10-28', causale: 'Permesso', ore_min: 720 }, { data: '2026-12-31', causale: 'Ex festività', ore_min: 2640 }];
const ore = (g) => g.reduce((t, x) => t + x.ore_min, 0) / 60;

test('le chiusure 2027 sono 24 giorni per chi lavora dal lunedì al venerdì, come nella lettera', () => {
  assert.equal(giorniDelPiano(base, config, pieno).length, 24);
});
test('sul part-time sono 142 ore: venerdì e festivi saltati', () => {
  const g = giorniDelPiano(base, config, orario);
  assert.equal(ore(g), 142);
  assert.ok(!g.some((x) => ['2027-03-26', '2027-03-29', '2027-12-24'].includes(x.data)));
  assert.ok(g.every((x) => x.monte === 'ex_festivita'));
});
test('tutte le chiusure sulle ex festività ci stanno: a fine anno restano 7,94 ore', () => {
  const p = proiezione({ piano: base, config, orario, spettanze, righe });
  assert.deepEqual(p.scoperti, []);
  assert.equal((p.saldi[1].ex_festivita / 60).toFixed(2), '7.94');
  assert.equal((p.saldi[1].ferie / 60).toFixed(2), '260.00');
  assert.equal((p.saldi[0].ex_festivita / 60).toFixed(2), '29.02');
});
test('se le ore non bastano lo dice, col giorno', () => {
  const p = proiezione({ piano: { ...base, richieste: [{ dal: '2027-08-02', al: '2027-08-06', monte: 'ex_festivita' }] }, config, orario, spettanze, righe });
  assert.equal(p.scoperti.length, 1);
  assert.equal(p.scoperti[0].monte, 'ex_festivita');
});
test('un giorno già registrato non si conta né si registra due volte', () => {
  const gia = [...righe, { data: '2027-01-04', causale: 'Ferie', ore_min: 360 }];
  const p = proiezione({ piano: base, config, orario, spettanze, righe: gia });
  assert.equal(p.daRegistrare.length, 18);
  assert.equal(p.diversi[0].causale, 'Ferie');
  assert.equal(righeDaRegistrare(p.daRegistrare)[0].causale, 'Ex festività');
});
test('i controlli: date al contrario, altro anno, periodo sopra una chiusura', () => {
  const c = (r) => controllaPiano({ ...base, richieste: [r] }, config, orario).length;
  assert.equal(c({ dal: '2027-07-05', al: '2027-07-08' }), 0);
  assert.equal(c({ dal: '2027-07-08', al: '2027-07-05' }), 1);
  assert.equal(c({ dal: '2028-07-05' }), 1);
  assert.equal(c({ dal: null }), 1);
  assert.equal(c({ dal: '2027-08-19', al: '2027-08-23' }), 1);
});
test('il 4 ottobre è festivo dal 2026', () => {
  assert.equal(festivoDi('2027-10-04'), 'San Francesco');
  assert.equal(festivoDi('2025-10-04'), null);
});
