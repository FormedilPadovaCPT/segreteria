// (04/12/2026, controllo di coerenza, sezione C, approvato dall'utente) LETTERA MENSILE E «APPROVA».
// 1. Se la lettura delle visite non riusciva, la lettera mensile usciva con le sole visite lette fino a lì.
// 2. Le asseverazioni in corso non uscivano mai: si cercava il cognome dove dal 09/2026 c'è l'id del tecnico.
// 3. Un verbale che il controllo non riusciva a guardare fermava la fattura nel database, ma «Approva» restava acceso.
// Girano con `node --test test/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leggi = (f) => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ft = leggi('fatture-tecnici.js');
const ff = leggi('fatture-tecnici-fatture.js');

test('la lettera non si fa se le visite non si leggono', () => {
  const tv = ft.slice(ft.indexOf('async function tutteLeVisite'), ft.indexOf('async function sospesiDelTecnico'));
  assert.ok(/if \(error\) throw new Error\('non sono riuscito a leggere le visite/.test(tv), 'una pagina non letta ferma la lettera');
  assert.ok(!/console\.error\('tutteLeVisite'/.test(tv), 'non finisce più in console in silenzio');
});

test('le richieste in attesa (incarichi aperti): una lettura fallita si dice', () => {
  const dl = ft.slice(ft.indexOf('async function datiLettera'), ft.indexOf('async function inviaLettera'));
  assert.match(dl, /\{ data: rqAll, error: eRq \}/);
  assert.match(dl, /if \(eRq\) throw new Error\('non sono riuscito a leggere le richieste in attesa/);
});

test('gli altri incarichi: una lettura fallita si dice', () => {
  const sd = ft.slice(ft.indexOf('async function sospesiDelTecnico'), ft.indexOf('export function ruoloInPratica'));
  assert.ok(!/\.catch\(\(e\) => \{ console\.error\('sospesiDelTecnico'/.test(sd), 'niente più elenchi vuoti al posto di un errore');
  assert.ok(/if \(r\.error\) throw new Error\(`non sono riuscito a leggere \$\{cosa\}/.test(sd));
  assert.ok(/from\('a_pratica_gdv'\)\.select\('pratica_id, ruolo, rgv'\)\.eq\('tecnico_id', t\.tecnico_id\)/.test(sd), 'il gruppo di verifica si legge per id');
  assert.ok(/ruoloInPratica\(p, t, gdv\?\.data \|\| \[\]\)/.test(sd));
});

test('le asseverazioni in corso si riconoscono dall\'id del tecnico', () => {
  const src = ft.slice(ft.indexOf('export function ruoloInPratica'), ft.indexOf('/* cantieri con ritorno previsto'));
  const ruoloInPratica = new Function(src.replace('export function', 'return function'))();
  const t = { tecnico_id: '18f08b58', tecnico_cognome: 'De Marco' };
  // la pratica di oggi: in tecnico_principale c'è l'id, il gruppo di verifica sta in a_pratica_gdv
  const nuova = { id: 'p5', tecnico_principale: '18f08b58', tecnico_verificatore2: null };
  assert.equal(ruoloInPratica(nuova, t, [{ pratica_id: 'p5', ruolo: 'verificatore', rgv: true }]), 'responsabile del gruppo di verifica');
  assert.equal(ruoloInPratica(nuova, t, []), 'gruppo di verifica', 'anche senza riga del gruppo, l\'id in tecnico_principale basta');
  assert.equal(ruoloInPratica({ id: 'p3', tecnico_principale: 'altro' }, { tecnico_id: 'aa41', tecnico_cognome: 'Mariotti' },
    [{ pratica_id: 'p3', ruolo: 'osservatore', rgv: false }]), 'osservatore', 'l\'osservatore la vede, col suo ruolo');
  assert.equal(ruoloInPratica({ id: 'p9', tecnico_principale: 'altro' }, t, []), '', 'la pratica di un altro non c\'entra');
  // la pratica vecchia porta ancora il nome
  assert.equal(ruoloInPratica({ id: 'v1', tecnico_principale: 'De Marco Arch. Nicola' }, t, []), 'gruppo di verifica');
});

test('«Approva» spento, col motivo, se un verbale resta senza controllo', () => {
  const d = ff.slice(ff.indexOf('export async function dettaglioFattura'), ff.indexOf('apriDrawer(`Fattura n°'));
  assert.ok(/daControllare = \(await controllaVerbaliFattura\(f\.id\)\)\?\.daControllare \|\| \[\]/.test(d), 'il controllo dice quali verbali non ha guardato');
  assert.ok(/: daControllare\.length \? `Il controllo non è riuscito a guardare/.test(d), '«Approva» spento finché restano');
  assert.ok(/⛔ Il controllo non è riuscito a guardare:<\/strong> \$\{daControllare\.map/.test(ff), 'e nella fattura si dice quali, col motivo');
});
