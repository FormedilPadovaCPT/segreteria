/* ============================================================
   Scheda impresa — la maschera "Imprese" di Access.
   Ricerca per nome, codice fiscale, partita IVA o codice CEIV,
   poi testata e sottoschede: Anagrafica, Cantieri, Persone,
   Consulente, Attività.

   Sui cantieri la distinzione richiesta dall'ufficio:
     · verde    = l'impresa è la prima impresa del cantiere
     · ambra    = compare tra le imprese successive
     · azzurro  = risulta operante secondo CEIV/CNCE
   ============================================================ */

import { sb, state, $, $$, esc, dataIt, leggiData, toast, attendi, mostraVista, apriDrawer } from './core.js';
import { collegaDoppioClickMail } from './eml.js';
import { cronologiaCassaHtml } from './cassa-storico.js';
import { COD_CANTIERE } from './lookups.js';
import { pannelloHtml as pannelloDatiUfficiali, aggancia as agganciaDatiUfficiali } from './dati-ufficiali.js';
import { tabConsulenteHtml, altreImpreseHtml, campiCambiati, chiaveConsulente } from './consulenti-impresa.js';

let scheda = null;          // ultimo JSON caricato
let schedaTab = 'anagrafica';
let daRicaricare = false;   // un'altra maschera ha cambiato dati della scheda in memoria

/* Chiamata da chi modifica nomine o persone fuori da qui (es. la
   scheda persona): al ritorno la scheda si rilegge dal database. */
export function invalidaScheda() { daRicaricare = true; }

/* ══════════════ RICERCA ══════════════ */
export function render() {
  /* come le maschere aperte di Access: se una scheda era aperta,
     tornando su questa vista la si ritrova — alla ricerca si torna
     col bottone «Torna alla ricerca» */
  if (scheda && daRicaricare) {
    daRicaricare = false;
    return apriScheda(scheda.impresa.impresa_id, schedaTab);
  }
  if (scheda) return disegnaScheda();
  const host = $('#imprese-host');
  host.innerHTML = `
    <div class="view-head"><h2>Imprese</h2></div>
    <div class="ricerca-imp">
      <input type="search" id="imp-cerca" class="inp"
             placeholder="Ragione sociale, codice fiscale, partita IVA o codice CEIV — almeno 3 caratteri">
      <button class="btn btn-primary" id="imp-vai">Cerca</button>
      <button class="btn btn-ghost" id="imp-nuova">+ Nuova impresa</button>
    </div>
    <div id="imp-risultati"></div>`;

  const cerca = () => eseguiRicerca($('#imp-cerca').value.trim());
  $('#imp-vai').addEventListener('click', cerca);
  $('#imp-cerca').addEventListener('keydown', (e) => { if (e.key === 'Enter') cerca(); });
  $('#imp-cerca').focus();
  $('#imp-nuova').addEventListener('click', nuovaImpresa);
}

/* Creazione minima: i campi identificativi, il resto si completa
   dalla scheda. Il codice fiscale/P.IVA e' la chiave (impresa_id):
   prima di creare si controlla che non esista gia'. */
function nuovaImpresa() {
  /* dalla scheda si passa prima dalla pagina di ricerca, dove
     sta il riquadro in cui il modulo si disegna */
  if (!$('#imp-risultati')) { scheda = null; render(); }
  const box = $('#imp-risultati');
  box.innerHTML = `
    <div class="sez" style="max-width:720px">
      <h3>Nuova impresa</h3>
      <div class="grid-3">
        <div class="field full"><label>Ragione sociale *</label><input type="text" id="ni-nome"></div>
        <div class="field"><label>Codice fiscale / P.IVA *</label><input type="text" id="ni-id" placeholder="11 cifre o CF"></div>
        <div class="field"><label>Codice CEIV</label><input type="text" id="ni-ceiv"></div>
        <div class="field"><label>Telefono</label><input type="text" id="ni-tel"></div>
        <div class="field full"><label>Indirizzo</label><input type="text" id="ni-ind"></div>
        <div class="field"><label>Comune</label><input type="text" id="ni-comune" list="ni-dl-comune" autocomplete="off"><datalist id="ni-dl-comune"></datalist></div>
        <div class="field"><label>Provincia</label><input type="text" id="ni-prov" maxlength="2" style="text-transform:uppercase"></div>
        <div class="field"><label>CAP</label><input type="text" id="ni-cap" maxlength="5"></div>
        <div class="field"><label>Forma giuridica</label><input type="text" id="ni-forma" placeholder="dedotta dal nome"></div>
        <div class="field full"><label>Email</label><input type="text" id="ni-email"></div>
      </div>
      <p class="hint" style="margin-top:6px">Provincia, CAP e forma giuridica si riempiono da soli dal comune e dalla ragione sociale, se vuoti: si possono correggere.</p>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
        <button class="btn btn-ghost" id="ni-annulla">Annulla</button>
        <button class="btn btn-primary" id="ni-crea">Crea e apri la scheda</button>
      </div>
    </div>`;
  $('#ni-annulla').addEventListener('click', render);
  collegaAutocompletamento({ nome: '#ni-nome', comune: '#ni-comune', prov: '#ni-prov', cap: '#ni-cap', forma: '#ni-forma' });
  agganciaComuni('#ni-comune', '#ni-dl-comune');
  $('#ni-crea').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const nome = $('#ni-nome').value.trim();
    const id = $('#ni-id').value.trim().toUpperCase().replace(/\s/g, '');
    if (!nome || !id) return toast('Servono ragione sociale e codice fiscale/P.IVA.', 'err');
    attendi(btn, true);
    const { data: gia, error: errGia } = await sb.from('imprese').select('impresa_id').eq('impresa_id', id).maybeSingle();
    /* controllo doppioni non riuscito: ci si ferma (26/09/2026) */
    if (errGia) {
      attendi(btn, false);
      return toast("Non sono riuscito a controllare se l'impresa esiste già: non creata. Riprova.", 'err');
    }
    if (gia) {
      attendi(btn, false);
      toast('Esiste già un\'impresa con questo codice: la apro.', 'err');
      return apriScheda(id);
    }
    const { error } = await sb.from('imprese').insert({
      impresa_id: id,
      impresa_nome: nome,
      cod_ceiv: $('#ni-ceiv').value.trim() || null,
      impresa_telefono: $('#ni-tel').value.trim() || null,
      indirizzo: $('#ni-ind').value.trim() || null,
      comune: $('#ni-comune').value.trim() || null,
      prov: $('#ni-prov').value.trim().toUpperCase() || null,
      cap: $('#ni-cap').value.trim() || null,
      tipo_impresa: $('#ni-forma').value.trim() || null,
      impresa_email_ref: $('#ni-email').value.trim() || null,
      note_access: `Creata a mano dalla maschera Imprese (${state.email}, ${new Date().toISOString().slice(0, 10)})`,
    });
    attendi(btn, false);
    if (error) return toast('Creazione non riuscita: ' + error.message, 'err');
    toast('Impresa creata.', 'ok');
    apriScheda(id);
  });
}

/* Completamento automatico dell'anagrafica, lo stesso che fa il
   trigger sul database (trg_imprese_completa_anagrafica) — qui si
   mostra subito, mentre si scrive, così chi compila lo vede e può
   correggerlo prima di salvare. Riempie SOLO i campi vuoti. */
function collegaAutocompletamento(sel) {
  const el = (k) => (sel[k] ? $(sel[k]) : null);
  const vuoto = (e) => e && !e.value.trim();
  el('comune')?.addEventListener('change', async () => {
    const comune = el('comune').value.trim();
    if (!comune || !(vuoto(el('cap')) || vuoto(el('prov')))) return;
    const { data } = await sb.rpc('comune_cap_prov', { p_comune: comune });
    const r = data?.[0];
    if (!r) return;
    if (vuoto(el('cap')) && r.cap) el('cap').value = r.cap;
    if (vuoto(el('prov')) && r.prov) el('prov').value = r.prov;
  });
  el('nome')?.addEventListener('change', async () => {
    const nome = el('nome').value.trim();
    if (!nome || !vuoto(el('forma'))) return;
    const { data } = await sb.rpc('forma_giuridica_da_nome', { p_nome: nome });
    if (data) el('forma').value = data;
  });
}

