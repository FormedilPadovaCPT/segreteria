// I saldi fermi a una data scelta (23/12/2026): i numeri sono quelli del
// prospetto dell'Amministrazione «residui al 30 novembre 2026».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saldoAData, saldoAlMese, bancaAData, mesiConclusiAl, oreCentesimi } from '../js/presenze-doc.js';

const ferie = [{ anno: 2026, monte: 'ferie', spettanza_min: '9600.00', residuo_iniziale_min: '5640.00' }];
const exf = [{ anno: 2026, monte: 'ex_festivita', spettanza_min: '1600.80', residuo_iniziale_min: '9154.80' }];
const righe = [
  { data: '2026-08-31', causale: 'Ferie', ore_min: 154 * 60 },
  { data: '2026-10-28', causale: 'Permesso', ore_min: 12 * 60 },
  { data: '2026-12-07', causale: 'Ex festività', ore_min: 360 },
  { data: '2026-12-24', causale: 'Ex festività', ore_min: 480 },
  { data: '2027-01-04', causale: 'Ex festività', ore_min: 360 },
];

test('al 30/11/2026 ferie 86,63 ed ex festività 165,00, come nel prospetto', () => {
  assert.equal(oreCentesimi(saldoAData(ferie, righe, 'ferie', '2026-11-30').saldo), '86,63');
  const x = saldoAData(exf, righe, 'ex_festivita', '2026-11-30');
  assert.equal(oreCentesimi(x.saldo), '165,00');
  assert.equal(x.dopo, 840);   /* 7 e 24 dicembre; il 2027 non è di quest'anno */
  assert.equal(x.saldo, saldoAlMese(exf, righe, 'ex_festivita', 2026, 11).residuo);
});

test('il giorno della data è compreso, quello dopo no', () => {
  assert.equal(saldoAData(exf, righe, 'ex_festivita', '2026-12-06').goduto, 720);
  assert.equal(saldoAData(exf, righe, 'ex_festivita', '2026-12-07').goduto, 1080);
});

test('il mese matura solo all\'ultimo giorno, febbraio bisestile compreso', () => {
  assert.equal(mesiConclusiAl('2026-11-30'), 11);
  assert.equal(mesiConclusiAl('2026-11-29'), 10);
  assert.equal(mesiConclusiAl('2028-02-28'), 1);
  assert.equal(mesiConclusiAl('2028-02-29'), 2);
  assert.equal(mesiConclusiAl('2026-12-31'), 12);
  assert.equal(mesiConclusiAl('2026-01-15'), 0);
});

test('senza spettanza il saldo non si inventa', () => {
  assert.equal(saldoAData(exf, righe, 'ex_festivita', '2027-01-31').saldo, null);
});

test('banca ore: una partita recuperata dopo la data era ancora aperta', () => {
  const b = [
    { data: '2026-09-07', causale: 'Ore supplementari', ore_min: 120, chiuso: true, recuperato_il: '2026-10-19' },
    { data: '2026-10-19', causale: 'Recupero', ore_min: 120, chiuso: true, recuperato_il: null },
    { data: '2026-11-04', causale: 'Ore supplementari', ore_min: 60, pagato: true, chiuso: false },
    { data: '2026-12-04', causale: 'Ore supplementari', ore_min: 120, chiuso: false },
  ];
  assert.equal(bancaAData(b, '2026-09-30').saldo, 120);
  assert.equal(bancaAData(b, '2026-10-19').saldo, 0);
  assert.deepEqual(bancaAData(b, '2026-11-30'), { supplementari: 0, recuperi: 0, pagate: 60, saldo: 0 });
  assert.equal(bancaAData(b, '2026-12-23').saldo, 120);
});
