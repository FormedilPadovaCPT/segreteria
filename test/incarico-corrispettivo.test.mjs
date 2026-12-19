// Ore e tariffa sull'incarico dei servizi a corrispettivo (19/12/2026, consulenza m11 Vittadello):
// l'incarico nasceva senza ore e corrispettivo, e la chiusura del mese (parte c, che li legge
// dall'incarico) non vedeva mai le consulenze da pagare a ore. Girano con `node --test test/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { corrispettivoIncarico, corrispettivoUguale } from '../js/incarico-corrispettivo.js';

const leggi = (f) => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('consulenza e conferenza a corrispettivo: ore e tariffa vanno sull\'incarico', () => {
  const m11 = { spesa_ordinaria: false, ore: 3, corrispettivo: 50 };
  assert.deepEqual(corrispettivoIncarico('s_consulenze', m11), { ore: 3, corrispettivo: 50 });
  assert.deepEqual(corrispettivoIncarico('s_conferenze_cantiere', { spesa_ordinaria: false, ore: '2', corrispettivo: '50' }),
    { ore: 2, corrispettivo: 50 });
  // tariffa senza ore: la chiusura del mese conta 1 (coalesce), qui le ore restano vuote, non inventate
  assert.deepEqual(corrispettivoIncarico('s_consulenze', { spesa_ordinaria: false, corrispettivo: 50 }), { ore: null, corrispettivo: 50 });
});

test('spesa ordinaria, tariffa vuota o richiesta di visita: niente tariffa sull\'incarico', () => {
  const vuoto = { ore: null, corrispettivo: null };
  assert.deepEqual(corrispettivoIncarico('s_consulenze', { spesa_ordinaria: true, ore: 3, corrispettivo: 50 }), vuoto);
  assert.deepEqual(corrispettivoIncarico('s_consulenze', { spesa_ordinaria: null, ore: 3, corrispettivo: 50 }), vuoto, 'vuoto = ordinaria');
  assert.deepEqual(corrispettivoIncarico('s_consulenze', { spesa_ordinaria: false, ore: 3, corrispettivo: null }), vuoto);
  assert.deepEqual(corrispettivoIncarico('s_consulenze', { spesa_ordinaria: false, ore: 3, corrispettivo: 0 }), vuoto);
  // la visita si paga dal verbale: una tariffa sull'incarico la conterebbe due volte
  assert.deepEqual(corrispettivoIncarico('s_visite_richieste', { spesa_ordinaria: false, ore: 3, corrispettivo: 50 }), vuoto);
  assert.deepEqual(corrispettivoIncarico('s_segnalazioni', { spesa_ordinaria: false, ore: 3, corrispettivo: 50 }), vuoto);
});

test('confronto fra incarico e pratica: numeri e testi del database', () => {
  assert.ok(corrispettivoUguale({ ore: '3', corrispettivo: '50' }, { ore: 3, corrispettivo: 50 }));
  assert.ok(corrispettivoUguale({ ore: null, corrispettivo: null }, { ore: null, corrispettivo: null }));
  assert.ok(!corrispettivoUguale({ ore: null, corrispettivo: null }, { ore: 2, corrispettivo: 50 }), 'la consulenza 6 di prima');
});

test('la chiusura del mese paga l\'incarico a corrispettivo solo se eseguito o chiuso', () => {
  const sql = fs.readFileSync(new URL('../supabase/sql/2026_12_19_incarichi_a_corrispettivo_solo_eseguiti.sql', import.meta.url), 'utf8');
  assert.ok(/and i\.stato in \(''eseguito'', ''chiuso''\)/.test(sql), 'la condizione sullo stato');
  assert.ok(/if n <> 1 then raise exception/.test(sql), 'cambia un punto solo, o si ferma');
});

test('l\'incarico nasce con ore e tariffa, e le segue quando la pratica cambia', () => {
  const inc = leggi('incarico-tecnico.js');
  assert.ok(/visite_previste: visitePreviste \|\| null,[\s\S]{0,200}\.\.\.corrispettivoIncarico\(tabella, pratica\),\n\s*stato: 'aperto'/.test(inc),
    'creaIncaricoDaPratica copia ore e tariffa');
  assert.ok(/export async function allineaCorrispettivoIncarico/.test(inc));
  assert.ok(/if \(error \|\| !inc\) \{\n\s*toast\(`Non sono riuscito a leggere l'incarico/.test(inc), 'se non legge lo dice');
  assert.ok(/è già registrata e resta com'è/.test(inc), 'la prestazione già registrata non si tocca, e lo dice');
  assert.ok(/allineaCorrispettivoIncarico\(\{ tabella: 's_consulenze', pratica: \{ \.\.\.p, \.\.\.agg \} \}\)/.test(leggi('consulenze.js')));
  assert.ok(/allineaCorrispettivoIncarico\(\{ tabella: 's_conferenze_cantiere', pratica: daMaschera\(p\) \}\)/.test(leggi('conferenze.js')));
});
