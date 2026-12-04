// node --test test/fatture-blocco-questioni.test.mjs
// (20/10/2026) Una fattura che copre un verbale con una questione aperta (segnalata dal Coordinatore e non chiusa,
// o verbale riaperto e non richiuso) non va in pagamento. Il blocco vero è nel database (trigger su
// s_fatture_tecnici, gestionale-visite/supabase/sql/2026_10_20_questioni_verbali.sql; prova in tests-db/45):
// qui si tiene fermo che la segreteria lo veda PRIMA, e che il mandato non prenda un numero per fatture bloccate.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leggi = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const mandati = leggi('js/fatture-tecnici-mandati.js');
const fatture = leggi('js/fatture-tecnici-fatture.js');

test('il mandato controlla i verbali prima di prendere il numero', () => {
  const controllo = mandati.indexOf("sb.rpc('fattura_questioni_aperte', { p_fatture: ids })");
  const numero = mandati.indexOf("sb.from('s_mandati_pagamento').insert(");
  assert.ok(controllo > 0, 'il controllo c\'è');
  assert.ok(numero > 0 && controllo < numero, 'e viene prima del numero del mandato, che non va bruciato');
  assert.match(mandati, /if \(eBB\) throw new Error\('Non sono riuscito a controllare/, 'una lettura fallita ferma il mandato, non lo lascia passare');
});

test('le fatture bloccate non si spuntano per il mandato', () => {
  assert.match(mandati, /bloccate\[f\.id\] \? 'disabled title="Ha verbali con questioni aperte"' : 'checked'/);
});

test('se le fatture non passano «in mandato» lo si dice', () => {
  assert.match(mandati, /const \{ error: eMand \} = await sb\.from\('s_fatture_tecnici'\)\.update\(\{ stato: 'mandato'/);
  assert.match(mandati, /if \(eMand\) throw new Error/);
});

test('il dettaglio della fattura dice perché non può andare in pagamento', () => {
  assert.match(fatture, /sb\.rpc\('fattura_questioni_aperte', \{ p_fatture: \[f\.id\] \}\)/);
  assert.match(fatture, /⛔ Non può andare in pagamento\.<\/strong>/);
  assert.match(fatture, /La fermano: \$\{altrePendenze\.map/, 'con i verbali e il motivo');
  assert.match(fatture, /blocco\.error \?/, 'e se la lettura fallisce lo dice invece di tacere');
});

// (02/12/2026) La chiusura del mese dice subito quali verbali fermeranno la fattura, con la stessa regola del
// database (visite_pendenze_aperte, su cui ora poggia anche fattura_questioni_aperte), e chiede conferma prima di
// protocollare il riepilogo. Non blocca: il blocco resta sul pagamento.
const chiusura = leggi('js/fatture-tecnici.js');

test('la chiusura del mese legge le pendenze dei verbali dal database', () => {
  assert.match(chiusura, /sb\.rpc\('visite_pendenze_aperte', \{ p_visite: visiteMese \}\)/);
  assert.match(chiusura, /⛔ La fattura di questo riepilogo si fermerà:/);
  assert.match(chiusura, /pend\.error \? `<div[^`]*Non sono riuscito a controllare se ci sono verbali che fermeranno la fattura/, 'una lettura fallita si dice, non diventa «nessuna»');
});

test('prima di protocollare il riepilogo chiede conferma, e non lo impedisce', () => {
  const conferma = chiusura.indexOf('const ferme = pendSel();');
  const congela = chiusura.indexOf('await congelaEInvia(t, inc, anno, mese, righe.filter((r) => r.sel)');
  assert.ok(conferma > 0 && conferma < congela, 'la conferma viene prima del congelamento');
  assert.match(chiusura, /if \(ferme\.length && !confirm\(/);
});

// (02/12/2026, deciso dall'utente) La fattura la approva la SEGRETERIA; il Coordinatore chiude i verbali che la
// fermano. Il database rifiuta s_fattura_decisione a chi non è segreteria (tests-db/59); qui si tiene fermo che
// l'avviso al Coordinatore parta solo per le fatture ferme ed elenchi i verbali, e che la segreteria lo sappia.
const avviso = leggi('supabase/functions/avviso-approvazione/index.ts');

test('l\'avviso al Coordinatore parte solo se dei verbali fermano la fattura', () => {
  const blocchi = avviso.indexOf("sbUtente.rpc('fattura_questioni_aperte', { p_fatture: fatture.map((f) => f.id) })");
  /* (03/12/2026) come l'utente: con la chiave di servizio visite_pendenze_aperte non risponde (nessun ruolo nel
     JWT) e l'elenco tornava sempre vuoto, quindi la mail non partiva mai */
  assert.ok(!/\bsb\.rpc\('fattura_questioni_aperte'/.test(avviso), 'mai con la chiave di servizio');
  const invio = avviso.indexOf("gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.ok(blocchi > 0 && blocchi < invio, 'i blocchi si leggono prima di spedire');
  assert.match(avviso, /if \(!ferme\.length\) \{\n\s+return json\(\{ ok: true, inviata: false/, 'senza verbali che la fermano la mail non parte');
  assert.match(avviso, /if \(eBB\) \{[\s\S]{0,300}throw new Error\('Non sono riuscito a leggere i verbali/, 'una lettura fallita si dice, non diventa «niente che la ferma»');
  assert.match(avviso, /const NON_SERVE = 'non serve: nessun verbale la ferma'/);
});

test('la mail elenca i verbali e non chiede di approvare la fattura', () => {
  assert.match(avviso, /blocchiDi\[f\.id\]\.map\(\(b\) => `\\n  · \$\{b\.nr_verbale/);
  assert.match(avviso, /Non serve approvare/);
  assert.doesNotMatch(avviso, /aspetta la sua approvazione|aspettano la sua approvazione|Approva dall'app/);
  assert.match(avviso, /`Verbali da sistemare per la fattura n° /);
});

test('nella segreteria «Approva» è della segreteria, spento se la fattura è ferma', () => {
  assert.doesNotMatch(fatture, /Approva \(coordinatore\)/);
  assert.match(fatture, /id="df-appr"\$\{approvaSpento \? ` disabled/);
  assert.match(fatture, /const approvaSpento = fermata \?[\s\S]{0,120}: controlloErr \?[\s\S]{0,120}: daControllare\.length \?[\s\S]{0,220}: blocco\.error \?/, 'spento se ferma, se il controllo non riesce, se resta un verbale senza controllo (04/12/2026) o se la lettura fallisce');
  assert.match(fatture, /&& \(fermata \|\| blocco\.error\) \? `<button class="btn btn-ghost btn-sm" id="df-avvisa">/, 'l\'avviso si rimanda solo se ha qualcosa da dire');
  assert.match(fatture, /avvisoNonServe\(f\.avviso_appr_esito\)/, '«non serve» non è un avviso fallito');
  const home = leggi('js/home.js');
  assert.match(home, /!String\(f\.avviso_appr_esito\)\.startsWith\('non serve'\)/, 'e il cruscotto non lo conta fra i non partiti');
});

/* (03/12/2026) i verbali «da decidere» (il controllo li segnala, nessuno ha deciso) fermano la fattura anche qui:
   aprendo la fattura si esegue il controllo del gestionale, che ne scrive l'esito nel database */
test('aprendo la fattura si controllano i verbali con i file del gestionale, prima di leggere i blocchi', () => {
  const ctrl = leggi('js/controllo-verbali-fattura.js');
  assert.match(ctrl, /'https:\/\/formedilpadovacpt\.github\.io\/gestionale-visite\/'/, 'gli stessi file del gestionale pubblicato');
  assert.match(ctrl, /\['controllo-verbale\.js', 'riepilogo-verbali\.js', 'questioni-verbali\.js'\]/, 'nell\'ordine giusto');
  assert.match(ctrl, /controllaFattura\(fatturaId, 'segreteria'\)/);
  assert.doesNotMatch(ctrl, /function analizza\(/, 'nessuna copia dei controlli in questa app');
  const corpo = fatture.slice(fatture.indexOf('export async function dettaglioFattura'));
  const controllo = corpo.indexOf('await controllaVerbaliFattura(f.id)');
  const blocchi = corpo.indexOf("sb.rpc('fattura_questioni_aperte', { p_fatture: [f.id] })");
  assert.ok(controllo > 0 && controllo < blocchi, 'prima il controllo (che registra l\'esito), poi la lettura di che cosa ferma la fattura');
  assert.match(corpo, /catch \(e\) \{ controlloErr = /, 'se il controllo fallisce si dice');
  assert.match(corpo, /Non sono riuscito a controllare i verbali della fattura/);
  assert.match(corpo, /\/\^da decidere:\/\.test/, 'i verbali da decidere si mostrano a parte');
});