async function eseguiRicerca(testo) {
  const box = $('#imp-risultati');
  if (testo.length < 3) { box.innerHTML = '<p class="empty">Scrivi almeno tre caratteri.</p>'; return; }

  box.innerHTML = '<p class="empty">Ricerca in corso…</p>';
  const { data, error } = await sb.rpc('s_cerca_imprese', { p_testo: testo, p_limite: 60 });
  if (error) { box.innerHTML = `<p class="empty">${esc(error.message)}</p>`; return; }
  if (!data?.length) { box.innerHTML = '<p class="empty">Nessuna impresa trovata.</p>'; return; }
  /* (13/10/2026) s_cerca_imprese porta stato in Cassa e cessazione nel Registro Imprese:
     prima la cessazione si rileggeva a parte, senza guardare l'errore */

  box.innerHTML = `
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th>Ragione sociale</th><th style="width:130px">P.IVA</th>
          <th style="width:150px">Codice fiscale</th><th style="width:120px">CEIV</th>
          <th>Indirizzo</th>
        </tr></thead>
        <tbody>
          ${data.map((i) => {
            // Il codice interno (impresa_id) è la P.IVA solo per le imprese
            // recenti: per quelle storiche è un numero di Access (2597, 5863),
            // e prima stava sotto «Codice fiscale» facendosi passare per tale.
            const cf = i.impresa_cf && i.impresa_cf !== i.piva ? i.impresa_cf : '';
            const codiceInterno = i.impresa_id !== i.piva && i.impresa_id !== i.impresa_cf ? i.impresa_id : '';
            // «stato» in anagrafica è la nazione (ITALIA quasi sempre): si mostra solo se estera.
            const estero = i.stato && !/^\s*italia/i.test(i.stato) && !/^\d+$/.test(i.stato.trim()) ? ` — ${i.stato.trim()}` : '';
            const luogo = [i.cap, i.comune].filter(Boolean).join(' ') + (i.prov ? ` (${i.prov})` : '') + estero;
            return `
            <tr data-imp="${esc(i.impresa_id)}">
              <td><strong>${esc(i.impresa_nome)}</strong>${i.cessata_il ? ` <span class="pill" style="background:#c0392b;color:#fff;font-size:10px" title="Cessata nel Registro Imprese${i.cessata_fonte ? ' — fonte: ' + esc(i.cessata_fonte) : ''}. Non si sceglie per una visita.">cessata ${esc(dataIt(i.cessata_il))}</span>` : ''}${i.pec ? `<span class="cell-sub">${esc(i.pec)}</span>` : ''}</td>
              <td>${i.piva ? esc(i.piva) : '<span class="cell-sub">non in anagrafica</span>'}</td>
              <td>${esc(cf)}${codiceInterno ? `<span class="cell-sub">codice interno ${esc(codiceInterno)}</span>` : ''}</td>
              <td>${esc(i.cod_ceiv || '')}${pillCassa(i.stato_cassa)}</td>
              <td>${esc(i.indirizzo || '')}${luogo.trim() ? `<span class="cell-sub">${esc(luogo.trim())}</span>` : ''}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <p style="font-size:12px;color:var(--testo-soft);margin-top:8px">${data.length} risultati (massimo 60).</p>`;

  box.querySelectorAll('tr[data-imp]').forEach((tr) =>
    tr.addEventListener('click', () => apriScheda(tr.dataset.imp)));
}

/* (13/10/2026) lo stato nella lista della Cassa Edile, accanto al codice: attiva o sospesa
   = iscritta (regola del 01/10/2026); cessata o non iscritta = non iscritta */
/* (27/11/2026, chiesto dall'utente) un colore per stato: attiva verde, sospesa
   gialla, cessata rossa; non iscritta resta grigia */
const COLORE_CASSA = { attiva: 'pill-cassa-attiva', sospesa: 'pill-cassa-sospesa', cessata: 'pill-cassa-cessata' };
/* la sede su Google Maps: indirizzo, CAP, comune e provincia della scheda */
const linkMappa = (i) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(
  [i.indirizzo, [i.cap, i.comune].filter(Boolean).join(' ') + (i.prov ? ` (${i.prov})` : '')].map((x) => String(x || '').trim()).filter(Boolean).join(', '));
const iscrittaCassa = (stato) => /^(attiva|sospesa)$/i.test(String(stato || '').trim());
function pillCassa(stato, grande) {
  const s = String(stato || '').trim();
  if (!s) return '';
  const iscr = iscrittaCassa(s);
  const testo = grande ? 'C.E.I.V. ' + s.toLowerCase() : s.toLowerCase();
  return ` <span class="pill ${COLORE_CASSA[s.toLowerCase()] || 'pill-off'}" style="font-size:10px" title="Stato nella lista della Cassa Edile: ${esc(s)}${iscr ? ' (conta come iscritta)' : ' (non conta come iscritta)'}">${esc(testo)}</span>`;
}
/* (27/11/2026, chiesto dall'utente) nella scheda lo stato è un riquadro come gli
   altri, subito dopo il logo, col colore dello stato */
function chipCassa(stato) {
  const s = String(stato || '').trim();
  if (!s) return '';
  const iscr = iscrittaCassa(s);
  return `<span class="chip chip-cassa ${COLORE_CASSA[s.toLowerCase()] || 'pill-off'}" title="Stato nella lista della Cassa Edile: ${esc(s)}${iscr ? ' (conta come iscritta)' : ' (non conta come iscritta)'}"><b>${esc(s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())}</b><span>Stato C.E.I.V.</span></span>`;
}

/* ══════════════ SCHEDA ══════════════ */
export async function apriScheda(impresaId, tab = 'anagrafica') {
  mostraVista('imprese');
  const host = $('#imprese-host');
  host.innerHTML = '<p class="empty">Caricamento della scheda…</p>';

  const { data, error } = await sb.rpc('s_scheda_impresa', { p_id: impresaId });
  if (error || !data?.impresa) {
    host.innerHTML = `<p class="empty">Scheda non disponibile: ${esc(error?.message || 'impresa non trovata')}</p>`;
    return;
  }
  scheda = data;
  schedaTab = tab;

  /* I codici ATECO veri (dalla tabella Access Atecoimprese, con la
     loro storia) e le descrizioni ISTAT: un'impresa può averne più
     d'uno, con date diverse. */
  try {
    const { data: ateco } = await sb.from('imprese_ateco')
      .select('id, codice, data_ateco, fonte').eq('impresa_id', impresaId)
      .order('data_ateco', { ascending: false, nullsFirst: false });
    scheda.ateco = ateco || [];
    if (scheda.ateco.length) {
      const codici = [...new Set(scheda.ateco.map((a) => a.codice))];
      const { data: descr } = await sb.from('ateco_codici')
        .select('versione, codice, descrizione').in('codice', codici);
      const mappa = {};
      for (const d of (descr || [])) {
        /* si preferisce la 2007 (la classificazione dei dati storici);
           dove il codice esiste solo nella 2025, vale quella */
        if (!mappa[d.codice] || d.versione === '2007') mappa[d.codice] = d;
      }
      scheda.ateco.forEach((a) => { a.desc = mappa[a.codice] || null; });
    }
  } catch { scheda.ateco = []; }

  /* le certificazioni con date, ente e note (dal 08/09/2026: prima era
     una spunta sola) e la lista dei tipi, condivisa col gestionale */
  try {
    const [{ data: cert }, { data: tipi }] = await Promise.all([
      sb.from('imprese_certificazioni')
        .select('id, certificazione, data_certificato, data_fine, data_rinnovo, ente, note, numero, regolamento, fonte')
        .eq('impresa_id', impresaId).order('data_fine', { ascending: false, nullsFirst: false }),
      sb.from('imprese_certificazioni_tipi').select('codice, etichetta, norma').eq('attivo', true).order('ordine'),
    ]);
    scheda.certificazioni_dett = cert || [];
    scheda.cert_tipi = tipi || [];
  } catch { scheda.certificazioni_dett = []; scheda.cert_tipi = []; }

  /* la storia dello stato in Cassa Edile (19/09/2026): la scrive il
     database a ogni lista caricata, qui si legge soltanto */
  try {
    const [{ data: cassa }, { data: cfg }] = await Promise.all([
      sb.from('imprese_cassa_storico')
        .select('id, stato, cod_ceiv, visto_dal, visto_fino, attuale, fonte, nota')
        .eq('impresa_id', impresaId),
      sb.from('s_config').select('valore').eq('chiave', 'ceiv_lista_al').maybeSingle(),
    ]);
    scheda.cassa_storico = cassa || [];
    scheda.ceiv_lista_al = cfg?.valore || null;
  } catch { scheda.cassa_storico = []; scheda.ceiv_lista_al = null; }

  /* il consulente (23/11/2026): letto dall'Osservatorio della Cassa e scritto
     dal database; qui si legge e, a mano, si aggiunge o si corregge. Se la
     lettura fallisce si dice, non si scrive «nessun consulente». */
  scheda.consulenti = []; scheda.consulenti_errore = null;
  try {
    const { data: cons, error: errCons } = await sb.from('imprese_consulenti')
      .select('id, attuale, visto_dal, visto_ultima, visto_fino, fonte, nota, consulente:consulenti(id, ragione_sociale, tipo, email, telefono, cellulare, fax)')
      .eq('impresa_id', impresaId);
    if (errCons) scheda.consulenti_errore = errCons.message;
    else scheda.consulenti = cons || [];
  } catch (e) { scheda.consulenti_errore = e?.message || 'errore di rete'; }

  /* gli RLS comunicati dall'impresa (anagrafe CCPL 3/3/2022):
     compaiono fra le persone, accanto a dipendenti e nomine */
  try {
    const { data: rls } = await sb.from('s_rls_anagrafe')
      .select('id, rls_titolo, rls_nome, rls_cognome, rls_nominativo, rls_cf, tipo_elezione, decorrenza, fine_nomina, ente_corso, data_corso')
      .eq('impresa_id', impresaId)
      .order('decorrenza', { ascending: false, nullsFirst: false });
    scheda.rls = rls || [];
  } catch { scheda.rls = []; }

  /* i tipi di rapporto (24/09/2026): danno l'etichetta alla colonna «Rapporto» */
  try {
    const { caricaTipiERuoli } = await import('./rapporti.js');
    scheda.tipi_rapporto = (await caricaTipiERuoli()).tipi;
  } catch { scheda.tipi_rapporto = []; }

  disegnaScheda();
}

/* (22/10/2026, segnalato dall'utente: «mi dà 6 quando ce ne sono 3») il
   numero sulla linguetta «Persone» conta le PERSONE, non le righe: chi è
   dipendente, ha una nomina ed è RLS è una persona sola. Si riconosce dall'id
   dell'anagrafica, poi dal codice fiscale, poi dal nominativo (cognome e nome
   in qualunque ordine) per le nomine e gli RLS non agganciati. */
function personeDistinte(s) {
  /* i titoli che le nomine scrivono nel nominativo («Longo Sig. Roberto») non contano */
  const TITOLI = new Set(['sig', 'sigra', 'ra', 'geom', 'ing', 'arch', 'dott', 'dottssa', 'ssa', 'avv', 'rag', 'per', 'ind', 'pi', 'prof', 'arc']);
  const nome = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\./g, '').split(/[^a-z']+/).filter((w) => w.length > 1 && !TITOLI.has(w)).sort().join(' ');
  const cf = (t) => String(t || '').trim().toUpperCase();
  const viste = [];   // una voce per persona: { id, cf, nome }
  /* il nominativo unisce solo se id e codice fiscale non dicono il contrario:
     due omonimi con codici fiscali diversi restano due */
  const trova = (p) => viste.find((v) => (p.id && v.id === p.id) || (p.cf && v.cf === p.cf)
    || (p.nome && v.nome === p.nome && !(p.cf && v.cf && p.cf !== v.cf) && !(p.id && v.id && p.id !== v.id)));
  const aggiungi = (p) => {
    if (!p.id && !p.cf && !p.nome) return;
    const v = trova(p);
    if (!v) { viste.push(p); return; }
    v.id = v.id || p.id; v.cf = v.cf || p.cf; v.nome = v.nome || p.nome;
  };
  (s.persone || []).forEach((p) => aggiungi({ id: p.persona_id || null, cf: cf(p.cf), nome: nome(p.nominativo) }));
  (s.nomine || []).forEach((x) => aggiungi({ id: x.persona_id || null, cf: '', nome: nome(x.nominativo) }));
  (s.rls || []).forEach((r) => aggiungi({ id: null, cf: cf(r.rls_cf),
    nome: nome([r.rls_cognome, r.rls_nome].filter(Boolean).join(' ') || r.rls_nominativo) }));
  return viste.length;
}

function disegnaScheda() {
  const i = scheda.impresa;
  const n = (k) => (scheda[k] || []).length;
  const cantieri = (scheda.cantieri_visitati || []).length + (scheda.cantieri_ceiv || []).length;

  $('#imprese-host').innerHTML = `
    <div style="margin-bottom:12px;display:flex;gap:8px">
      <button class="btn btn-ghost btn-sm" id="imp-indietro">‹ Torna alla ricerca</button>
      <button class="btn btn-ghost btn-sm" id="imp-nuova2" style="margin-left:auto">+ Nuova impresa</button>
    </div>

    <div class="imp-head">
      <h2>${esc(i.impresa_nome || '')}</h2>
      ${i.ragione_sociale2 && i.ragione_sociale2 !== i.impresa_nome
        ? `<p style="color:var(--testo-soft);font-size:13px;margin:0 0 10px">${esc(i.ragione_sociale2)}</p>` : ''}
      <div class="imp-chips">
        ${/* (27/11/2026) i loghi solo se l'impresa è iscritta: C.E.I.V. attiva o sospesa, ANCE associata */
          iscrittaCassa(i.stato_cassa)
          ? `<span class="chip chip-logo" title="C.E.I.V. — iscritta, ${esc(String(i.stato_cassa).toLowerCase())}">
               <img src="img/ceiv.jpg" alt="CEIV"></span>` : ''}
        ${i.ance ? `<span class="chip chip-logo" title="Associata ANCE Padova">
               <img src="img/ance.png" alt="ANCE Padova"></span>` : ''}
        ${chipCassa(i.stato_cassa)}
        ${/* il riquadro «C.E.I.V. Cassa Edile» ripeteva il logo: resta solo per le altre casse */
          i.cassa_edile && !/c\.?\s*e\.?\s*i\.?\s*v/i.test(i.cassa_edile) ? `<span class="chip chip-ce"><b>${esc(i.cassa_edile)}</b><span>Cassa Edile</span></span>` : ''}
        ${i.cod_ceiv ? `<span class="chip chip-ceiv"><b>${esc(i.cod_ceiv)}</b><span>Cod. CEIV</span></span>` : ''}
        ${i.cod_socrate ? `<span class="chip chip-socrate"><b>${esc(i.cod_socrate)}</b><span>Cod. Socrate</span></span>` : ''}
        <span class="chip"><b>${esc(i.impresa_id)}</b><span>Codice fiscale</span></span>
        ${i.piva && i.piva !== i.impresa_id ? `<span class="chip"><b>${esc(i.piva)}</b><span>Partita IVA</span></span>` : ''}
        ${/* (27/11/2026, chiesto dall'utente) il comune apre la sede su Google Maps */
          i.comune ? `<a class="chip chip-mappa" href="${esc(linkMappa(i))}" target="_blank" rel="noopener" data-aiuto="Apre Google Maps sull’indirizzo della sede in una scheda nuova."><b>${esc(i.comune)}${i.prov ? ' (' + esc(i.prov) + ')' : ''}</b><span>Comune · 📍 mappa</span></a>` : ''}
        ${i.cessata_il ? `<span class="pill" style="background:#c0392b;color:#fff" title="Cessata nel Registro Imprese${i.cessata_fonte ? ' — fonte: ' + esc(i.cessata_fonte) : ''}. Non è lo stato in Cassa Edile.">CESSATA dal ${esc(dataIt(i.cessata_il))}</span>` : ''}
      </div>
    </div>

    <div class="tabs" id="imp-tabs">
      <button class="tab-btn" data-tab="anagrafica">Anagrafica</button>
      <button class="tab-btn" data-tab="cantieri">Cantieri e visite <span class="cnt">${cantieri + n('visite')}</span></button>
      <button class="tab-btn" data-tab="persone">Persone <span class="cnt">${personeDistinte(scheda)}</span></button>
      <button class="tab-btn" data-tab="consulente">Consulente <span class="cnt">${(scheda.consulenti || []).filter((r) => r.attuale).length}</span></button>
      <button class="tab-btn" data-tab="attivita">Attività <span class="cnt">${n('richieste') + n('protocolli')}</span></button>
    </div>

    <div id="imp-tab-host"></div>`;

  $('#imp-indietro').addEventListener('click', () => { scheda = null; render(); });
  $('#imp-nuova2')?.addEventListener('click', nuovaImpresa);
  $$('#imp-tabs .tab-btn').forEach((b) => b.addEventListener('click', () => {
    schedaTab = b.dataset.tab;
    disegnaTab();
  }));
  disegnaTab();
}

function disegnaTab() {
  $$('#imp-tabs .tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === schedaTab));
  const host = $('#imp-tab-host');
  if (schedaTab === 'cantieri') host.innerHTML = tabCantieri();
  else if (schedaTab === 'persone') host.innerHTML = tabPersone();
  else if (schedaTab === 'attivita') host.innerHTML = tabAttivita();
  else if (schedaTab === 'consulente') {
    host.innerHTML = scheda.consulenti_errore
      ? `<p class="empty">Non sono riuscito a leggere i consulenti di questa impresa: ${esc(scheda.consulenti_errore)}</p>`
      : tabConsulenteHtml(scheda.consulenti);
    if (!scheda.consulenti_errore) agganciaConsulente();
  }
  else { host.innerHTML = tabAnagrafica(); agganciaAnagrafica(); }

  /* controllo manuale sui siti camerali (ufficiocamerale.it e
     registroimprese.it): entrambe le ricerche sono POST — captcha il
     primo, portlet il secondo — e non accettano la P.IVA
     nell'indirizzo. Quindi si copia negli appunti e si apre la
     pagina: incolli e premi Cerca. */
  host.querySelectorAll('[data-verifica]').forEach((b) => b.addEventListener('click', async () => {
    const piva = scheda.impresa.piva || scheda.impresa.impresa_id || '';
    try { await navigator.clipboard.writeText(piva); toast(`P.IVA ${piva} copiata: incollala nella ricerca.`, 'ok'); }
    catch { toast('Non riesco a copiare la P.IVA: scrivila a mano — ' + piva, 'err'); }
    window.open(b.dataset.verifica, '_blank', 'noopener');
  }));

  /* apertura del protocollo dal riepilogo attività */
  host.querySelectorAll('tr[data-prot]').forEach((tr) =>
    tr.addEventListener('click', async () => {
      const { apriDettaglio } = await import('./protocollo.js');
      apriDettaglio(Number(tr.dataset.prot));
    }));

  /* dalle persone dell'impresa alle loro schede */
  /* l'impresa viaggia con la persona: la nomina nuova aperta dalla
     scheda persona nasce già per quest'impresa */
  host.querySelectorAll('tr[data-pers]').forEach((tr) =>
    tr.addEventListener('click', async () => {
      const { apriPersona } = await import('./persona.js');
      apriPersona(tr.dataset.pers, { impresa_id: scheda.impresa.impresa_id, impresa_nome: scheda.impresa.impresa_nome });
    }));
  host.querySelectorAll('tr[data-nomina]').forEach((tr) =>
    tr.addEventListener('click', async () => {
      const { apriNomina } = await import('./nomine.js');
      const id = scheda.impresa.impresa_id;
      apriNomina(Number(tr.dataset.nomina), () => apriScheda(id, 'persone'));
    }));
  /* persone, rapporti e nomine si inseriscono da qui (24/09/2026) */
  const idImp = scheda.impresa.impresa_id;
  const ricarica = () => apriScheda(idImp, 'persone');
  $('#imp-agg-persona')?.addEventListener('click', async () => {
    const { aggiungiPersona } = await import('./rapporti.js');
    aggiungiPersona({ impresa_id: idImp, impresa_nome: scheda.impresa.impresa_nome }, ricarica);
  });
  $('#imp-nuova-nomina')?.addEventListener('click', async () => {
    const { nuovaNomina } = await import('./nomine.js');
    nuovaNomina({ impresa_id: idImp, impresa_txt: scheda.impresa.impresa_nome }, ricarica);
  });
  host.querySelectorAll('[data-rap]').forEach((b) =>
    b.addEventListener('click', async (ev) => {
      ev.stopPropagation();   // la riga apre la persona, il bottone il rapporto
      const r = (scheda.persone || []).find((x) => String(x.id) === b.dataset.rap);
      if (!r) return;
      const { apriRapporto } = await import('./rapporti.js');
      apriRapporto(r, ricarica);
    }));

  host.querySelectorAll('tr[data-rlscom]').forEach((tr) =>
    tr.addEventListener('click', async () => {
      const { apriComunicazioneId } = await import('./rls.js');
      apriComunicazioneId(Number(tr.dataset.rlscom));
    }));

  /* visite, richieste e cantieri si aprono in dettaglio */
  host.querySelectorAll('tr[data-vis]').forEach((tr) =>
    tr.addEventListener('click', () => dettaglioVisita(tr.dataset.vis)));
  host.querySelectorAll('tr[data-ric]').forEach((tr) =>
    tr.addEventListener('click', () => dettaglioRichiesta(Number(tr.dataset.ric))));
  host.querySelectorAll('tr[data-cant]').forEach((tr) =>
    tr.addEventListener('click', () => dettaglioCantiere(tr.dataset.cant)));
  host.querySelectorAll('tr[data-cip]').forEach((tr) =>
    tr.addEventListener('click', () => dettaglioCip(Number(tr.dataset.cip))));
}

/* ── dettaglio cantiere: dati, committente, imprese, visite ── */
async function dettaglioCantiere(cantiereId) {
  const { data: c, error } = await sb.from('cantieri').select('*').eq('cantiere_id', cantiereId).maybeSingle();
  if (error || !c) return toast('Cantiere non trovato: ' + (error?.message || cantiereId), 'err');

  const [{ data: vis }, { data: prev }, { data: comm }] = await Promise.all([
    sb.from('visite')
      .select('visita_id, nr_verbale, data_visita, ipc, ipc_nc_plus, ipc_nc_minus, ipc_oss, tecnico_id, stato, impresa_id')
      .eq('cantiere_id', cantiereId).or('elimina.is.null,elimina.eq.0')
      .order('data_visita', { ascending: false }),
    c.cantiere_cnce
      ? sb.from('cantiere_imprese_previste').select('id, impresa_cf, note').eq('cnce', c.cantiere_cnce)
      : Promise.resolve({ data: [] }),
    c.cantiere_committente_id
      ? sb.from('committenti').select('committente_nome, committente_tipo, cf_piva, piva, telefono, email').eq('committente_id', c.cantiere_committente_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  /* nomi di tecnici e imprese, in un giro solo */
  const { data: tec } = await sb.from('tecnici').select('tecnico_id, tecnico_nome, tecnico_cognome');
  const nomeTec = Object.fromEntries((tec || []).map((t) => [t.tecnico_id, `${t.tecnico_nome || ''} ${t.tecnico_cognome || ''}`.trim()]));
  const cfImprese = [...new Set([...(prev || []).map((p) => p.impresa_cf), ...(vis || []).map((v) => v.impresa_id)].filter(Boolean))];
  let nomeImp = {};
  if (cfImprese.length) {
    const { data: imp } = await sb.from('imprese').select('impresa_id, impresa_nome').in('impresa_id', cfImprese);
    nomeImp = Object.fromEntries((imp || []).map((i) => [i.impresa_id, i.impresa_nome]));
  }

  const campo = (l, val) => val ? `<div class="dt-doc-riga"><strong>${l}:</strong> ${esc(String(val))}</div>` : '';
  apriDrawer(`Cantiere — ${[c.cantiere_indirizzo, c.cantiere_civico].filter(Boolean).join(' ')} ${c.comune_nome ? '· ' + c.comune_nome : ''}`, '', `
    ${campo('Codice CNCE', c.cantiere_cnce)}
    ${campo('Descrizione', c.cantiere_descrizione)}
    ${campo('Etichetta', c.cantiere_etichetta)}
    ${campo('Tipologia', [COD_CANTIERE.tipInt[c.cantiere_tip_int], COD_CANTIERE.tipOpe[c.cantiere_tip_ope], c.cantiere_tip_ope_altro].filter(Boolean).join(' — '))}
    ${campo('Importo', COD_CANTIERE.importo[c.cantiere_importo] || null)}
    ${campo('Durata', COD_CANTIERE.durata[c.cantiere_durata] || null)}
    ${campo('Inizio lavori', c.data_inizio_lavori ? dataIt(c.data_inizio_lavori) : null)}
    ${campo('Committente', comm ? [comm.committente_nome, COD_CANTIERE.committente[comm.committente_tipo], comm.piva || comm.cf_piva, comm.telefono, comm.email].filter(Boolean).join(' · ') : null)}
    ${campo('Protocollo interno', c.prot_int)}
    ${campo('Stato', c.cantiere_chiuso
      ? `chiuso${c.data_chiusura ? ' il ' + dataIt(c.data_chiusura) : ''}${c.motivo_chiusura ? ' — ' + c.motivo_chiusura : ''}${c.note_chiusura ? ' (' + c.note_chiusura + ')' : ''}`
      : 'aperto')}

    ${(prev || []).length ? `
    <h4 style="margin:12px 0 6px">Imprese previste (CEIV) — ${prev.length}</h4>
    ${prev.map((p) => `
      <div class="dt-doc-riga" ${p.impresa_cf ? `style="cursor:pointer" data-apri-imp="${esc(p.impresa_cf)}" title="Apri la scheda impresa"` : ''}>
        <strong>${esc(nomeImp[p.impresa_cf] || p.impresa_cf || '?')}</strong>${p.note ? ` — ${esc(p.note)}` : ''}
      </div>`).join('')}` : ''}

    ${(vis || []).length ? `
    <h4 style="margin:12px 0 6px">Visite del cantiere — ${vis.length}</h4>
    ${vis.map((v) => `
      <div class="dt-doc-riga" style="cursor:pointer" data-apri-vis="${esc(v.visita_id)}" title="Apri la visita">
        ${dataIt(v.data_visita)} — <strong>${esc(v.nr_verbale || 'senza verbale')}</strong>
        · ${esc(nomeTec[v.tecnico_id] || '')}
        ${v.impresa_id ? ` · ${esc(nomeImp[v.impresa_id] || v.impresa_id)}` : ''}
        · IPC ${v.ipc ?? 0} (${v.ipc_nc_plus ?? 0}/${v.ipc_nc_minus ?? 0}/${v.ipc_oss ?? 0})
      </div>`).join('')}` : '<p class="hint" style="margin-top:10px">Nessuna visita registrata su questo cantiere.</p>'}
  `);

  $('#drawer-body').querySelectorAll('[data-apri-vis]').forEach((el) =>
    el.addEventListener('click', () => dettaglioVisita(el.dataset.apriVis)));
  $('#drawer-body').querySelectorAll('[data-apri-imp]').forEach((el) =>
    el.addEventListener('click', () => apriScheda(el.dataset.apriImp)));
}

/* Cantiere CEIV non ancora in archivio: si mostra quel che la
   segnalazione CEIV sa (dalla scheda già caricata). */
function dettaglioCip(id) {
  const c = (scheda.cantieri_ceiv || []).find((x) => x.id === id);
  if (!c) return;
  const campo = (l, val) => val ? `<div class="dt-doc-riga"><strong>${l}:</strong> ${esc(String(val))}</div>` : '';
  apriDrawer('Cantiere CEIV — non ancora in archivio', '', `
    ${campo('Codice CNCE', c.cnce)}
    ${campo('Tipo lavoro', c.tipo_lavoro)}
    ${campo('Committente', c.committente_nome)}
    <p class="hint" style="margin-top:10px">
      La CEIV segnala l'impresa come operante su questo cantiere, ma il cantiere non è ancora
      nell'archivio del gestionale visite: comparirà con tutti i dati alla prima visita.
    </p>
  `);
}

/* ── dettaglio visita (dal gestionale visite, in sola lettura) ── */
async function dettaglioVisita(visitaId) {
  const [{ data: v, error }, { count: nFoto }] = await Promise.all([
    sb.from('visite').select('*').eq('visita_id', visitaId).maybeSingle(),
    sb.from('visite_foto').select('id', { count: 'exact', head: true }).eq('visita_id', visitaId),
  ]);
  if (error || !v) return toast('Visita non trovata: ' + (error?.message || visitaId), 'err');
  const r = (scheda.visite || []).find((x) => x.visita_id === visitaId) || {};
  const campo = (l, val) => val ? `<div class="dt-doc-riga"><strong>${l}:</strong> ${esc(String(val))}</div>` : '';
  const nome3 = (t, n, c) => [t, n, c].filter(Boolean).join(' ');

  apriDrawer(`Visita ${v.nr_verbale ? 'verbale ' + v.nr_verbale : ''} — ${dataIt(v.data_visita)}`, '', `
    ${campo('Cantiere', [r.cantiere_indirizzo, r.comune_nome].filter(Boolean).join(' — '))}
    ${campo('Tecnico', r.tecnico)}
    ${campo('Orario', [v.ora_visita, v.ora_fine].filter(Boolean).join(' → '))}
    ${campo('Stato', [v.stato, v.chiusa ? `chiusa${v.data_chiusura ? ' il ' + dataIt(v.data_chiusura) : ''}` : null].filter(Boolean).join(' — '))}
    ${campo('Esito / osservazioni', v.esito_osserv)}
    ${campo('IPC', `${v.ipc ?? 0} (NC+ ${v.ipc_nc_plus ?? 0} · NC− ${v.ipc_nc_minus ?? 0} · OSS ${v.ipc_oss ?? 0})`)}
    ${campo('Lavoratori presenti', v.nr_lavoratori != null ? `${v.nr_lavoratori}${v.nr_lavoratori_stranieri ? ` (di cui ${v.nr_lavoratori_stranieri} stranieri)` : ''}` : null)}
    ${campo('Stato lavori', v.stato_lav)}
    ${campo('Accesso', [v.tipo_accesso, v.acc_cant].filter(Boolean).join(' — '))}
    ${campo('Preposto', [nome3(v.ppre_titolo, v.ppre_nome, v.ppre_cog) || v.nom_ppre, v.qual_ppre, v.tel_ppre].filter(Boolean).join(' · '))}
    ${campo('Legale rappr.', [nome3(v.rl_titolo, v.rl_nome, v.rl_cog) || v.impresa_rl_nome, v.rl_tel, v.rl_email].filter(Boolean).join(' · '))}
    ${campo('CSP', nome3(v.csp_titolo, v.csp_nome, v.csp_cog) || v.csp)}
    ${campo('CSE', nome3(v.cse_titolo, v.cse_nome, v.cse_cog) || v.cse)}
    ${campo('RLST presente', v.rlst_sn)}
    ${campo('Ritorno previsto', v.data_ritorno ? dataIt(v.data_ritorno) : null)}
    ${campo('Note visita', v.note_visita)}
    ${campo('Prescrizioni', v.prescrizioni)}
    ${campo('Osservazioni del tecnico', v.oss_tec)}
    ${campo('Note lavoratori', v.note_lav)}
    ${campo('Fotografie', nFoto ? `${nFoto} nel gestionale visite` : null)}
    <p class="hint" style="margin-top:12px">Dettaglio in sola lettura dal Gestionale Visite: per modifiche si lavora di là.</p>
  `);
}

/* ── dettaglio richiesta / incarico ───────────────────────── */
async function dettaglioRichiesta(id) {
  const { data: r, error } = await sb.from('incarichi').select('*').eq('id', id).maybeSingle();
  if (error || !r) return toast('Richiesta non trovata: ' + (error?.message || id), 'err');
  const campo = (l, val) => val ? `<div class="dt-doc-riga"><strong>${l}:</strong> ${esc(String(val))}</div>` : '';

  apriDrawer(`Richiesta del ${dataIt(r.data_richiesta)} — ${r.tipologia_richiesta || r.tipo_richiesta || ''}`, '', `
    ${campo('Richiedente', [r.richiedente, r.mezzo].filter(Boolean).join(' · '))}
    ${campo('Testo', r.testo_richiesta)}
    ${campo('Cantiere', [r.cantiere, r.indirizzo, r.comune].filter(Boolean).join(' · '))}
    ${campo('Referente', [r.referente, r.cell_referente].filter(Boolean).join(' · '))}
    ${campo('Approvata', r.approvato === true ? 'sì' : r.approvato === false ? 'no' : null)}
    ${campo('Tecnico incaricato', r.tecnico_nome)}
    ${campo('Comunicazione segreteria', r.data_com_segreteria ? dataIt(r.data_com_segreteria) : null)}
    ${campo('Risposta', r.data_risposta ? dataIt(r.data_risposta) : null)}
    ${campo('Visite', r.visite_previste != null || r.visite_fatte != null ? `${r.visite_fatte ?? 0} fatte su ${r.visite_previste ?? '?'} previste` : null)}
    ${campo('Verbale', [r.verbale_visita, r.data_verbale].filter(Boolean).join(' del '))}
    ${campo('Corrispettivo', r.corrispettivo != null ? `€ ${r.corrispettivo}${r.ore ? ` · ${r.ore} ore` : ''}` : null)}
    ${campo('Valutazione cantiere', r.valutazione_cantiere)}
    ${campo('Note comunicazione', r.note_comunicazione)}
    ${campo('Note del tecnico', r.note_tecnico)}
    ${campo('Stato', [r.stato, r.eseguito_il ? `eseguita il ${dataIt(r.eseguito_il.slice(0, 10))}` : null, r.chiuso_il ? `chiusa il ${dataIt(r.chiuso_il.slice(0, 10))}` : null].filter(Boolean).join(' — '))}
  `);
}

/* ── ANAGRAFICA (modificabile) ────────────────────────────── */
const CAMPI = [
  ['Identificazione e sede', 'grid-6', [
    ['impresa_nome', 'Ragione sociale', 'span3'],
    ['ragione_sociale2', 'Ragione sociale estesa', 'span3'],
    ['impresa_id', 'Codice fiscale (chiave)', '', true],
    ['piva', 'Partita IVA'],
    /* 04/10/2026: il codice fiscale personale del titolare delle ditte
       individuali (la chiave è la P.IVA). Il gestionale lo mostrava già,
       qui mancava: le due schede sembravano dire cose diverse. */
    ['impresa_cf', 'Codice fiscale del titolare'],
    ['tipo_impresa', 'Forma giuridica'],
    ['ruolo', 'Ruolo'],
    ['stato', 'Stato'],
    ['tipologia_impresa', 'Tipologia impresa'],
    ['indirizzo', 'Indirizzo', 'span2'],
    ['comune', 'Comune'],
    ['prov', 'Provincia'],
    ['cap', 'CAP'],
    ['sede_amministrativa', 'Sede amministrativa', 'span3'],
    /* 04/10/2026, chiesto dall'utente: la cessazione in Camera di
       Commercio, diversa dallo «Stato in Cassa» della Cassa Edile */
    ['cessata_il', 'Cessata il (Registro Imprese)'],
    ['cessata_fonte', 'Fonte della cessazione', 'span2'],
  ]],
  ['Contatti', 'grid-5', [
    ['impresa_email_ref', 'Email di riferimento'],
    ['impresa_email2', 'Email 2'],
    ['impresa_email3', 'Email 3'],
    ['pec', 'PEC'],
    ['impresa_telefono', 'Telefono'],
    ['impresa_telefono2', 'Telefono 2'],
    ['tel_3', 'Telefono 3'],
    ['cellulare', 'Cellulare'],
    ['pagina_web', 'Sito web', 'span2'],
  ]],
  ['Inquadramento e codici', 'grid-6', [
    ['ccnl', 'CCNL'],
    ['contratto_ccnl', 'Contratto CCNL'],
    ['contratto_ccnl_altro', 'Altro contratto'],
    /* 04/10/2026: le due etichette erano scambiate — cassa_edile contiene
       il nome della cassa (C.E.I.V., EDILCASSA VENETO), ce il vecchio
       codice di Access (802C, 67164) */
    ['cassa_edile', 'Cassa Edile'],
    ['ce', 'Codice Cassa Edile (Access)'],
    ['ce_altra', 'Altra Cassa Edile'],
    ['stato_cassa', 'Stato in Cassa'],
    ['cod_ceiv', 'Codice CEIV'],
    ['cod_socrate', 'Codice Socrate'],
    ['cod_sdi', 'Codice SDI'],
    ['n_inps', 'Posizione INPS'],
    ['n_inail', 'Posizione INAIL'],
    ['ance', 'ANCE'],
    /* att_codice NON è l'ATECO: è la categoria interna di Access
       (COE, STU, PIR...). L'ATECO vero sta in imprese_ateco e ha la
       sua sezione qui sotto. Etichetta corretta il 30/08/2026. */
    ['att_codice', 'Categoria attività (interna)'],
    ['numero_addetti', 'N° addetti'],
    ['numero_dip_isc_ce_pd', 'Dipendenti iscritti CE PD'],
    ['rspp', 'RSPP', 'span2'],
  ]],
];

/* ── Vocabolari delle tendine (08/09/2026, chiesti dall'utente) ──
   Sono i valori già in uso nel database, letti prima di scriverli
   qui: la tendina serve a non inventarne di nuovi, non a cambiare
   quelli vecchi. Se una scheda porta un valore fuori lista (i codici
   numerici dell'Access, una grafia diversa) la tendina lo mostra come
   «(com'è scritto)» e lo tiene finché qualcuno non sceglie altro. */
const CCNL_OPZIONI = ['Edilizia Industria', 'Edilizia Artigianato', 'Edilizia Piccola industria', 'Edilizia Cooperative',
  'Metalmeccanico Industria', 'Metalmeccanico Artigianato', 'Installatori Impianti', 'Legno', 'Altro'];
const OPZIONI = {
  /* «Lavoratore autonomo» e «Altro» come nel gestionale (04/10/2026: lo ha trovato tools/tendine.cjs) */
  tipo_impresa: ['S.r.l.', 'S.r.l.s', 'S.r.l. Unipersonale', 'S.n.c.', 'S.A.S.', 'S.p.A.', 'S.coop.', 'Consorzio', 'Ditta Individuale', 'Lavoratore autonomo', 'Altro'],
  ruolo: ['IMPRESA Edile', 'IMPRESA NON EDILE', 'IMPRESA IMPIANTI', 'LAVORATORE AUTONOMO', 'CONSORZIO', 'ENTE', 'STUDIO',
    'LIBERO PROFESSIONISTA', 'CONSULENTE DEL LAVORO', 'FORNITORE', 'COMMITTENTE PERS. GIU.', 'COMMITTENTE PERS. FIS. Privato',
    'COMMITTENTE PERS. FIS. Pubblico', 'SINDACATO', 'STAMPA', 'MEDICO', 'SPISAL', 'IMPRENDITORE', 'DIPENDENTE',
    'SCUOLA EDILE CPT Padova', 'Studente SCUOLA EDILE CPT Padova'],
  tipologia_impresa: ['Industriale', 'Artigiana', 'Cooperativa', 'Commerciale', 'Lavoratore autonomo'],
  tipo_iscrizione_ccia: ['Industriale', 'Artigiana', 'Cooperativa', 'Commerciale', 'Lavoratore autonomo', 'Altro'],
  ccnl: CCNL_OPZIONI,
  contratto_ccnl: CCNL_OPZIONI,
  contratto_ccnl_altro: CCNL_OPZIONI,
  cassa_edile: ['C.E.I.V.', 'EDILCASSA VENETO', 'CASSA EDILE BELLUNO', 'CASSA EDILE VENEZIA', 'CASSA EDILE VICENZA', 'ALTRO'],
  stato_cassa: ['Attiva', 'Sospesa', 'Cessata', 'Non iscritta', 'Non in lista'],
  rspp: [
    ['il responsabile del servizio di prevenzione e protezione è il datore di lavoro', 'Il datore di lavoro'],
    ['il responsabile del servizio di prevenzione e protezione è un dipendente dell\'impresa', 'Un dipendente dell\'impresa'],
    ['il responsabile del servizio di prevenzione e protezione è un soggetto esterno all\'impresa', 'Un soggetto esterno all\'impresa'],
  ],
  ance: [['true', 'sì, associata ANCE Padova'], ['false', 'no']],
};
/* «Stato» qui è la nazione della sede: quasi sempre ITALIA */
const STATI = ['ITALIA', 'ALBANIA', 'AUSTRIA', 'CROAZIA', 'FRANCIA', 'GERMANIA', 'MOLDAVIA', 'POLONIA', 'ROMANIA', 'SAN MARINO', 'SLOVENIA', 'SVIZZERA', 'UCRAINA'];

/* Contatti che si possono nascondere ai tecnici in Rubrica (gestionale
   visite), campo per campo (25/09/2026). Stessi nomi ammessi dal vincolo
   su imprese.contatti_riservati; si scrivono con la RPC dedicata
   s_imposta_contatti_riservati_impresa, non con s_aggiorna_impresa (che
   non sa scrivere una colonna array). */
const CAMPI_RISERVABILI_IMPRESA = [
  ['impresa_email_ref', 'Email di riferimento'], ['impresa_email2', 'Email 2'], ['impresa_email3', 'Email 3'],
  ['pec', 'PEC'], ['impresa_telefono', 'Telefono'], ['impresa_telefono2', 'Telefono 2'],
];

/* ── Date che si possono incollare (08/09/2026, chiesto dall'utente) ──
   Il campo «date» del browser accetta solo la digitazione o il
   calendario: incollarci «12/03/2021» non fa nulla. Qui le date sono
   campi di testo: si scrivono o si incollano come si trovano
   (12/03/2021, 12-03-2021, 12.03.2021, 2021-03-12, 12032021) e si
   convertono al salvataggio. Una data che non si capisce ferma il
   salvataggio, non passa in silenzio. */
function dataInput(attr, iso, extra = '') {
  return `<input type="text" ${attr} value="${esc(dataIt(iso))}" placeholder="gg/mm/aaaa" inputmode="numeric" maxlength="10" style="width:105px" data-oggi="1" title="Scrivi o incolla la data (gg/mm/aaaa). Doppio clic: la data di oggi." ${extra}>`;
}
/* (13/10/2026, chiesto dall'utente al posto del calendario) doppio clic su un campo
   data della scheda = la data di oggi, ora italiana. Si salva solo con «Salva». */
export function oggiIt() {
  return new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' });
}
document.addEventListener('dblclick', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || !el.dataset.oggi || el.readOnly || el.disabled) return;
  e.preventDefault();
  el.value = oggiIt();
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
});
/* la conversione testo → ISO è leggiData di comune.js (condivisa con
   l'incolla sui campi «date» di tutta l'app, vedi app.js) */

/* Il comune si cerca fra i 10.000 di comuni_catastali mentre si scrive:
   una tendina con tutti dentro non si userebbe. Il nome scelto arriva
   pulito, e da lì provincia e CAP si riempiono da soli. */
function agganciaComuni(inputSel, datalistSel) {
  const inp = $(inputSel); const dl = $(datalistSel);
  if (!inp || !dl) return;
  let timer = null;
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    if (q.length < 2) { dl.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      const { data } = await sb.from('comuni_catastali').select('nome, prov').ilike('nome', q + '%').order('nome').limit(15);
      dl.innerHTML = (data || []).map((c) => `<option value="${esc(c.nome)}">${esc(c.prov)}</option>`).join('');
    }, 200);
  });
}

function tabAnagrafica() {
  const i = scheda.impresa;
  const campo = ([k, etichetta, cls, bloccato]) => {
    const email = /email/i.test(k) || k === 'pec';
    const val = String(i[k] ?? '');
    let controllo;
    if (OPZIONI[k]) {
      const opts = OPZIONI[k].map((o) => (Array.isArray(o) ? o : [o, o]));
      const noto = val === '' || opts.some(([v]) => v === val);
      controllo = `<select id="ia-${k}" data-campo="${k}">
          <option value="">—</option>
          ${noto ? '' : `<option value="${esc(val)}" selected>${esc(val)} (com'è scritto)</option>`}
          ${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        </select>`;
    } else if (k === 'cessata_il') {
      controllo = dataInput(`id="ia-${k}" data-campo="${k}" data-data="1"`, val);
    } else if (k === 'comune' || k === 'stato') {
      controllo = `<input type="text" id="ia-${k}" data-campo="${k}" value="${esc(val)}" list="ia-dl-${k}" autocomplete="off">
        <datalist id="ia-dl-${k}">${k === 'stato' ? STATI.map((s) => `<option value="${s}">`).join('') : ''}</datalist>`;
    } else {
      controllo = `<input type="text" id="ia-${k}" data-campo="${k}" value="${esc(val)}"
             ${email ? `data-mail="1" data-mail-chi="${esc(i.impresa_nome)}"` : ''}
             ${bloccato ? 'readonly class="readonly"' : ''}>`;
    }
    return `
    <div class="field ${cls || ''}">
      <label for="ia-${k}">${esc(etichetta)}</label>
      ${controllo}
    </div>`;
  };

  return `
    ${pannelloDatiUfficiali()}
    ${CAMPI.map(([titolo, griglia, campi]) => `
      <div class="sez">
        <h3>${esc(titolo)}</h3>
        <div class="${griglia}">${campi.map(campo).join('')}</div>
        ${titolo === 'Contatti' ? `
        <div style="background:#faf7fc;border-radius:8px;padding:8px 10px;margin-top:10px;font-size:13px"
             title="I campi spuntati non compaiono in Rubrica ai tecnici del gestionale visite: solo la segreteria li vede.">
          <label style="display:block;font-weight:600;color:#8e44ad;margin-bottom:4px">🔒 Nascondi ai tecnici</label>
          ${CAMPI_RISERVABILI_IMPRESA.map(([k, l]) => `
            <label style="margin-right:14px"><input type="checkbox" id="ia-ris-${k}" ${(i.contatti_riservati || []).includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
        </div>` : ''}
      </div>`).join('')}

    <div class="affiancate">
    <div class="sez">
      <h3>Codici ATECO</h3>
      ${(scheda.ateco || []).length
        ? `<div>${scheda.ateco.map((a, idx) => `
            <div class="dt-doc-riga" style="padding:4px 0;display:flex;gap:8px;align-items:center;${idx === 0 ? 'font-weight:600' : ''}">
              <span style="flex:1"><code>${esc(a.codice)}</code>
              ${a.desc ? `&mdash; ${esc(a.desc.descrizione)} <span style="color:var(--testo-soft);font-size:11px">(ATECO ${esc(a.desc.versione)})</span>` : ' <span style="color:var(--testo-soft);font-size:11px">(codice non in tabella ISTAT)</span>'}
              ${a.data_ateco ? `<span style="color:var(--testo-soft)"> &middot; dal ${esc(a.data_ateco.split('-').reverse().join('/'))}</span>` : ''}
              ${a.fonte && !/access/i.test(a.fonte) ? `<span style="color:var(--testo-soft);font-size:11px"> &middot; ${esc(a.fonte)}</span>` : ''}</span>
              <button class="btn btn-ghost btn-sm" data-ateco-del="${a.id}" title="Togli questo codice">✕</button>
            </div>`).join('')}
           <p class="hint" style="margin-top:6px">Il più recente in grassetto; lo storico viene dalla tabella Access Atecoimprese. Descrizioni ISTAT.</p></div>`
        : '<p class="hint">Nessun codice ATECO registrato per questa impresa.</p>'}
      <div class="grid-3" style="margin-top:8px;align-items:end;gap:10px 14px">
        <div class="field" style="grid-column:span 2"><label for="ia-ateco-cod">Aggiungi codice ATECO (2025) — cerca per codice o parola</label>
          <input type="text" id="ia-ateco-cod" placeholder="es. 43.31 oppure «intonac»" autocomplete="off" list="ia-ateco-dl">
          <datalist id="ia-ateco-dl"></datalist>
          <div id="ia-ateco-desc" class="hint" style="min-height:16px"></div></div>
        <div class="field"><label for="ia-ateco-data">Dal (facoltativo)</label>${dataInput('id="ia-ateco-data"', '')}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center">
        <button class="btn btn-primary btn-sm" id="ia-ateco-add">+ Aggiungi codice</button>
        <button class="btn btn-ghost btn-sm" data-verifica="https://www.ufficiocamerale.it/trova-azienda">🔎 ufficiocamerale.it</button>
        <span class="hint" style="align-self:center">il bottone copia la P.IVA: incollala nella ricerca e riporta qui l'ATECO della visura</span>
      </div>
    </div>

    <div class="sez" style="display:flex;flex-direction:column">
      <h3>Note d'ufficio</h3>
      <textarea id="ia-note_access" data-campo="note_access" style="min-height:110px;flex:1">${esc(i.note_access ?? '')}</textarea>
    </div>
    </div>

    <div class="sez">
      <h3>Cassa Edile — storia dello stato</h3>
      ${cronologiaCassaHtml(scheda.cassa_storico, scheda.ceiv_lista_al)}
    </div>

    <div class="sez">
      <h3>Certificazioni</h3>
      ${sezioneCertificazioni()}
    </div>

    <div class="form-actions">
      <span style="flex:1;font-size:12px;color:var(--testo-soft)">
        Ogni modifica viene registrata con data e autore. Il codice fiscale è la chiave con cui
        l'impresa è collegata a visite, cantieri e protocolli: non si scrive nel campo, si cambia
        con «Cambia la chiave», che sposta anche tutti i collegamenti.
      </span>
      <button class="btn btn-ghost" id="ia-cambia-chiave" title="Cambia il codice fiscale che fa da chiave, spostando visite, cantieri, pratiche e protocolli sul codice nuovo">🔑 Cambia la chiave</button>
      <button class="btn btn-primary" id="ia-salva">Salva le modifiche</button>
    </div>`;
}

/* ── Cambio della chiave (codice fiscale = impresa_id) ─────────
   Dal 15/07/2026 la chiave delle imprese è il codice fiscale, ma le
   imprese nate dagli import portano spesso la P.IVA. Cambiare la
   chiave a mano voleva dire toccare 9 chiavi esterne e una ventina di
   colonne senza vincolo: lo fa la funzione s_cambia_id_impresa sul
   database, che scopre le tabelle dal catalogo e riferisce quante
   righe ha spostato. Solo la segreteria. */
function agganciaCambioChiave() {
  $('#ia-cambia-chiave')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const attuale = scheda.impresa.impresa_id;
    const nuovo = (window.prompt(
      `Nuovo codice fiscale (chiave) per «${scheda.impresa.impresa_nome}».\n\n` +
      `Codice attuale: ${attuale}\n` +
      'Scrivi il codice fiscale (16 caratteri) o la partita IVA (11 cifre) che deve fare da chiave.\n' +
      'Se il codice fiscale non è in chiaro, scrivi quello provvisorio con 5 asterischi al posto della data di nascita (es. LAIHSH*****Z336U):', '') || '').replace(/\s/g, '').toUpperCase();
    if (!nuovo) return;
    if (nuovo === attuale) return toast('È lo stesso codice di adesso.', 'err');
    /* 10/09/2026: il CF provvisorio (data di nascita coperta da 5 asterischi)
       è ammesso come chiave: si sa già che non è la P.IVA, e quando il CF
       completo è noto la chiave si cambia di nuovo. Nel database ce n'erano
       già 32 in questa forma, arrivate dagli import. */
    const provvisorio = /^[A-Z]{6}\*{5}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(nuovo);
    if (!/^[0-9]{11}$/.test(nuovo) && !/^[A-Z0-9]{16}$/.test(nuovo) && !provvisorio) {
      return toast('Serve un codice fiscale di 16 caratteri, una partita IVA di 11 cifre o un codice fiscale provvisorio con 5 asterischi al posto della data di nascita (es. LAIHSH*****Z336U).', 'err');
    }
    const motivo = (window.prompt('Motivo del cambio (resta scritto nelle note dell\'impresa e nello storico):',
      provvisorio ? 'Chiave portata al codice fiscale provvisorio (CF non in chiaro)' : 'Chiave riportata al codice fiscale') || '').trim();
    if (!window.confirm(
      `Confermi il cambio di chiave?\n\n${attuale}  →  ${nuovo}\n\n` +
      'Verranno spostate sul codice nuovo tutte le righe collegate (visite, presenze in cantiere, cantieri e pratiche di asseverazione, ' +
      'protocolli, richieste dei servizi, corsi, persone, ATECO). Il codice vecchio resta come partita IVA se lo era. ' +
      'Se qualcosa non torna, non viene cambiato nulla.')) return;
    attendi(btn, true, 'Cambio in corso…');
    const { data, error } = await sb.rpc('s_cambia_id_impresa', { p_vecchio: attuale, p_nuovo: nuovo, p_motivo: motivo || null });
    attendi(btn, false);
    if (error) return toast('Cambio non riuscito: ' + error.message, 'err');
    const dettaglio = Object.entries(data?.toccate || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
    toast(`Chiave cambiata: ${data.vecchio} → ${data.nuovo}. Righe spostate: ${data.righe_spostate}${dettaglio ? ' (' + dettaglio + ')' : ''}.`, 'ok');
    apriScheda(data.nuovo, 'anagrafica');
  });
}

/* ── Certificazioni: tabella modificabile riga per riga ─────────
   Tipo a tendina (imprese_certificazioni_tipi), data del certificato,
   fine validità, ultimo rinnovo, ente, note. Ogni riga si salva da
   sola col 💾; l'ultima riga, vuota, serve ad aggiungere. La fine
   validità colora la cella: rosso se passata, ambra entro 90 giorni. */
function sezioneCertificazioni() {
  const righe = scheda.certificazioni_dett || [];
  const tipi = scheda.cert_tipi || [];
  const oggi = new Date().toISOString().slice(0, 10);
  const fra90 = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const stileFine = (d) => !d ? '' : d < oggi ? 'background:#fde8e8' : d <= fra90 ? 'background:#fff3d6' : 'background:#e8f5e9';
  const riga = (c) => {
    const id = c ? c.id : 'nuova';
    const cod = c ? String(c.certificazione ?? '') : '';
    return `
      <tr data-cert="${id}" ${c?.fonte ? `title="${esc(c.fonte)}"` : ''}>
        <td><select data-cert-campo="certificazione">
          <option value="">— tipo —</option>
          ${tipi.map((t) => `<option value="${t.codice}" ${String(t.codice) === cod ? 'selected' : ''}>${esc(t.etichetta)}${t.norma ? ' · ' + esc(t.norma) : ''}</option>`).join('')}
          ${cod && !tipi.some((t) => String(t.codice) === cod) ? `<option value="${esc(cod)}" selected>codice ${esc(cod)} (com'è scritto)</option>` : ''}
        </select></td>
        <td><input type="text" data-cert-campo="numero" value="${esc(c?.numero || '')}" placeholder="n° attestazione"></td>
        <td>${dataInput('data-cert-campo="data_certificato"', c?.data_certificato)}</td>
        <td style="${stileFine(c?.data_fine)}">${dataInput('data-cert-campo="data_fine"', c?.data_fine)}</td>
        <td>${dataInput('data-cert-campo="data_rinnovo"', c?.data_rinnovo)}</td>
        <td><input type="text" data-cert-campo="ente" value="${esc(c?.ente || '')}" placeholder="es. RINA, Bureau Veritas"></td>
        <td><input type="text" data-cert-campo="regolamento" value="${esc(c?.regolamento || '')}" placeholder="es. D.P.R. 207/2010"></td>
        <td><input type="text" data-cert-campo="note" value="${esc(c?.note || '')}"></td>
        <td style="white-space:nowrap">
          <button class="btn btn-ghost btn-sm" data-cert-salva="${id}" title="${c ? 'Salva le modifiche a questa riga' : 'Aggiungi la certificazione'}">${c ? '💾' : '+ Aggiungi'}</button>
          ${c ? `<button class="btn btn-ghost btn-sm" data-cert-del="${id}" title="Togli questa certificazione">✕</button>` : ''}
        </td>
      </tr>`;
  };
  return `
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th style="min-width:220px">Tipo</th><th style="min-width:120px">N° attestazione</th><th style="width:140px">Data certificato</th>
          <th style="width:140px">Fine validità</th><th style="width:140px">Ultimo rinnovo</th>
          <th style="min-width:160px">Ente certificatore</th><th style="min-width:120px">Regolamento</th><th>Note</th><th style="width:90px"></th>
        </tr></thead>
        <tbody>${righe.map(riga).join('')}${riga(null)}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:6px">Gli stessi campi della tabella certificazioni di Access. Le date si leggono sul certificato, non si calcolano; la fine validità si colora: rosso se passata, ambra entro 90 giorni. L'asseverazione MOG ha anche il suo ciclo nella webapp asseverazione: qui se ne tiene solo nota.</p>`;
}

function agganciaCertificazioni() {
  const host = $('#imp-tab-host'); if (!host) return;
  const leggi = (tr) => {
    const d = {};
    tr.querySelectorAll('[data-cert-campo]').forEach((el) => {
      const k = el.dataset.certCampo;
      d[k] = /^data_/.test(k) ? leggiData(el.value) : (el.value.trim() || null);
    });
    if (d.certificazione) d.certificazione = Number(d.certificazione);
    return d;
  };
  host.querySelectorAll('[data-cert-salva]').forEach((b) => b.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const tr = b.closest('tr'); const d = leggi(tr);
    if (!d.certificazione) return toast('Scegli il tipo di certificazione.', 'err');
    if ([d.data_certificato, d.data_fine, d.data_rinnovo].includes(false)) return toast('Una data non è riconosciuta: scrivila come gg/mm/aaaa.', 'err');
    if (d.data_certificato && d.data_fine && d.data_fine < d.data_certificato) return toast('La fine validità è prima della data del certificato.', 'err');
    attendi(btn, true);
    const id = b.dataset.certSalva;
    const { error } = id === 'nuova'
      ? await sb.from('imprese_certificazioni').insert({ impresa_id: scheda.impresa.impresa_id, ...d, updated_by: state.email })
      : await sb.from('imprese_certificazioni').update(d).eq('id', Number(id));
    attendi(btn, false);
    if (error) return toast('Non salvato: ' + error.message, 'err');
    toast(id === 'nuova' ? 'Certificazione aggiunta.' : 'Certificazione salvata.', 'ok');
    apriScheda(scheda.impresa.impresa_id, 'anagrafica');
  }));
  host.querySelectorAll('[data-cert-del]').forEach((b) => b.addEventListener('click', async () => {
    const c = (scheda.certificazioni_dett || []).find((x) => String(x.id) === b.dataset.certDel);
    const tipo = (scheda.cert_tipi || []).find((t) => t.codice === c?.certificazione)?.etichetta || 'questa certificazione';
    if (!confirm(`Togliere «${tipo}» dalla scheda dell'impresa?`)) return;
    const { error } = await sb.from('imprese_certificazioni').delete().eq('id', Number(b.dataset.certDel));
    if (error) return toast('Non tolta: ' + error.message, 'err');
    toast('Certificazione tolta.', 'ok');
    apriScheda(scheda.impresa.impresa_id, 'anagrafica');
  }));
}

function agganciaAnagrafica() {
  collegaDoppioClickMail($('#imp-tab-host'));
  collegaAutocompletamento({ nome: '#ia-impresa_nome', comune: '#ia-comune', prov: '#ia-prov', cap: '#ia-cap', forma: '#ia-tipo_impresa' });
  agganciaComuni('#ia-comune', '#ia-dl-comune');
  agganciaAteco();
  agganciaCambioChiave();
  agganciaCertificazioni();
  // (06/10/2026) i dati ufficiali di InfoCamere e VIES, come nel gestionale: propone, non salva
  agganciaDatiUfficiali({
    sb, toast,
    campo: (k) => $(`#ia-${k}`),
    attuali: () => Object.fromEntries(['impresa_nome', 'piva', 'impresa_cf', 'impresa_id', 'indirizzo', 'comune', 'cap', 'prov', 'tipo_impresa']
      .map((k) => [k, $(`#ia-${k}`)?.value ?? (scheda.impresa[k] ?? '')])),
  });

  $('#ia-salva')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const dati = {};
    let dataErrata = null;
    $$('[data-campo]').forEach((el) => {
      if (el.readOnly) return;
      const k = el.dataset.campo;
      let v = el.value.trim();
      if (el.dataset.data) {
        const iso = leggiData(v);
        if (iso === false) { dataErrata = el; return; }
        v = iso || '';
      }
      if ((scheda.impresa[k] ?? '') + '' !== v) dati[k] = v === '' ? null : v;
    });
    if (dataErrata) { dataErrata.focus(); return toast('Data non valida: scrivila come gg/mm/aaaa.', 'err'); }

    const riservatiNuovo = CAMPI_RISERVABILI_IMPRESA.filter(([k]) => $(`#ia-ris-${k}`)?.checked).map(([k]) => k);
    const riservatiPrima = scheda.impresa.contatti_riservati || [];
    const riservatiCambiati = riservatiNuovo.join(',') !== riservatiPrima.join(',');

    if (!Object.keys(dati).length && !riservatiCambiati) return toast('Nessuna modifica da salvare.');

    attendi(btn, true, 'Salvataggio…');
    if (Object.keys(dati).length) {
      const { data, error } = await sb.rpc('s_aggiorna_impresa', {
        p_id: scheda.impresa.impresa_id, p_dati: dati,
      });
      if (error) { attendi(btn, false); return toast('Salvataggio non riuscito: ' + error.message, 'err'); }
      toast(`Salvato: ${data.modificati} ${data.modificati === 1 ? 'campo modificato' : 'campi modificati'}.`, 'ok');
    }
    if (riservatiCambiati) {
      const { error } = await sb.rpc('s_imposta_contatti_riservati_impresa', {
        p_id: scheda.impresa.impresa_id, p_campi: riservatiNuovo,
      });
      if (error) { attendi(btn, false); return toast('Contatti riservati non salvati: ' + error.message, 'err'); }
      if (!Object.keys(dati).length) toast('Contatti riservati aggiornati.', 'ok');
    }
    attendi(btn, false);
    apriScheda(scheda.impresa.impresa_id, 'anagrafica');
  });
}

/* ── ATECO modificabile (imprese_ateco, policy is_segreteria) ──
   La tabella ateco_codici ha la struttura ISTAT 2025 completa
   (3.257 voci, caricata il 08/09/2026): la ricerca suggerisce per
   codice o parola della descrizione; si può comunque scrivere un
   codice non in tabella (resta segnato come tale). */
function agganciaAteco() {
  const inp = $('#ia-ateco-cod'); if (!inp) return;
  const dl = $('#ia-ateco-dl'); const descBox = $('#ia-ateco-desc');
  let timer = null; let ultimo = {};
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    descBox.textContent = ultimo[q] ? ultimo[q] : '';
    if (q.length < 2) { dl.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      const perCodice = /^[0-9.]+$/.test(q);
      let ricerca = sb.from('ateco_codici').select('codice, descrizione').eq('versione', '2025').limit(20);
      ricerca = perCodice ? ricerca.ilike('codice', q + '%').order('codice') : ricerca.ilike('descrizione', '%' + q + '%').order('codice');
      const { data } = await ricerca;
      ultimo = {};
      dl.innerHTML = (data || []).map((r) => { ultimo[r.codice] = r.descrizione; return `<option value="${esc(r.codice)}">${esc(r.descrizione)}</option>`; }).join('');
      if (ultimo[inp.value.trim()]) descBox.textContent = ultimo[inp.value.trim()];
    }, 200);
  });

  $('#ia-ateco-add')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const codice = inp.value.trim();
    if (!/^[0-9]{2}(\.[0-9]{1,2}){0,2}$/.test(codice)) return toast('Scrivi un codice ATECO nella forma 43, 43.31 o 43.31.00.', 'err');
    const data_ateco = leggiData($('#ia-ateco-data').value);
    if (data_ateco === false) return toast('Data non riconosciuta: scrivila come gg/mm/aaaa.', 'err');
    attendi(btn, true);
    const { error } = await sb.from('imprese_ateco').insert({
      impresa_id: scheda.impresa.impresa_id, codice, data_ateco, fonte: `segreteria (${state.email})`,
    });
    attendi(btn, false);
    if (error) return toast(/duplicate|unique/i.test(error.message) ? 'Questo codice, con questa data, c\'è già.' : 'Non salvato: ' + error.message, 'err');
    toast('Codice ATECO aggiunto.', 'ok');
    apriScheda(scheda.impresa.impresa_id, 'anagrafica');
  });

  $$('[data-ateco-del]').forEach((b) => b.addEventListener('click', async () => {
    const riga = (scheda.ateco || []).find((a) => String(a.id) === b.dataset.atecoDel);
    if (!riga) return;
    if (!confirm(`Togliere il codice ATECO ${riga.codice} da questa impresa?${/access/i.test(riga.fonte || '') ? '\n\nAttenzione: viene dallo storico Access.' : ''}`)) return;
    const { error } = await sb.from('imprese_ateco').delete().eq('id', riga.id);
    if (error) return toast('Non tolto: ' + error.message, 'err');
    toast('Codice ATECO tolto.', 'ok');
    apriScheda(scheda.impresa.impresa_id, 'anagrafica');
  }));
}

