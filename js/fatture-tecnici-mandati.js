/* ============================================================
   INCARICHI MENSILI E FATTURE DEI TECNICI — scheda MANDATI (26/09/2026)

   Staccata da fatture-tecnici.js così com'era: il mandato di pagamento
   all'Amministrazione (documento interno senza protocollo, PDF + bozza
   .eml col link all'app). La presa visione e i pagamenti stanno in
   amministrazione.js.
   ⚠️ Importa fatture-tecnici.js, che importa questo file: al caricamento
   qui non si chiama niente dell'altro, solo dentro le funzioni.
   ============================================================ */

import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, esercizioDi, scrivi } from './core.js';
import { risolviCartella, creaCartella } from './drive.js';
import { scaricaEml } from './eml.js';
import { corpoInHtml, paginaHtml, bloccoAzioneMail } from './firma.js';
import { MESI, euro } from './fatture-tecnici-doc.js';
import { APP_URL } from './config.js';
import { datiMandato, dettaglioMandato, firmeMandato } from './amministrazione.js';
import { CARTELLA_FATTURE, conf, b64 } from './fatture-tecnici.js';

/* ══════════ scheda MANDATI ══════════ */

async function renderMandati(hostArg) {
  const host = hostArg || $('#ft-corpo');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  const [{ data: mm }, { data: appr }] = await Promise.all([
    sb.from('s_mandati_pagamento').select('*').order('id', { ascending: false }).limit(60),
    sb.from('s_fatture_tecnici').select('id, tecnico_nome, numero, importo, data_ricevimento, approvata_il').eq('stato', 'approvata').order('tecnico_nome').order('id'),
  ]);
  const approvate = appr || [];
  /* (20/10/2026) una fattura approvata prima che si aprisse una questione su un suo verbale non va
     in mandato: il database lo rifiuterebbe, qui si vede prima (fattura_questioni_aperte) */
  const bloccate = {};
  let erroreBlocchi = '';
  if (approvate.length) {
    const { data: bb, error: eBB } = await sb.rpc('fattura_questioni_aperte', { p_fatture: approvate.map((f) => f.id) });
    if (eBB) erroreBlocchi = eBB.message;
    (bb || []).forEach((b) => (bloccate[b.fattura_id] = bloccate[b.fattura_id] || []).push(b));
  }
  host.innerHTML = `
    <div class="dt-barra">
      <div><strong>${approvate.length}</strong> fatture approvate in attesa di mandato — totale ${euro(approvate.reduce((s, f) => s + Number(f.importo || 0), 0))}</div>
      <button class="btn btn-primary btn-sm" id="md-nuovo" ${approvate.length ? '' : 'disabled'}>+ Nuovo mandato di pagamento</button>
    </div>
    ${approvate.length ? `<div class="table-wrap" style="margin-bottom:12px"><table class="tbl" style="min-width:0">
      <thead><tr><th></th><th>Tecnico</th><th>Fattura</th><th>Ricevuta</th><th>Approvata</th><th>Importo</th></tr></thead>
      <tbody>${approvate.map((f) => `<tr><td><input type="checkbox" data-f="${f.id}" ${bloccate[f.id] ? 'disabled title="Ha verbali con questioni aperte"' : 'checked'}></td><td>${esc(f.tecnico_nome || '')}</td><td><strong>${esc(f.numero || '')}</strong> <span class="hint">n° ${f.id}</span>${bloccate[f.id] ? `<br><span style="color:#a01f00;font-size:12px">⛔ verbali con questioni aperte: ${bloccate[f.id].map((b) => esc(b.nr_verbale || '')).join(', ')}</span>` : ''}</td>
        <td>${f.data_ricevimento ? dataIt(f.data_ricevimento) : '—'}</td><td>${f.approvata_il ? dataIt(f.approvata_il) : '—'}</td><td><strong>${euro(f.importo)}</strong></td></tr>`).join('')}</tbody></table></div>` : ''}
    ${erroreBlocchi ? `<p class="hint" style="color:#a01f00">Non sono riuscito a leggere i verbali con questioni aperte (${esc(erroreBlocchi)}): se una fattura ne ha, il mandato viene rifiutato prima di prepararlo.</p>` : ''}
    <h4 style="margin:6px 0">Mandati emessi</h4>
    <div class="table-wrap"><table class="tbl" style="min-width:0">
      <thead><tr><th>N°</th><th>Data</th><th>Totale</th><th>Note</th><th>Documento</th><th>Visto Amministrazione</th><th>Pagato</th></tr></thead>
      <tbody>${(mm || []).map((m) => `<tr data-m="${m.id}" style="cursor:pointer"><td>${m.id}</td><td>${dataIt(m.data)}</td><td><strong>${euro(m.totale)}</strong></td><td class="hint">${esc(m.note || '')}</td>
        <td>${m.drive_url ? `<a href="${esc(m.drive_url)}" target="_blank" rel="noopener">PDF</a>` : '—'}${m.visto_drive_url ? ` · <a href="${esc(m.visto_drive_url)}" target="_blank" rel="noopener">firmato</a>` : ''}${m.mail_at ? ' · 📧' : ''}</td>
        <td>${m.visto_il ? `<span class="dt-cella dt-ok" style="padding:1px 6px">${dataIt(String(m.visto_il).slice(0, 10))}${m.visto_fonte === 'carta' ? ' su carta' : ''}</span>` : '<span class="dt-cella dt-senzadata" style="padding:1px 6px">da vedere</span>'}</td>
        <td>${m.pagato_il ? `<span class="dt-cella dt-ok" style="padding:1px 6px">${dataIt(m.pagato_il)}</span>` : '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nessun mandato ancora emesso dall\'app.</td></tr>'}</tbody></table></div>
    <p class="hint" style="margin-top:8px">Il mandato è un documento interno: non prende protocollo. Va all'Amministrazione (Patrizia) con la bozza mail e il link all'app,
      dove lei mette la presa visione con la firma e segna i pagamenti; le fatture passano a «in mandato» e il mese a «pagato». Clic su un mandato per il dettaglio.</p>`;
  $('#md-nuovo')?.addEventListener('click', (ev) => {
    const ids = [...host.querySelectorAll('input[data-f]:checked')].map((i) => Number(i.dataset.f));
    if (!ids.length) return toast('Seleziona almeno una fattura.', 'err');
    emettiMandato(approvate.filter((f) => ids.includes(f.id)), ev.currentTarget);
  });
  host.querySelectorAll('tr[data-m]').forEach((tr) => tr.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    dettaglioMandato(Number(tr.dataset.m));
  }));
}

async function emettiMandato(sel, btn) {
  const totale = sel.reduce((s, f) => s + Number(f.importo || 0), 0);
  if (!confirm(`Emetto il mandato per ${sel.length} fatture, totale ${euro(totale)}?`)) return;
  attendi(btn, true, 'Preparo il mandato…');
  try {
    const ids = sel.map((f) => f.id);
    /* (20/10/2026) prima di prendere il numero del mandato: nessuna fattura con verbali in questione */
    const { data: bb, error: eBB } = await sb.rpc('fattura_questioni_aperte', { p_fatture: ids });
    if (eBB) throw new Error('Non sono riuscito a controllare i verbali delle fatture: ' + eBB.message);
    if ((bb || []).length) throw new Error(`Queste fatture hanno verbali con questioni aperte e non possono andare in mandato: ${[...new Set(bb.map((b) => b.nr_verbale))].join(', ')}.`);
    /* gli stessi dati servono alla presa visione, che rigenera il PDF
       col visto: si leggono in un posto solo (amministrazione.js) */
    const { fatture, incIds } = await datiMandato(ids);

    const { data: m, error } = await sb.from('s_mandati_pagamento').insert({ data: oggiIso(), totale, note: `${sel.length} fatture: ${[...new Set(fatture.map((f) => f.tecnico_nome))].join(', ')}`, creato_da: state.email }).select('*').single();
    if (error) throw new Error(error.message);
    /* Il numero del mandato finisce stampato sul PDF e nell'oggetto della
       mail, quindi si prende PRIMA di preparare il documento. Se poi il
       deposito non riesce, la riga si toglie subito: un mandato senza
       documento non e' un mandato, e il numero non va bruciato. */
    let byte, su, nomeFile;
    try {
      const { pdfMandato } = await import('./fatture-tecnici-doc.js');
      byte = await pdfMandato(m, fatture, null, null, await firmeMandato());
      const esercizio = esercizioDi(oggiIso());
      nomeFile = `${oggiIso().replace(/-/g, '_')}_PAG_Formedil-Padova_mandato-pagamento-tecnici-n${m.id}.pdf`;
      const base = await risolviCartella(CARTELLA_FATTURE);
      if (!base.id) throw new Error('Cartella fatture/tecnici non trovata su Drive');
      const sub = await creaCartella(base.id, `ES_20${esercizio.replace('-', '-20')}`);
      const { data: caricato, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
        body: { action: 'upload', filename: nomeFile, mime_type: 'application/pdf', base64: b64(byte), parent_id: sub.id || base.id },
      });
      if (errUp || caricato?.error) throw new Error('Deposito su Drive non riuscito: ' + (caricato?.error || errUp.message));
      su = caricato;
      await scrivi(sb.from('s_mandati_pagamento').update({ drive_file_id: su.drive_file_id, drive_url: su.drive_url, mail_at: new Date().toISOString() }).eq('id', m.id),
        'Il PDF del mandato è su Drive ma non è stato collegato al mandato');
    } catch (e) {
      /* (13/11/2026) anche la cancellazione si controlla: se non riesce resta
         nel registro un mandato senza documento, e va detto */
      const { error: errDel } = await sb.from('s_mandati_pagamento').delete().eq('id', m.id);
      if (errDel) throw new Error(`${e.message} — e il mandato n° ${m.id} è rimasto nel registro senza documento (${errDel.message}): avvisa chi segue l'app.`);
      throw e;
    }
    const { error: eMand } = await sb.from('s_fatture_tecnici').update({ stato: 'mandato', mandato_id: m.id, mandato_data: oggiIso(), aggiornato_da: state.email, updated_at: new Date().toISOString() }).in('id', ids);
    if (eMand) throw new Error(`Mandato n° ${m.id} creato, ma le fatture non sono passate «in mandato» (${eMand.message}): avvisa chi segue l'app prima di mandarlo.`);
    if (incIds.length) {
      /* non blocca il mandato, che è già valido: ma si dice (13/11/2026) */
      const { error: eInc } = await sb.from('s_incarichi_mensili').update({ stato: 'pagato', aggiornato_da: state.email, updated_at: new Date().toISOString() }).in('id', incIds);
      if (eInc) toast(`Mandato n° ${m.id} creato; gli incarichi mensili però non sono passati a «pagato»: ${eInc.message}`, 'err');
    }

    /* La mail porta il LINK AL MANDATO nell'app (16/09/2026): è lì che
       l'Amministrazione mette la presa visione con la firma e segna i
       pagamenti, senza stampare e riportare il foglio. Il PDF resta
       allegato per chi lo vuole leggere subito. */
    const link = `${APP_URL}#mandato-${m.id}`;
    /* (12/10/2026, chiesto da Patrizia) il pulsante stava a metà mail, dopo l'elenco delle fatture, e si
       vedeva poco: ora viene subito dopo il saluto, a tutta riga, in un riquadro col bordo arancione */
    const sopra = `Buongiorno Patrizia,

c'è da firmare il mandato di pagamento n° ${m.id} (${euro(totale)}).`;
    const azione = {
      etichetta: `✍️ Apri il mandato n° ${m.id} e firma`,
      testo: "Si apre nell'app Segreteria: guardate il mandato e premete «Prendo visione e firmo». Da lì segnate anche i pagamenti.",
    };
    const sotto = `Il mandato è anche in allegato. Riguarda le fatture dei tecnici, con i verbali controllati dal coordinatore e approvate dalla segreteria:
${fatture.map((f) => `- ${f.tecnico_nome}: fattura n° ${f.numero || '?'}${f.incarico ? ` (${MESI[f.incarico.mese - 1]} ${f.incarico.anno})` : ''} — ${euro(f.importo)}`).join('\n')}

Importo totale: ${euro(totale)}.

A pagamento registrato, ogni tecnico riceve da solo l'avviso via mail.

Cordiali saluti.`;
    const riquadro = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;margin:0 0 16px;">
<tr><td style="border:3px solid #e7500f;border-radius:10px;padding:6px 6px 0;">${bloccoAzioneMail({ titolo: `👉 Mandato n° ${m.id} da firmare`, testo: azione.testo, href: link, etichetta: azione.etichetta, larga: true })}</td></tr></table>`;
    scaricaEml({
      to: conf.amministrazione_email || 'amministrazione@formedilpadova.it',
      cc: [conf.direttore_email].filter(Boolean),
      oggetto: `Mandato di pagamento n° ${m.id} del ${dataIt(m.data)} - fatture tecnici - alla c.a. Bertin Patrizia`,
      corpo: `${sopra}\n\n>>> ${azione.etichetta} (${azione.testo}):\n${link}\n\n${sotto}`,
      html: paginaHtml([corpoInHtml(sopra), riquadro, corpoInHtml(sotto)].join('\n')),
      allegati: [{ nome: su.file_name || nomeFile, byte }],
      nomeFile: `mandato-${m.id}.eml`,
    });
    toast(`Mandato n° ${m.id} emesso e depositato: bozza per l'Amministrazione scaricata.`, 'ok');
    await renderMandati();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

export { renderMandati };
