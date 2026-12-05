/* I giri automatici e l'orario d'ufficio (05/12/2026, controllo di coerenza, sezione C gruppo 6,
   approvato dall'utente). Il comportamento sta nel database (tests-db/66); qui si controlla che il
   codice delle funzioni dica la stessa cosa del database:
   - risposte-verbali (eccezione 8) gira lunedì-giovedì a ufficio aperto e, per non perdere le
     risposte arrivate nella chiusura natalizia, guarda indietro più giorni di quanti l'ufficio stia
     chiuso (24/12-07/01, riapre l'11/01: 19 giornate);
   - questionari-pubblica non promette più un giro che non c'è: il giro esiste e il commento lo nomina. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leggi = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const sql = leggi('supabase/sql/2026_12_05_giri_in_orario_e_ripubblica_questionari.sql');

test('risposte-verbali: lunedì-giovedì, a ufficio aperto, e la chiusura natalizia coperta', () => {
  assert.match(sql, /schedule := '30 6-17 \* \* 1-4'/, 'il giro non gira più il venerdì');
  assert.match(sql, /if not public\.s_ufficio_aperto\(\) then return; end if;/);
  const src = leggi('supabase/functions/risposte-verbali/index.ts');
  const giorni = Number((/const GIORNI_INDIETRO = (\d+)/.exec(src) || [])[1]);
  assert.ok(giorni >= 19, `guarda indietro ${giorni} giorni: la chiusura dal 23/12 sera all'11/01 ne dura 19`);
});

test('s_ufficio_aperto: gli stessi orari della firma', () => {
  const firma = leggi('js/firma.js');
  assert.ok(firma.includes("['Lunedì', 'dalle 09:00 alle 13:00 e dalle 14:00 alle 16:00']"), 'lunedì fino alle 16');
  assert.ok(firma.includes("['Giovedì', 'dalle 09:00 alle 13:00 e dalle 14:00 alle 18:00']"), 'giovedì fino alle 18');
  const orari = firma.slice(firma.indexOf('orari:'), firma.indexOf('accreditamento:'));
  assert.ok(orari.includes('Giovedì') && !orari.includes('Venerdì'), 'il venerdì l\'ufficio è chiuso');
  assert.match(sql, /extract\(isodow from l\) between 1 and 4/);
  assert.match(sql, /then time '16:00' else time '18:00'/);
  assert.match(sql, /extract\(month from l\) = 12 and extract\(day from l\) >= 24/, 'chiusura dal 24/12');
  assert.match(sql, /extract\(month from l\) = 1 and extract\(day from l\) <= 7/, 'fino al 07/01');
});

test('questionari-pubblica: il giro c\'è, e ritenta solo le non riuscite', () => {
  assert.match(sql, /cron\.schedule\('questionari-pubblica-giro'/);
  assert.match(sql, /like 'non pubblicato%'/);
  const src = leggi('supabase/functions/questionari-pubblica/index.ts');
  assert.match(src, /questionari-pubblica-giro/, 'il commento nomina il giro vero');
});
