// I verbali in bozza nella chiusura del mese (05/12/2026, deciso dall'utente: «senza spunta»; controllo di
// coerenza, rapporto 4 punto B3). s_prestazioni_calcola_interna prende ogni visita non eliminata del mese, anche
// quelle che il tecnico non ha ancora chiuso, e la chiusura le proponeva spuntate come le altre: salvando, una visita
// col verbale non finito diventava una prestazione da pagare. Ora la riga si vede, senza spunta e non selezionabile,
// con la scritta che il verbale non è chiuso; il database rifiuta una prestazione nuova su un verbale in bozza
// (supabase/sql/2026_12_05_prestazioni_bozze.sql, prova tests-db/68). Girano con `node --test test/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ft = fs.readFileSync(new URL('../js/fatture-tecnici.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('la regola: visita col verbale non definitivo e non ancora congelata', () => {
  const m = ft.match(/const inBozza = (\(r\) => [^;]+);/);
  assert.ok(m, 'inBozza in fatture-tecnici.js');
  const inBozza = vm.runInNewContext(m[1]);
  assert.equal(inBozza({ visita_id: 'a', stato_visita: 'bozza' }), true, 'bozza del mese');
  assert.equal(inBozza({ visita_id: 'a', stato_visita: 'bozza', sorgente: 'mai registrata ottobre 2026' }), true, 'anche fra le mai registrate');
  assert.equal(inBozza({ visita_id: 'a', stato_visita: 'definitivo' }), false, 'definitivo: si paga');
  assert.equal(inBozza({ visita_id: 'a', stato_visita: 'bozza', prestazione_id: 7 }), false,
    'già congelata e poi riaperta: la ferma la riapertura sul pagamento, non questa regola');
  assert.equal(inBozza({ incarico_id: 3 }), false, 'le righe che non sono visite non c\'entrano');
});

test('nell\'elenco: senza spunta, casella spenta, scritta e stato «bozza»', () => {
  assert.ok(/sel: !r\.fattura_id && !r\.chiusa_il && !r\.mai && !inBozza\(r\)/.test(ft), 'nasce senza spunta');
  assert.ok(/bozza: inBozza\(r\)/.test(ft), 'la riga sa di essere in bozza');
  assert.ok(/\$\{r\.fattura_id \|\| r\.chiusa_il \|\| r\.bozza \? 'disabled' : ''\}/.test(ft), 'la casella non si accende');
  assert.ok(/r\.bozza \? `<br><span class="dt-cella dt-scaduto"[^`]*verbale in bozza: il tecnico non l’ha ancora chiuso/.test(ft), 'la scritta sulla riga');
  assert.ok(/r\.bozza \? '<span class="dt-cella dt-senzadata" style="padding:0 5px">bozza<\/span>'/.test(ft), 'lo stato');
  assert.ok(/const nBozze = righe\.filter\(\(r\) => r\.bozza\)\.length;/.test(ft), 'il conto in testa');
});

test('il database rifiuta una prestazione nuova su un verbale in bozza', () => {
  const sql = fs.readFileSync(new URL('../supabase/sql/2026_12_05_prestazioni_bozze.sql', import.meta.url), 'utf8');
  assert.match(sql, /before insert on public\.s_prestazioni/i);
  assert.match(sql, /revoke execute on function public\.s_tg_prestazione_verbale_chiuso\(\) from public, anon, authenticated/);
});
