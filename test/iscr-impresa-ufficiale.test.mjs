// L'impresa del modulo d'iscrizione dai dati ufficiali (11/12/2026): la conferma crea l'impresa che manca
// (solo con la P.IVA verificata da InfoCamere o VIES) e completa quella che c'è nei soli campi vuoti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codiceDaModulo, esitoUfficiale, campoImpresaHtml, sceltaImpresa, messaggiImprese, sedeTesto }
  from '../js/iscr-impresa-ufficiale.js';

const IC_OK = {
  infocamere: { esito: 'ok', chiave: '05707290283', dati: {
    ragione_sociale: 'IMPREDIL S.R.L.', cf: '05707290283', stato: 'ATTIVA', forma_app: 'S.r.l.',
    indirizzo: 'VIA ROMA, 3', cap: '35127', comune: 'PADOVA', prov: 'PD' } },
  vies: { esito: 'ok', chiave: '05707290283', dati: { ragione_sociale: 'IMPREDIL SRL', indirizzo: 'VIA ROMA 3', cap: '35127', comune: 'PADOVA', prov: 'PD' } },
};
const SOLO_VIES = {
  infocamere: { esito: 'non_trovata', messaggio: 'non è nell\'elenco InfoCamere (le ditte individuali non ci sono)' },
  vies: { esito: 'ok', chiave: '02720950282', dati: { ragione_sociale: 'ZANON CRISTIAN', indirizzo: 'VIA VERDI 1', cap: '35010', comune: 'VIGONZA', prov: 'PD' } },
};
const NESSUNA = {
  infocamere: { esito: 'errore', messaggio: 'InfoCamere non disponibile (garantito lun-ven 8-18)' },
  vies: { esito: 'non_valida', messaggio: 'partita IVA non attiva o inesistente per l\'Agenzia delle Entrate' },
};

test('il codice del modulo: «IT» e spazi via, 11 cifre o codice fiscale, altrimenti niente', () => {
  assert.deepEqual(codiceDaModulo('IT05707290283'), { piva: '05707290283', cf: '', chiave: '05707290283' });
  assert.deepEqual(codiceDaModulo(' it 057.0729.0283 '), { piva: '05707290283', cf: '', chiave: '05707290283' });
  assert.deepEqual(codiceDaModulo('zncCST80A01G224X'), { piva: '', cf: 'ZNCCST80A01G224X', chiave: 'ZNCCST80A01G224X' });
  assert.equal(codiceDaModulo('1234'), null);
  assert.equal(codiceDaModulo(''), null);
  assert.equal(codiceDaModulo(undefined), null);
});

test('verificata con InfoCamere: nome ufficiale così com’è, forma giuridica a parte, codice fiscale dal Registro', () => {
  const e = esitoUfficiale(IC_OK, codiceDaModulo('IT05707290283'));
  assert.equal(e.verificata, true);
  assert.equal(e.dati.ragione_sociale, 'IMPREDIL S.R.L.');
  assert.equal(e.dati.tipo_impresa, 'S.r.l.');
  assert.doesNotMatch(e.dati.ragione_sociale, /S\.r\.l\.\s*$/, 'la forma non si accoda al nome');
  assert.equal(e.dati.piva, '05707290283');
  assert.equal(e.dati.cf, '05707290283');
  assert.equal(e.dati.fonte, 'InfoCamere e VIES');
  assert.equal(sedeTesto(e.dati), 'VIA ROMA, 3, 35127 PADOVA (PD)');
});

test('verificata col solo VIES (ditta individuale, professionista): chiave = P.IVA, senza codice fiscale', () => {
  const e = esitoUfficiale(SOLO_VIES, codiceDaModulo('02720950282'));
  assert.equal(e.verificata, true);
  assert.equal(e.dati.piva, '02720950282');
  assert.equal(e.dati.cf, '');
  assert.equal(e.dati.fonte, 'VIES');
  assert.equal(e.dati.tipo_impresa, '');
});

test('NON verificata: nessuna fonte buona, oppure impresa cessata, oppure senza nome → non si crea', () => {
  const e = esitoUfficiale(NESSUNA, codiceDaModulo('00000000027'));
  assert.equal(e.verificata, false);
  assert.match(e.motivo, /VIES: partita IVA non attiva/);
  assert.match(e.motivo, /InfoCamere: InfoCamere non disponibile/);
  const cessata = structuredClone(IC_OK); cessata.infocamere.dati.stato = 'CESSATA';
  assert.equal(esitoUfficiale(cessata, codiceDaModulo('05707290283')).verificata, false);
  const anonima = structuredClone(SOLO_VIES); anonima.vies.dati.ragione_sociale = '  ';
  assert.equal(esitoUfficiale(anonima, codiceDaModulo('02720950282')).verificata, false);
  assert.equal(esitoUfficiale(null, null).verificata, false);
});

