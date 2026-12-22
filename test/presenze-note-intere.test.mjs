// LE NOTE DEL FOGLIO PRESENZE SI LEGGONO INTERE (22/12/2026, chiesto dall'utente sul foglio di
// dicembre: «risulta troncato tutto il testo delle note»). Il PDF si genera davvero, con un pdf-lib
// finto che annota ogni testo disegnato: ogni parola delle note deve comparire, dentro la pagina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const disegni = [];
let pagine = 0;
globalThis.__pdfFinto = {
  StandardFonts: { Helvetica: 'n', HelveticaBold: 'b', HelveticaOblique: 'i' },
  rgb: (red, green, blue) => ({ type: 'RGB', red, green, blue }),
  PDFDocument: { create: async () => ({
    embedFont: async () => ({ widthOfTextAtSize: (t, s) => String(t).length * s * 0.52 }),
    addPage: () => { const pagina = ++pagine; return {
      drawText: (t, o) => disegni.push({ pagina, t: String(t), ...o }), drawLine() {}, drawRectangle() {}, drawImage() {} }; },
    save: async () => new Uint8Array(),
  }) },
};
registerHooks({
  resolve: (s, c, n) => (s.startsWith('https://') && s.includes('pdf-lib') ? { url: 'finto:pdf-lib', shortCircuit: true } : n(s, c)),
  load: (u, c, n) => (u === 'finto:pdf-lib'
    ? { format: 'module', shortCircuit: true, source: 'export const { PDFDocument, StandardFonts, rgb } = globalThis.__pdfFinto;' } : n(u, c)),
});
const { righeNota, pdfFoglioPresenze, pdfPresenzePeriodo } = await import('../js/presenze-doc.js');

const parole = (sigla, n) => Array.from({ length: n }, (_, i) => `${sigla}${i}parola`).join(' ');
const NOTA_GIORNO = parole('g', 14);
const NOTA_SUPPL = parole('s', 60);
const MOTIVO = parole('m', 40);
const giornata = (g, note) => ({ data: `2026-12-${g}`, entra1: '09:00', esce1: '13:00', entra2: '14:00', esce2: '18:00', tot_min: 480, note });
const presenze = [giornata('01', NOTA_GIORNO), giornata('02', 'FERIE'), giornata('31', null)];
const extra = [
  { data: '2026-12-04', causale: 'Ore supplementari', ore_min: 120, note: NOTA_SUPPL },
  { data: '2026-12-21', causale: 'Ore supplementari', ore_min: 150, note: 'nota corta' },
  { data: '2026-12-21', causale: 'Riunione', ore_min: 90, note: parole('d', 30) },
];
const nonUsate = [{ id: 1, tipo: 'visita_medica', data_inizio: '2026-12-10', ore: 1, aut_stato: 'approvata',
  data_autorizzazione: '2026-12-01', non_usata_il: '2026-12-11', non_usata_motivo: MOTIVO }];

function controlla() {
  const scritte = new Set(disegni.flatMap((d) => d.t.split(/\s+/)));
  for (const nota of [NOTA_GIORNO, NOTA_SUPPL, MOTIVO, extra[2].note]) {
    assert.deepEqual(nota.split(' ').filter((p) => !scritte.has(p)), [], 'parole perse');
  }
  assert.ok(!disegni.some((d) => d.t.endsWith('...')), 'nessun testo tagliato coi puntini');
  for (const d of disegni) {
    if (/^[gsmd]\d+parola/.test(d.t)) assert.ok(d.x + d.t.length * d.size * 0.52 <= 538, `esce a destra: ${d.t}`);
    assert.ok(d.y > 40, `esce in basso: ${d.t}`);
  }
}

test('foglio del mese: note intere in griglia, movimenti, dettaglio e richieste non usate', async () => {
  disegni.length = 0; pagine = 0;
  await pdfFoglioPresenze({ dipendente: 'Prova Uno', anno: 2026, mese: 12, presenze, extra, saldi: [], nonUsate });
  controlla();
  const firma = disegni.find((d) => d.t === 'Firma del dipendente');
  assert.equal(firma.pagina, 1, 'tabella e firma restano in pagina 1');
  /* la riga del giorno dopo sta sotto l'ultima riga della nota */
  const ultima = Math.min(...disegni.filter((d) => /^g\d+parola/.test(d.t)).map((d) => d.y));
  assert.ok(disegni.find((d) => d.t === 'mer 02/12').y < ultima - 6);
});

test('prospetto di un periodo: note intere', async () => {
  disegni.length = 0; pagine = 0;
  await pdfPresenzePeriodo({ dipendente: 'Prova Uno', da: '2026-12-01', a: '2026-12-31', presenze, extra, nonUsate });
  controlla();
});

test('una parola più larga della colonna si spezza e non si perde', () => {
  const font = { widthOfTextAtSize: (t, s) => t.length * s * 0.5 };
  const lunga = 'https://esempio.it/' + 'a'.repeat(90);
  const righe = righeNota(font, 8, `vedi ${lunga} qui`, 120);
  assert.ok(righe.every((r) => font.widthOfTextAtSize(r, 8) <= 120));
  assert.equal(righe.join('').replace(/ /g, ''), `vedi${lunga}qui`);
  assert.deepEqual(righeNota(font, 8, '', 120), []);
});
