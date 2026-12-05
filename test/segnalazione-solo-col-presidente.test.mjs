// La segnalazione agli organi la decide solo il Presidente (05/12/2026, controllo di coerenza,
// sezione C gruppo 3): senza la sua decisione non si protocolla, e la sua decisione scritta da
// altri vuole il protocollo del documento. Il database lo pretende (tests-db/63); qui l'app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codiceProtocolloScritto } from '../js/comune.js';

const src = readFileSync(new URL('../js/cantieri-critici.js', import.meta.url), 'utf8');
const corpo = (nome) => {
  const i = src.indexOf(`async function ${nome}(`);
  assert.ok(i >= 0, `manca ${nome}`);
  const j = src.indexOf('\nasync function ', i + 10);
  return src.slice(i, j < 0 ? undefined : j);
};

test('codice di protocollo scritto a mano: forma della serie unica o niente', () => {
  assert.equal(codiceProtocolloScritto('Prot_26-27_0123'), 'Prot_26-27_0123');
  assert.equal(codiceProtocolloScritto(' prot 26-27 123 '), 'Prot_26-27_0123');
  assert.equal(codiceProtocolloScritto('26/27_7'), 'Prot_26-27_0007');
  assert.equal(codiceProtocolloScritto('0123'), '');
  assert.equal(codiceProtocolloScritto('a voce'), '');
  assert.equal(codiceProtocolloScritto(''), '');
});

test('la segnalazione non si protocolla senza la decisione del Presidente, letta adesso dal database', () => {
  const s = corpo('segnalaOrgani');
  assert.doesNotMatch(s, /Vuoi procedere lo stesso/, 'niente più conferma che scavalca la decisione');
  const dec = s.indexOf("rpc('s_critico_deciso_segnalare'");
  const prot = s.indexOf("rpc('s_crea_protocollo'");
  assert.ok(dec > 0 && prot > 0 && dec < prot, 'la decisione si controlla prima di consumare il numero');
  assert.match(s.slice(dec, prot), /if \(eDec\) throw/, 'se la lettura non riesce lo dice');
  assert.match(s.slice(dec, prot), /decisa !== true\) \{ toast\([^)]*\);\s*return false;/, 'senza decisione si ferma');
});

test('la decisione del Presidente registrata dalla segreteria porta il protocollo del documento', () => {
  const s = corpo('registraDecisione');
  assert.match(s, /id="mk-prot"/, 'c\'è il campo del protocollo');
  assert.match(s, /chi === 'Presidente'[\s\S]*codiceProtocolloScritto\(\$\('#mk-prot'\)\.value\)/);
  assert.match(s, /from\('s_protocollo'\)\.select\('id, codice, direzione, oggetto'\)\.eq\('codice', codice\)\.maybeSingle\(\)/);
  assert.match(s, /if \(eP\) throw/, 'se la lettura non riesce lo dice');
  assert.match(s, /protocollo_id: prot \? prot\.id : null/);
  assert.doesNotMatch(s, /arrivata per mail, verbale o a voce/, 'a voce non basta più');
});