/* ── CANTIERI ─────────────────────────────────────────────── */
function tabCantieri() {
  const visitati = scheda.cantieri_visitati || [];
  const ceiv = scheda.cantieri_ceiv || [];
  const prime = visitati.filter((c) => c.prima_impresa).length;

  const indirizzo = (c) => [c.cantiere_indirizzo, c.cantiere_civico].filter(Boolean).join(' ');

  return `
    <div class="legenda">
      <span><i style="background:var(--prima)"></i>prima impresa del cantiere (${prime})</span>
      <span><i style="background:var(--succ)"></i>presente tra le imprese successive (${visitati.length - prime})</span>
      <span><i style="background:var(--ceiv)"></i>operante secondo CEIV (${ceiv.length})</span>
    </div>

    <div class="sez">
      <h3>Cantieri con visita — ${visitati.length}</h3>
      ${visitati.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:120px">Ruolo</th><th>Indirizzo</th><th style="width:150px">Comune</th>
            <th style="width:150px">Ruolo dichiarato</th><th style="width:80px">Visite</th>
            <th style="width:110px">Ultima visita</th><th style="width:90px">Stato</th>
          </tr></thead>
          <tbody>
            ${visitati.map((c) => `
              <tr class="${c.prima_impresa ? 'riga-prima' : 'riga-succ'}" data-cant="${esc(c.cantiere_id)}" title="Apri il dettaglio del cantiere">
                <td><span class="pill ${c.prima_impresa ? 'pill-prima' : 'pill-succ'}">
                  ${c.prima_impresa ? 'prima' : 'successiva'}</span></td>
                <td>${esc(indirizzo(c))}${c.cantiere_descrizione ? `<span class="cell-sub">${esc(c.cantiere_descrizione)}</span>` : ''}</td>
                <td>${esc(c.comune_nome || '')}</td>
                <td>${esc(c.ruolo || '')}</td>
                <td class="num">${c.n_visite}</td>
                <td>${dataIt(c.ultima_visita)}</td>
                <td>${c.cantiere_chiuso ? '<span class="pill pill-off">chiuso</span>' : '<span class="pill pill-prima">aperto</span>'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="empty">Nessun cantiere visitato per questa impresa.</p>'}
    </div>

    <div class="sez">
      <h3>Cantieri CEIV — ${ceiv.length}</h3>
      ${ceiv.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:150px">Codice CNCE</th><th style="width:110px">Tipo lavoro</th>
            <th>Indirizzo</th><th style="width:140px">Comune</th>
            <th style="width:200px">Committente</th><th style="width:110px">Inizio lavori</th>
            <th style="width:80px">Visite</th>
          </tr></thead>
          <tbody>
            ${ceiv.map((c) => `
              <tr class="riga-ceiv" ${c.cantiere_id ? `data-cant="${esc(c.cantiere_id)}" title="Apri il dettaglio del cantiere"` : `data-cip="${c.id}" title="Dettaglio della segnalazione CEIV"`}>
                <td style="font-size:11px">${esc(c.cnce || '')}</td>
                <td><span class="pill pill-ceiv">${esc(c.tipo_lavoro || '—')}</span></td>
                <td>${esc(indirizzo(c)) || '<em style="color:var(--testo-soft)">cantiere non ancora in archivio</em>'}
                    ${c.cantiere_descrizione ? `<span class="cell-sub">${esc(c.cantiere_descrizione)}</span>` : ''}</td>
                <td>${esc(c.comune_nome || '')}</td>
                <td>${esc(c.committente_nome || '')}</td>
                <td>${dataIt(c.data_inizio_lavori)}</td>
                <td class="num">${c.n_visite_cantiere ?? 0}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="empty">Nessun cantiere CEIV per questa impresa.</p>'}
    </div>
${sezioneVisite()}`;
}

/* Le visite in cantiere stanno qui, insieme ai cantieri
   (spostate dal tab Attività su richiesta dell'utente). */
function sezioneVisite() {
  const visite = scheda.visite || [];
  /* (10/12/2026, segnalato dall'utente) l'IPC è una parola (ALTO, MEDIO, BASSO, NR), non un numero:
     col vecchio Number(v) usciva tutto verde come «prima». Colori del verbale PDF. */
  const coloreIpc = (v) => ({ ALTO: 'pill-ipc-alto', MEDIO: 'pill-ipc-medio', BASSO: 'pill-ipc-basso' })[String(v || '').toUpperCase()] || 'pill-ipc-nr';
  return `
    <div class="sez">
      <h3>Visite in cantiere — ${visite.length}</h3>
      ${visite.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:105px">Data</th><th style="width:90px">Verbale</th>
            <th>Cantiere</th><th style="width:140px">Comune</th>
            <th style="width:170px">Tecnico</th><th style="width:75px">IPC</th>
            <th style="width:130px">NC+ / NC− / OSS</th><th style="width:110px">Ruolo</th>
          </tr></thead>
          <tbody>
            ${visite.map((v) => `
              <tr class="${v.is_principale ? 'riga-prima' : 'riga-succ'}" data-vis="${esc(v.visita_id)}" title="Apri la visita">
                <td>${dataIt(v.data_visita)}</td>
                <td class="num">${esc(v.nr_verbale || '')}</td>
                <td>${esc(v.cantiere_indirizzo || '')}</td>
                <td>${esc(v.comune_nome || '')}</td>
                <td>${esc(v.tecnico || '')}</td>
                <td><span class="pill ${coloreIpc(v.ipc)}">${esc(v.ipc || 'NR')}</span></td>
                <td class="num">${v.ipc_nc_plus ?? 0} / ${v.ipc_nc_minus ?? 0} / ${v.ipc_oss ?? 0}</td>
                <td><span class="pill ${v.is_principale ? 'pill-prima' : 'pill-succ'}">
                  ${v.is_principale ? 'prima' : 'successiva'}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="empty">Nessuna visita registrata.</p>'}
    </div>`;
}

/* ── CONSULENTE (23/11/2026) ──────────────────────────────────
   I pulsanti della linguetta. Il disegno è in consulenti-impresa.js (puro, con
   i suoi test); qui solo i colloqui col database. Si salvano soltanto i campi
   cambiati; lo studio già in anagrafica si riconosce da nome ed e-mail. */
function agganciaConsulente() {
  const host = $('#imp-tab-host'); if (!host) return;
  const impresaId = scheda.impresa.impresa_id;
  const ricarica = () => apriScheda(impresaId, 'consulente');
  const MSG_DOPPIO = 'Esiste già uno studio con questo nome e questa e-mail: cercalo fra le altre imprese o cambia uno dei due.';
  collegaDoppioClickMail(host);

  /* recapiti del consulente attuale: valgono per tutte le imprese che segue */
  host.querySelectorAll('[data-cons-salva]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.consSalva);
    const riga = (scheda.consulenti || []).find((r) => r.consulente?.id === id);
    const nuovi = {};
    b.closest('[data-cons]').querySelectorAll('[data-cons-campo]').forEach((el) => { nuovi[el.dataset.consCampo] = el.value; });
    const cambiati = campiCambiati(riga?.consulente, nuovi);
    if (!Object.keys(cambiati).length) return toast('Nessuna modifica da salvare.', '');
    if ('ragione_sociale' in cambiati && !cambiati.ragione_sociale) return toast('La ragione sociale non può restare vuota.', 'err');
    attendi(b, true);
    const { error } = await sb.from('consulenti').update(cambiati).eq('id', id);
    attendi(b, false);
    if (error) return toast(error.code === '23505' ? MSG_DOPPIO : 'Non salvato: ' + error.message, 'err');
    toast('Recapiti salvati. Valgono per tutte le imprese di questo consulente.', 'ok');
    ricarica();
  }));

  /* le altre imprese dello stesso consulente */
  host.querySelectorAll('[data-cons-altre]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.consAltre);
    const dest = host.querySelector(`[data-cons-altre-host="${id}"]`);
    dest.innerHTML = '<p class="hint">Caricamento…</p>';
    const { data, error } = await sb.from('imprese_consulenti')
      .select('impresa_id, attuale, imprese(impresa_nome)').eq('consulente_id', id);
    if (error) { dest.innerHTML = `<p class="hint">Non sono riuscito a leggere l'elenco: ${esc(error.message)}</p>`; return; }
    dest.innerHTML = altreImpreseHtml(data, impresaId);
    dest.querySelectorAll('[data-imp-apri]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      apriScheda(a.dataset.impApri, 'consulente');
    }));
  }));

  /* toglie una riga scritta per errore */
  host.querySelectorAll('[data-cons-del]').forEach((b) => b.addEventListener('click', async () => {
    const riga = (scheda.consulenti || []).find((r) => String(r.id) === b.dataset.consDel);
    if (!confirm(`Togliere «${riga?.consulente?.ragione_sociale || 'questo consulente'}» dalla scheda dell'impresa? Lo studio resta in anagrafica per le altre imprese.`)) return;
    const { error } = await sb.from('imprese_consulenti').delete().eq('id', Number(b.dataset.consDel));
    if (error) return toast('Non tolto: ' + error.message, 'err');
    toast('Consulente tolto dalla scheda.', 'ok');
    ricarica();
  }));

  /* aggiunge o cambia il consulente: lo studio già in anagrafica si riusa */
  $('#cons-n-aggiungi')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const v = (k) => ($('#cons-n-' + k)?.value || '').trim();
    const nome = v('nome');
    if (!nome) return toast('Scrivi la ragione sociale del consulente.', 'err');
    const email = v('email') || null;
    attendi(btn, true);
    let consId = null;
    try {
      /* candidati: stessa e-mail oppure stesso nome (senza distinguere maiuscole);
         poi si confronta con la stessa chiave dell'indice del database */
      const filtro = email ? sb.from('consulenti').select('id, ragione_sociale, email').eq('elimina', 0).ilike('email', email)
        : sb.from('consulenti').select('id, ragione_sociale, email').eq('elimina', 0).ilike('ragione_sociale', nome);
      const { data: cand, error: errC } = await filtro;
      if (errC) throw errC;
      const k = chiaveConsulente(nome, email);
      consId = (cand || []).find((c) => chiaveConsulente(c.ragione_sociale, c.email) === k)?.id ?? null;
      if (consId == null) {
        const { data: nuovo, error: errN } = await sb.from('consulenti').insert({
          ragione_sociale: nome, tipo: v('tipo') || null, email,
          telefono: v('telefono') || null, cellulare: v('cellulare') || null, fax: v('fax') || null,
          fonte: 'manuale', updated_by: state.email,
        }).select('id').single();
        if (errN) throw errN;
        consId = nuovo.id;
      }
      if ((scheda.consulenti || []).some((r) => r.attuale && r.consulente?.id === consId)) {
        attendi(btn, false);
        return toast('È già il consulente attuale di questa impresa.', '');
      }
      const oggi = new Date().toISOString().slice(0, 10);
      const { error: errL } = await sb.from('imprese_consulenti').insert({
        impresa_id: impresaId, consulente_id: consId, attuale: true, visto_dal: oggi,
        fonte: 'manuale', updated_by: state.email,
      });
      if (errL) throw errL;
    } catch (err) {
      attendi(btn, false);
      return toast(err?.code === '23505' ? MSG_DOPPIO : 'Non salvato: ' + (err?.message || err), 'err');
    }
    attendi(btn, false);
    toast('Consulente registrato.', 'ok');
    ricarica();
  });
}

