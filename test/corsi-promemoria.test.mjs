// Promemoria delle lezioni e materiali del corso (28/09/2026).
// Dati INVENTATI: il repository è pubblico.
//
// Quello che questi controlli tengono fermo:
//   · il promemoria vale per OGNI lezione, non solo per la prima;
//   · se il giro salta un giorno il promemoria parte al giro dopo, ma
//     MAI il giorno stesso della lezione né a lezione passata;
//   · un corso non aperto, o senza giorni impostati, non manda niente;
//   · una mail per indirizzo: il referente di dieci iscritti ne riceve una;
//   · a un indirizzo dell'impresa si parla all'ufficio, non alla persona;
//   · le note della giornata (appunti dell'ufficio) non escono mai;
//   · senza materiali la mail degli attestati resta quella di prima.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  giorniFra, dataEstesa, orarioEsteso, corsoRicorda, partenza, giornateDaRicordare,
  iscrittiDaAvvisare, indirizzoDi, raggruppaPerIndirizzo, testoPromemoria,
  materialiValidi, testoMateriali,
} from '../js/corsi-promemoria-testo.js';
import { testoInvioAttestati } from '../js/corsi-anagrafica.js';

const CORSO = { id: 900, titolo: 'Ponteggi — aggiornamento', stato: 'aperto', promemoria_giorni: 2, sede: 'Via di Prova 1, Padova', modalita: 'aula' };
const G1 = { id: 1, corso_id: 900, data: '2026-10-08', dalle: '09:00:00', alle: '13:00:00', note: 'APPUNTO INTERNO' };
const G2 = { id: 2, corso_id: 900, data: '2026-10-15', dalle2: '14:00:00', alle2: '18:00:00', aula: 'Aula 2' };

test('le date si contano senza fusi orari e si scrivono per esteso', () => {
  assert.equal(giorniFra('2026-10-06', '2026-10-08'), 2);
  assert.equal(giorniFra('2026-10-24', '2026-10-26'), 2);   // a cavallo del cambio dell'ora
  assert.equal(dataEstesa('2026-10-08'), 'giovedì 8 ottobre 2026');
  assert.equal(partenza(G1, 2), '2026-10-06');
});

test('l’orario unisce i turni con «e» solo se ci sono tutti e due', () => {
  assert.equal(orarioEsteso(G1), 'dalle 09:00 alle 13:00');
  assert.equal(orarioEsteso(G2), 'dalle 14:00 alle 18:00');
  assert.equal(orarioEsteso({ dalle: '09:00', alle: '13:00', dalle2: '14:00', alle2: '18:00' }), 'dalle 09:00 alle 13:00 e dalle 14:00 alle 18:00');
  assert.equal(orarioEsteso({}), '');
});

test('manda promemoria solo il corso aperto con i giorni impostati', () => {
  assert.equal(corsoRicorda(CORSO), true);
  assert.equal(corsoRicorda({ ...CORSO, promemoria_giorni: null }), false);
  assert.equal(corsoRicorda({ ...CORSO, promemoria_giorni: 0 }), false);
  for (const stato of ['bozza', 'svolto', 'chiuso', 'annullato']) assert.equal(corsoRicorda({ ...CORSO, stato }), false, stato);
});

test('ogni lezione ha il suo promemoria, nella sua finestra', () => {
  const da = (oggi) => giornateDaRicordare([CORSO], [G1, G2], oggi).map((g) => g.id);
  assert.deepEqual(da('2026-10-05'), []);        // tre giorni prima: presto
  assert.deepEqual(da('2026-10-06'), [1]);       // due giorni prima
  assert.deepEqual(da('2026-10-07'), [1]);       // il giro di ieri è saltato: parte oggi
  assert.deepEqual(da('2026-10-08'), []);        // il giorno stesso no
  assert.deepEqual(da('2026-10-13'), [2]);       // la seconda lezione ha il suo
  assert.deepEqual(da('2026-10-16'), []);        // a corso finito niente
});

test('un corso chiuso o senza promemoria non ricorda niente', () => {
  assert.deepEqual(giornateDaRicordare([{ ...CORSO, stato: 'chiuso' }], [G1], '2026-10-06'), []);
  assert.deepEqual(giornateDaRicordare([{ ...CORSO, promemoria_giorni: null }], [G1], '2026-10-06'), []);
});

