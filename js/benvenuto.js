/* ============================================================
   «Comunicazione» → 🤝 Benvenuto nuove imprese (27/11/2026)

   Chiesto dall'utente: ogni volta che si carica la lista della Cassa
   Edile, sapere quali imprese prima non c'erano e mandare loro la mail di
   benvenuto approvata dal Direttore il 24/11/2026 (primo invio fatto a mano,
   Prot_26-27_0176 del 25/11).

   Da dove vengono le imprese: s_benvenuto_candidate() — i codici Cassa
   comparsi in una lista (registro ceiv_codici_visti, aggiornato da
   import-ceiv a ogni caricamento) e oggi «Attiva». Che cosa è già stato fatto
   sta in s_benvenuto_invii: una riga per codice, così nessuna impresa riceve
   il benvenuto due volte.

   Il confine è quello di sempre: l'app prepara, la persona manda.
   «Prepara la mail» prende il numero di protocollo in uscita (testo completo
   nelle note) e scarica le bozze .eml — A cpt@, imprese in copia nascosta,
   lotti da 100 — che bozze_outlook.ps1 porta nelle Bozze di cpt@. Si manda da
   Outlook, senza timbro (scelta dell'utente del 25/11). Poi «Segna inviata».
   Le regole pure stanno in js/benvenuto-regole.js.
   ============================================================ */

import { sb, $, esc, dataIt, oggiIso, toast, attendi, scrivi } from './core.js';
import { componiEml } from './firma.js';
import { MAIL_BENVENUTO_HTML, MAIL_BENVENUTO_OGGETTO } from './benvenuto-mail-html.js';
import {
  sceltaIndirizzo, valido, pec, pulito, AVVISI, statoCandidata, listeDelleCandidate, lotti, senzaDoppi,
  htmlConCid, testoSemplice, notaProtocollo, conCcn, nomeFileBozza, INDIRIZZO_UFFICIO,
} from './benvenuto-regole.js';

const CARTELLA = '5_MEDIA/PUBBLICAZIONI/2026_11_Benvenuto-nuove-imprese-CEIV';
const TIPO_DOC = { id: 49, txt: 'Campagna informativa - News letters' };

let sezione = 'post';
let cand = [];
let lista = null;           // la lista mostrata (data); null = la più recente
let correzioni = {};        // codice -> indirizzo scritto a mano nella pagina
let scelte = new Set();     // codici spuntati
let collegate = false;

/* ── le due linguette di «Comunicazione» ── */
export async function apriSezione() {
  if (!collegate) {
    collegate = true;
    $('#cm-sezioni')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sez]');
      if (b && b.dataset.sez !== sezione) { sezione = b.dataset.sez; mostra(); }
    });
  }
  aggiornaConta();
  return mostra();
}

async function mostra() {
  document.querySelectorAll('#cm-sezioni [data-sez]').forEach((b) => b.classList.toggle('is-active', b.dataset.sez === sezione));
  $('#comunicazione-host').classList.toggle('hidden', sezione !== 'post');
  $('#benvenuto-host').classList.toggle('hidden', sezione !== 'benvenuto');
  if (sezione === 'post') return (await import('./comunicazione.js')).render();
  return render();
}

/* il numero accanto alla linguetta: le imprese da accogliere con un indirizzo */
async function aggiornaConta() {
  const el = $('#bv-conta');
  if (!el) return;
  const { data, error } = await sb.rpc('s_benvenuto_candidate');
  if (error) { el.textContent = ' (?)'; el.title = 'Non sono riuscito a leggere le imprese nuove: ' + error.message; return; }
  const n = (data || []).filter((c) => statoCandidata(c) === 'da-fare' && sceltaIndirizzo(c).email).length;
  el.textContent = n ? ` (${n})` : '';
  el.title = n ? `${n} imprese nuove iscritte da accogliere` : '';
}

/* ── la pagina ── */
async function carica() {
  const { data, error } = await sb.rpc('s_benvenuto_candidate');
  if (error) throw new Error('Non sono riuscito a leggere le imprese nuove iscritte: ' + error.message);
  cand = data || [];
}

