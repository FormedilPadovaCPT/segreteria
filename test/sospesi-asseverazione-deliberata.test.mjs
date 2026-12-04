// node test/sospesi-asseverazione-deliberata.test.mjs
// (04/12/2026, controllo di coerenza B23) Nella lettera mensile al tecnico, fra le attività in sospeso, una
// pratica di asseverazione già deliberata («Delibera», delibera_cptc) non compare più: la Commissione ha
// deciso, resta la trasmissione a FORMEDIL Italia, che fa la segreteria. Gemella dell'elenco «decise»
// dell'app asseverazione (src/lib/statiPratica.ts, a_stato_deciso nel database).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/fatture-tecnici.js', import.meta.url), 'utf8');
const m = src.match(/async function sospesiDelTecnico[\s\S]*?const fuori = \[([^\]]*)\]/);
assert.ok(m, 'sospesiDelTecnico: elenco «fuori» non trovato');
const fuori = m[1].split(',').map((x) => x.trim().replace(/'/g, ''));
assert.deepEqual(fuori.sort(), ['archiviata', 'asseverata', 'delibera_cptc', 'diniego'],
  'una pratica deliberata non è più in sospeso per il tecnico');

console.log('sospesi-asseverazione-deliberata: ok');