test('il campo della riga: «crea l’impresa» c’è solo con la P.IVA verificata e nessuna impresa in anagrafica', () => {
  const imp = { ragione_sociale: 'Impredil S.rL', piva: '05707290283', candidati: [] };
  const ok = campoImpresaHtml(2, imp, esitoUfficiale(IC_OK, codiceDaModulo(imp.piva)));
  assert.match(ok, /data-iz-imp="2"/);
  assert.match(ok, /<option value="__nuova" selected>➕ crea l'impresa coi dati ufficiali/);
  assert.match(ok, /IMPREDIL S\.R\.L\./);
  assert.match(ok, /la persona le viene collegata/);

  const attesa = campoImpresaHtml(2, imp, 'attesa');
  assert.doesNotMatch(attesa, /__nuova/);
  assert.match(attesa, /chiedo a InfoCamere e VIES/);

  const no = campoImpresaHtml(2, imp, esitoUfficiale(NESSUNA, codiceDaModulo(imp.piva)));
  assert.doesNotMatch(no, /__nuova/);
  assert.match(no, /non risulta verificata/);
  assert.match(no, /l'impresa non si crea/);

  const senzaPiva = campoImpresaHtml(0, { ragione_sociale: 'Etra spa', candidati: [] }, undefined);
  assert.doesNotMatch(senzaPiva, /__nuova/);
  assert.match(senzaPiva, /creala dalla pagina <strong>Imprese<\/strong>/);

  const trovata = campoImpresaHtml(1, { piva: '05707290283', candidati: [{ impresa_id: '05707290283', ragione_sociale: 'Impredil' }] },
    esitoUfficiale(IC_OK, codiceDaModulo('05707290283')));
  assert.doesNotMatch(trovata, /__nuova/, 'se c’è già non se ne crea un’altra');
  assert.match(trovata, /si completano i soli campi vuoti/);

  const xss = campoImpresaHtml(0, { ragione_sociale: '<b>x</b>', piva: '<i>', candidati: [] }, undefined);
  assert.doesNotMatch(xss, /<b>x<\/b>|<i>/, 'i testi del modulo si scrivono protetti');
});

test('la scelta mandata al database segue la tendina', () => {
  const imp = { piva: '05707290283', candidati: [{ impresa_id: '05707290283' }] };
  const e = esitoUfficiale(IC_OK, codiceDaModulo(imp.piva));
  assert.deepEqual(sceltaImpresa('__nuova', { ...imp, candidati: [] }, e),
    { impresa_id: null, impresa_ufficiale: e.dati, impresa_ufficiale_per: '__nuova' });
  assert.deepEqual(sceltaImpresa('05707290283', imp, e),
    { impresa_id: '05707290283', impresa_ufficiale: e.dati, impresa_ufficiale_per: '05707290283' });
  assert.deepEqual(sceltaImpresa('', imp, e), { impresa_id: null }, 'nessun aggancio: niente dati ufficiali');
  assert.deepEqual(sceltaImpresa('ALTRA', imp, e), { impresa_id: 'ALTRA' }, 'un’impresa non trovata con quella P.IVA non si completa');
  assert.deepEqual(sceltaImpresa('__nuova', imp, 'attesa'), { impresa_id: null }, 'senza verifica non si manda niente');
});

test('i messaggi dopo la conferma: imprese nuove, completate e non create', () => {
  const m = messaggiImprese({
    imprese_nuove: [{ impresa_id: '1', ragione_sociale: 'IMPREDIL S.R.L.' }],
    imprese_completate: [{ ragione_sociale: 'TOLOMIO SRL', campi: ['indirizzo', 'CAP'] }],
    imprese_avvisi: ['Rossi Mario: la partita IVA 00000000027 non risulta verificata'],
  });
  assert.equal(m.length, 3);
  assert.match(m[0].testo, /Impresa nuova in anagrafica coi dati ufficiali — IMPREDIL S\.R\.L\./);
  assert.match(m[1].testo, /TOLOMIO SRL: indirizzo, CAP/);
  assert.equal(m[2].tipo, 'err');
  assert.deepEqual(messaggiImprese({}), []);
});

test('la pagina usa il modulo e chiede i dati alla stessa funzione del pulsante «Dati ufficiali»', () => {
  const js = readFileSync(new URL('../js/corsi-iscrizioni.js', import.meta.url), 'utf8');
  assert.match(js, /from '\.\/iscr-impresa-ufficiale\.js'/);
  assert.match(js, /functions\.invoke\('dati-impresa-ufficiali'/);
  assert.match(js, /\.\.\.sceltaImpresa\(/);
  assert.match(js, /messaggiImprese\(data\)/);
  assert.doesNotMatch(js, /candImp/, 'il campo vecchio senza proposta non c’è più');
});

test('il database ricontrolla la verifica e crea o completa solo nei vuoti', () => {
  const sql = readFileSync(new URL('../supabase/sql/2026_12_11_iscr_conferma_crea_impresa.sql', import.meta.url), 'utf8');
  assert.match(sql, /from public\.imprese_dati_ufficiali_log l/, 'la verifica la dice il registro della funzione');
  assert.match(sql, /esito_vies = 'ok' or l\.esito_infocamere = 'ok'/);
  assert.match(sql, /indirizzo\s+= coalesce\(nullif\(indirizzo, ''\)/, 'solo i campi vuoti');
  assert.doesNotMatch(sql, /impresa_nome\s*= coalesce/, 'la ragione sociale già scritta non si tocca');
  assert.match(sql, /v_uff := public\.iscr_impresa_da_ufficiali\(s -> 'impresa_ufficiale', p_id\)/);
  assert.match(sql, /'\^IT\(\\d\{11\}\)\$'/, 'la P.IVA «IT…» si ripulisce');
});
