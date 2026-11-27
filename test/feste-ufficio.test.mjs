/* La veste delle feste delle mail dell'ufficio (27/11/2026, scelta dell'utente: proposta C
   con la riga 2, fascia sopra il timbro, riquadro della chiusura prima degli orari).
   Prova il periodo sull'ora di Roma, il riquadro nella firma (HTML e righe), la fascia nel
   sito con l'impronta giusta, il suo caricamento che non lancia mai, e dove send-protocollo
   mette fascia e riga. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { FESTE_UFFICIO, inFesteUfficio, firmaHtml, firmaTesto, FIRMA_SEGRETERIA, componiEml } from '../js/firma.js';
import { caricaFascia, fasciaHtml } from '../supabase/functions/send-protocollo/fascia-feste.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (f) => readFileSync(join(radice, f), 'utf8');
const DENTRO = new Date('2026-12-15T10:00:00Z');
const FUORI = new Date('2027-02-01T10:00:00Z');

test('il periodo si legge sull\'ora di Roma', () => {
  assert.equal(FESTE_UFFICIO.dal, '2026-11-27');
  assert.equal(FESTE_UFFICIO.al, '2027-01-07');
  assert.equal(inFesteUfficio(new Date('2026-11-26T22:30:00Z')), false, '26/11 alle 23:30 di Roma');
  assert.equal(inFesteUfficio(new Date('2026-11-26T23:30:00Z')), true, '27/11 alle 00:30 di Roma, in UTC ancora il 26');
  assert.equal(inFesteUfficio(new Date('2027-01-07T22:30:00Z')), true, '7/1 alle 23:30 di Roma: ultimo giorno di chiusura');
  assert.equal(inFesteUfficio(new Date('2027-01-07T23:30:00Z')), false, '8/1 alle 00:30 di Roma: finito');
});

test('la chiusura dice il giorno giusto della riapertura (l\'ufficio lavora lunedì-giovedì)', () => {
  assert.match(FESTE_UFFICIO.chiusura, /dal 24 dicembre 2026 al 7 gennaio 2027 compresi e riapre lunedì 11 gennaio/);
  assert.doesNotMatch(FESTE_UFFICIO.chiusura, /venerdì/);
  assert.equal(new Date('2027-01-11T12:00:00Z').getUTCDay(), 1, 'l\'11 gennaio 2027 è lunedì');
});

test('nella firma HTML il riquadro sta prima degli orari, e solo nel periodo', () => {
  const h = firmaHtml(DENTRO);
  const iC = h.indexOf('resta chiuso per le festività'), iO = h.indexOf('Orari uff.');
  assert.ok(iC > 0 && iC < iO, 'riquadro prima di «Orari uff.»');
  assert.match(h, /<b>dal 24 dicembre 2026 al 7 gennaio 2027 compresi<\/b>/);
  assert.match(h, /bgcolor="#F4F5F7"[^>]*border-left:4px solid #E7500F/, 'grigio chiaro col filo arancione della proposta D');
  assert.ok(!firmaHtml(FUORI).includes('festività'), 'fuori periodo la firma è quella di sempre');
});

test('anche la firma in righe porta la chiusura, prima degli orari', () => {
  const t = firmaTesto(DENTRO);
  assert.ok(t.indexOf(FESTE_UFFICIO.chiusura) > 0 && t.indexOf(FESTE_UFFICIO.chiusura) < t.indexOf('Orari uff.'));
  assert.equal(firmaTesto(FUORI), FIRMA_SEGRETERIA, 'fuori periodo identica a FIRMA_SEGRETERIA');
});

test('componiEml mette la chiusura una volta sola nel testo semplice', () => {
  const eml = componiEml({ to: 'x@esempio.it', oggetto: 'prova', corpo: `Buongiorno,\nprova.\n\n${FIRMA_SEGRETERIA}` });
  const testo = Buffer.from(eml.split('Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8');
  const volte = testo.split(FESTE_UFFICIO.chiusura).length - 1;
  assert.equal(volte, inFesteUfficio() ? 1 : 0);
  assert.equal(testo.split('Renato Squizzato').length - 1, 1, 'firma una volta sola');
});

test('la fascia nel sito è quella dell\'impronta scritta in firma.js', () => {
  const jpg = readFileSync(join(radice, 'img', 'natale-2026-ufficio.jpg'));
  assert.equal(createHash('sha256').update(jpg).digest('hex'), FESTE_UFFICIO.fascia.sha256);
  assert.equal(FESTE_UFFICIO.fascia.url, 'https://formedilpadovacpt.github.io/segreteria/img/natale-2026-ufficio.jpg');
});

test('caricaFascia: giusta sì, sbagliata o irraggiungibile no, e non lancia mai', async () => {
  const jpg = new Uint8Array(readFileSync(join(radice, 'img', 'natale-2026-ufficio.jpg')));
  const finto = (byte, ok = true) => async () => ({ ok, status: ok ? 200 : 404, arrayBuffer: async () => byte.buffer.slice(byte.byteOffset, byte.byteOffset + byte.byteLength) });
  assert.equal((await caricaFascia(FESTE_UFFICIO.fascia, finto(jpg))).ok, true);
  assert.equal((await caricaFascia(FESTE_UFFICIO.fascia, finto(new Uint8Array([1, 2, 3])))).ok, false, 'impronta diversa');
  assert.equal((await caricaFascia(FESTE_UFFICIO.fascia, finto(jpg, false))).ok, false, 'il sito risponde 404');
  const r = await caricaFascia(FESTE_UFFICIO.fascia, async () => { throw new Error('rete giù'); });
  assert.equal(r.ok, false); assert.match(r.motivo, /rete giù/);
  assert.match(fasciaHtml(FESTE_UFFICIO.fascia), /src="cid:natale-ufficio@segreteria" width="552" height="100"/);
});

test('send-protocollo: fascia sopra il timbro, riga prima dei saluti, niente all\'inoltro interno', () => {
  const s = leggi('supabase/functions/send-protocollo/index.ts');
  const prot = s.slice(s.indexOf('function htmlProtocollato'), s.indexOf('function testoProtocollato'));
  assert.ok(prot.indexOf('${testaFeste()}') > 0 && prot.indexOf('${testaFeste()}') < prot.indexOf('timbroHtml('), 'fascia sopra il timbro');
  assert.ok(prot.indexOf('${rigaFesteHtml()}') < prot.indexOf('Cordialmente.'), 'riga prima di «Cordialmente»');
  const avv = s.slice(s.indexOf('function htmlAvviso'), s.indexOf('function htmlInoltra'));
  assert.ok(avv.includes('${testaFeste()}') && avv.indexOf('${rigaFesteHtml()}') < avv.indexOf('Distinti saluti.'));
  const inol = s.slice(s.indexOf('function htmlInoltra'), s.indexOf('function aperturaDi'));
  assert.ok(!inol.includes('testaFeste') && !inol.includes('rigaFesteHtml'), 'l\'inoltro interno non ha fascia né riga');
  assert.ok(s.includes('.concat(inlineFeste)') && s.includes("html = html.replace(fasciaHtml(FASCIA), '')"), 'fascia inline, e tolta se non arriva');
  assert.ok(!/\$\{PIEDE\}/.test(s) && s.includes('const piede = () =>'), 'la firma si calcola a ogni mail, non all\'avvio');
});