test('chi è annullato o sostituito non riceve il promemoria', () => {
  const ii = [{ id: 1, esito: 'in_attesa' }, { id: 2, esito: 'annullato' }, { id: 3, esito: 'sostituito' }, { id: 4, esito: null }];
  assert.deepEqual(iscrittiDaAvvisare(ii).map((i) => i.id), [1, 4]);
});

test('l’indirizzo: prima il suo, in coda quello dell’impresa', () => {
  assert.deepEqual(indirizzoDi({ email_iscrizione: ' Mario@Prova.it ' }, { email: 'x@prova.it' }, { email: 'ufficio@prova.it' }), { email: 'mario@prova.it', origine: 'iscrizione' });
  assert.deepEqual(indirizzoDi({}, { email: '', email2: 'due@prova.it' }, null), { email: 'due@prova.it', origine: 'persona' });
  assert.deepEqual(indirizzoDi({ email_iscrizione: 'non-è-una-mail' }, null, { email: 'ufficio@prova.it' }), { email: 'ufficio@prova.it', origine: 'impresa' });
  assert.deepEqual(indirizzoDi({}, null, null), { email: null, origine: null });
});

test('una mail per indirizzo, e chi non ha indirizzo si dichiara', () => {
  const { gruppi, senza } = raggruppaPerIndirizzo([
    { iscritto_id: 1, nominativo: 'Rossi Mario', email: 'ufficio@prova.it', origine: 'impresa' },
    { iscritto_id: 2, nominativo: 'Bianchi Luca', email: 'ufficio@prova.it', origine: 'impresa' },
    { iscritto_id: 3, nominativo: 'Verdi Anna', email: 'anna@prova.it', origine: 'iscrizione' },
    { iscritto_id: 4, nominativo: 'Neri Ugo', email: null, origine: null },
  ]);
  assert.equal(gruppi.length, 2);
  assert.deepEqual(gruppi[0].righe.map((r) => r.iscritto_id), [1, 2]);
  assert.deepEqual(senza.map((r) => r.iscritto_id), [4]);
});

test('il promemoria alla persona: dati del corso, mai le note interne', () => {
  const { oggetto, corpo, aPersona } = testoPromemoria({
    corso: CORSO, giornata: G1, giornate: [G2, G1], oggi: '2026-10-06', contatto: 'ufficio@prova.it',
    partecipanti: [{ nominativo: 'Verdi Anna', origine: 'iscrizione' }],
  });
  assert.equal(aPersona, true);
  assert.match(corpo, /^Gentile Verdi Anna,/);
  assert.match(corpo, /le ricordiamo la sua iscrizione a «Ponteggi — aggiornamento»/);
  assert.match(corpo, /\*\*Lezione 1 di 2:\*\* giovedì 8 ottobre 2026, dalle 09:00 alle 13:00/);
  assert.match(corpo, /\*\*Dove:\*\* Via di Prova 1, Padova/);
  assert.match(corpo, /Le lezioni successive:\n- giovedì 15 ottobre 2026, dalle 14:00 alle 18:00/);
  assert.match(corpo, /scrivendo a ufficio@prova\.it/);
  assert.doesNotMatch(corpo, /APPUNTO INTERNO/);
  assert.doesNotMatch(corpo, /domani/);
  assert.equal(oggetto, 'Promemoria lezione 1 di 2 - Ponteggi — aggiornamento - giovedì 8 ottobre 2026');
});

test('il promemoria del giorno prima dice «domani»', () => {
  const { corpo } = testoPromemoria({ corso: CORSO, giornata: G1, giornate: [G1], oggi: '2026-10-07', partecipanti: [{ nominativo: 'Verdi Anna', origine: 'persona' }] });
  assert.match(corpo, /\*\*Quando:\*\* domani, giovedì 8 ottobre 2026/);
  assert.doesNotMatch(corpo, /Le lezioni successive/);
});

test('all’indirizzo dell’impresa si parla all’ufficio, anche per un iscritto solo', () => {
  const uno = testoPromemoria({ corso: CORSO, giornata: G2, giornate: [G1, G2], partecipanti: [{ nominativo: 'Rossi Mario', origine: 'impresa' }] });
  assert.equal(uno.aPersona, false);
  assert.match(uno.corpo, /vi ricordiamo l’iscrizione a «Ponteggi — aggiornamento» del partecipante:\n- Rossi Mario/);
  assert.match(uno.corpo, /\*\*Dove:\*\* Via di Prova 1, Padova - Aula 2/);
  const due = testoPromemoria({ corso: CORSO, giornata: G2, giornate: [G1, G2], partecipanti: [{ nominativo: 'Rossi Mario', origine: 'iscrizione' }, { nominativo: 'Bianchi Luca', origine: 'iscrizione' }] });
  assert.match(due.corpo, /dei partecipanti:\n- Rossi Mario\n- Bianchi Luca/);
  assert.match(due.corpo, /se qualcuno non può partecipare/i);
});

