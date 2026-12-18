// Analisi aula del fascicolo del corso (18/12/2026, chiesto dall'utente dopo il convegno ITL, corso 332):
// ruolo e mansione nella stessa cella, «non indicato» al posto di «da indicare», colonna della presenza e
// riepilogo «Composizione dell'aula» a corso svolto. Le funzioni pure si provano estraendole dal sorgente
// (il modulo importa librerie del browser); il resto sulla forma del sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const qui = path.dirname(fileURLToPath(import.meta.url));
const doc = readFileSync(path.join(qui, '../js/corsi-doc.js'), 'utf8').replace(/\r\n/g, '\n');
const corsi = readFileSync(path.join(qui, '../js/corsi.js'), 'utf8').replace(/\r\n/g, '\n');

/* le funzioni dal blocco «per l'analisi aula» */
const blocco = doc.slice(doc.indexOf('/* ── per l\'analisi aula'), doc.indexOf('/* il registro presenze in ordine di cognome'));
const f = new Function(blocco.replace(/export /g, '') + '\nreturn { etichettaRuolo, ruoloMansione, presenzaDi };')();

test('etichetta del ruolo: minuscole con l\'iniziale grande, le sigle restano', () => {
  assert.equal(f.etichettaRuolo('COORDINATORE PER LA SICUREZZA'), 'Coordinatore per la sicurezza');
  assert.equal(f.etichettaRuolo('RSPP'), 'RSPP');
  assert.equal(f.etichettaRuolo('RLST'), 'RLST');
  assert.equal(f.etichettaRuolo('—'), '');
  assert.equal(f.etichettaRuolo(null), '');
});

test('ruolo e mansione insieme, senza ripetere e senza «Altro»', () => {
  assert.equal(f.ruoloMansione({ ruolo: 'RSPP', mansione: 'DIRETTORE TECNICO' }), 'RSPP · DIRETTORE TECNICO');
  assert.equal(f.ruoloMansione({ ruolo: 'TECNICO', mansione: null }), 'Tecnico');
  assert.equal(f.ruoloMansione({ ruolo: null, mansione: 'CSP/CSE' }), 'CSP/CSE');
  assert.equal(f.ruoloMansione({ ruolo: 'ALTRO', mansione: 'Operatore sindacale' }), 'Operatore sindacale');
  assert.equal(f.ruoloMansione({ ruolo: 'CONSULENTE', mansione: 'consulente' }), 'consulente');
  assert.equal(f.ruoloMansione({ ruolo: null, mansione: '' }), '');
});

test('presenza leggibile: presente in chiaro, gli altri esiti in grigio', () => {
  assert.deepEqual(f.presenzaDi({ esito: 'presente' }), { t: 'presente', ok: true });
  assert.deepEqual(f.presenzaDi({ esito: 'presente_online' }), { t: 'presente online', ok: true });
  assert.deepEqual(f.presenzaDi({ esito: 'assente' }), { t: 'assente', ok: false });
  assert.deepEqual(f.presenzaDi({ esito: 'in_attesa' }), { t: '—', ok: false });
});

test('nel PDF e nell\'avviso non c\'è più «da indicare»: c\'è «non indicato»', () => {
  const analisi = doc.slice(doc.indexOf('export async function pdfAnagrafichePartecipanti'), doc.indexOf('IL FOGLIO DELLE FIRME DI PRESENZA'));
  assert.ok(!/'da indicare'/.test(analisi), 'il PDF non scrive «da indicare»');
  assert.match(analisi, /'non indicato'/);
  assert.match(analisi, /COMPOSIZIONE DELL\\'AULA/);
  assert.match(analisi, /'Presenza'/);
  const avviso = corsi.slice(corsi.indexOf("$('#co-anagrafiche')"), corsi.indexOf("$('#co-attestati')"));
  assert.match(avviso, /«non indicato»/);
  assert.ok(!/«da indicare»/.test(avviso));
});
