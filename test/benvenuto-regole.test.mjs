/* Benvenuto alle imprese nuove iscritte C.E.I.V. (27/11/2026): le regole
   decise dall'utente per il primo invio (Prot_26-27_0176) devono restare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sceltaIndirizzo, pec, valido, lotti, senzaDoppi, htmlConCid, testoSemplice, corpoSenzaFirma,
  notaProtocollo, conCcn, nomeFileBozza, statoCandidata, listeDelleCandidate, LOTTO_MAX,
} from '../js/benvenuto-regole.js';
import { MAIL_BENVENUTO_HTML, MAIL_BENVENUTO_OGGETTO } from '../js/benvenuto-mail-html.js';

test('indirizzo: vince la lista della Cassa', () => {
  assert.deepEqual(sceltaIndirizzo({ email_lista: 'Info@Impresa.it', email_anagrafica: ['altro@impresa.it'] }),
    { email: 'info@impresa.it', fonte: 'lista', avviso: null });
});

test('indirizzo: PEC in lista, si usa quello normale dell\'anagrafica', () => {
  const s = sceltaIndirizzo({ email_lista: 'impresa@pec.it', email_anagrafica: ['impresa@legalmail.it', 'ufficio@impresa.it'] });
  assert.equal(s.email, 'ufficio@impresa.it');
  assert.equal(s.fonte, 'anagrafica');
});

test('indirizzo: scritto male in lista (la virgola di Carnieletto), si prende l\'anagrafica', () => {
  const s = sceltaIndirizzo({ email_lista: 'federico.carnieletto@gmail,com', email_anagrafica: ['federicocarnieletto@gmail.com'] });
  assert.equal(s.email, 'federicocarnieletto@gmail.com');
});

test('indirizzo: solo PEC = esclusa, mai proposta', () => {
  const s = sceltaIndirizzo({ email_lista: 'isoltherm_srl@pec.it', email_anagrafica: [] });
  assert.equal(s.email, null);
  assert.equal(s.avviso, 'solo-pec');
});

test('indirizzo: senza chiocciola = scritto male, la persona lo corregge', () => {
  const s = sceltaIndirizzo({ email_lista: 'bello_ziahotmail.it', email_anagrafica: ['bello_ziahotmail.it'] });
  assert.equal(s.email, null);
  assert.equal(s.avviso, 'scritto-male');
});

test('indirizzo: niente da nessuna parte', () => {
  assert.equal(sceltaIndirizzo({}).avviso, 'nessuno');
});

test('PEC riconosciute, indirizzi normali no', () => {
  for (const e of ['a@pec.it', 'a@legalmail.it', 'a@cgn.legalmail.it', 'a@pec.ance.it', 'a@arubapec.it', 'a@consulentidellavoropec.it', 'a@pec.impresa.com'])
    assert.ok(pec(e), e);
  for (const e of ['a@gmail.com', 'info@spec-edil.it', 'a@impresa.it', 'certosa@libero.it'])
    assert.ok(!pec(e), e);
  assert.ok(valido('a.b@c.it')); assert.ok(!valido('a@b')); assert.ok(!valido('ab.it'));
});

test('lotti da 100, l\'ultimo col resto', () => {
  const l = lotti(Array.from({ length: 259 }, (_, i) => i));
  assert.equal(LOTTO_MAX, 100);
  assert.deepEqual(l.map((x) => x.length), [100, 100, 59]);
});

test('doppi tolti: lo stesso consulente riceve una mail sola', () => {
  assert.deepEqual(senzaDoppi(['A@x.it', 'b@x.it', 'a@x.it']), ['a@x.it', 'b@x.it']);
});

test('la mail approvata: immagini in cid, oggetto, riquadro stage con tutor.st', () => {
  const { html, cid } = htmlConCid(MAIL_BENVENUTO_HTML);
  assert.deepEqual(cid.sort(), ['card-formazione.jpg', 'card-sicurezza.jpg', 'hero-sito.jpg', 'logo-positivo.png']);
  assert.ok(!/src="(?!cid:)/.test(html), 'nessuna immagine fuori dalla mail');
  assert.equal(MAIL_BENVENUTO_OGGETTO, 'Benvenuti: corsi e servizi per la Vostra impresa');
  assert.ok(MAIL_BENVENUTO_HTML.includes('tutor.st@formedilpadova.it'));
  assert.ok(MAIL_BENVENUTO_HTML.includes('Sai che potresti ospitare uno stagista della Scuola?'));
  assert.ok(MAIL_BENVENUTO_HTML.includes('FORMEDIL PADOVA'));
  assert.ok(!/Scuola Edile CPT/.test(MAIL_BENVENUTO_HTML), 'la denominazione è FORMEDIL PADOVA');
});

test('testo semplice: niente tag ricomposti da una passata sola', () => {
  const t = testoSemplice('<p>Ciao</p><sty<style>x</style>le>nascosto</style><<b>i>ok');
  assert.ok(!t.includes('<'), t);
  assert.ok(!t.includes('nascosto'), t);
  assert.ok(t.includes('Ciao'));
});

test('testo per il protocollo: completo, senza firma in fondo', () => {
  const t = corpoSenzaFirma(testoSemplice(MAIL_BENVENUTO_HTML));
  assert.ok(t.includes('Gentile Impresa,'));
  assert.ok(t.includes('Restiamo a disposizione. Cordiali saluti'));
  assert.ok(t.endsWith('Cordiali saluti'));
  assert.ok(!t.includes('Via Basilicata 10'), 'la firma non va nel campo note');
});

test('nota del protocollo: comincia con «Da:», poi A, Ccn, Oggetto, Allegati', () => {
  const n = notaProtocollo({ oggetto: MAIL_BENVENUTO_OGGETTO, lottiIndirizzi: [['a@x.it', 'b@x.it']], testo: 'Gentile Impresa,\n\nciao' });
  const r = n.split('\n');
  assert.ok(r[0].startsWith('Da: '));
  assert.equal(r[1], 'A: cpt@formedilpadova.it');
  assert.equal(r[2], 'Ccn: a@x.it, b@x.it');
  assert.ok(r[3].startsWith('Oggetto: FORMEDIL Padova -AREA SICUREZZA E SALUTE- Benvenuti'));
  assert.ok(r[4].startsWith('Allegati: '));
  const due = notaProtocollo({ oggetto: 'X', lottiIndirizzi: [['a@x.it'], ['b@x.it']], testo: 't' });
  assert.ok(due.includes('Ccn lotto 01 (1): a@x.it') && due.includes('Ccn lotto 02 (1): b@x.it'));
});

test('copia nascosta: la riga Bcc va dopo To, una sola volta', () => {
  const eml = 'X-Unsent: 1\r\nTo: cpt@formedilpadova.it\r\nSubject: s\r\n\r\ncorpo';
  const c = conCcn(eml, ['a@x.it', 'b@x.it']);
  assert.ok(c.includes('To: cpt@formedilpadova.it\r\nBcc: a@x.it, b@x.it\r\nSubject'));
  assert.throws(() => conCcn(c, ['z@x.it']), /già una riga Bcc/);
  assert.throws(() => conCcn('Subject: s', ['a@x.it']), /To:/);
});

test('nome della bozza col numero di protocollo, il lotto solo se sono più d\'uno', () => {
  assert.equal(nomeFileBozza({ data: '2026-12-20', codiceProt: 'Prot_26-27_0300' }),
    '2026_12_20_POST_mail_benvenuto-nuove-imprese-CEIV_Prot_26-27_0300.eml');
  assert.equal(nomeFileBozza({ data: '2026-12-20', codiceProt: 'Prot_26-27_0300', lotto: 2, nLotti: 3 }),
    '2026_12_20_POST_mail_benvenuto-nuove-imprese-CEIV_lotto-02_Prot_26-27_0300.eml');
});

test('stato e liste delle candidate', () => {
  assert.equal(statoCandidata({}), 'da-fare');
  assert.equal(statoCandidata({ esito: 'preparata' }), 'preparata');
  assert.deepEqual(listeDelleCandidate([{ prima_lista: '2026-09-19' }, { prima_lista: '2026-11-20' }, { prima_lista: '2026-11-20' }]), ['2026-11-20', '2026-09-19']);
});
