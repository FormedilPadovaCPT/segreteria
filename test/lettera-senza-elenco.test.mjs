// node --test test/lettera-senza-elenco.test.mjs
// (02/12/2026, chiesto dall'utente) La lettera di incarico mensile può uscire senza l'elenco dei cantieri da
// richiudere: Barellas e Simonetto, una visita a testa a dicembre, hanno ricevuto zone con rientri non loro.
// Resta il numero dei cantieri assegnati; richieste e altri incarichi escono come sempre; la scelta non si salva.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../js/fatture-tecnici.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const doc = readFileSync(new URL('../js/fatture-tecnici-doc.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const aiuto = readFileSync(new URL('../js/aiuto.js', import.meta.url), 'utf8');

const corpo = js.slice(js.indexOf('function togliElenco'), js.indexOf('\n}\n', js.indexOf('function togliElenco')) + 2);
const togliElenco = new Function(`${corpo}; return togliElenco;`)();

test('spuntata, toglie solo i rientri e ne tiene il conto per il protocollo', () => {
  const d = { ncAperte: [{ nr_verbale: '0100' }, { nr_verbale: '0101' }], richieste: [{ id: 1 }], sospesi: [{ cosa: 'Docenza' }] };
  const s = togliElenco(d, true);
  assert.deepEqual(s.ncAperte, []);
  assert.equal(s.senzaElenco, true);
  assert.equal(s.ncNonRiportati, 2);
  assert.equal(s.richieste.length, 1, 'le richieste restano');
  assert.equal(s.sospesi.length, 1, 'gli altri incarichi restano');
  assert.equal(togliElenco(d, false), d, 'non spuntata, la lettera è quella di sempre');
});

test('la casella non è un campo salvato e vale per anteprima e invio', () => {
  assert.match(js, /id="fi-senza-elenco"/);
  assert.ok(!/senza_elenco|senzaElenco:/.test(js.slice(js.indexOf('const leggi = () => ({'), js.indexOf('$(\'#fi-salva\')'))), 'fuori da leggi()');
  assert.match(js, /togliElenco\(await datiLettera\(t, \{ \.\.\.i, \.\.\.leggi\(\) \}\), senzaElenco\(\)\)/);
  assert.match(js, /inviaLettera\(t, \{ \.\.\.i, \.\.\.leggi\(\) \}, ev\.currentTarget, \{ senzaElenco: senzaElenco\(\) \}\)/);
  assert.match(js, /togliElenco\(await datiLettera\(t, inc\), !integrazione && opz\.senzaElenco\)/, 'l\'integrazione porta sempre l\'elenco');
});

test('nel PDF la sezione non esce: «Nessun cantiere con ritorno previsto» sarebbe falso', () => {
  assert.match(doc, /if \(!d\.senzaElenco\) bandaTitolo\(c, `CANTIERI CON RITORNO PREVISTO DA RICHIUDERE/);
  assert.match(doc, /if \(d\.senzaElenco\) \{[\s\S]*?\} else if \(d\.ncAperte\?\.length\) \{/);
});

test('il protocollo dice che l\'elenco non è riportato, e c\'è la nuvoletta', () => {
  assert.match(js, /elenco dei cantieri da richiudere non riportato, scelta della segreteria/);
  assert.match(aiuto, /'fi-senza-elenco':/);
});

// (02/12/2026, chiesto dall'utente) nella tabella dei rientri l'IPC esce col suo colore, gli stessi del verbale PDF
// (i colori sono quelli di gestionale-visite/verbale-pdf.js: ALTO 200,30,30; MEDIO 231,80,15; BASSO 210,170,0)
test('l\'IPC della lettera ha i colori del verbale e la colonna non taglia «MEDIO»', () => {
  assert.ok(doc.includes('ALTO: { pieno: [200, 30, 30]'), 'ALTO');
  assert.ok(doc.includes('MEDIO: { pieno: [231, 80, 15]'), 'MEDIO');
  assert.ok(doc.includes('BASSO: { pieno: [210, 170, 0]'), 'BASSO');
  assert.ok(doc.includes("['IPC', DX - 38]"), 'colonna IPC più larga');
  assert.ok(doc.includes('const col = COLORI_IPC[String(r.ipc'), 'il colore si sceglie dall\'IPC della riga');
});

// (02/12/2026, chiesto dall'utente) al punto 9 esce l'account del tecnico al posto di nome.cognome@did…
test('il punto 9 porta l\'account del tecnico, e solo se è un account did', () => {
  const c = js.slice(js.indexOf('function conAccount'), js.indexOf('\n}\n', js.indexOf('function conAccount')) + 2);
  const conAccount = new Function(`${c}; return conAccount;`)();
  const testo = '9) Comunicazioni con l\'Area Sicurezza e Salute e per le visite in cantiere: utilizzare esclusivamente il proprio account nome.cognome@did.formedilpadova.it.';
  assert.ok(conAccount(testo, 'Eros.Barellas@did.formedilpadova.it').endsWith('account eros.barellas@did.formedilpadova.it.'));
  assert.equal(conAccount(testo, 'cpt@formedilpadova.it'), testo, 'un indirizzo che non è did lascia il segnaposto');
  assert.equal(conAccount(testo, ''), testo, 'senza e-mail lascia il segnaposto');
  assert.match(js, /testo: conAccount\(conf\.incarico_visite_testo \|\| '', t\.email\)/);
});
