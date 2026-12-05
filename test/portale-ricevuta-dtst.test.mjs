/* La ricevuta del test proposto dal docente (05/12/2026, controllo di coerenza, sezione C
   gruppo 6, approvato dall'utente). Prima usciva grezza: oggetto «dtst ricevuta», nessun
   titolo, corpo generico, e il riquadro «servizi gratuiti per le imprese C.E.I.V.», che per
   un test, una firma o un questionario d'evento non è vero. Insieme, due letture del
   database che in index.ts non guardavano l'errore. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mailConferma, mailInterna, TIPO_LABEL } from '../supabase/functions/portale-richieste/mail.ts';

const FUORI = new Date('2026-12-10T10:00:00Z');

test('dtst: etichetta, titolo e corpo propri', () => {
  assert.equal(TIPO_LABEL.dtst, 'Test proposto dal docente');
  const m = mailConferma('dtst', {}, 7, null, FUORI);
  assert.match(m.oggetto, /^Test proposto dal docente – ricevuta n\./, 'oggetto leggibile, non «dtst»');
  assert.ok(!m.oggetto.includes('dtst'));
  assert.ok(m.html.includes('Test ricevuto'), 'titolo della ricevuta');
  assert.ok(m.html.includes('Gentile docente,'));
  assert.ok(m.html.includes('il test che ci avete proposto'));
  assert.match(mailInterna('dtst', {}, 7).oggetto, /^\[Test proposto dal docente #7\]/, 'mail interna: non più «[dtst #7]»');
});

test('il riquadro «gratuiti per le C.E.I.V.» solo nelle ricevute dei servizi', () => {
  const gratuiti = (tipo) => mailConferma(tipo, {}, 1, null, FUORI).html.includes('completamente gratuiti');
  for (const t of ['dtst', 'tst', 'prs', 'qev']) assert.equal(gratuiti(t), false, `${t}: non è un servizio`);
  assert.equal(mailConferma('isc', {}, 1, { titolo: 'Corso', quando: [], sede: null }, FUORI).html.includes('completamente gratuiti'), false, 'isc com\'era');
  assert.equal(gratuiti('cons'), true, 'una consulenza lo tiene');
});

test('index.ts legge l\'errore delle due letture', () => {
  const src = readFileSync(new URL('../supabase/functions/portale-richieste/index.ts', import.meta.url), 'utf8');
  assert.match(src, /const \{ error: eSegna \} = await sb\.rpc\('dtest_segna_consegnato'/, 'invito segnato consegnato: esito letto');
  assert.match(src, /riferimento_esito: 'agganciato, ma invito non segnato consegnato: '/);
  assert.match(src, /if \(errGia\) throw new Error\('ricezione precedente non verificata: '/, 'lettura non riuscita ≠ mai arrivata');
});
