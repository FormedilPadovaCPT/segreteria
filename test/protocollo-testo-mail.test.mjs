// (03/12/2026, controllo di coerenza, decisione 3) Le mail che i moduli protocollano da soli scrivono nelle note del
// protocollo il testo vero della mail (prima riga «Da:», poi A, Cc, Oggetto, Allegati, saluto e corpo, senza firma),
// e prendono l'impresa: FORMEDIL PADOVA per i tecnici e i docenti, la Cassa per l'esito delle visite che ha chiesto.
// Se il protocollo resta senza testo o senza impresa, chi protocolla lo vede. Dati INVENTATI: il repository è pubblico.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { noteDellaMail, unisciNote, avvisoProtocolloIncompleto, ENTE, CASSA, SEPARATORE_MAIL } from '../js/protocollo-testo-mail.js';
import { FIRMA_SEGRETERIA } from '../js/firma.js';

const leggi = (f) => fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const mail = {
  to: 'tecnico@esempio.invalid', cc: ['coordinatore@esempio.invalid'],
  oggetto: 'Comunicazione visite in cantiere — mese di dicembre 2026 - Prot_26-27_0999',
  corpo: `Gent.mo Ing. Rossi,\n\nin allegato la comunicazione delle visite in cantiere.\nCantieri assegnati 12.\n\nDistinti saluti.\n\n${FIRMA_SEGRETERIA}`,
  allegati: [{ nome: '2026_12_03_COMU_Rossi_visite.pdf', byte: new Uint8Array() }],
};

test('il testo per le note: «Da:» in testa, intestazioni, saluto e corpo, senza firma', () => {
  const n = noteDellaMail(mail);
  const righe = n.split('\n');
  assert.match(righe[0], /^Da: /);
  assert.equal(righe[1], 'A: tecnico@esempio.invalid');
  assert.equal(righe[2], 'Cc: coordinatore@esempio.invalid');
  assert.match(righe[3], /^Oggetto: FORMEDIL Padova -AREA SICUREZZA E SALUTE- Comunicazione visite in cantiere/);
  assert.equal(righe[4], 'Allegati: 2026_12_03_COMU_Rossi_visite.pdf');
  assert.ok(n.includes('Gent.mo Ing. Rossi,') && n.includes('Cantieri assegnati 12.'));
  assert.ok(!n.includes(FIRMA_SEGRETERIA.trim().split('\n')[0]) || !FIRMA_SEGRETERIA.trim(), 'senza firma');
  assert.ok(noteDellaMail({ ...mail, coda: 'Riepilogo rifatto.' }).endsWith('\n\nRiepilogo rifatto.'));
});

test('unisciNote: il riassunto si sostituisce, la stessa mail non si ripete, una mail nuova si accoda', () => {
  const n = noteDellaMail(mail);
  assert.equal(unisciNote('Cantieri assegnati: 12. Comuni: Padova.', n), n, 'riassunto → mail');
  assert.equal(unisciNote('', n), n);
  assert.equal(unisciNote(n, n), n, 'bozza scaricata di nuovo: resta com\'è');
  const altra = noteDellaMail({ ...mail, corpo: 'Gent.mo Ing. Rossi,\n\na integrazione della comunicazione…' });
  const due = unisciNote(n, altra);
  assert.ok(due.startsWith(n) && due.includes(SEPARATORE_MAIL) && due.endsWith(altra.trim()), 'integrazione: si accoda');
  assert.equal(unisciNote('Ringraziamento e presa in carico, senza merito.', ''), 'Ringraziamento e presa in carico, senza merito.', 'senza mail nuova resta il vecchio');
});

test('l\'avviso dice che cosa manca, e tace se il protocollo è completo', () => {
  assert.equal(avvisoProtocolloIncompleto({ note: 'Da: x', impresa_id: '1' }, 'Prot_26-27_0001'), '');
  assert.match(avvisoProtocolloIncompleto({ note: 'Da: x', impresa_id: null }, 'Prot_26-27_0001'), /Prot_26-27_0001 non ha l'impresa o l'ente/);
  assert.match(avvisoProtocolloIncompleto({ note: '', impresa_id: '1' }), /non ha il testo nelle note/);
  assert.match(avvisoProtocolloIncompleto({ note: '', impresa_id: null }), /il testo nelle note né l'impresa/);
  assert.deepEqual(ENTE, { impresa_id: '80006850285', impresa_nome: 'FORMEDIL PADOVA' });
  assert.equal(CASSA.impresa_id, '80006710281');
});

test('scaricaEml scrive il testo nel protocollo che riceve', () => {
  const eml = leggi('eml');
  assert.match(eml, /export function scaricaEml\(\{[^)]*protocollo = null \}\)/);
  assert.match(eml, /if \(protocollo\?\.id\) \{\n\s+testoNelProtocollo\(protocollo/);
  assert.match(eml, /const note = unisciNote\(r\.note, nuova\)/);
});

test('ogni modulo che protocolla una mail passa il suo protocollo alla bozza', () => {
  const conta = (f, re) => (leggi(f).match(re) || []).length;
  const P = /scaricaEml\(\{\s*protocollo: \{ id: (prot|nuovo)\.id, codice: codiceProtocollo\((prot|nuovo)\)/g;
  for (const [f, n] of [['fatture-tecnici', 2], ['corsi', 1], ['segnalazioni', 2], ['rlst', 1], ['rls', 1], ['notifiche', 1], ['attestazioni', 1], ['cantieri-critici', 2]]) {
    assert.equal(conta(f, P), n, `${f}: ${n} bozze col protocollo`);
  }
});

test('tecnici e docenti prendono FORMEDIL PADOVA, l\'esito alla Cassa prende la Cassa', () => {
  assert.equal((leggi('fatture-tecnici').match(/persona: nomeTec\(t\), oggetto, \.\.\.ENTE,/g) || []).length, 2, 'lettera mensile e riepilogo');
  assert.match(leggi('corsi'), /persona: k\.nominativo, \.\.\.ENTE,/);
  assert.match(leggi('lettera-affiancamento'), /mittente_email: null, \.\.\.ENTE,/);
  assert.match(leggi('segnalazioni'), /\? CASSA : \{ impresa_nome: null \}/);
});

test('«Invia protocollato» e la maschera del protocollo scrivono il testo e avvisano', () => {
  const m = leggi('mail');
  assert.match(m, /if \(protocollato\) \{\n\s+const nuova = noteDaMail\(/);
  assert.match(m, /avvisoProtocolloIncompleto\(p, codiceProtocollo\(p\)\)/);
  assert.match(leggi('protocollo'), /if \(\/mail\/i\.test\(nuovo\.mezzo \|\| ''\)\) \{\n\s+const avviso = avvisoProtocolloIncompleto\(nuovo/);
});
