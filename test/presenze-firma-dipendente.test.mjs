// La firma del dipendente sul modulo della richiesta (22/10/2026, chiesto dall'utente): la firma
// scansionata della segreteria va SOLO sulle richieste di chi la possiede, in tutti e tre i punti in
// cui il modulo si genera (scarica, mail al Direttore, visto del Direttore). Si legge il file come
// testo: presenze.js importa Supabase e in Node non si carica.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/presenze.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../js/presenze-doc.js', import.meta.url), 'utf8');

test('la firma si legge da s_config e vale solo per il dipendente che la possiede', () => {
  assert.match(src, /'segreteria_firma_id', 'segreteria_firma_nome'/);
  const corpo = src.slice(src.indexOf('async function firmaDipendente'), src.indexOf('async function firmaDipendente') + 600);
  assert.match(corpo, /r\.dipendente[\s\S]*!==[\s\S]*conf\.segreteria_firma_nome/);
  assert.match(corpo, /leggiByte\(conf\.segreteria_firma_id\)/);
  assert.match(corpo, /catch \{ return null; \}/, 'se la lettura non riesce il modulo esce senza firma');
});

test('tutti i moduli generati portano la firma del dipendente', () => {
  const chiamate = src.match(/pdfRichiestaFerie\([^;]*\);/g) || [];
  assert.equal(chiamate.length, 3);
  for (const c of chiamate) assert.match(c, /await firmaDipendente\(r\)\)/, c);
});

test('nel PDF: riga «Firma del dipendente» sempre, immagine solo se c’è la firma', () => {
  assert.match(doc, /export async function pdfRichiestaFerie\(r, visto, firmaByte, saldo, et = \{\}, firmaDip = null\)/);
  assert.match(doc, /if \(firmaDip\) \{[\s\S]*embedPng\(firmaDip\)/);
  assert.match(doc, /T\('Firma del dipendente', xf, yl - 11/);
});

// LA FIRMA SUL FOGLIO PRESENZE DEL MESE (30/11/2026, chiesto dall'utente: «la firma va messa prima
// di saldi a fine novembre 2026»). Stessa regola del modulo: firma scansionata solo per chi la possiede.
test('il foglio presenze del mese riceve la firma del dipendente', () => {
  const corpo = src.slice(src.indexOf('async function chiudiMese'), src.indexOf('async function chiudiMese') + 1500);
  assert.match(corpo, /const firma = await firmaDipendente\(\{ dipendente \}\);/);
  assert.match(corpo, /pdfFoglioPresenze\(\{[^}]*\bfirma \}\)/);
});

test('nel foglio presenze la firma sta prima dei saldi a fine mese, e la riga c’è sempre', () => {
  const corpo = doc.slice(doc.indexOf('export async function pdfFoglioPresenze'), doc.indexOf('function paginaMovimenti'));
  assert.match(corpo, /firma = null \}\)/);
  const iFirma = corpo.indexOf('sezioneFirma(c, firmaImg)'), iSaldi = corpo.indexOf('sezioneSaldi(c, `SALDI A FINE');
  assert.ok(iFirma > 0 && iSaldi > iFirma, 'sezioneFirma deve venire prima di sezioneSaldi');
  assert.match(corpo, /riservaFondo = ALTEZZA_FIRMA;/, 'in pagina 1 si tiene solo lo spazio della firma');
  const iPagina = corpo.indexOf('c.nuovaPagina();', iFirma);
  assert.ok(iPagina > iFirma && iPagina < iSaldi, 'dopo la firma si va a pagina 2, e i saldi stanno lì');
  const sez = doc.slice(doc.indexOf('function sezioneFirma'), doc.indexOf('function sezioneFirma') + 700);
  assert.match(sez, /if \(firmaImg\) \{[\s\S]*drawImage\(firmaImg/);
  assert.match(sez, /drawText\('Firma del dipendente'/);
});