const indirizzoDi = (c) => (correzioni[c.codice] !== undefined ? pulito(correzioni[c.codice]) : sceltaIndirizzo(c).email);
const proponibile = (c) => statoCandidata(c) === 'da-fare' && valido(indirizzoDi(c)) && !pec(indirizzoDi(c));

const STATI = {
  'da-fare': '<span class="dt-cella dt-senzadata" style="padding:2px 8px">da accogliere</span>',
  preparata: '<span class="dt-cella" style="padding:2px 8px">📝 in bozza</span>',
  inviata: '<span class="dt-cella dt-ok" style="padding:2px 8px">✅ inviata</span>',
  esclusa: '<span class="dt-cella" style="padding:2px 8px">🚫 esclusa</span>',
};

export async function render() {
  const host = $('#benvenuto-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  try { await carica(); } catch (e) { host.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  disegna();
}

/* ridisegna senza rileggere il database: spunte, lista scelta e indirizzi
   corretti a mano cambiano solo la pagina (27/11/2026: prima ogni spunta di
   «spunta tutte» rileggeva tutto e la casella tornava vuota) */
function disegna() {
  const host = $('#benvenuto-host');
  const liste = listeDelleCandidate(cand);
  if (!lista || !liste.includes(lista)) lista = liste[0] || null;
  const qui = cand.filter((c) => c.prima_lista === lista);
  /* le spunte valgono per ciò che si vede ed è ancora da accogliere: anche le
     imprese senza un indirizzo buono si spuntano, per escluderle */
  scelte = new Set([...scelte].filter((k) => qui.some((c) => c.codice === k && statoCandidata(c) === 'da-fare')));
  const nProp = qui.filter((c) => scelte.has(c.codice) && proponibile(c)).length;
  const proponibili = qui.filter(proponibile);
  const tutte = proponibili.length > 0 && proponibili.every((c) => scelte.has(c.codice));

  const conta = (s) => qui.filter((c) => statoCandidata(c) === s).length;
  const daFare = qui.filter((c) => statoCandidata(c) === 'da-fare');
  const senza = daFare.filter((c) => !proponibile(c)).length;

  const righe = qui.map((c) => {
    const st = statoCandidata(c);
    const sc = sceltaIndirizzo(c);
    const ind = indirizzoDi(c);
    const puo = proponibile(c);
    let colIndirizzo;
    if (st === 'da-fare') {
      colIndirizzo = `<input type="email" class="bv-ind" data-cod="${esc(c.codice)}" value="${esc(ind || sc.grezzo || '')}" placeholder="nessun indirizzo" style="width:100%;min-width:200px">
        <br><span class="hint">${puo ? (correzioni[c.codice] !== undefined ? 'scritto qui' : (sc.fonte === 'lista' ? 'dalla lista della Cassa' : 'dall\'anagrafica')) : esc(AVVISI[sc.avviso] || 'indirizzo non valido o PEC')}</span>`;
    } else {
      colIndirizzo = `${esc(c.email_usata || '—')}`;
    }
    let colStato = STATI[st];
    if (st === 'preparata' || st === 'inviata') colStato += `<br><span class="hint">${esc(c.protocollo_codice || '')}${c.lotto ? ` · lotto ${c.lotto}` : ''}${c.inviata_il ? ` · ${dataIt(c.inviata_il)}` : ''}</span>`;
    if (st === 'esclusa') colStato += `<br><span class="hint">${esc(c.motivo || '')}</span> <button class="btn btn-ghost btn-sm bv-riporta" data-cod="${esc(c.codice)}" data-aiuto="Toglie l'esclusione: l'impresa torna fra quelle da accogliere.">↩</button>`;
    return `<tr>
      <td>${st === 'da-fare' ? `<input type="checkbox" class="bv-sel" data-cod="${esc(c.codice)}" ${scelte.has(c.codice) ? 'checked' : ''}${puo ? '' : ' data-aiuto="Senza un indirizzo buono non riceve la mail: si può spuntare per escluderla, o correggere l’indirizzo accanto."'}>` : ''}</td>
      <td><strong>${esc(c.ragione_sociale || '')}</strong><br><span class="hint">${esc([c.comune, c.prov].filter(Boolean).join(' '))} · codice Cassa ${esc(c.codice)}${c.telefono ? ` · tel. ${esc(c.telefono)}` : ''}</span></td>
      <td>${colIndirizzo}</td>
      <td>${colStato}</td>
    </tr>`;
  }).join('');

  /* le bozze già preparate e non ancora segnate inviate, per protocollo */
  const inBozza = {};
  qui.filter((c) => statoCandidata(c) === 'preparata' && c.protocollo_id).forEach((c) => {
    inBozza[c.protocollo_id] = inBozza[c.protocollo_id] || { codice: c.protocollo_codice, n: 0 };
    inBozza[c.protocollo_id].n++;
  });

  host.innerHTML = `
    <div class="dt-barra">
      <div class="seg" id="bv-liste">
        ${liste.map((d) => `<button class="seg-btn ${d === lista ? 'is-active' : ''}" data-val="${d}">lista del ${dataIt(d)}</button>`).join('') || '<span class="hint">nessuna lista con imprese nuove</span>'}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-ghost btn-sm" id="bv-escludi" ${scelte.size ? '' : 'disabled'}>🚫 Escludi le spuntate</button>
        <button class="btn btn-primary btn-sm" id="bv-prepara" ${nProp ? '' : 'disabled'}>✉️ Prepara la mail (${nProp})</button>
      </div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      <span class="dt-cella ${daFare.length ? 'dt-senzadata' : 'dt-ok'}" style="padding:4px 10px">🤝 ${daFare.length - senza} da accogliere${senza ? ` · ${senza} senza un indirizzo buono` : ''}</span>
      <span class="dt-cella" style="padding:4px 10px">📝 ${conta('preparata')} in bozza</span>
      <span class="dt-cella dt-ok" style="padding:4px 10px">✅ ${conta('inviata')} inviate</span>
      <span class="dt-cella" style="padding:4px 10px">🚫 ${conta('esclusa')} escluse</span>
      ${Object.entries(inBozza).map(([id, b]) => `<button class="btn btn-ghost btn-sm bv-inviata" data-prot="${id}" data-aiuto="Dopo averla mandata da Outlook: segna inviate le imprese di questo protocollo e mette la data di invio sul protocollo.">✓ ${esc(b.codice || 'protocollo')} mandata da Outlook (${b.n})</button>`).join('')}
    </div>
    ${proponibili.length ? `<p style="margin:0 0 6px"><label class="hint"><input type="checkbox" id="bv-tutte" ${tutte ? 'checked' : ''}> spunta tutte quelle con un indirizzo buono</label></p>` : ''}
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th></th><th>Impresa</th><th>Indirizzo per la mail</th><th>Stato</th></tr></thead>
        <tbody>${righe || '<tr><td colspan="4" class="empty">Nessuna impresa nuova attiva in questa lista.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:10px">
      Sono le imprese comparse nella lista della Cassa Edile di quel giorno e oggi attive: le riconosce il registro dei
      codici Cassa, che si aggiorna da solo a ogni caricamento della lista. Le sospese non ci sono. L'indirizzo è quello
      della lista, o dell'anagrafica se in lista manca, è scritto male o è una PEC: le PEC si escludono perché rifiutano le
      mail normali. Un indirizzo corretto qui vale per la mail; in anagrafica si corregge dalla scheda dell'impresa.
      «Prepara la mail» prende il numero di protocollo in uscita e scarica le bozze, a lotti da 100 indirizzi in copia
      nascosta: lo script delle bozze le porta nelle Bozze di Outlook di cpt@, da dove si mandano a mano, senza timbro.
      La mail è quella approvata dal Direttore il 24/11/2026.
    </p>`;

  $('#bv-liste')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { lista = b.dataset.val; scelte.clear(); disegna(); }
  });
  host.querySelectorAll('.bv-sel').forEach((x) => x.addEventListener('change', () => {
    x.checked ? scelte.add(x.dataset.cod) : scelte.delete(x.dataset.cod);
    aggiornaPulsanti(qui);
  }));
  host.querySelectorAll('.bv-ind').forEach((x) => x.addEventListener('change', () => {
    correzioni[x.dataset.cod] = x.value;
    disegna();
  }));
  $('#bv-tutte')?.addEventListener('change', (e) => {
    proponibili.forEach((c) => (e.target.checked ? scelte.add(c.codice) : scelte.delete(c.codice)));
    disegna();
  });
  $('#bv-prepara')?.addEventListener('click', (e) => prepara(e.currentTarget, qui));
  $('#bv-escludi')?.addEventListener('click', (e) => escludi(e.currentTarget, qui));
  host.querySelectorAll('.bv-inviata').forEach((b) => b.addEventListener('click', () => segnaInviata(b, Number(b.dataset.prot))));
  host.querySelectorAll('.bv-riporta').forEach((b) => b.addEventListener('click', () => riporta(b, b.dataset.cod)));
}

