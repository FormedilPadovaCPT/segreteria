// node test/attestati-verifica.test.mjs
import assert from 'node:assert/strict';
import { ALFABETO, generaCodice, formattaCodice, serieVerificabile, urlVerifica } from '../js/attestati-verifica.js';

// l'alfabeto non ha caratteri che si confondono
for (const ch of '01OI') assert.ok(!ALFABETO.includes(ch), `alfabeto senza ${ch}`);
assert.equal(ALFABETO.length, 32);

// codice: 10 caratteri dell'alfabeto, diversi da un giro all'altro
const c1 = generaCodice();
assert.match(c1, /^[A-HJ-NP-Z2-9]{10}$/);
assert.notEqual(generaCodice(), c1);
assert.equal(generaCodice(() => new Uint8Array(10)), 'AAAAAAAAAA');
assert.equal(generaCodice(() => Uint8Array.from([31, 32, 63, 255, 0, 1, 2, 3, 4, 5])), '9A99ABCDEF');

assert.equal(formattaCodice('abcdefghjk'), 'ABCDE-FGHJK');
assert.equal(formattaCodice('ABCDE-FGHJK'), 'ABCDE-FGHJK');

// solo la serie nuova N/aaaa è verificabile; lo storico (6664) no
assert.ok(serieVerificabile('12/2026'));
assert.ok(!serieVerificabile('6664'));
assert.ok(!serieVerificabile(''));

// l'indirizzo del QR: niente dati personali, numero col trattino
assert.equal(urlVerifica('12/2026', 'abcdefghjk'), 'https://formedilpadovacpt.github.io/servizi/verifica/?n=12-2026&c=ABCDEFGHJK');
assert.equal(urlVerifica('3/2027', 'X', 'https://esempio.it/v'), 'https://esempio.it/v/?n=3-2027&c=X');

console.log('attestati-verifica: tutti i casi passano');

// il numero nel nome del file: la serie nuova non si chiama «Prot» (04/10/2026)
{
  const { suffissoNumeroFile } = await import('../js/attestati-verifica.js');
  assert.equal(suffissoNumeroFile('1/2026'), '_n1-2026');
  assert.equal(suffissoNumeroFile('12/2027'), '_n12-2027');
  assert.equal(suffissoNumeroFile('4123'), '_Prot_4123');   // storico di Access
  assert.ok(!suffissoNumeroFile('8/2026').includes('Prot'), 'la serie nuova non porta Prot');
}

// IL NOME DEL FILE DELL'ATTESTATO, uno solo (04/12/2026, punto B11: data del corso, decisa dall'utente)
{
  const { nomeFileAttestato, cognomeNomeFile } = await import('../js/attestati-verifica.js');
  const { readFileSync } = await import('node:fs');
  const corso = { data_inizio: '2026-09-22', data_fine: '2026-09-23' };
  const iscr = { nominativo: 'Barellas Ing. Eros', cf: 'brlrse66c01d325b', attestato_numero: '1/2026', attestato_data: '2026-09-25' };
  // con l'anagrafica: Cognome-Nome di lì, data di FINE corso (non di rilascio), CF maiuscolo
  assert.equal(nomeFileAttestato(corso, iscr, { cognome: 'Barellas', nome: 'Eros' }),
    '2026-09-23_Attestato_Barellas-Eros_BRLRSE66C01D325B_n1-2026.pdf', 'il nome con cui la rianalisi R062 ha già nominato il file su Drive');
  // senza anagrafica: il nominativo senza titoli
  assert.equal(nomeFileAttestato(corso, iscr, null), '2026-09-23_Attestato_Barellas-Eros_BRLRSE66C01D325B_n1-2026.pdf');
  assert.equal(cognomeNomeFile(null, 'Caon P.I. Franco'), 'Caon-Franco');
  assert.equal(cognomeNomeFile(null, 'Rossi Sig.ra Maria'), 'Rossi-Maria');
  assert.equal(cognomeNomeFile(null, 'Bianchi Dott. Agr. Luca'), 'Bianchi-Luca');
  assert.equal(cognomeNomeFile(null, 'FERRO Rag. NICO'), 'FERRO-NICO');
  assert.equal(cognomeNomeFile(null, 'Longo Sig Roberto'), 'Longo-Roberto', 'Sig senza punto è un titolo');
  assert.equal(cognomeNomeFile(null, 'For Giulia'), 'For-Giulia', 'un cognome che sembra un titolo, senza punto, resta');
  assert.equal(cognomeNomeFile({ cognome: 'De Marco', nome: 'Nicola' }, 'x'), 'De-Marco-Nicola', 'come gli storici del vault');
  assert.equal(cognomeNomeFile({ cognome: 'D\'Angelo', nome: 'Nicolò' }, 'x'), 'D-Angelo-Nicolo', 'niente apostrofi né accenti nei nomi');
  // corso di un giorno: la data è quella; senza codice fiscale non si inventa niente
  assert.equal(nomeFileAttestato({ data_inizio: '2026-10-22' }, { nominativo: 'Bianchi Luca', attestato_numero: '3/2026' }, null),
    '2026-10-22_Attestato_Bianchi-Luca_n3-2026.pdf');
  // storico di Access: il suo «Prot.»
  assert.equal(nomeFileAttestato({ data_fine: '2019-10-30' }, { nominativo: 'Aligo Sig. Mirco', cf: 'LGAMRC87D10G224M', attestato_numero: '3110' }, null),
    '2019-10-30_Attestato_Aligo-Mirco_LGAMRC87D10G224M_Prot_3110.pdf');
  // nessuno compone più il nome a mano: deposito, ristampa e fascicolo passano da qui
  for (const f of ['corsi-attestati.js', 'corsi-fascicolo.js']) {
    const src = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
    assert.ok(!/`[^`]*_Attestato_/.test(src), `${f} compone ancora il nome dell'attestato a mano`);
  }
  console.log('attestati-verifica: nome del file dell\'attestato ok');
}
