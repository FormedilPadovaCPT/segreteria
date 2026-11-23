// Consulente dell'impresa: che cosa si dice delle date (quelle della LETTURA della
// Cassa, mai della nomina), come si riconosce lo studio già presente e, soprattutto,
// che aprire e salvare senza toccare non cambi niente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chiaveConsulente, ordinaConsulenti, periodoConsulenteTesto, campiCambiati,
  tabConsulenteHtml, altreImpreseHtml,
} from '../js/consulenti-impresa.js';

test('la chiave ignora punteggiatura e maiuscole, ma non la mail', () => {
  assert.equal(chiaveConsulente('D.P.R. STUDIO STPRL', 'E.paghe1@dprstudiostprl.it'),
    chiaveConsulente('d.p.r studio stprl', ' e.paghe1@dprstudiostprl.it '));
  assert.notEqual(chiaveConsulente('STUDIO ROSSI', 'a@x.it'), chiaveConsulente('STUDIO ROSSI', 'b@x.it'));
  // lettere accentate: contano come lettere, come nell'indice del database
  assert.equal(chiaveConsulente("Dott.ssa Pietà", ''), 'dottssapietà|');
});

test('le date dicono «letto dalla Cassa», mai «dal»', () => {
  const t = periodoConsulenteTesto({ fonte: 'cassa', attuale: true, visto_dal: '2026-11-23', visto_ultima: '2026-11-23' });
  assert.equal(t, 'letto dalla Cassa il 23/11/2026');
  assert.ok(!/^dal /.test(t));
});

test('riletto dopo: si dice fino a quando è ancora così', () => {
  const t = periodoConsulenteTesto({ fonte: 'cassa', attuale: true, visto_dal: '2026-11-23', visto_ultima: '2026-12-21' });
  assert.equal(t, 'letto dalla Cassa il 23/11/2026 · ancora così il 21/12/2026');
});

test('un consulente passato dice quando la Cassa non lo mostrava più', () => {
  const t = periodoConsulenteTesto({ fonte: 'cassa', attuale: false, visto_dal: '2026-11-23', visto_ultima: '2026-12-21', visto_fino: '2027-01-18' });
  assert.equal(t, 'letto dalla Cassa il 23/11/2026 · ultima conferma il 21/12/2026 · non più alla lettura del 18/01/2027');
});

test('quello scritto a mano ha un giorno vero', () => {
  assert.equal(periodoConsulenteTesto({ fonte: 'manuale', attuale: true, visto_dal: '2026-12-01' }), 'scritto a mano il 01/12/2026');
});

test('in testa l\'attuale, poi dal più recente', () => {
  const o = ordinaConsulenti([
    { id: 1, visto_dal: '2025-01-01', attuale: false },
    { id: 3, visto_dal: '2026-11-23', attuale: true },
    { id: 2, visto_dal: '2026-01-01', attuale: false },
  ]);
  assert.deepEqual(o.map((r) => r.id), [3, 2, 1]);
});

test('aprire e salvare senza toccare non cambia niente', () => {
  const orig = { ragione_sociale: 'STUDIO ROSSI', tipo: null, email: 'a@x.it', telefono: '049/1', cellulare: null, fax: '' };
  // i campi della maschera tornano come stringhe: vuoto = vuoto, spazi ai lati non contano
  const form = { ragione_sociale: 'STUDIO ROSSI ', tipo: '', email: 'a@x.it', telefono: '049/1', cellulare: '', fax: '' };
  assert.deepEqual(campiCambiati(orig, form), {});
});

test('si salvano solo i campi cambiati, e svuotare un campo lo mette a null', () => {
  const orig = { ragione_sociale: 'STUDIO ROSSI', email: 'a@x.it', telefono: '049/1', fax: '049/2' };
  const form = { ragione_sociale: 'STUDIO ROSSI', email: 'b@x.it', telefono: '049/1', fax: '' };
  assert.deepEqual(campiCambiati(orig, form), { email: 'b@x.it', fax: null });
});

test('la scheda senza consulente lo dice e offre di aggiungerlo', () => {
  const html = tabConsulenteHtml([]);
  assert.match(html, /Nessun consulente registrato/);
  assert.match(html, /Aggiungi il consulente/);
  assert.match(html, /id="cons-n-aggiungi"/);
});

test('la scheda mostra l\'attuale con i recapiti e il precedente nello storico', () => {
  const html = tabConsulenteHtml([
    { id: 7, attuale: false, fonte: 'cassa', visto_dal: '2025-05-01', visto_ultima: '2025-06-01', visto_fino: '2026-11-23',
      consulente: { id: 1, ragione_sociale: 'STUDIO VECCHIO', email: 'v@x.it' } },
    { id: 9, attuale: true, fonte: 'cassa', visto_dal: '2026-11-23', visto_ultima: '2026-11-23',
      consulente: { id: 2, ragione_sociale: 'STUDIO NUOVO', tipo: 'studio', email: 'n@x.it', telefono: '049/1', cellulare: '333/2', fax: null } },
  ]);
  assert.match(html, /STUDIO NUOVO/);
  assert.match(html, /value="n@x\.it"/);
  assert.match(html, /data-mail="1"/);
  assert.match(html, /Consulenti precedenti — 1/);
  assert.match(html, /STUDIO VECCHIO/);
  assert.match(html, /Cambia consulente/);
});

test('un nome con apici e tag non rompe la pagina', () => {
  const html = tabConsulenteHtml([
    { id: 1, attuale: true, fonte: 'cassa', visto_dal: '2026-11-23',
      consulente: { id: 1, ragione_sociale: 'TUTELA FISCALE DELL\'IMPRESA <b>', email: '"x"@y.it' } },
  ]);
  assert.ok(!html.includes('IMPRESA <b>'));
  assert.match(html, /DELL&#39;IMPRESA &lt;b&gt;|DELL&#039;IMPRESA &lt;b&gt;|DELL'IMPRESA &lt;b&gt;/);
});

test('le altre imprese: salta quella corrente e dice se non è più sua', () => {
  const html = altreImpreseHtml([
    { impresa_id: 'A', attuale: true, imprese: { impresa_nome: 'ALFA SRL' } },
    { impresa_id: 'B', attuale: true, imprese: { impresa_nome: 'BETA SRL' } },
    { impresa_id: 'C', attuale: false, imprese: { impresa_nome: 'GAMMA SRL' } },
  ], 'A');
  assert.ok(!html.includes('ALFA SRL'));
  assert.match(html, /BETA SRL/);
  assert.match(html, /GAMMA SRL[\s\S]*era sua, ora no/);
  assert.match(altreImpreseHtml([{ impresa_id: 'A', attuale: true }], 'A'), /Nessun'altra impresa/);
});