test('la videoconferenza si dichiara', () => {
  const { corpo } = testoPromemoria({ corso: { ...CORSO, modalita: 'videoconferenza', sede: null }, giornata: G1, giornate: [G1], partecipanti: [{ nominativo: 'Verdi Anna', origine: 'persona' }] });
  assert.match(corpo, /\*\*Modalità:\*\* videoconferenza/);
  assert.doesNotMatch(corpo, /\*\*Dove:\*\*/);
});

test('i materiali: solo quelli con titolo e link vero', () => {
  const mm = materialiValidi([
    { titolo: 'Slide', url: 'https://drive.google.com/file/d/abc/view' },
    { titolo: '', url: 'https://prova.it/x' },
    { titolo: 'Senza link', url: '' },
    { titolo: 'Non è un link', url: 'javascript:alert(1)' },
  ]);
  assert.deepEqual(mm, [{ titolo: 'Slide', url: 'https://drive.google.com/file/d/abc/view' }]);
  assert.deepEqual(materialiValidi(null), []);
});

test('i materiali nella mail, con la data entro cui scaricarli', () => {
  const righe = testoMateriali([{ titolo: 'Slide', url: 'https://prova.it/a' }, { titolo: 'Dispensa', url: 'https://prova.it/b' }], '2026-11-30').join('\n');
  assert.match(righe, /\*\*I materiali del corso\*\*\n- Slide: https:\/\/prova\.it\/a\n- Dispensa: https:\/\/prova\.it\/b/);
  assert.match(righe, /Vi consigliamo di scaricarli il prima possibile: restano a disposizione fino al lunedì 30 novembre 2026\./);
  const uno = testoMateriali([{ titolo: 'Slide', url: 'https://prova.it/a' }], null, { aPersona: true }).join('\n');
  assert.match(uno, /Le consigliamo di scaricarlo il prima possibile\./);
  assert.deepEqual(testoMateriali([], '2026-11-30'), []);
});

test('la mail degli attestati porta i materiali, e senza materiali resta com’era', () => {
  const senza = testoInvioAttestati({ corso: CORSO, righe: [{ nominativo: 'Rossi Mario' }], modo: 'persona', mittente: 'La Segreteria' });
  assert.doesNotMatch(senza, /material/i);
  const con = testoInvioAttestati({
    corso: { ...CORSO, materiali: [{ titolo: 'Slide', url: 'https://prova.it/a' }], materiali_fino_al: '2026-11-30' },
    righe: [{ nominativo: 'Rossi Mario' }], modo: 'persona', mittente: 'La Segreteria',
  });
  assert.match(con, /in allegato il suo attestato/);
  assert.match(con, /- Slide: https:\/\/prova\.it\/a/);
  assert.match(con, /Le consigliamo di scaricarlo il prima possibile: resta a disposizione fino al lunedì 30 novembre 2026\./);
  assert.ok(con.indexOf('Slide') < con.indexOf('Grazie e cordiali saluti.'));
});

/* ── la firma di presenza dal QR (17/11/2026) ── */
import { firmeQrAperte, firmaPresenza } from '../js/corsi-promemoria-testo.js';

