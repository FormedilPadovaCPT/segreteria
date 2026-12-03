// (03/12/2026, controllo di coerenza) I compensi delle asseverazioni vanno in pagamento solo alla delibera della
// Commissione (regola del 07/10/2026). Dal 30/11 la data del parere sulla pratica è il parere motivato 5.D.6 del
// gruppo di verifica, che viene prima: tre pratiche erano entrate nel riepilogo di novembre senza delibera.
// Girano con `node --test test/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sql = fs.readFileSync(new URL('../supabase/sql/2026_12_03_asseverazioni_solo_alla_delibera.sql', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n');
const d = sql.slice(sql.indexOf('/* d) asseverazioni'), sql.indexOf('/* e)') > 0 ? sql.indexOf('/* e)') : undefined);

test('la parte d) chiede la delibera, non il parere', () => {
  assert.ok(d.length > 1000, 'trovo la parte d) del calcolo');
  const cond = d.slice(d.indexOf('and (a.data_delibera is not null'));
  const fine = cond.indexOf('\n        and (\n');
  const w = cond.slice(0, fine);
  assert.ok(/a\.data_delibera is not null/.test(w), 'la data della delibera basta');
  assert.ok(!/data_parere/.test(w), 'la data del parere (5.D.6) non basta più');
  assert.ok(!/parere_emesso/.test(w), 'nemmeno lo stato «parere emesso»');
  assert.ok(/'delibera_cptc', 'asseverata', 'diniego'/.test(w), 'gli stati dopo la Commissione');
});

test('il mese resta quello della delibera', () => {
  assert.ok(/coalesce\(a\.data_delibera, a\.data_parere,/.test(d), 'data di riferimento: prima la delibera');
});
