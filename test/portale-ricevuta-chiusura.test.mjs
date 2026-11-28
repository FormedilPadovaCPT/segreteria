/* La chiusura natalizia nella ricevuta del portale (28/11/2026, chiesto dall'utente nel
   controllo d'insieme): dal 21/12 al 07/01 niente «a breve» né «nel più breve tempo
   possibile», e un riquadro con chiusura e riapertura di lunedì 11 gennaio. Lo stesso nel
   messaggio che il portale mostra subito dopo l'invio (servizi/index.html), se il repo è
   accanto. Le date finiscono con la chiusura di FESTE_UFFICIO (js/firma.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CHIUSURA_RICEVUTA, inChiusura } from '../supabase/functions/portale-richieste/chiusura.js';
import { mailConferma } from '../supabase/functions/portale-richieste/mail.ts';
import { FESTE_UFFICIO } from '../js/firma.js';

const DENTRO = new Date('2026-12-28T10:00:00Z');
const FUORI = new Date('2026-12-10T10:00:00Z');

test('periodo sull\'ora di Roma, e la fine coincide con la chiusura della firma', () => {
  assert.equal(CHIUSURA_RICEVUTA.dal, '2026-12-21');
  assert.equal(CHIUSURA_RICEVUTA.al, FESTE_UFFICIO.al);
  assert.equal(inChiusura(new Date('2026-12-20T22:30:00Z')), false, '20/12 alle 23:30 di Roma');
  assert.equal(inChiusura(new Date('2026-12-20T23:30:00Z')), true, '21/12 alle 00:30 di Roma');
  assert.equal(inChiusura(new Date('2027-01-07T22:30:00Z')), true, '7/1 alle 23:30 di Roma');
  assert.equal(inChiusura(new Date('2027-01-07T23:30:00Z')), false, '8/1 alle 00:30 di Roma');
  assert.match(CHIUSURA_RICEVUTA.testo, /dal 24 dicembre 2026 al 7 gennaio 2027 compresi e riapre lunedì 11 gennaio/);
  assert.doesNotMatch(CHIUSURA_RICEVUTA.testo, /venerdì/);
});

test('ricevuta di un servizio: nel periodo il riquadro e niente «a breve»', () => {
  const dentro = mailConferma('cons', {}, 12, null, DENTRO).html;
  assert.ok(dentro.includes('resta chiuso per le festività'), 'riquadro presente');
  assert.ok(!dentro.includes('a breve'), 'niente «a breve»');
  assert.ok(dentro.includes('vi contatterà.'), 'la frase resta, senza promessa');
  const fuori = mailConferma('cons', {}, 12, null, FUORI).html;
  assert.ok(fuori.includes('vi contatterà a breve') && !fuori.includes('resta chiuso per le festività'), 'fuori periodo com\'era');
});

test('segnalazione e iscrizione col riquadro, questionario senza', () => {
  const seg = mailConferma('seg', {}, 3, null, DENTRO).html;
  assert.ok(seg.includes('resta chiuso per le festività') && !seg.includes('più breve tempo'));
  assert.ok(mailConferma('seg', {}, 3, null, FUORI).html.includes('nel più breve tempo possibile'));
  assert.ok(mailConferma('isc', {}, 4, { titolo: 'Corso', quando: [], sede: null }, DENTRO).html.includes('resta chiuso per le festività'));
  assert.ok(!mailConferma('qst', {}, 5, null, DENTRO).html.includes('resta chiuso per le festività'), 'il questionario non apre una pratica');
});

const portale = new URL('../../servizi/index.html', import.meta.url);
test('il messaggio del portale dopo l\'invio usa le stesse date', { skip: !existsSync(portale) && 'repo del portale non accanto' }, () => {
  const h = readFileSync(portale, 'utf8');
  assert.ok(h.includes(`giornoRoma >= '${CHIUSURA_RICEVUTA.dal}' && giornoRoma <= '${CHIUSURA_RICEVUTA.al}'`), 'stesse date');
  assert.ok(h.includes(': presaInCarico)'), 'la frase «a breve» passa dalla variabile');
  assert.ok(h.includes("'Sarete contattati a breve.'"), 'la consulenza viene riscritta nel periodo');
});
