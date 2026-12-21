// Il registro firmato su carta nel fascicolo del corso (21/12/2026, chiesto dall'utente sul convegno 332).
// Dati INVENTATI. Prove sulla forma del sorgente e sulla funzione pura nomeScansione.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const qui = path.dirname(fileURLToPath(import.meta.url));
const leggi = (f) => readFileSync(path.join(qui, f), 'utf8').replace(/\r\n/g, '\n');
const fasc = leggi('../js/corsi-fascicolo.js');
const aiuto = leggi('../js/aiuto.js');
const sql = leggi('../supabase/sql/2026_12_21_fascicolo_registro_cartaceo.sql');

function estrai(src, nome) {
  const m = src.match(new RegExp(`export function ${nome}\\b[\\s\\S]*?\\n}\\n`));
  if (!m) throw new Error('non trovo ' + nome);
  return new Function('oggiIso', m[0].replace(/^export /, '') + `\nreturn ${nome};`)(() => '2026-12-21');
}

test('il nome della scansione segue la convenzione del vault, con la data della giornata', () => {
  const nomeScansione = estrai(fasc, 'nomeScansione');
  assert.equal(nomeScansione({ id: 332, data_inizio: '2026-12-15' }, { data: '2026-12-15' }),
    '2026_12_15_REGP_Formedil-Padova_corso-332_registro-presenze-firmato.pdf');
  assert.equal(nomeScansione({ id: 7, data_inizio: '2026-03-01' }, { data: '2026-03-02' }, 'jpg'),
    '2026_03_02_REGP_Formedil-Padova_corso-7_registro-presenze-firmato.jpg', 'giornata non consecutiva ed estensione');
});

test('la scansione si deposita come pezzo del fascicolo, via RPC, e la vecchia va nel cestino', () => {
  assert.match(fasc, /pezzo: 'registro_cartaceo', rif: `giornata:\$\{g\.id\}`/);
  assert.match(fasc, /input type="file" class="fs-scan"/);
  assert.match(fasc, /if \(prima && prima !== up\.drive_file_id\) \{ try \{ await cestina\(prima\); \}/);
  assert.match(fasc, /Scansione non caricata: /, 'un errore si dice');
  assert.match(fasc, /nellApp \|\| f\.chiuso_il \? ''/, 'niente pulsante se il registro è firmato nell\'app o il fascicolo è chiuso');
});

test('il pacchetto prende le scansioni e il LEGGIMI lo dice', () => {
  assert.match(fasc, /metti\(`documenti\/\$\{scan\.nome \|\| nomeScansione\(c, g\)\}`, await leggiByte\(scan\.drive_id\)\)/);
  assert.match(fasc, /mancanti\.push\(`registro di carta del /, 'una scansione che non si legge finisce fra i non entrati');
  assert.match(fasc, /le scansioni dei registri firmati su carta/);
});

test('la nota del convegno prende il tag del suo tipo', () => {
  assert.match(fasc, /convegno: 'evento\/convegno'/);
  assert.match(fasc, /conferenza_cantiere: 'evento\/conferenza-cantiere'/);
  assert.doesNotMatch(fasc, /'  - evento\/corso',/, 'non più evento/corso per tutti');
});

test('la nuvoletta del pulsante sta nel dizionario', () => {
  assert.match(aiuto, /'fs-scan': 'Carica la scansione del registro firmato su carta/);
  assert.match(fasc, /\(window\.AIUTO_TESTI \|\| \{\}\)\['fs-scan'\]/);
});

test('il database vuole per ogni giornata il registro firmato nell\'app o la scansione', () => {
  assert.match(sql, /'registro_giornata', 'registro_cartaceo'/, 'il pezzo nuovo è ammesso');
  assert.match(sql, /'scansione', \(select jsonb_build_object/, 'la giornata dice se la scansione c\'è');
  assert.match(sql, /jsonb_typeof\(g -> 'registro'\) = 'null' and jsonb_typeof\(g -> 'scansione'\) = 'null'/);
  assert.doesNotMatch(sql, /registro firmato o presenze per ogni giornata/, 'le sole presenze non bastano più');
});
