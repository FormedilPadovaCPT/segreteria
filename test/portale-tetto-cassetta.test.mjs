// (04/12/2026, controllo di coerenza, punto B20) Il tetto orario con cui il Gestionale ritira le
// richieste dalla cassetta (MAX_ORA_CASSETTA in portale-richieste) non deve essere più basso di quello
// della cassetta (cassetta_impostazioni.quota_ora nel progetto Servizi): il 13/11 la cassetta è salita a
// 300 per le aule e il Gestionale era rimasto a 120, così oltre 120 richieste in un'ora le firme di
// presenza restavano in attesa e venivano giudicate (entrata o uscita) sull'ora in cui si lavoravano.
// Il valore della cassetta si legge dall'ultimo SQL del progetto Servizi che lo imposta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ts = fs.readFileSync(new URL('../supabase/functions/portale-richieste/index.ts', import.meta.url), 'utf8');
const dirSql = new URL('../supabase/progetto-servizi/sql/', import.meta.url);

function quotaCassetta() {
  let valore = null, file = null;
  for (const nome of fs.readdirSync(dirSql).filter((n) => n.endsWith('.sql')).sort()) {
    const sql = fs.readFileSync(new URL(nome, dirSql), 'utf8');
    if (!sql.includes('cassetta_impostazioni')) continue;
    const re = /\(\s*'quota_ora'\s*,\s*'(\d+)'|set\s+valore\s*=\s*'(\d+)'[^;]*where\s+chiave\s*=\s*'quota_ora'/gi;
    for (const m of sql.matchAll(re)) { valore = Number(m[1] ?? m[2]); file = nome; }
  }
  return { valore, file };
}

test('il tetto del Gestionale per la cassetta non è sotto quello della cassetta', () => {
  const m = ts.match(/const MAX_ORA_CASSETTA = (\d+)/);
  assert.ok(m, 'MAX_ORA_CASSETTA non trovato in portale-richieste');
  const { valore, file } = quotaCassetta();
  assert.ok(valore, 'quota_ora della cassetta non trovata negli SQL del progetto Servizi');
  assert.ok(Number(m[1]) >= valore,
    `portale-richieste ritira al massimo ${m[1]} richieste all'ora, la cassetta ne accetta ${valore} (${file})`);
});