/* ── PERSONE ──────────────────────────────────────────────── */
function tabPersone() {
  const rls = scheda.rls || [];
  const oggi = new Date().toISOString().slice(0, 10);
  const fineMandato = (r) => {
    if (r.fine_nomina) return { fine: r.fine_nomina, presunta: false };
    if (!r.decorrenza) return { fine: null };
    const d = new Date(r.decorrenza + 'T00:00:00');
    d.setFullYear(d.getFullYear() + 3);
    return { fine: d.toISOString().slice(0, 10), presunta: true };
  };

  return `
    <div class="sez">
      <h3>RLS comunicati — ${rls.length}</h3>
      ${rls.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th>Rappresentante dei Lavoratori</th><th style="width:150px">Codice fiscale</th>
            <th style="width:110px">Tipo</th><th style="width:105px">Dal</th>
            <th style="width:150px">Mandato fino al</th><th>Formazione</th>
          </tr></thead>
          <tbody>
            ${rls.map((r) => {
              const m = fineMandato(r);
              return `<tr data-rlscom="${r.id}" title="Apri la comunicazione RLS">
                <td><strong>${esc([r.rls_titolo, r.rls_cognome, r.rls_nome].filter(Boolean).join(' ') || r.rls_nominativo || '?')}</strong></td>
                <td style="font-size:12px">${esc(r.rls_cf || '')}</td>
                <td>${esc(r.tipo_elezione || '')}</td>
                <td>${dataIt(r.decorrenza)}</td>
                <td>${m.fine ? `<span class="dt-cella ${m.fine < oggi ? 'dt-scaduto' : 'dt-ok'}" style="padding:1px 7px">${dataIt(m.fine)}${m.presunta ? ' ?' : ''}</span>` : ''}</td>
                <td style="font-size:12px">${esc([r.ente_corso, r.data_corso].filter(Boolean).join(' · '))}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <p class="hint" style="margin-top:4px">Dall'anagrafe RLS (CCPL 3/3/2022). La data col «?» è la scadenza teorica a 3 anni.</p>`
      : '<p class="empty">Nessun RLS comunicato da questa impresa.</p>'}
    </div>