function aggiornaPulsanti(qui) {
  const n = qui.filter((c) => scelte.has(c.codice) && proponibile(c)).length;
  const p = $('#bv-prepara'), x = $('#bv-escludi'), t = $('#bv-tutte');
  if (p) { p.disabled = !n; p.textContent = `✉️ Prepara la mail (${n})`; }
  if (x) x.disabled = !scelte.size;
  if (t) { const pr = qui.filter(proponibile); t.checked = pr.length > 0 && pr.every((c) => scelte.has(c.codice)); }
}

/* ── prepara: protocollo, bozze, registro ── */
async function immagini(nomi) {
  return Promise.all(nomi.map(async (f) => {
    const r = await fetch(`img/benvenuto/${f}`);
    if (!r.ok) throw new Error(`Immagine della mail non trovata (img/benvenuto/${f})`);
    return { cid: f, nome: f, mime: f.endsWith('.png') ? 'image/png' : 'image/jpeg', byte: new Uint8Array(await r.arrayBuffer()) };
  }));
}

function scaricaBozza(eml, nomeFile) {
  const url = URL.createObjectURL(new Blob([new TextEncoder().encode(eml)], { type: 'message/rfc822' }));
  const a = document.createElement('a');
  a.href = url; a.download = nomeFile;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function prepara(btn, qui) {
  const sel = qui.filter((c) => scelte.has(c.codice) && proponibile(c));
  if (!sel.length) return;
  const indirizzi = senzaDoppi(sel.map(indirizzoDi));
  const gruppi = lotti(indirizzi);
  const doppi = sel.length - indirizzi.length;
  if (!confirm(`Prendo il numero di protocollo in uscita e scarico ${gruppi.length === 1 ? 'la bozza' : `${gruppi.length} bozze`} della mail di benvenuto per ${sel.length} imprese della lista del ${dataIt(lista)}: ${indirizzi.length} indirizzi in copia nascosta${doppi ? ` (${doppi} doppi, ricevono una mail sola)` : ''}, A ${INDIRIZZO_UFFICIO}.\n\nLa mail la mandi tu da Outlook, senza timbro. Procedo?`)) return;

  attendi(btn, true, 'Preparo…');
  try {
    const { html, cid } = htmlConCid(MAIL_BENVENUTO_HTML);
    const inline = await immagini(cid);
    const testo = testoSemplice(MAIL_BENVENUTO_HTML);
    const oggi = oggiIso();
    const nota = notaProtocollo({ oggetto: MAIL_BENVENUTO_OGGETTO, lottiIndirizzi: gruppi, testo });

    const { data: prot, error: eProt } = await sb.rpc('s_crea_protocollo', { p: {
      direzione: 'OUT', data_prot: oggi, data_doc: oggi,
      impresa_nome: `Imprese nuove iscritte C.E.I.V. (${indirizzi.length} destinatari in Ccn${gruppi.length > 1 ? `, ${gruppi.length} lotti` : ''})`,
      oggetto: `${MAIL_BENVENUTO_OGGETTO} (mail di benvenuto alle imprese nuove iscritte C.E.I.V., lista del ${dataIt(lista)})`,
      note: nota,
      sintesi: `Mail di benvenuto alle ${sel.length} imprese comparse nella lista C.E.I.V. del ${dataIt(lista)} e attive, preparata dalla pagina «Benvenuto nuove imprese». Testo approvato dal Direttore il 24/11/2026. Parte da Outlook, senza timbro di protocollo.`,
      ufficio: 'Segreteria Area Sicurezza e Salute', mezzo: 'e-mail',
      tipo_doc_id: TIPO_DOC.id, tipo_doc_txt: TIPO_DOC.txt, cartella: CARTELLA,
    } });
    if (eProt) throw new Error('Protocollazione non riuscita, non ho preparato niente: ' + eProt.message);

    /* il registro: un'impresa per riga, col lotto del suo indirizzo */
    const lottoDi = {};
    gruppi.forEach((g, i) => g.forEach((e) => { lottoDi[e] = i + 1; }));
    try {
      await scrivi(sb.from('s_benvenuto_invii').insert(sel.map((c) => ({
        codice: c.codice, impresa_id: c.impresa_id || null, ragione_sociale: c.ragione_sociale,
        lista_al: c.prima_lista, email: indirizzoDi(c), esito: 'preparata', protocollo_id: prot.id,
        lotto: gruppi.length > 1 ? lottoDi[indirizzoDi(c)] : null,
      }))), 's_benvenuto_invii: righe non inserite');
    } catch (e) {
      toast(`Protocollo ${prot.codice} preso, ma il registro del benvenuto non si è aggiornato (${e.message}): scarico lo stesso le bozze, avvisa chi segue l'app.`, 'err');
    }

    gruppi.forEach((g, i) => {
      const eml = conCcn(componiEml({ to: INDIRIZZO_UFFICIO, oggetto: MAIL_BENVENUTO_OGGETTO, corpo: testo, html, inline, firma: false }), g);
      scaricaBozza(eml, nomeFileBozza({ data: oggi, codiceProt: prot.codice, lotto: i + 1, nLotti: gruppi.length }));
    });
    toast(`${prot.codice}: ${gruppi.length === 1 ? 'bozza scaricata' : `${gruppi.length} bozze scaricate`}. Mandala da Outlook, poi premi «✓ mandata da Outlook».`);
    scelte.clear();
    await render();
    aggiornaConta();
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

/* ── dopo l'invio da Outlook ── */
async function segnaInviata(btn, protId) {
  if (!confirm('Hai mandato da Outlook la mail (o tutte le mail dei lotti) di questo protocollo? Le imprese passano a «inviata» e il protocollo prende la data di invio di oggi.')) return;
  attendi(btn, true, 'Segno…');
  try {
    const oggi = oggiIso();
    await scrivi(sb.from('s_benvenuto_invii').update({ esito: 'inviata', inviata_il: oggi, aggiornato_il: new Date().toISOString() })
      .eq('protocollo_id', protId).eq('esito', 'preparata'), 's_benvenuto_invii: non aggiornato');
    await scrivi(sb.from('s_protocollo').update({ inviato_il: oggi }).eq('id', protId).is('inviato_il', null), 's_protocollo: data di invio non scritta');
    toast('Segnata inviata.');
    await render();
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

/* ── escludere e riportare ── */
async function escludi(btn, qui) {
  const sel = qui.filter((c) => scelte.has(c.codice));
  if (!sel.length) return;
  const motivo = prompt(`Perché escludi ${sel.length === 1 ? 'questa impresa' : `queste ${sel.length} imprese`} dal benvenuto? (resta scritto accanto)`);
  if (!motivo || !motivo.trim()) return;
  attendi(btn, true, 'Escludo…');
  try {
    await scrivi(sb.from('s_benvenuto_invii').insert(sel.map((c) => ({
      codice: c.codice, impresa_id: c.impresa_id || null, ragione_sociale: c.ragione_sociale,
      lista_al: c.prima_lista, email: indirizzoDi(c) || null, esito: 'esclusa', motivo: motivo.trim(),
    }))), 's_benvenuto_invii: righe non inserite');
    scelte.clear();
    await render();
    aggiornaConta();
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

async function riporta(btn, codice) {
  attendi(btn, true, '…');
  try {
    await scrivi(sb.from('s_benvenuto_invii').delete().eq('codice', codice).eq('esito', 'esclusa'), 's_benvenuto_invii: esclusione non tolta');
    await render();
    aggiornaConta();
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}