test('il codice della firma: solo con le firme dal QR aperte, e ben in vista', () => {
  assert.equal(firmeQrAperte({ pres_codice: null }), false, 'firme non aperte: niente codice');
  assert.equal(firmeQrAperte({ pres_codice: 'P900-AB12', pres_chiuso_il: '2026-10-10T00:00:00Z' }, '2026-10-12T00:00:00Z'), false, 'firme chiuse: niente codice');
  assert.equal(firmeQrAperte({ pres_codice: 'P900-AB12', pres_chiuso_il: '2026-10-20T00:00:00Z' }, '2026-10-12T00:00:00Z'), true);

  const uno = [{ nominativo: 'ROSSI MARIO', origine: 'iscrizione', codice: 'XK7P2' }];
  const senza = testoPromemoria({ corso: CORSO, giornata: G1, giornate: [G1], partecipanti: uno, oggi: '2026-10-06' });
  assert.ok(!/XK7P2/.test(senza.corpo) && !senza.firmaHtml, 'senza «codici» il codice non esce, anche se c\'è');
  assert.ok(!/codice/.test(senza.oggetto));

  const t = testoPromemoria({ corso: CORSO, giornata: G1, giornate: [G1], partecipanti: uno, oggi: '2026-10-06', codici: true });
  assert.match(t.oggetto, / - il suo codice per la firma$/, 'l\'oggetto dice che dentro c\'è il codice');
  assert.match(t.corpo, /={10,}\nIL SUO CODICE PER LA FIRMA DI PRESENZA:\s+XK7P2\n={10,}/, 'nel testo, fra due righe di =');
  assert.ok(t.corpo.indexOf('XK7P2') < t.corpo.indexOf('Se non può partecipare'), 'subito dopo quando e dove, prima del resto');
  assert.match(t.corpo, /1\. Arrivato in aula, inquadri[\s\S]*4\. All'uscita rifaccia/, 'i passaggi numerati, entrata e uscita');
  assert.match(t.firmaHtml, /font-size:40px[^>]*>XK7P2</, 'nella grafica il codice è grande');
  assert.match(t.firmaHtml, /border:3px solid #E7500F/, 'in un riquadro arancione');
  assert.equal(t.corpoPrima + '\n' + t.corpoDopo !== '', true);
  assert.ok(!t.corpoPrima.includes('XK7P2') && !t.corpoDopo.includes('XK7P2'), 'la grafica non ripete il codice fuori dal riquadro');

  const gruppo = [
    { nominativo: 'ROSSI MARIO', origine: 'impresa', codice: 'XK7P2' },
    { nominativo: 'BIANCHI LUCA', origine: 'impresa', codice: 'M3Q8T' },
    { nominativo: 'VERDI ANNA', origine: 'impresa', codice: null },
  ];
  const tg = testoPromemoria({ corso: CORSO, giornata: G2, giornate: [G2], partecipanti: gruppo, oggi: '2026-10-13', codici: true });
  assert.match(tg.oggetto, / - i codici per la firma$/);
  assert.match(tg.corpo, /- ROSSI MARIO:\s+XK7P2\n- BIANCHI LUCA:\s+M3Q8T/);
  assert.match(tg.corpo, /VERDI ANNA: il codice lo riceverà all'ingresso/);
  assert.match(tg.corpo, /girare a ciascuno il SUO codice/);
  assert.match(tg.corpo, /Vale per la mattina e per il pomeriggio/, 'giornata su due turni: si firma in tutti e due');
  assert.match(tg.firmaHtml, /BIANCHI LUCA<\/td><td[^>]*><span[^>]*font-size:26px[^>]*>M3Q8T</);
  assert.ok(!/<script|onerror/i.test(firmaPresenza([{ nominativo: '<script>x</script>', codice: 'AAAAA' }], G1).html), 'i nomi si scrivono come testo');
});

// (03/12/2026, controllo di coerenza) In «imprese» la colonna dell'e-mail è impresa_email_ref: «email» non esiste.
// La funzione promemoria-corsi la chiedeva e falliva per ogni iscritto con un'impresa (promemoria delle lezioni,
// eccezione 5, e conferma d'iscrizione, eccezione 13); la pagina Corsi la chiedeva senza leggere l'errore.
test('l\'indirizzo dell\'impresa si legge da impresa_email_ref', async () => {
  const fs = await import('node:fs');
  const leggi = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const fn = leggi('supabase/functions/promemoria-corsi/index.ts');
  const pagina = leggi('js/corsi.js');
  for (const [nome, src] of [['promemoria-corsi', fn], ['corsi.js', pagina]]) {
    const letture = (src.match(/from\('imprese'\)\.select\('[^']*'\)/g) || []).filter((l) => /mail/.test(l));
    assert.ok(letture.length > 0, `${nome}: trovo la lettura delle imprese`);
    for (const l of letture) {
      assert.ok(!/[' ,]email[',]/.test(l.replace(/email:impresa_email_ref/, '')), `${nome}: niente colonna «email» in imprese (${l})`);
      assert.ok(/email:impresa_email_ref/.test(l), `${nome}: l'indirizzo viene da impresa_email_ref`);
    }
  }
  assert.equal((fn.match(/email:impresa_email_ref/g) || []).length, 2, 'promemoria e conferma d\'iscrizione');
  assert.match(pagina, /error: eImp \} = await sb\.from\('imprese'\)[\s\S]{0,200}if \(eImp\) toast\(/, 'la pagina Corsi dice se la lettura fallisce');
});