` + tabPersoneResto();
}

const QUALIFICHE_TXT = {
  operaio: 'Operaio', impiegato_tecnico: 'Impiegato tecnico',
  impiegato_amministrativo: 'Impiegato amministrativo', dirigente: 'Dirigente',
  apprendista: 'Apprendista', altro: 'Altro',
};
/* l'etichetta del tipo di rapporto (s_tipi_rapporto); un tipo storico
   dell'import Access («rspp», «preposto»…) si mostra com'è, in corsivo */
function etichettaRapporto(codice) {
  if (!codice) return '';
  const t = (scheda.tipi_rapporto || []).find((x) => x.codice === codice);
  return t ? t.etichetta : `${String(codice).replace(/_/g, ' ')} (import)`;
}

function tabPersoneResto() {
  const persone = scheda.persone || [];
  const nomine = scheda.nomine || [];

  /* in forza prima, poi i cessati: chi lavora oggi per l'impresa si vede subito */
  const oggi = new Date().toISOString().slice(0, 10);
  /* le figure esterne (RSPP esterno, consulente…) non sono «in forza»:
     stanno dopo i dipendenti, con la loro etichetta */
  const esterna = (p) => p.tipo_rapporto === 'esterno';
  const inForza = (p) => !esterna(p) && (!p.data_cessazione || p.data_cessazione > oggi);
  const peso = (p) => (inForza(p) ? 0 : esterna(p) ? 1 : 2);
  const ordinate = [...persone].sort((a, b) => peso(a) - peso(b));
  const nInForza = persone.filter(inForza).length;
  const nEsterne = persone.filter(esterna).length;

  return `
    <div class="sez">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:4px">
        <h3 style="margin:0;flex:1">Dipendenti e rapporti — ${persone.length}${persone.length ? ` (${nInForza} in forza${nEsterne ? `, ${nEsterne} figure esterne` : ''})` : ''}</h3>
        <button class="btn btn-primary btn-sm" id="imp-agg-persona">+ Aggiungi persona</button>
      </div>
      ${persone.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th>Nominativo</th><th style="width:150px">Codice fiscale</th>
            <th style="width:120px">Rapporto</th>
            <th style="width:140px">Qualifica</th><th style="width:140px">Mansione</th>
            <th style="width:100px">Assunzione</th><th style="width:100px">Cessazione</th>
            <th style="width:190px">Contatti</th><th style="width:40px"></th>
          </tr></thead>
          <tbody>
            ${ordinate.map((p) => `
              <tr data-pers="${esc(p.persona_id)}" title="Apri la scheda persona" class="${inForza(p) || esterna(p) ? '' : 'dt-riga-storico'}">
                <td><strong>${esc([p.titolo, p.nominativo].filter(Boolean).join(' '))}</strong></td>
                <td style="font-size:12px">${esc(p.cf || '')}</td>
                <td>${esc(etichettaRapporto(p.tipo_rapporto))}</td>
                <td>${esc(QUALIFICHE_TXT[p.qualifica] || p.qualifica || '')}</td>
                <td>${esc(p.mansione || '')}</td>
                <td>${dataIt(p.data_assunzione)}</td>
                <td>${p.data_cessazione ? dataIt(p.data_cessazione)
                  : esterna(p) ? '<span class="pill pill-off">esterna</span>' : '<span class="pill pill-prima">in forza</span>'}</td>
                <td style="font-size:12px">${esc([p.email, p.telefono].filter(Boolean).join(' · '))}</td>
                <td><button class="btn btn-ghost btn-sm" data-rap="${esc(p.id)}" title="Modifica o cessa il rapporto">✎</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="empty">Nessuna persona collegata. Con «+ Aggiungi persona» la registri insieme al rapporto e alle sue funzioni.</p>'}
    </div>

    <div class="sez">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:4px">
        <h3 style="margin:0;flex:1">Nomine — ${nomine.length}</h3>
        <button class="btn btn-ghost btn-sm" id="imp-nuova-nomina">+ Nuova nomina</button>
      </div>
      ${nomine.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:110px">Registrata</th><th>Nominativo</th>
            <th style="width:190px">Ruolo</th><th style="width:170px">Mansione</th>
            <th style="width:105px">Dal</th><th style="width:105px">Al</th>
            <th style="width:190px">Email ruolo</th>
          </tr></thead>
          <tbody>
            ${nomine.map((x) => `
              <tr data-nomina="${x.access_id}" title="Apri la nomina">
                <td>${dataIt(x.data_reg)}</td>
                <td><strong>${esc(x.nominativo || '')}</strong>${x.note ? `<span class="cell-sub">${esc(x.note)}</span>` : ''}</td>
                <td>${esc(x.ruolo_txt || '')}</td>
                <td>${esc(x.mansione || '')}</td>
                <td>${dataIt(x.data_inizio)}</td>
                <td>${dataIt(x.data_fine)}</td>
                <td style="font-size:12px">${esc(x.email_ruolo || '')}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="empty">Nessuna nomina registrata.</p>'}
    </div>`;
}

/* ── ATTIVITÀ ─────────────────────────────────────────────── */
function tabAttivita() {
  const richieste = scheda.richieste || [];
  const protocolli = scheda.protocolli || [];

  return `
    <div class="sez">
      <h3>Richieste di visita e consulenza — ${richieste.length}</h3>
      ${richieste.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:105px">Data</th><th style="width:210px">Tipologia</th>
            <th style="width:180px">Richiedente</th><th>Testo</th>
            <th style="width:150px">Referente</th><th style="width:105px">Risposta</th>
            <th style="width:100px">Stato</th>
          </tr></thead>
          <tbody>
            ${richieste.map((r) => `
              <tr data-ric="${r.id}" title="Apri la richiesta">
                <td>${dataIt(r.data_richiesta)}</td>
                <td>${esc(r.tipologia_richiesta || '')}</td>
                <td>${esc(r.richiedente || '')}${r.mezzo ? `<span class="cell-sub">${esc(r.mezzo)}</span>` : ''}</td>
                <td><div class="clamp">${esc(r.testo_richiesta || '')}</div>
                    ${r.cantiere || r.indirizzo ? `<span class="cell-sub">${esc([r.cantiere, r.indirizzo, r.comune].filter(Boolean).join(' · '))}</span>` : ''}</td>
                <td>${esc(r.referente || '')}${r.cell_referente ? `<span class="cell-sub">${esc(r.cell_referente)}</span>` : ''}</td>
                <td>${dataIt(r.data_risposta)}</td>
                <td>${r.stato ? `<span class="pill pill-off">${esc(r.stato)}</span>` : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<p class="empty">Nessuna richiesta registrata.</p>'}
    </div>

    <div class="sez">
      <h3>Protocolli collegati — ${protocolli.length}</h3>
      ${protocolli.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:70px">N°</th><th style="width:90px">Direzione</th>
            <th style="width:105px">Data</th><th>Oggetto</th>
            <th style="width:170px">Tipo doc.</th><th style="width:180px">Persona</th>
          </tr></thead>
          <tbody>
            ${protocolli.map((p) => `
              <tr data-prot="${p.id}" class="${p.direzione === 'IN' ? 'row-in' : 'row-out'}${p.annullato ? ' is-annullato' : ''}">
                <td class="num">${p.numero}</td>
                <td><span class="badge badge-${p.direzione.toLowerCase()}">${p.direzione === 'IN' ? 'Entrata' : 'Uscita'}</span></td>
                <td>${dataIt(p.data_prot)}</td>
                <td><div class="clamp">${esc(p.oggetto || '')}</div></td>
                <td>${esc(p.tipo_doc_txt || '')}</td>
                <td>${esc(p.persona || '')}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p style="font-size:12px;color:var(--testo-soft);margin-top:8px">Clicca una riga per aprire il protocollo.</p>`
      : '<p class="empty">Nessun protocollo collegato a questa impresa.</p>'}
    </div>`;
}
