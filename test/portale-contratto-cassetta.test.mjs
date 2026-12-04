// (04/12/2026, controllo di coerenza, punto B21) La prova dei moduli del portale (repository servizi,
// e2e/prove/contratto-cassetta.mjs) applica alla cassetta finta una COPIA delle regole di portale-ricevi:
// tipi ammessi, campi obbligatori, dimensione per modulo, identificativo dell'invio. Qui si confronta la
// copia con il codice vero, e con i campi obbligatori che portale-richieste chiede a sua volta: se uno dei
// due cambia senza l'altro, questa prova fallisce.
// Il repository servizi sta accanto a questo solo sul PC: su GitHub la prova si salta e lo dice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';

const ricevi = fs.readFileSync(new URL('../supabase/progetto-servizi/functions/portale-ricevi/index.ts', import.meta.url), 'utf8');
const richieste = fs.readFileSync(new URL('../supabase/functions/portale-richieste/index.ts', import.meta.url), 'utf8');
const fileContratto = new URL('../../servizi/e2e/prove/contratto-cassetta.mjs', import.meta.url);
/* si salta solo se manca il repository servizi (GitHub); se c'è e manca il file, la prova fallisce */
const presente = fs.existsSync(new URL('../../servizi/index.html', import.meta.url));

/* le costanti di portale-ricevi, eseguite davvero (tipi tolti), non lette a occhio */
function costantiRicevi() {
  const blocco = (nome) => {
    const i = ricevi.indexOf(`const ${nome}`);
    assert.ok(i >= 0, `${nome} non trovato in portale-ricevi`);
    const uguale = ricevi.indexOf('=', i);
    const apre = uguale - i + 1 + ricevi.slice(uguale + 1).search(/[[{]|\d/);
    const ch = ricevi[i + apre];
    if (ch !== '[' && ch !== '{') return ricevi.slice(i, ricevi.indexOf('\n', i));
    const chiude = ch === '[' ? ']' : '}';
    let liv = 0;
    for (let j = i + apre; j < ricevi.length; j++) {
      if (ricevi[j] === ch) liv++;
      else if (ricevi[j] === chiude && --liv === 0) return ricevi.slice(i, j + 1);
    }
    throw new Error(`${nome}: blocco non chiuso`);
  };
  const nomi = ['TIPI', 'OBBLIGATORI', 'MAX_CARATTERI_MODULO', 'MAX_CARATTERI_ALTRI'];
  const src = stripTypeScriptTypes(nomi.map(blocco).join('\n') + `\n;globalThis.__c = { ${nomi.join(', ')} };`);
  const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
  return JSON.parse(JSON.stringify(ctx.__c));
}

/* i campi obbligatori di portale-richieste, tipo per tipo, dalla mappa dei moduli */
function obbligatoriRichieste() {
  const out = {};
  for (const m of richieste.matchAll(/\n  (\w+): \{\n(?:(?!\n  \w+: \{)[\s\S])*?\n    obbligatori: \[([^\]]*)\]/g)) {
    out[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  }
  return out;
}

test('la cassetta finta della prova dei moduli applica le regole vere di portale-ricevi', { skip: presente ? false : 'repository servizi non accanto (GitHub): si prova sul PC prima del push' }, async () => {
  const c = await import(fileContratto.href);
  const vero = costantiRicevi();
  assert.deepEqual([...c.TIPI].sort(), [...vero.TIPI].sort(), 'tipi ammessi');
  assert.deepEqual(c.OBBLIGATORI, vero.OBBLIGATORI, 'campi obbligatori');
  assert.deepEqual(c.MAX_CARATTERI_MODULO, vero.MAX_CARATTERI_MODULO, 'dimensione per modulo');
  assert.equal(c.MAX_CARATTERI_ALTRI, vero.MAX_CARATTERI_ALTRI, 'dimensione degli altri moduli');
  assert.ok(ricevi.includes('/^[A-Za-z0-9-]{8,64}$/.test(subId)'), 'portale-ricevi ha cambiato la regola del submission_id: va cambiata anche in contratto-cassetta.mjs');
});

test('portale-richieste chiede gli stessi campi obbligatori della cassetta', () => {
  const vero = costantiRicevi();
  const rich = obbligatoriRichieste();
  assert.deepEqual(Object.keys(rich).sort(), [...vero.TIPI].sort(), 'gli stessi moduli');
  for (const t of vero.TIPI) assert.deepEqual(rich[t], vero.OBBLIGATORI[t], `modulo ${t}`);
});
