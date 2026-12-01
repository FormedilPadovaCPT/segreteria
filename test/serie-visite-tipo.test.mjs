// node --test test/serie-visite-tipo.test.mjs
// (01/12/2026, chiesto dall'utente) BARZON, richiesta n. 7: l'impresa ha scelto nel portale «Serie di visite con
// periodicità da concordare», ma la richiesta è entrata come visita singola, la maschera non permetteva di cambiarla e
// quindi non mostrava il numero di visite da far autorizzare. Sul foglio al Direttore uscivano anche
// «comm. [object Object]» e «€ 4».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tipoRichiestaCambio } from '../js/serie-visite.js';
import { committenteTesto, importoTesto } from '../js/cantiere-incarico-regole.js';

const leggi = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const v = leggi('../js/visite.js');
const portale = leggi('../supabase/functions/portale-richieste/index.ts');
const aiuto = leggi('../js/aiuto.js');

test('il cambio fra visita singola e serie', () => {
  assert.deepEqual(tipoRichiestaCambio({ tipo_richiesta: 'visita' }, 'serie'), { tipo_richiesta: 'serie', tipo_richiesta_id: 2 });
  assert.equal(tipoRichiestaCambio({ tipo_richiesta: 'serie' }, 'serie'), null, 'nessun cambio, niente da scrivere');
  assert.equal(tipoRichiestaCambio({ tipo_richiesta: 'visita' }, 'visita'), null);
  assert.deepEqual(tipoRichiestaCambio({ tipo_richiesta: 'serie', tipo_richiesta_id: 2, visite_previste: 15 }, 'visita'),
    { tipo_richiesta: 'visita', tipo_richiesta_id: 1, visite_previste: null }, 'tornando a visita singola il numero della serie si toglie');
  assert.equal(tipoRichiestaCambio({ tipo_richiesta: 'serie', tipo_richiesta_id: 3 }, 'visita').tipo_richiesta_id, 3, 'una voce che non è una serie resta');
  assert.equal(tipoRichiestaCambio({ tipo_richiesta: 'visita' }, 'altro'), null);
});

test("la maschera ha la scelta, bloccata dopo l'autorizzazione, con la nuvoletta", () => {
  assert.ok(v.includes('<select id="vs-tipo"'), "c'è la tendina");
  assert.ok(v.includes(`<select id="vs-tipo" \${p.incarico_id || p.aut_stato === 'approvata' ? 'disabled`), "dopo l'autorizzazione non si cambia");
  assert.ok(v.includes("$('#vs-tipo')?.addEventListener('change'") && v.includes('tipoRichiestaCambio(p, ev.currentTarget.value)'), 'il cambio si salva');
  assert.ok(v.includes('l’impresa ha scelto: ${esc(p.tipo_visita)}'), "si vede che cosa ha scelto l'impresa");
  assert.ok(/'vs-tipo':/.test(aiuto), "la nuvoletta c'è");
});

test('dal portale la serie entra come serie', () => {
  assert.ok(portale.includes("const serie = /serie/i.test(String(d.vis_tipo_visita || d.tipo_visita || ''))"));
  assert.ok(portale.includes("tipo_richiesta: serie ? 'serie' : 'visita', tipo_richiesta_id: serie ? 2 : 1"));
  assert.ok(!portale.includes("return { tipo_richiesta: 'visita', cantieri"), 'non più visita fissa');
  const serie = (t) => /serie/i.test(String(t || ''));
  assert.equal(serie('Serie di visite con periodicità da concordare'), true);
  assert.equal(serie('Visita singola'), false);
});

test('committente e importo leggibili sul foglio al Direttore', () => {
  assert.equal(committenteTesto({ tipo: 'giuridica', ragione_sociale: 'LDM HOME SRL' }), 'LDM HOME SRL');
  assert.equal(committenteTesto({ tipo: 'fisica', nome: 'Mario', cognome: 'Rossi' }), 'Mario Rossi');
  assert.equal(committenteTesto('ROSSI MARIO'), 'ROSSI MARIO', 'le pratiche di prima hanno il testo');
  assert.equal(committenteTesto(null), '');
  assert.equal(importoTesto(4), 'importo 1.000.001–1.500.000 €');
  assert.equal(importoTesto('1'), 'importo fino a 250.000 €');
  assert.equal(importoTesto('350000'), '€ 350000', "un importo scritto resta com'è");
  assert.equal(importoTesto(null), '');
  assert.ok(!v.includes('comm. ${c.committente}') && !v.includes('comm. ${esc(c.committente)}'), "niente più oggetto stampato così com'è");
  assert.ok(v.includes("['Tipologia richiesta',"), "l'etichetta ha lo spazio");
});
