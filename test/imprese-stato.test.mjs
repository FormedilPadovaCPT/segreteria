// (13/10/2026, chiesto dall'utente) le ricerche delle imprese dicono lo stato:
// stato nella lista della Cassa e cessazione nel Registro Imprese. La cessata in
// Cassa può entrare in un verbale; la cessata nel Registro Imprese «deve sparire».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const imp = readFileSync(new URL('../js/imprese.js', import.meta.url), 'utf8');
const ra = readFileSync(new URL('../js/ricerca-anagrafica.js', import.meta.url), 'utf8');

test('la ricerca mostra lo stato in Cassa e la cessazione dalla stessa RPC', () => {
  assert.match(imp, /pillCassa\(i\.stato_cassa\)/);
  assert.match(imp, /i\.cessata_il \? ` <span class="pill"/);
  assert.doesNotMatch(imp, /cessate\.set\(/, 'niente più lettura a parte senza controllo dell’errore');
});

test('attiva o sospesa contano come iscritte (regola del 01/10/2026); un colore per stato (27/11/2026)', () => {
  const corpo = imp.slice(imp.indexOf('const COLORE_CASSA'), imp.indexOf('/* ══════════════ SCHEDA'));
  const { pillCassa, iscrittaCassa, chipCassa } = new Function('esc', corpo + '\nreturn { pillCassa, iscrittaCassa, chipCassa }')((s) => String(s));
  assert.match(chipCassa('Sospesa'), /class="chip chip-cassa pill-cassa-sospesa".*<b>Sospesa<\/b><span>Stato C\.E\.I\.V\.<\/span>/, 'nella scheda un riquadro come gli altri');
  assert.match(chipCassa('ATTIVA'), /pill-cassa-attiva.*<b>Attiva<\/b>/);
  assert.equal(chipCassa(''), '');
  assert.match(imp, /<img src="img\/ance\.png" alt="ANCE Padova"><\/span>` : ''\}\s*\$\{chipCassa\(i\.stato_cassa\)\}/, 'il riquadro dello stato sta subito dopo i loghi');
  assert.match(pillCassa('Attiva'), /pill-cassa-attiva/, 'attiva verde');
  assert.match(pillCassa('Sospesa'), /pill-cassa-sospesa/, 'sospesa gialla');
  assert.match(pillCassa('Cessata'), /pill-cassa-cessata/, 'cessata rossa');
  assert.match(pillCassa('Non iscritta'), /pill-off/);
  assert.match(pillCassa('Sospesa'), /\(conta come iscritta\)/);
  assert.match(pillCassa('Attiva', true), /C\.E\.I\.V\. attiva/);
  assert.equal(pillCassa(''), '');
  assert.ok(iscrittaCassa('Sospesa') && iscrittaCassa('attiva') && !iscrittaCassa('Cessata') && !iscrittaCassa(''));
  assert.match(imp, /iscrittaCassa\(i\.stato_cassa\)\s*\? `<span class="chip chip-logo"/, 'il logo C.E.I.V. solo se iscritta, sospese comprese');
  assert.doesNotMatch(imp, /logo-spento/, 'niente più logo spento per chi non è iscritta');
  assert.match(imp, /i\.cassa_edile && !\/c\\\.\?\\s\*e/, 'il riquadro «C.E.I.V. Cassa Edile» non si ripete accanto al logo');
});

test('il comune della scheda apre la sede su Google Maps (27/11/2026)', () => {
  const corpo = imp.slice(imp.indexOf('const linkMappa'), imp.indexOf('const iscrittaCassa'));
  const linkMappa = new Function(corpo + '\nreturn linkMappa')();
  assert.equal(linkMappa({ indirizzo: 'VIA ANGELI 47', cap: '45100', comune: 'ROVIGO', prov: 'RO' }),
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('VIA ANGELI 47, 45100 ROVIGO (RO)'));
  assert.equal(linkMappa({ comune: 'PADOVA' }), 'https://www.google.com/maps/search/?api=1&query=PADOVA', 'senza indirizzo, almeno il comune');
  assert.match(imp, /class="chip chip-mappa" href="\$\{esc\(linkMappa\(i\)\)\}" target="_blank" rel="noopener"/);
});

test('il selettore delle imprese toglie le cessate nel Registro Imprese, non quelle in Cassa', () => {
  assert.match(ra, /filter\(\(r\) => !cessataOggi\(r\)\)/);
  const corpo = ra.slice(ra.indexOf('export function cessataOggi'), ra.indexOf('/* La riga completa'));
  const cessataOggi = new Function(corpo.replace('export ', '') + '\nreturn cessataOggi')();
  assert.equal(cessataOggi({ cessata_il: '2020-01-01' }), true);
  assert.equal(cessataOggi({ cessata_il: '2999-01-01' }), false, 'cessazione futura: ancora sceglibile');
  assert.equal(cessataOggi({ stato_cassa: 'Cessata' }), false, 'la cessata in Cassa resta');
  assert.equal(cessataOggi({}), false);
});

test('doppio clic su un campo data della scheda = la data di oggi (13/10/2026)', () => {
  assert.match(imp, /data-oggi="1" title="Scrivi o incolla la data \(gg\/mm\/aaaa\)\. Doppio clic: la data di oggi\."/);
  assert.match(imp, /type="text" \$\{attr\}/, 'resta un campo di testo: le date si incollano come si trovano (08/09/2026)');
  const corpo = imp.slice(imp.indexOf('export function oggiIt'), imp.indexOf("document.addEventListener('dblclick'"));
  const oggiIt = new Function(corpo.replace('export ', '') + '\nreturn oggiIt')();
  assert.match(oggiIt(), /^\d{2}\/\d{2}\/\d{4}$/, 'gg/mm/aaaa, che leggiData capisce al salvataggio');
  assert.match(imp, /if \(!\(el instanceof HTMLInputElement\) \|\| !el\.dataset\.oggi \|\| el\.readOnly \|\| el\.disabled\) return;/);
});
