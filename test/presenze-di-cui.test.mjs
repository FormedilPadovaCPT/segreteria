// La riga «di cui» del permesso sindacale a ore (19/10/2026).
// Il 22/09 e il 24/09/2026 «Genera le righe» aveva scritto la riga «PERMESSO SINDACALE RSU»
// a zero e la segreteria ci aveva messo le ore a mano (120 e 180 minuti). Ora le scrive l'app,
// e la riga resta fuori dal totale: è una quota della giornata, non un'ora in più.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totaleRigaGenerata, CAUSALI_DI_CUI, eRipartizione, totaleOre } from '../js/presenze-doc.js';

test('permesso RSU e riunione sindacale a ore: la riga porta le ore e non si somma', () => {
  for (const causale of CAUSALI_DI_CUI) {
    const riga = { note: causale.toUpperCase(), tot_min: totaleRigaGenerata(causale, 120, true) };
    assert.equal(riga.tot_min, 120, causale);
    assert.ok(eRipartizione(riga), `${causale}: la nota maiuscola la rende un «di cui»`);
    const giornata = { note: 'Permesso sindacale RSU dalle 10.00 alle 12.00', tot_min: 481 };
    assert.equal(totaleOre([giornata, riga]), 481, `${causale}: il totale del giorno resta quello lavorato`);
  }
});

test('le altre causali restano a zero: con delle ore verrebbero sommate come lavorate', () => {
  for (const causale of ['Permesso', 'Recupero', 'Ferie', 'Ex festività', 'ROL', 'Permessi legge 104/92']) {
    assert.equal(totaleRigaGenerata(causale, 120, true), 0, causale);
    assert.equal(eRipartizione({ note: causale.toUpperCase(), tot_min: 120 }), false, `${causale} si sommerebbe`);
  }
});

test('su più giorni, o senza ore scritte, la riga sindacale resta a zero come prima', () => {
  assert.equal(totaleRigaGenerata('Permesso sindacale RSU', 480, false), 0);
  assert.equal(totaleRigaGenerata('Riunione sindacale', 480, false), 0);
});

// UNA GIORNATA CON LA NOTA IN MAIUSCOLO NON È UN «DI CUI» (30/11/2026, segnalato dall'utente: il 10/11
// «di cui 8:31» e la giornata fuori dal totale del mese). La regola di prima prendeva per quota del
// permesso sindacale qualunque nota tutta maiuscola con «SINDACAL» o «RSU»: anche la riga della
// giornata 09:00-13:00 / 14:00-18:31 con la nota «08.00 - 10.00 ASSEMBLEA SINDACALE». Casi veri:
// 10/11/2026 e, dall'import Access, 10/03 e 19/02/2026.
test('la riga della giornata con una nota maiuscola si somma: è lavoro, non una quota', () => {
  const giornate = [
    { data: '2026-11-10', note: '08.00 - 10.00 ASSEMBLEA SINDACALE', entra1: '09:00:00', esce1: '13:00:00', entra2: '14:00:00', esce2: '18:31:00', tot_min: 511 },
    { data: '2026-03-10', note: 'RSU 09.00 - 11.00', entra1: '08:29:00', esce1: '13:00:00', entra2: '14:00:00', esce2: '18:00:00', tot_min: 511 },
    { data: '2026-02-19', note: 'RSU 14.30 - 15.30', entra1: '09:09:00', esce1: '13:10:00', entra2: '14:00:00', esce2: '18:00:00', tot_min: 481 },
  ];
  for (const g of giornate) assert.equal(eRipartizione(g), false, `${g.data}: «${g.note}»`);
  assert.equal(totaleOre(giornate), 511 + 511 + 481);
});

test('restano «di cui» solo le righe scritte dall’app con la causale (22/09 e 24/09/2026)', () => {
  assert.equal(eRipartizione({ note: 'PERMESSO SINDACALE RSU', entra1: '10:00:00', esce1: '12:00:00', tot_min: 120 }), true);
  assert.equal(eRipartizione({ note: '  RIUNIONE SINDACALE ', tot_min: 180 }), true);
  assert.equal(eRipartizione({ note: 'Permesso sindacale RSU dalle 10.00 alle 12.00', tot_min: 481 }), false);
  assert.equal(eRipartizione({ note: 'ASSEMBLEA SINDACALE', tot_min: 120 }), false, 'non è una causale «di cui»');
});
