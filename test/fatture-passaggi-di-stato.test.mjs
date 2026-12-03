// Le fatture dei tecnici cambiano stato solo nell'ordine dei pulsanti (03/12/2026, punto B2 del controllo di
// coerenza, seconda parte). Il trigger s_tg_fattura_passaggi elenca, per ogni stato, da dove ci si arriva; ogni
// pulsante della scheda della fattura deve comparire solo negli stati da cui il database accetta il passaggio,
// altrimenti promette un'azione che il server rifiuta. Il mandato rifà il controllo di freschezza dei verbali.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leggi = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sql = leggi('supabase/sql/2026_12_03_fatture_passaggi_di_stato.sql');
const js = leggi('js/fatture-tecnici-fatture.js');

/* da dove si arriva a ogni stato, letto dal trigger */
function ammessi() {
  const m = {};
  for (const r of sql.matchAll(/when '(\w+)'\s+then array\[([^\]]*)\]/g)) {
    m[r[1]] = [...r[2].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  }
  return m;
}

/* gli stati in cui la scheda disegna il pulsante */
function statiPulsante(id) {
  const i = js.indexOf(`id="${id}"`);
  assert.ok(i > 0, 'pulsante ' + id);
  const riga = js.slice(js.lastIndexOf('\n', i), i);
  const arr = riga.match(/\[([^\]]+)\]\.includes\(f\.stato\)/);
  if (arr) return [...arr[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  if (/FATTURA_APERTA\.includes\(f\.stato\)/.test(riga)) {
    return [...js.match(/const FATTURA_APERTA = \[([^\]]+)\]/)[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  }
  const uno = riga.match(/f\.stato === '(\w+)'/);
  assert.ok(uno, 'condizione del pulsante ' + id);
  return [uno[1]];
}

test('il trigger elenca i passaggi previsti', () => {
  const a = ammessi();
  assert.deepEqual(a.mandato, ['approvata']);
  assert.deepEqual(a.pagata, ['mandato']);
  assert.deepEqual(a.annullata, ['ricevuta', 'attesa', 'verificata', 'standby']);
  assert.ok(!a.standby.includes('mandato') && !a.standby.includes('pagata'), 'dopo il mandato non si torna indietro');
  assert.match(sql, /tg_op = 'INSERT'[\s\S]*not in \('ricevuta', 'attesa'\)/, 'si nasce ricevuta o in attesa');
  assert.match(sql, /auth\.uid\(\) is null or coalesce\(new\.importato_da_access, false\)/, 'storico Access fuori');
});

test('ogni pulsante compare solo dove il database accetta il passaggio', () => {
  const a = ammessi();
  for (const [id, verso] of [['df-verif', 'verificata'], ['df-appr', 'approvata'], ['df-standby', 'standby'], ['df-pagata', 'pagata'], ['ff-annulla', 'annullata']]) {
    for (const s of statiPulsante(id)) assert.ok(a[verso].includes(s), `${id} da «${s}» a «${verso}»: il database lo rifiuta`);
  }
});

test('una fattura nuova nasce «ricevuta»', () => {
  assert.match(js, /\.insert\(\{ \.\.\.d, stato: 'ricevuta'/);
});

test('al mandato si rifà il controllo di freschezza dei verbali', () => {
  assert.ok(sql.includes("if new.stato in ('approvata', 'mandato') and new.stato is distinct from old.stato then"));
  assert.ok(sql.includes('non può andare nel mandato'));
});
