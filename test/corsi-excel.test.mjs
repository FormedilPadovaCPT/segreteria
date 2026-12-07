// Excel degli iscritti di un corso (07/12/2026).
// Dati INVENTATI: il repository è pubblico.
//
// Quello che questi controlli tengono fermo:
//   · la colonna «Mancano per l'attestato» usa la STESSA regola della
//     scheda del corso, e la cella del dato mancante porta «MANCA»;
//   · un dato che c'è non viene mai segnato come mancante;
//   · un iscritto scritto a mano (senza persona) prende il nominativo
//     dalla riga del corso;
//   · le richieste in coda danno una riga per persona;
//   · il nome del file segue la convenzione e non porta _accesso-riservato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { righeIscritti, righeCoda, nomeFileExcel, COLONNE_ISCRITTI, COLONNE_CODA, MANCA, dataIt } from '../js/corsi-excel.js';

const col = (nome) => COLONNE_ISCRITTI.indexOf(nome);
const corsoFrequenza = { id: 9001, titolo: 'Corso di prova', tipo_attestato: 'frequenza', rilascio_attestato: true };

test('iscritto completo: nessun MANCA, colonna mancanze vuota', () => {
  const [r] = righeIscritti({
    corso: corsoFrequenza,
    iscritti: [{ id: 1, persona_id: 'p1', impresa_id: 'i1', nominativo: 'ROSSI MARIO', cf: 'RSSMRA80A01G224X', impresa_txt: 'Edile Prova', ruolo: 'DIPENDENTE', mansione: 'Muratore', esito: 'presente', data_iscrizione: '2026-12-01' }],
    personeDi: { p1: { cognome: 'Rossi', nome: 'Mario', cf: 'RSSMRA80A01G224X', data_nascita: '1980-01-01', comune_nascita: 'Padova', email: 'mario@example.it' } },
    impreseDi: { i1: { impresa_nome: 'EDILE PROVA', piva: '00000000000', stato_cassa: 'Attiva' } },
  });
  assert.equal(r.length, COLONNE_ISCRITTI.length);
  assert.ok(!r.includes(MANCA));
  assert.equal(r[col("Mancano per l'attestato")], '');
  assert.equal(r[col('Data di nascita')], '01/01/1980');
  assert.equal(r[col('Esito')], 'Presente');
  assert.equal(r[col('Stato in Cassa Edile')], 'Attiva');
});

test('dati che vanno sull’attestato e mancano: MANCA nella cella e nella colonna', () => {
  const [r] = righeIscritti({
    corso: corsoFrequenza,
    iscritti: [{ id: 2, persona_id: 'p2', nominativo: 'BIANCHI ANNA', cf: '', impresa_txt: '' }],
    personeDi: { p2: { cognome: 'Bianchi', nome: 'Anna', cf: '', data_nascita: null, comune_nascita: '' } },
  });
  assert.equal(r[col('Codice fiscale')], MANCA);
  assert.equal(r[col('Data di nascita')], MANCA);
  assert.equal(r[col('Luogo di nascita')], MANCA);
  assert.equal(r[col('Impresa (al corso)')], MANCA);
  assert.match(r[col("Mancano per l'attestato")], /Codice fiscale/);
});

test('attestato di partecipazione: la ragione sociale non si chiede', () => {
  const [r] = righeIscritti({
    corso: { ...corsoFrequenza, tipo_attestato: 'partecipazione' },
    iscritti: [{ id: 3, persona_id: 'p3', nominativo: 'VERDI LUCA', cf: 'VRDLCU70A01G224X', impresa_txt: '' }],
    personeDi: { p3: { cognome: 'Verdi', nome: 'Luca', data_nascita: '1970-01-01', comune_nascita: 'Padova' } },
  });
  assert.notEqual(r[col('Impresa (al corso)')], MANCA);
  assert.equal(r[col("Mancano per l'attestato")], '');
});

test('iscritto scritto a mano: nominativo dalla riga del corso', () => {
  const [r] = righeIscritti({ corso: corsoFrequenza, iscritti: [{ id: 4, nominativo: 'NERI PAOLO', cf: 'NRIPLA60A01G224X' }] });
  assert.equal(r[col('Cognome')], 'NERI PAOLO');
  assert.equal(r[col('Codice fiscale')], 'NRIPLA60A01G224X');
});

test('richieste in coda: una riga per persona', () => {
  const righe = righeCoda([{ id: 50, progressivo: 7, stato: 'nuova', creato_il: '2026-12-07T14:00:00Z', referente: 'Ref Prova', email: 'ref@example.it',
    persone: [{ cognome: 'A', nome: 'Uno', cf: 'X', nato_il: '1990-02-03', impresa: { ragione_sociale: 'Imp', piva: '1' } }, { cognome: 'B', nome: 'Due' }] }]);
  assert.equal(righe.length, 2);
  assert.equal(righe[0].length, COLONNE_CODA.length);
  assert.equal(righe[0][0], 7);
  assert.equal(righe[0][9], '03/02/1990');
  assert.equal(righe[1][4], 'B');
});

test('nome del file a convenzione, senza _accesso-riservato', () => {
  const n = nomeFileExcel({ id: 332, titolo: "L'attività ispettiva nei cantieri edili" }, '2026-12-07');
  assert.equal(n, '2026_12_07_ELEN_Formedil-Padova_iscritti-corso-332-l-attivita-ispettiva-nei-cantieri-edili.xlsx');
  assert.ok(!n.includes('riservato'));
});

test('dataIt lascia stare ciò che non è una data', () => {
  assert.equal(dataIt('2026-12-07T10:00:00Z'), '07/12/2026');
  assert.equal(dataIt('boh'), 'boh');
  assert.equal(dataIt(null), '');
});
