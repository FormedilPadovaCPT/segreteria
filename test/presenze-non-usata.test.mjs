// RICHIESTA APPROVATA MA NON USATA (27/11/2026, chiesto dall'utente).
// Caso vero: permesso per visita medica del 26/11 dalle 9 alle 10 (richiesta n° 45), approvato,
// poi il dipendente è arrivato in orario. Il visto resta; la richiesta esce dai conteggi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { righeDellaRichiesta } from '../js/presenze-doc.js';

const senzaCommenti = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const presenze = senzaCommenti(readFileSync(new URL('../js/presenze.js', import.meta.url), 'utf8'));
const amm = senzaCommenti(readFileSync(new URL('../js/amministrazione.js', import.meta.url), 'utf8'));

test('le righe di una richiesta si riconoscono dalla nota, senza prendere quelle di un numero più lungo', () => {
  const righe = [
    { id: 1, note: 'Richiesta n° 45' },
    { id: 2, note: 'Richiesta n° 45 — visita medica oltre il tetto di ore annue (art. 45 c.3-4)' },
    { id: 3, note: 'Richiesta n° 4' },
    { id: 4, note: 'Richiesta n° 450' },
    { id: 5, note: null },
    { id: 6, note: 'dalla griglia presenze' },
  ];
  assert.deepEqual(righeDellaRichiesta(righe, 45).map((r) => r.id), [1, 2]);
  assert.deepEqual(righeDellaRichiesta(righe, 4).map((r) => r.id), [3]);
  assert.deepEqual(righeDellaRichiesta(null, 4), []);
});

test('una richiesta non usata non sta fra le ore in arrivo dei saldi', () => {
  assert.match(presenze, /inArrivo = \(r4\.data \|\| \[\]\)\.filter\(\(r\) => !r\.righe_generate && !r\.non_usata_il\)/);
  assert.match(presenze, /select\('tipo, monte, ore, data_inizio, righe_generate, aut_stato, non_usata_il'\)/);
});

test('su una richiesta non usata non si offre più «Genera le righe»', () => {
  assert.match(presenze, /r\.aut_stato === 'approvata' && !r\.righe_generate && !eNonUsata\(r\) && !state\.soloDirettore/);
});

test('recupero e supplementari già in banca ore non si tolgono da soli', () => {
  const f = presenze.slice(presenze.indexOf('async function segnaNonUsata'));
  assert.ok(f.length > 0);
  assert.match(f.slice(0, 600), /r\.righe_generate && \(eSuppl\(r\) \|\| r\.tipo === 'recupero'\)/);
  // il visto del Direttore non si tocca: l'aggiornamento non scrive aut_stato
  const upd = f.slice(f.indexOf("from('s_ferie_richieste').update"), f.indexOf("from('s_ferie_richieste').update") + 400);
  assert.ok(!/aut_stato/.test(upd), 'la richiesta non usata resta approvata');
});

test('nella pagina dell’Amministrazione la non usata non chiede la presa visione', () => {
  assert.match(amm, /ferie\.filter\(\(r\) => !r\.amm_visto_il && !r\.non_usata_il\)/);
  assert.match(amm, /'non usata'/);
});
