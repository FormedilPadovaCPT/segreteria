/* Il riepilogo delle risposte al questionario (15/12/2026): il conto che va nel PDF. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { riepilogoRisposte, mediaIt, perc } from '../js/quest-riepilogo.js';

const DOM = [
  { id: 6, tipo: 'scala', testo: 'Quanto vi è stato utile?' },
  { id: 7, tipo: 'multipla', testo: 'Che cosa vi portate a casa?', opzioni: ['un metodo', 'una norma', 'contatti', 'poco'] },
  { id: 271, tipo: 'scelta', testo: 'Più chiaro?', opzioni: ['Molto', 'Abbastanza', 'Poco'] },
  { id: 8, tipo: 'testo', testo: 'Prossima volta?' },
];
const R = [
  { fonte: 'online', risposte: { 6: 5, 7: ['un metodo', 'una norma'], 271: 'Molto', 8: 'zeta' } },
  { fonte: 'online', risposte: { 6: 4, 7: ['una norma'], 271: 'Abbastanza', 8: '  Alfa   beta ' } },
  { fonte: 'carta', risposte: { 6: '4', 7: [], 271: 'Molto, ma' } },
  { fonte: 'online', oltre_tetto: true, risposte: { 6: 1, 7: ['poco'], 8: 'fuori' } },
];

test('totali: le risposte oltre il tetto si contano a parte', () => {
  const r = riepilogoRisposte(DOM, R);
  assert.deepEqual([r.totale, r.online, r.carta, r.fuori], [3, 2, 1, 1]);
});

test('scala: media su chi ha risposto, voti 1-5 contati, anche scritti come testo', () => {
  const d = riepilogoRisposte(DOM, R).domande[0];
  assert.equal(d.risposero, 3);
  assert.equal(d.media, 4.3);
  assert.deepEqual(d.conti.map((c) => c.n), [0, 0, 0, 2, 1]);
  assert.equal(mediaIt(d.media), '4,3');
});

test('più risposte: ordine delle opzioni, elenco vuoto = domanda saltata', () => {
  const d = riepilogoRisposte(DOM, R).domande[1];
  assert.equal(d.risposero, 2);
  assert.deepEqual(d.scelte.map((s) => [s.testo, s.n]), [['un metodo', 1], ['una norma', 2], ['contatti', 0], ['poco', 0]]);
  assert.equal(perc(2, d.risposero), 100);
});

test('una scelta che non è più fra le opzioni non si perde', () => {
  const d = riepilogoRisposte(DOM, R).domande[2];
  const fuori = d.scelte.find((s) => s.fuoriElenco);
  assert.deepEqual([fuori.testo, fuori.n], ['Molto, ma', 1]);
  assert.equal(d.scelte.find((s) => s.testo === 'Molto').n, 1);
});

test('commenti: puliti e in ordine alfabetico, mai d\'arrivo (anonimato)', () => {
  const d = riepilogoRisposte(DOM, R).domande[3];
  assert.deepEqual(d.testi, ['Alfa beta', 'zeta']);
});

test('nessuna risposta: niente media, niente errori', () => {
  const r = riepilogoRisposte(DOM, []);
  assert.equal(r.totale, 0);
  assert.equal(r.domande[0].media, null);
  assert.equal(mediaIt(null), '—');
  assert.equal(perc(0, 0), 0);
});
