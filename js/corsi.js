/* ============================================================
   FORMAZIONE — corsi, seminari, convegni, conferenze di cantiere.
   Sostituisce l'Access «CORSI - SEMINARI - AGGIORNAMENTI»
   (T_Docenti1/2, T_LettereInc, Iscrizione corsi, T_Corsi_Progetti).

   Il flusso (descritto dall'utente il 01/09/2026):
   1. il corso nasce da una pratica (conferenza autorizzata) o a mano;
   2. anagrafiche: imprese per P.IVA e persone per CF si verificano
      PRIMA di iscrivere (import guidato dal template xlsx — fase 2);
   3. giornate (anche non consecutive) + programma docenti
      → lettere di incarico + registro del corso;
   4. iscritti: persona dall'anagrafica, IMPRESA PROPOSTA dal
      rapporto attivo in persone_imprese alla data del corso e
      salvata come SNAPSHOT sulla riga (l'attestato di un corso
      2024 mostra l'impresa del 2024);
   5. dopo il corso: presenze per giornata con orari, calcolo ore
      contro la % minima → ammesso all'attestato;
   6. attestati con serie propria N/aaaa; il logo blu della Regione
      va SOLO sui corsi riconosciuti (riconosciuto_regione).
   ============================================================ */

import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, apriDrawer, codiceProtocollo, opzioniTendina, scrivi } from './core.js';
import { risolviCartella, caricaByte, leggiByte } from './drive.js';
import { scaricaEml, FIRMA_SEGRETERIA, collegaDoppioClickMail } from './eml.js';
import { ENTE } from './protocollo-testo-mail.js';
import { chiediFirma, scaricaFirmata, firmeDi, etichettaFirma, esitoAvvisi } from './firme.js';
import { caricaTipologie, tipologieAttive, tipologiaDi, schedaVigenteDi, propostaDaTipologia, vistaTipologie, etichettaTipologia, apriPdfDocumento, mandaInFirmaProgetto, mandaInFirmaVerbale, STATI_SCHEDA } from './corsi-tipologie.js';
/* la ricerca in anagrafica sta in un posto solo: la usa anche la
   maschera manuale delle richieste di visita */
import { collegaRicercaPersone } from './ricerca-anagrafica.js';
import { serieVerificabile } from './attestati-verifica.js';
import { datiQuest, sezioneQuest, collegaQuest, cellaSpunta } from './corsi-quest.js';
import { datiTest, sezioneTest, collegaTest } from './corsi-test.js';
import { datiIscr, sezioneIscr, collegaIscr } from './corsi-iscrizioni.js';
import { datiPres, sezionePres, collegaPres, oraRoma } from './corsi-presenze-qr.js';
import { numeriScheda, htmlScheda, collegaScheda, eraAperta, ricordaScheda } from './corsi-scheda.js';
import { datiFascicolo, sezioneFascicoloDrive, collegaFascicoloDrive } from './corsi-fascicolo.js';
/* le regole che decidono un compenso stanno a parte, per essere provabili */
import { forfait, calcolaCorrispettivo, proponiTariffa, variazioneNote } from './corsi-compensi.js';
import { orarioGiornata } from './corsi-orari.js';
import { datiMancantiAttestato, riassuntoMancanti, cfValido } from './corsi-anagrafica.js';
/* gli attestati (generazione, ristampa, invio, revoca, verifica pubblica)
   stanno a parte: corsi-attestati.js (26/09/2026) */
/* promemoria delle lezioni e materiali da condividere (28/09/2026) */
import { datiProm, sezioneProm, sezioneMateriali, collegaProm, GIORNI_PREDEFINITI } from './corsi-promemoria.js';
import { scaricaExcelIscritti } from './corsi-excel.js';
import { chiediDatiAttestato, generaAttestati, ristampaAttestato, inviaAttestatoSingolo, inviaAttestati, revocaAttestato } from './corsi-attestati.js';

/* (18/11/2026, avviso CodeQL) il testo senza tag: si toglie finché ce n'è, poi i < > rimasti */
const senzaTag = (t) => { let s = String(t || ''), prima; do { prima = s; s = s.replace(/<[^>]*>/g, ''); } while (s !== prima); return s.replace(/[<>]/g, ''); };

let corsi = [];
let progetti = [];
let conteggi = {};       // corso_id -> { iscritti, attestati }
let conf = {};
let filtro = 'aperti';

const TIPI = {
  corso: 'Corso', aggiornamento: 'Aggiornamento', seminario: 'Seminario',
  convegno: 'Convegno', tavola_rotonda: 'Tavola rotonda',
  conferenza_cantiere: 'Conferenza di cantiere', altro: 'Altro',
};
const MODALITA = { aula: 'In aula', cantiere: 'In cantiere', impresa: 'In impresa', videoconferenza: 'Videoconferenza', mista: 'Mista' };
const STATI = { bozza: 'Bozza', aperto: 'Aperto', svolto: 'Svolto', chiuso: 'Chiuso', annullato: 'Annullato' };
const TIPI_ATT = { partecipazione: 'Partecipazione', frequenza: 'Regolare frequenza', frequenza_verifica: 'Frequenza + verifica finale' };
const ESITI_ISCR = {
  in_attesa: 'In attesa', presente: 'Presente', presente_online: 'Presente on-line',
  assente: 'Assente', non_presentato: 'Non presentato', annullato: 'Annullato',
  freq_insufficiente: 'Freq. insufficiente', sostituito: 'Sostituito',
};
const QUALITA = { docente: 'Docente', codocente: 'Codocente', relatore: 'Relatore', ospite: 'Ospite', moderatore: 'Moderatore', uditore: 'Uditore' };
/* (13/10/2026, lotto 3) da dove nasce un corso: l'autorizzazione sta nella pratica a monte, non nell'apertura */
const ORIGINI = { progetto_finanziato: 'Progetto finanziato', richiesta_impresa: 'Richiesta di un\'impresa (approvata dal Direttore)', conferenza: 'Conferenza di cantiere', ufficio: 'Iniziativa dell\'ufficio / Commissione' };
const STATI_PROG = { da_fare: 'da fare', pronto: 'pronto per la firma', in_firma: 'in firma', firmato: 'firmato' };
const RUOLI_AZ = ['DIPENDENTE', 'TITOLARE', 'SOCIO', 'PREPOSTO', 'RLS', 'RSPP', 'DATORE DI LAVORO', 'COLLABORATORE', 'ALTRO'];
/* li legge corsi-attestati.js. `conf` la riassegna solo carica(), qui:
   di là si vede sempre il valore corrente (binding vivo, sola lettura) */
export { conf, TIPI_ATT };

async function carica() {
  /* (13/10/2026) il catalogo delle tipologie e le schede formative: se non si leggono la vista resta usabile, e lo dice */
  let tipErr = null;
  try { await caricaTipologie(); } catch (e) { tipErr = e.message; console.warn('tipologie:', e); }
  const [{ data: c }, { data: pr }, { data: cf }, { data: it }] = await Promise.all([
    sb.from('s_corsi').select('*').order('id', { ascending: false }),
    sb.from('s_progetti_formativi').select('*').order('id', { ascending: false }),
    sb.from('s_config').select('chiave, valore').in('chiave',
      ['responsabile_formativo_nome', 'responsabile_formativo_firma_id', 'presidente_nome', 'presidente_firma_id', 'docenza_tariffa_default', 'attestati_verifica_url', 'promemoria_corsi_giorni']),
    sb.from('s_corsi_iscritti').select('corso_id, attestato_numero'),
  ]);
  corsi = c || [];
  progetti = pr || [];
  conf = Object.fromEntries((cf || []).map((r) => [r.chiave, r.valore]));
  conteggi = {};
  for (const r of it || []) {
    conteggi[r.corso_id] = conteggi[r.corso_id] || { iscritti: 0, attestati: 0 };
    conteggi[r.corso_id].iscritti += 1;
    if (r.attestato_numero) conteggi[r.corso_id].attestati += 1;
  }
}

const oreDa = (dalle, alle) => {
  if (!dalle || !alle) return 0;
  const [h1, m1] = String(dalle).split(':').map(Number);
  const [h2, m2] = String(alle).split(':').map(Number);
  return Math.max(0, (h2 * 60 + m2 - h1 * 60 - m1) / 60);
};
const oreGiornata = (g) => oreDa(g.dalle, g.alle) + oreDa(g.dalle2, g.alle2);
const orario = (t) => t ? String(t).slice(0, 5) : '';
/* la fascia di un turno; vuota se non c'è: la compone orarioGiornata */
const fasciaOraria = (dalle, alle) => [orario(dalle), orario(alle)].filter(Boolean).join('–');

/* ══════════ elenco ══════════ */

export async function render() {
  const host = $('#corsi-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  await carica();

  const aperti = corsi.filter((c) => !['chiuso', 'annullato'].includes(c.stato));
  const visibili = corsi.filter((c) =>
    filtro === 'tutti' ? true :
    filtro === 'aperti' ? !['chiuso', 'annullato'].includes(c.stato) :
    ['chiuso', 'annullato'].includes(c.stato));

  const righe = visibili.map((c) => {
    const n = conteggi[c.id] || { iscritti: 0, attestati: 0 };
    return `<tr data-id="${c.id}">
      <td>${c.id}</td>
      <td>${esc(TIPI[c.tipo] || c.tipo)}${c.riconosciuto_regione ? ' <span title="Riconosciuto dalla Regione — logo blu sugli attestati">🔵</span>' : ''}</td>
      <td><strong>${esc(c.titolo)}</strong>${c.progetto_id ? ` <span class="hint">· progetto</span>` : ''}</td>
      <td>${c.data_inizio ? dataIt(c.data_inizio) : '—'}${c.data_fine && c.data_fine !== c.data_inizio ? ` → ${dataIt(c.data_fine)}` : ''}</td>
      <td>${c.durata_ore ?? '—'}</td>
      <td>${n.iscritti}</td>
      <td>${c.rilascio_attestato ? `${n.attestati}/${n.iscritti}` : '—'}</td>
      <td>${esc(STATI[c.stato] || c.stato)}</td>
    </tr>`;
  }).join('');

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <span class="dt-cella dt-ok" style="padding:4px 10px">📚 ${aperti.length} aperti</span>
      <span class="dt-cella dt-ok" style="padding:4px 10px">🗂 ${corsi.length} in tutto</span>
    </div>
    <div class="dt-barra">
      <div class="seg" id="co-f">
        ${[['aperti', 'Aperti'], ['tutti', 'Tutti'], ['chiusi', 'Chiusi']].map(([v, l]) =>
          `<button class="seg-btn ${filtro === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-ghost btn-sm" id="co-tipologie" title="Il catalogo dei corsi e le schede formative">📋 Tipologie e schede</button>
        <button class="btn btn-ghost btn-sm" id="co-progetti">🎯 Progetti finanziati</button>
        <button class="btn btn-primary btn-sm" id="co-nuovo">+ Nuovo corso</button>
      </div>
    </div>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>N°</th><th>Tipo</th><th>Titolo</th><th>Date</th><th>Ore</th><th>Iscritti</th><th>Attestati</th><th>Stato</th></tr></thead>
        <tbody>${righe || '<tr><td colspan="8" class="empty">Nessun corso con questo filtro.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:10px">
      Il corso raccoglie giornate, programma docenti, iscritti e presenze; da qui nascono
      lettere di incarico, registro e attestati. Il logo blu della Regione va <strong>solo</strong>
      sui corsi riconosciuti (🔵). Le conferenze di cantiere aprono il corso dalla loro pratica.
    </p>`;

  $('#co-f').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { filtro = b.dataset.val; render(); }
  });
  $('#co-nuovo').addEventListener('click', () => formCorso(null));
  $('#co-tipologie').addEventListener('click', vistaTipologie);
  $('#co-progetti').addEventListener('click', vistaProgetti);
  host.querySelectorAll('tbody tr[data-id]').forEach((tr) =>
    tr.addEventListener('click', () => apriCorso(Number(tr.dataset.id))));
}

/* ══════════ nuovo / modifica corso ══════════ */

function formCorso(c, prefill = {}) {
  const v = { ...(c || {}), ...prefill };
  const sel = (id, val, opzioni) =>
    `<select id="fc-${id}">${Object.entries(opzioni).map(([k, l]) =>
      `<option value="${k}" ${val === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  /* (13/10/2026, lotto 2) la TIPOLOGIA: sul nuovo propone ore, soglia, test, questionario, attestato,
     normativa, validità e congela la scheda formativa vigente; sul corso esistente mostra il valore salvato */
  const tipOpz = tipologieAttive();
  const tipCorrente = v.tipologia_id ? tipologiaDi(v.tipologia_id) : null;
  const tipHtml = `<select id="fc-tipologia"><option value="">— nessuna (corso fuori catalogo) —</option>${tipOpz.map((x) =>
      `<option value="${x.id}" ${v.tipologia_id === x.id ? 'selected' : ''}>${esc(x.titolo)}${x.ore_minime ? ` (${x.ore_minime} h)` : ''}</option>`).join('')}${
      v.tipologia_id && !tipOpz.some((x) => x.id === v.tipologia_id) ? `<option value="${v.tipologia_id}" selected>${esc(tipCorrente?.titolo || `tipologia ${v.tipologia_id}`)} (com'è scritto)</option>` : ''}</select>`;
  apriDrawer(c ? `Corso n° ${c.id} — dati` : 'Nuovo corso', '', `
    <div class="field"><label>Tipologia di corso (catalogo)</label>${tipHtml}
      <p class="hint" id="fc-tip-nota" style="margin:2px 0 0">${c?.id ? esc(senzaTag(etichettaTipologia(c))) : 'Scegliendola, i campi qui sotto si propongono dal catalogo e il corso congela la scheda formativa vigente.'}</p></div>
    <div class="field"><label>Titolo *</label><input id="fc-titolo" value="${esc(v.titolo || '')}"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Tipo</label>${sel('tipo', v.tipo || 'corso', TIPI)}</div>
      <div class="field"><label>Modalità</label>${sel('modalita', v.modalita || 'aula', MODALITA)}</div>
      <div class="field"><label>Data inizio</label><input type="date" id="fc-inizio" value="${v.data_inizio || ''}"></div>
      <div class="field"><label>Data fine</label><input type="date" id="fc-fine" value="${v.data_fine || ''}"></div>
      <div class="field"><label>Durata ore</label><input type="number" step="0.5" id="fc-ore" value="${v.durata_ore ?? ''}"></div>
      <div class="field"><label>% frequenza minima</label><input type="number" id="fc-freqmin" value="${v.perc_freq_min ?? 90}"></div>
    </div>
    <div class="field"><label>Sede</label><input id="fc-sede" value="${esc(v.sede || '')}"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Attestato</label>${sel('tipoatt', v.tipo_attestato || 'frequenza', TIPI_ATT)}</div>
      <div class="field"><label>Progetto finanziato</label>
        <select id="fc-progetto"><option value="">— nessuno —</option>${progetti.map((p) =>
          `<option value="${p.id}" ${v.progetto_id === p.id ? 'selected' : ''}>${esc(p.titolo.slice(0, 60))}</option>`).join('')}</select></div>
    </div>
    <div style="display:flex;gap:16px;flex-wrap:wrap;margin:4px 0 8px">
      <label><input type="checkbox" id="fc-rilascio" ${v.rilascio_attestato !== false ? 'checked' : ''}> Rilascia attestati</label>
      <label><input type="checkbox" id="fc-regione" ${v.riconosciuto_regione ? 'checked' : ''}> 🔵 Riconosciuto Regione (logo blu)</label>
      <label><input type="checkbox" id="fc-test" ${v.test_previsto ? 'checked' : ''}> Test finale</label>
      <label><input type="checkbox" id="fc-quest" ${v.questionario_previsto ? 'checked' : ''}> Questionario gradimento</label>
      <label title="Le firme di presenza degli allievi dal portale, inquadrando il QR del corso (lotto 4)"><input type="checkbox" id="fc-qr" ${v.firme_qr ? 'checked' : ''}> Firme di presenza dal QR</label>
    </div>
    <div class="field"><label>Valido per (testo sull'attestato)</label>
      <textarea id="fc-validita" rows="2">${esc(c?.id ? (v.validita_txt || '') : (v.validita_txt || (v.tipo === 'conferenza_cantiere' ? 'Informazione' : '')))}</textarea></div>
    <div class="field"><label>Normativa di riferimento</label>
      <input id="fc-normativa" value="${esc(c?.id ? (v.normativa || '') : (v.normativa || 'D.Lgs. 09 aprile 2008 n. 81 (Testo Unico Sicurezza)'))}"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
      <div class="field"><label>Referente</label><input id="fc-refnome" value="${esc(v.referente_nome || '')}"></div>
      <div class="field"><label>Email referente</label><input id="fc-refemail" data-mail="1" data-mail-chi="${esc(v.referente_nome || '')}" value="${esc(v.referente_email || '')}"></div>
      <div class="field"><label>Tel. referente</label><input id="fc-reftel" value="${esc(v.referente_tel || '')}"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
      <div class="field"><label>Da dove nasce (chi lo autorizza)</label>
        <select id="fc-origine"><option value="">— non indicato —</option>${Object.entries(ORIGINI).map(([k, l]) => `<option value="${k}" ${v.origine_tipo === k ? 'selected' : ''}>${l}</option>`).join('')}${v.origine_tipo && !ORIGINI[v.origine_tipo] ? `<option value="${esc(v.origine_tipo)}" selected>${esc(v.origine_tipo)} (com'è scritto)</option>` : ''}</select></div>
      <div class="field"><label>Riferimento (pratica, progetto, nota)</label><input id="fc-origine-rif" value="${esc(v.origine_rif || '')}" placeholder="es. consulenza n° 3, progetto SPISAL 2026"></div>
      <div class="field"><label>Codice Socrate (ufficio corsi)</label><input id="fc-socrate" value="${esc(v.codice_socrate || '')}" placeholder="se inserito anche lì"></div>
    </div>
    <div id="fc-formativa-wrap" style="margin:0 0 8px;${(v.tipo || 'corso') === 'conferenza_cantiere' ? '' : 'display:none'}">
      <label title="Una conferenza formativa vuole il fascicolo pieno e rilascia crediti; altrimenti è come un convegno, solo registro (deciso dall'utente il 13/10/2026)"><input type="checkbox" id="fc-formativa" ${v.formativa ? 'checked' : ''}> Conferenza <strong>formativa</strong> (fascicolo pieno e crediti; altrimenti solo registro)</label></div>
    <div class="field"><label>Note</label><textarea id="fc-note" rows="2">${esc(v.note || '')}</textarea></div>
    <p class="hint" style="margin:6px 0">Responsabile del progetto formativo: <strong>${esc(conf.responsabile_formativo_nome || '—')}</strong>
      · rappresentante legale: <strong>${esc(conf.presidente_nome || '—')}</strong> (si congelano sul corso alla creazione).</p>
    <button class="btn btn-primary" id="fc-salva" style="margin-top:8px">${c ? 'Salva' : 'Crea il corso'}</button>`);

  collegaDoppioClickMail($('#drawer-body'));

  $('#fc-tipo').addEventListener('change', () => { const w = $('#fc-formativa-wrap'); if (w) w.style.display = $('#fc-tipo').value === 'conferenza_cantiere' ? '' : 'none'; });
  $('#fc-tipologia').addEventListener('change', () => {
    const tp = tipologiaDi(Number($('#fc-tipologia').value));
    const nota = $('#fc-tip-nota');
    if (!tp) { if (nota) nota.textContent = 'Nessuna tipologia: corso fuori catalogo (convegno, seminario, altro).'; return; }
    const vig = schedaVigenteDi(tp.id);
    if (nota) nota.textContent = vig ? `Scheda formativa vigente: v${vig.versione} (firmata il ${dataIt(vig.firmata_il)}): il corso la congela.` : 'Questa tipologia non ha ancora una scheda formativa firmata: il corso nasce lo stesso, ma per il fascicolo serve.';
    /* i predefiniti valgono sul NUOVO; su un corso esistente non si tocca niente (regola del 04/10/2026) */
    if (c?.id) return;
    const p = propostaDaTipologia(tp);
    if (!$('#fc-titolo').value.trim()) $('#fc-titolo').value = tp.titolo;
    if (p.durata_ore != null) $('#fc-ore').value = p.durata_ore;
    $('#fc-freqmin').value = p.perc_freq_min;
    $('#fc-test').checked = p.test_previsto; $('#fc-quest').checked = p.questionario_previsto; $('#fc-qr').checked = p.firme_qr;
    if (TIPI_ATT[p.tipo_attestato]) $('#fc-tipoatt').value = p.tipo_attestato;
    if (p.normativa) $('#fc-normativa').value = p.normativa;
    if (p.validita_txt) $('#fc-validita').value = p.validita_txt;
  });

  $('#fc-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const titolo = $('#fc-titolo').value.trim();
    if (!titolo) return toast('Serve il titolo.', 'err');
    if (!c && !$('#fc-inizio').value) return toast('Serve la data di inizio: un corso ha sempre almeno una giornata.', 'err');
    attendi(btn, true);
    const dati = {
      titolo,
      tipo: $('#fc-tipo').value,
      modalita: $('#fc-modalita').value,
      data_inizio: $('#fc-inizio').value || null,
      data_fine: $('#fc-fine').value || $('#fc-inizio').value || null,
      anno_formativo: $('#fc-inizio').value ? Number($('#fc-inizio').value.slice(0, 4)) : null,
      durata_ore: $('#fc-ore').value ? Number($('#fc-ore').value) : null,
      perc_freq_min: $('#fc-freqmin').value ? Number($('#fc-freqmin').value) : 90,
      sede: $('#fc-sede').value.trim() || null,
      tipo_attestato: $('#fc-tipoatt').value,
      progetto_id: $('#fc-progetto').value ? Number($('#fc-progetto').value) : null,
      rilascio_attestato: $('#fc-rilascio').checked,
      riconosciuto_regione: $('#fc-regione').checked,
      test_previsto: $('#fc-test').checked,
      questionario_previsto: $('#fc-quest').checked,
      firme_qr: $('#fc-qr').checked,
      tipologia_id: $('#fc-tipologia').value ? Number($('#fc-tipologia').value) : null,
      origine_tipo: $('#fc-origine').value || null,
      origine_rif: $('#fc-origine-rif').value.trim() || null,
      codice_socrate: $('#fc-socrate').value.trim() || null,
      formativa: $('#fc-tipo').value === 'conferenza_cantiere' ? $('#fc-formativa').checked : null,
      validita_txt: $('#fc-validita').value.trim() || null,
      normativa: $('#fc-normativa').value.trim() || null,
      referente_nome: $('#fc-refnome').value.trim() || null,
      referente_email: $('#fc-refemail').value.trim() || null,
      referente_tel: $('#fc-reftel').value.trim() || null,
      note: $('#fc-note').value.trim() || null,
      aggiornato_da: state.email,
      updated_at: new Date().toISOString(),
    };
    let id = c?.id;
    if (c) {
      const { error } = await sb.from('s_corsi').update(dati).eq('id', c.id);
      if (error) { attendi(btn, false); return toast(error.message, 'err'); }
    } else {
      Object.assign(dati, {
        /* la versione vigente della scheda formativa si congela sull'edizione (lotto 2) */
        scheda_formativa_id: dati.tipologia_id ? (schedaVigenteDi(dati.tipologia_id)?.id || null) : null,
        responsabile_formativo: conf.responsabile_formativo_nome || null,
        rappresentante_legale: conf.presidente_nome || null,
        impresa_id: prefill.impresa_id || null,
        impresa_txt: prefill.impresa_txt || null,
        conferenza_id: prefill.conferenza_id || null,
        stato: 'aperto',
        /* un corso nuovo nasce col promemoria acceso (28/09/2026): si
           cambia o si spegne dalla scheda, sezione «Promemoria» */
        promemoria_giorni: Number(conf.promemoria_corsi_giorni) || GIORNI_PREDEFINITI,
      });
      const { data: nuovo, error } = await sb.from('s_corsi').insert(dati).select('id').single();
      if (error) { attendi(btn, false); return toast(error.message, 'err'); }
      id = nuovo.id;
      // prima giornata dal calendario, se le date ci sono
      if (dati.data_inizio) {
        await scrivi(sb.from('s_corsi_giornate').insert({ corso_id: id, data: dati.data_inizio, sede: dati.sede }), 's_corsi_giornate: riga non inserita');
      }
      /* ⚠️ Una conferenza di cantiere nasce già col modulo da mandare
         (regola dell'utente, 19/09/2026): finché le iscrizioni restavano da
         aprire a mano, il giro non era finito e restava buono il vecchio
         modulo su GitHub. NON in vetrina: la conferenza è di una singola
         impresa, il link va al suo referente, non al pubblico. */
      if (dati.conferenza_id) await apriIscrizioniPerConferenza(id);
    }
    attendi(btn, false);
    toast(c ? 'Corso aggiornato.' : 'Corso creato.', 'ok');
    await render();
    apriCorso(id);
  });
}

/* Chiamata dalla pratica di conferenza (conferenze.js). */
export async function nuovoCorsoDaConferenza(p) {
  await carica();
  const esiste = corsi.find((c) => c.conferenza_id === p.id);
  if (esiste) return apriCorso(esiste.id);
  formCorso(null, {
    titolo: `Conferenza di Cantiere "${p.ragione_sociale || ''}"`,
    tipo: 'conferenza_cantiere',
    modalita: 'cantiere',
    data_inizio: p.data_conferenza || '',
    data_fine: p.data_conferenza || '',
    durata_ore: p.ore || 2,
    sede: ['c/o cantiere di', p.ind_cantiere, p.comune_cantiere ? `a ${p.comune_cantiere}` : null].filter(Boolean).join(' ') || null,
    validita_txt: 'Informazione',
    referente_nome: [p.ref_titolo, p.ref_nome, p.ref_cognome].filter(Boolean).join(' ') || null,
    referente_tel: p.ref_tel || null,
    referente_email: p.email || null,
    impresa_id: p.impresa_id || null,
    impresa_txt: p.ragione_sociale || null,
    conferenza_id: p.id,
  });
}

/* Le iscrizioni si chiudono quando il corso non le vuole più: si aggiorna la
   copia sul portale, altrimenti il modulo resta aperto là fuori. */
async function chiudiIscrizioniSeServe(corsoId) {
  try {
    const { error } = await sb.rpc('iscr_chiudi', { p_corso_id: corsoId });
    if (error) throw error;
    const { data, error: e2 } = await sb.functions.invoke('questionari-pubblica', {
      body: { cosa: 'iscrizione', corso_id: corsoId },
    });
    if (e2 || data?.status !== 'ok') {
      toast('Iscrizioni chiuse, ma sul portale il modulo risulta ancora aperto: usa «Aggiorna sul portale».', 'err');
      return;
    }
    toast('Iscrizioni chiuse anche sul portale.', 'ok');
  } catch (err) {
    toast(`Iscrizioni non chiuse (${err.message}): chiudile dalla scheda.`, 'err');
  }
}

/* ── il modulo d'iscrizione di una conferenza, pronto alla nascita ────────
   Un errore qui non deve impedire la creazione del corso: le iscrizioni si
   possono sempre aprire a mano dalla scheda, e dirlo è meglio che bloccare. */
async function apriIscrizioniPerConferenza(corsoId) {
  try {
    const { error } = await sb.rpc('iscr_apri', {
      p_corso_id: corsoId, p_pubblico: false, p_posti: null, p_chiuso_il: null,
    });
    if (error) throw error;
    const { data, error: e2 } = await sb.functions.invoke('questionari-pubblica', {
      body: { cosa: 'iscrizione', corso_id: corsoId },
    });
    if (e2 || data?.status !== 'ok') {
      toast('Iscrizioni aperte, ma il modulo non è ancora sul portale: riprova con «Aggiorna sul portale».', 'err');
      return;
    }
    toast('Iscrizioni aperte: il modulo da mandare all\u2019impresa è pronto.', 'ok');
  } catch (err) {
    toast(`Iscrizioni non aperte (${err.message}): puoi aprirle dalla scheda del corso.`, 'err');
  }
}

/* ══════════ dettaglio corso ══════════ */

export async function apriCorso(id, scheda) {
  const c = corsi.find((x) => x.id === id);
  if (!c) return;
  const [{ data: giornate }, { data: interventi }, { data: iscritti }, { data: incarichi }] = await Promise.all([
    sb.from('s_corsi_giornate').select('*').eq('corso_id', id).order('data'),
    sb.from('s_corsi_interventi').select('*').eq('corso_id', id).order('ordine', { ascending: true, nullsFirst: false }).order('id'),
    sb.from('s_corsi_iscritti').select('*').eq('corso_id', id).order('nominativo'),
    sb.from('s_corsi_incarichi').select('*').eq('corso_id', id).order('id'),
  ]);
  /* la firma del Presidente sulle lettere di incarico (04/10/2026) */
  /* (lotto 3) il verbale di verifica più recente e le firme di progetto e verbale */
  let verbale = null, firmaProg = null, firmaVerb = null;
  try {
    const { data: vv } = await sb.from('s_corsi_verbali_verifica').select('*').eq('corso_id', c.id).order('versione', { ascending: false }).limit(1);
    verbale = vv?.[0] || null;
    firmaProg = (await firmeDi('progetto_formativo', [`progetto:${c.id}`])).get(`progetto:${c.id}`) || null;
    if (verbale) firmaVerb = (await firmeDi('verbale_verifica', [`verbale:${verbale.id}`])).get(`verbale:${verbale.id}`) || null;
  } catch (e) { console.warn('fascicolo:', e); }
  let firmeInc = new Map(), firmeErr = null;
  try { firmeInc = await firmeDi('incarico_docenza', (incarichi || []).map((k) => `docenza:${k.id}`)); }
  catch (e) { firmeErr = e.message; }
  const gIds = (giornate || []).map((g) => g.id);
  let pres = [];
  if (gIds.length) {
    const { data } = await sb.from('s_corsi_presenze').select('*').in('giornata_id', gIds);
    pres = data || [];
  }

  /* dove finisce il compenso di ogni riga: per un TECNICO nel riepilogo
     attività da fatturare (s_prestazioni), per un ESTERNO nella sua
     fattura, che poi entra nel mandato all'Amministrazione */
  const kIds = (incarichi || []).map((k) => k.id);
  let prestDi = {}; let fattDi = {};
  if (kIds.length) {
    const [{ data: pp }, { data: ff }] = await Promise.all([
      sb.from('s_prestazioni').select('corso_incarico_id, tecnico_nome, importo, fattura_id').in('corso_incarico_id', kIds),
      sb.from('s_fatture_tecnici').select('id, corso_incarico_id, numero, stato, importo').in('corso_incarico_id', kIds),
    ]);
    for (const r of pp || []) prestDi[r.corso_incarico_id] = r;
    for (const r of ff || []) fattDi[r.corso_incarico_id] = r;
  }

  /* ── i dati che servono per l'attestato (21/09/2026) ──
     Si leggono QUI, non al momento di generare gli attestati: il senso
     della richiesta dell'utente e' accorgersene mentre il corsista lo
     si iscrive, quando il dato si puo' ancora chiedere. */
  const pIds = [...new Set((iscritti || []).map((i) => i.persona_id).filter(Boolean))];
  const anagDi = {};
  if (pIds.length) {
    const { data: pp } = await sb.from('persone')
      .select('persona_id, cf, data_nascita, comune_nascita, email, email2').in('persona_id', pIds);
    for (const x of pp || []) anagDi[x.persona_id] = x;
  }
  /* l'indirizzo dell'impresa serve alla mail che chiede i dati */
  const impIds = [...new Set((iscritti || []).map((i) => i.impresa_id).filter(Boolean))];
  /* (03/12/2026, controllo di coerenza) la colonna è impresa_email_ref: «email» in imprese non esiste, la lettura
     falliva in silenzio e la mail che chiede i dati non trovava mai l'indirizzo dell'impresa. Ora l'errore si dice. */
  const impDi = {};
  if (impIds.length) {
    const { data: ii, error: eImp } = await sb.from('imprese').select('impresa_id, email:impresa_email_ref').in('impresa_id', impIds);
    if (eImp) toast('Non sono riuscito a leggere gli indirizzi delle imprese: ' + eImp.message, 'err');
    for (const x of ii || []) impDi[x.impresa_id] = x;
  }
  const esitoDati = {};
  for (const i of iscritti || []) esitoDati[i.id] = datiMancantiAttestato(i, anagDi[i.persona_id] || null, c);
  /* ⚠️ Si avvisa solo su chi l'attestato NON ce l'ha ancora, e solo se il
     corso ne rilascia uno: su un attestato già emesso non c'è più niente
     da chiedere, e riempire di rosso i corsi chiusi vorrebbe solo dire
     insegnare a non guardare il rosso. Sullo storico la differenza è
     grossa: 818 iscritti senza codice fiscale, ma 344 ancora da attestare. */
  const daAttestare = (i) => (c.rilascio_attestato !== false) && !i.attestato_numero;
  const incompleti = (iscritti || []).filter((i) => daAttestare(i) && esitoDati[i.id].mancanti.length);
  const daCopiare = (iscritti || []).filter((i) => daAttestare(i) && esitoDati[i.id].recuperabili.length);
  /* (07/12/2026, chiesto dall'utente sul convegno ITL) anche quando il corso
     NON rilascia attestati il controllo si vede, in grigio: la decisione di
     dare l'attestato arriva spesso dopo le iscrizioni, e i dati si chiedono
     meglio mentre si conferma che a convegno finito */
  const senzaRilascio = c.rilascio_attestato === false;
  const mancherebbero = senzaRilascio ? (iscritti || []).filter((i) => !i.attestato_numero && esitoDati[i.id].mancanti.length) : [];

  const quest = await datiQuest(c);
  const test = await datiTest(c);
  const iscr = await datiIscr(c);
  /* (lotto 4) le firme di presenza dal QR: link del corso e firme arrivate */
  const presQr = await datiPres(c);
  /* (lotto 6) lo stato del fascicolo, calcolato dal database, e i depositi su Drive */
  const fasc = await datiFascicolo(c);
  const prom = await datiProm(c);

  const oreTot = c.durata_ore || (giornate || []).reduce((s, g) => s + oreGiornata(g), 0);
  const conAttestato = (iscritti || []).filter((i) => i.attestato_numero).length;

  const rigaG = (g) => `<tr data-g="${g.id}">
    <td>${dataIt(g.data)}</td>
    <td>${orarioGiornata(g, fasciaOraria)}</td>
    <td>${esc([g.sede, g.aula].filter(Boolean).join(' · ') || '—')}</td>
    <td style="white-space:nowrap"><a href="#" data-mod-g="${g.id}">modifica</a> · <a href="#" data-del-g="${g.id}">elimina</a></td>
  </tr>`;

  const rigaI = (i) => `<tr data-int="${i.id}">
    <td>${esc(QUALITA[i.qualita] || i.qualita)}</td>
    <td><strong>${esc(i.nominativo)}</strong></td>
    <td>${esc(i.argomenti || i.materia || '—')}</td>
    <td>${[orario(i.dalle), orario(i.alle)].filter(Boolean).join('–') || '—'}</td>
    <td style="white-space:nowrap"><a href="#" data-mod-int="${i.id}">modifica</a> · <a href="#" data-del-int="${i.id}">elimina</a></td>
  </tr>`;

  const rigaIscr = (i) => {
    const okFreq = i.perc_frequenza != null ? i.perc_frequenza >= (c.perc_freq_min || 90) : null;
    /* ⚠️ in rosso quello che manca per l'attestato: senza, il certificato
       esce con «—» al posto del dato, e se ne accorge chi lo riceve */
    const e = (daAttestare(i) && esitoDati[i.id]) || { mancanti: [], daCompletare: [], recuperabili: [] };
    const eGrigio = senzaRilascio && !i.attestato_numero ? esitoDati[i.id] : null;
    /* (09/12/2026, dal convegno ITL) senza scheda in anagrafica il controllo
       non sa niente della nascita, e «manca data e luogo di nascita» manda a
       chiedere un dato che il codice fiscale contiene già: si dice com'è
       (non è in anagrafica) e si offre di crearla. */
    const senzaScheda = !i.persona_id && !i.attestato_numero && (i.iscrizione_id || cfValido(i.cf));
    const avviso = senzaScheda
      ? `<br><span class="dt-cella dt-scaduto" style="padding:1px 6px" title="${cfValido(i.cf)
          ? 'Creando la scheda, data e luogo di nascita si ricavano dal codice fiscale'
          : 'Senza scheda in anagrafica data e luogo di nascita non si conoscono'}">non è in anagrafica</span>
         <a href="#" data-crea-anag="${i.id}" title="Crea la sua scheda coi dati del modulo d’iscrizione (o aggancia quella che ha lo stesso codice fiscale), col rapporto con l’impresa">➕ crea l’anagrafica</a>`
      : e.mancanti.length
      ? `<br><span class="dt-cella dt-scaduto" style="padding:1px 6px" title="Senza questi dati l&rsquo;attestato esce incompleto">⚠ manca: ${esc(riassuntoMancanti(e))}</span>`
      : eGrigio?.mancanti.length
        ? `<br><span class="dt-cella dt-senzadata" style="padding:1px 6px" title="Il corso non rilascia attestati: se si decidesse di rilasciarli, questi dati mancherebbero">per l&rsquo;attestato mancherebbe: ${esc(riassuntoMancanti(eGrigio))}</span>`
      : e.recuperabili.length
        ? `<br><span class="dt-cella dt-senzadata" style="padding:1px 6px" title="Il dato c&rsquo;è in anagrafica ma non su questa riga: si copia, non si chiede">${esc(e.recuperabili.map((x) => x.etichetta.toLowerCase()).join(', '))} da copiare</span>`
        : '';
    return `<tr data-iscr="${i.id}"${e.mancanti.length ? ' style="background:#fff6f4"' : ''}>
      <td><strong>${esc(i.nominativo)}</strong>${i.cf ? `<br><span class="hint">${esc(i.cf)}</span>` : ''}${avviso}</td>
      <td>${esc(i.impresa_txt || '—')}${i.ruolo ? `<br><span class="hint">${esc([i.ruolo, i.mansione].filter(Boolean).join(' · '))}</span>` : ''}</td>
      <td>${esc(ESITI_ISCR[i.esito] || i.esito)}</td>
      <td>${i.ore_frequentate != null ? `${i.ore_frequentate}h` : '—'}${i.perc_frequenza != null
        ? ` <span class="dt-cella ${okFreq ? 'dt-ok' : 'dt-scaduto'}" style="padding:1px 6px">${Math.round(i.perc_frequenza)}%</span>` : ''}</td>
      <td>${esc(i.valutazione || '—')}</td>
      <td>${c.quest_codice ? cellaSpunta(i) : '—'}</td>
      <td>${i.attestato_numero ? esc(i.attestato_numero) : '—'}${i.attestato_revocato_il ? '<br><span class="dt-cella dt-scaduto" style="padding:1px 6px">revocato</span>' : ''}</td>
      <td style="white-space:nowrap"><a href="#" data-pres="${i.id}">presenze</a> · <a href="#" data-mod-iscr="${i.id}">modifica</a>${i.attestato_numero ? ` · <a href="#" data-rist="${i.id}" title="Ristampa l'attestato col suo numero (storico compreso), sul modello standard">🖨 attestato</a> · <a href="#" data-invia="${i.id}" title="Prepara una bozza mail con l'attestato in allegato">✉️ invia</a>` : ''}${serieVerificabile(i.attestato_numero) && !i.attestato_revocato_il ? ` · <a href="#" data-revoca="${i.id}" title="Revoca: la pagina pubblica di verifica lo mostrerà come revocato">revoca</a>` : ''} · <a href="#" data-del-iscr="${i.id}">togli</a></td>
    </tr>`;
  };

  /* la cella dice dove sta andando il compenso, e non lo indovina:
     mostra la prestazione o la fattura che ci sono davvero */
  const destinoCompenso = (k, prest, fatt) => {
    if (prest) return `<span class="hint">riepilogo tecnico${prest.fattura_id ? ` · fatt. n° ${prest.fattura_id}` : ''}</span>`;
    if (fatt) return `<a href="#" data-fatt-inc="${k.id}" data-fatt-id="${fatt.id}">fatt. ${esc(fatt.numero || `n° ${fatt.id}`)}</a> <span class="hint">${esc(fatt.stato)}</span>`;
    return `<a href="#" data-fatt-inc="${k.id}">💶 registra fattura</a>`;
  };

  const rigaInc = (k) => `<tr>
    <td><strong>${esc(k.nominativo)}</strong></td>
    <td>${esc(QUALITA[k.qualita] || k.qualita || 'Docente')}</td>
    <td>${k.ore ?? '—'}</td>
    <td>${k.tariffa_oraria != null ? `€ ${k.tariffa_oraria}` : (forfait(k) ? '<span class="hint">forfait</span>' : '—')}</td>
    <td>${k.corrispettivo != null ? `€ ${Number(k.corrispettivo).toFixed(2)}` : '—'}</td>
    <td>${k.protocollo_out_id ? '✓ prot.' : (k.data_incarico ? dataIt(k.data_incarico) : '—')}${firmeErr ? ' <span class="hint" title="' + esc(firmeErr) + '">⚠ firma non letta</span>' : (firmeInc.get(`docenza:${k.id}`) ? '<br>' + etichettaFirma(firmeInc.get(`docenza:${k.id}`)) : '')}</td>
    <td>${destinoCompenso(k, prestDi[k.id], fattDi[k.id])}</td>
    <td style="white-space:nowrap"><a href="#" data-mod-inc="${k.id}">modifica</a> · <a href="#" data-lett-inc="${k.id}">${(() => { const f = firmeInc.get(`docenza:${k.id}`); return f?.stato === 'firmata' ? '📨 mail con la lettera firmata' : f?.stato === 'in_attesa' ? '📄 rigenera la lettera' : k.protocollo_out_id ? '📄 lettera al Presidente' : '📄 lettera da firmare'; })()}</a> · <a href="#" data-del-inc="${k.id}">elimina</a></td>
  </tr>`;

  /* (18/11/2026) la scheda a linguette: ogni parte è la stessa di prima, solo divisa */
  const apertura = !eraAperta(c.id, $('#drawer').classList.contains('hidden'));
  if (scheda) ricordaScheda(scheda);
  const numeri = numeriScheda({ c, iscritti, firme: presQr.firme, coda: iscr.coda, prove: test.prove });
  const parti = {
    riepilogo: `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <span class="dt-cella dt-ok" style="padding:2px 8px">${esc(STATI[c.stato] || c.stato)}</span>
      ${c.riconosciuto_regione ? '<span class="dt-cella dt-ok" style="padding:2px 8px">🔵 riconosciuto Regione</span>' : ''}
      <span class="dt-cella" style="padding:2px 8px">${oreTot || '?'} ore · freq. min ${c.perc_freq_min}%</span>
      <span class="dt-cella" style="padding:2px 8px">${(iscritti || []).length} iscritti${c.rilascio_attestato ? ` · ${conAttestato} attestati` : ''}</span>
      ${c.conferenza_id ? `<span class="dt-cella" style="padding:2px 8px">da conferenza #${c.conferenza_id}</span>` : ''}
      ${c.progetto_id ? `<span class="dt-cella" style="padding:2px 8px">🎯 ${esc((progetti.find((p) => p.id === c.progetto_id) || {}).titolo || 'progetto').slice(0, 40)}</span>` : ''}
    </div>
    <div class="dt-doc-riga">
      <strong>${dataIt(c.data_inizio) || 'date da fissare'}${c.data_fine && c.data_fine !== c.data_inizio ? ` → ${dataIt(c.data_fine)}` : ''}</strong>
      ${c.sede ? ` — ${esc(c.sede)}` : ''}
      · attestato: ${esc(TIPI_ATT[c.tipo_attestato])}
      · resp. formativo: ${esc(c.responsabile_formativo || conf.responsabile_formativo_nome || '—')}
      ${c.tipologia_id ? `<br>📋 tipologia: ${etichettaTipologia(c)}` : ''}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 4px">
      <button class="btn btn-ghost btn-sm" id="co-dati">✏️ Dati del corso</button>
      <div class="field" style="margin:0"><select id="co-stato">${Object.entries(STATI).map(([k, l]) =>
        `<option value="${k}" ${c.stato === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>

    <hr style="margin:12px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">📅 Giornate <span class="hint">(anche non consecutive)</span></h4>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Data</th><th>Orario</th><th>Sede · aula</th><th></th></tr></thead>
      <tbody>${(giornate || []).map(rigaG).join('') || '<tr><td colspan="4" class="empty">Nessuna giornata.</td></tr>'}</tbody>
    </table></div>
    <button class="btn btn-ghost btn-sm" id="co-addg" style="margin-top:6px">+ Giornata</button>

    ${sezioneProm(c, giornate || [], iscritti || [], prom)}
`,
    docenti: `
    <hr style="margin:12px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">🎙 Programma e docenti</h4>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Qualità</th><th>Nominativo</th><th>Argomenti</th><th>Orario</th><th></th></tr></thead>
      <tbody>${(interventi || []).map(rigaI).join('') || '<tr><td colspan="5" class="empty">Programma da definire.</td></tr>'}</tbody>
    </table></div>
    <button class="btn btn-ghost btn-sm" id="co-addint" style="margin-top:6px">+ Intervento / docente</button>

    <hr style="margin:12px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">💼 Incarichi di docenza e compensi</h4>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Nominativo</th><th>Qualità</th><th>Ore</th><th>Tariffa</th><th>Corrispettivo</th><th>Data</th><th>Pagamento</th><th></th></tr></thead>
      <tbody>${(incarichi || []).map(rigaInc).join('') || '<tr><td colspan="8" class="empty">Nessun incarico.</td></tr>'}</tbody>
    </table></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
      <button class="btn btn-ghost btn-sm" id="co-geninc">⚙ Proponi incarichi dai docenti del programma</button>
      <button class="btn btn-ghost btn-sm" id="co-addinc">+ Incarico / compenso</button>
    </div>
    <p class="hint" style="margin-top:4px">La proposta è solo una proposta: <strong>ore, tariffa e corrispettivo si correggono</strong> con «modifica».
      Per un relatore ospite o un moderatore si aggiunge una riga a mano, anche con <strong>compenso forfettario</strong>
      (corrispettivo senza ore né tariffa oraria).<br>
      <strong>Dove finisce il compenso:</strong> per un <strong>tecnico dell'ente</strong> entra da sé nel riepilogo attività da fatturare
      del suo mese (scheda «Incarichi e fatture tecnici»); per un <strong>esterno</strong> si registra qui la fattura che manda,
      e da lì entra nel <strong>mandato all'Amministrazione</strong> come tutte le altre.</p>
`,
    iscritti: `
    <hr style="margin:12px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">👥 Iscritti</h4>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Partecipante</th><th>Impresa (al corso)</th><th>Esito</th><th>Frequenza</th><th>Test</th><th>Quest.</th><th>Attestato</th><th></th></tr></thead>
      <tbody>${(iscritti || []).map(rigaIscr).join('') || '<tr><td colspan="8" class="empty">Nessun iscritto.</td></tr>'}</tbody>
    </table></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
      <button class="btn btn-ghost btn-sm" id="co-addiscr">+ Iscrivi dall'anagrafica</button>
      <button class="btn btn-ghost btn-sm" id="co-tuttipresenti" title="Segna presenti tutti gli iscritti, in tutte le giornate, con gli orari previsti: poi togli la presenza a chi non c'era dalla sua scheda «presenze»">✅ Segna tutti presenti</button>
      <button class="btn btn-ghost btn-sm" id="co-calcola">🧮 Calcola frequenze dalle presenze</button>
      <button class="btn btn-ghost btn-sm" id="co-excel-iscritti">📊 Scarica Excel iscritti</button>
    </div>
    ${senzaRilascio && (iscritti || []).length ? `<p class="hint" style="margin:6px 0 0">Il corso non rilascia attestati («Rilascia attestati» è spento).
      ${mancherebbero.length
        ? `Se si decidesse di rilasciarli, a <strong>${mancherebbero.length} ${mancherebbero.length === 1 ? 'iscritto mancherebbe' : 'iscritti mancherebbero'}</strong> qualche dato: è segnato in grigio sotto il nome.`
        : 'Se si decidesse di rilasciarli, gli iscritti hanno già tutti i dati che vanno sull&rsquo;attestato.'}</p>` : ''}
    ${daCopiare.length ? `<div class="dt-doc-riga" style="margin-top:8px"><strong>${daCopiare.length} ${daCopiare.length === 1 ? 'iscritto ha' : 'iscritti hanno'} un dato già in anagrafica</strong>
      che non è finito sulla riga del corso (tipicamente il codice fiscale). Non c'è niente da chiedere a nessuno:
      <button class="btn btn-ghost btn-sm" id="co-copia-dati" style="margin-left:6px">⤵️ Copia dall'anagrafica</button></div>` : ''}
    ${incompleti.length ? `<div class="dt-doc-riga" style="margin-top:8px;border-left:3px solid #c0392b;padding-left:8px">
      <strong style="color:#a01f00">${incompleti.length} ${incompleti.length === 1 ? 'iscritto non ha' : 'iscritti non hanno'} tutti i dati che vanno sull'attestato.</strong>
      Si può emettere lo stesso, ma il certificato uscirebbe con «—» al posto del dato — e se ne accorgerebbe chi lo riceve.
      <br><button class="btn btn-primary btn-sm" id="co-chiedi-dati" style="margin-top:6px">✉️ Prepara la mail per chiedere i dati</button>
      <span class="hint">La mail si scarica in bozza: la mandi tu da Outlook.</span></div>` : ''}

    ${(() => {
      /* (lotto 5) gli allievi aggiunti in aula dal docente: la segreteria li verifica (anagrafica, impresa agganciata) */
      const inAula = (iscritti || []).filter((i) => i.aggiunto_in_aula_il && !i.verificato_da_segreteria_il);
      return inAula.length ? `<div class="dt-doc-riga" style="margin-top:8px;border-left:3px solid var(--out);padding-left:8px">
        <strong>${inAula.length} ${inAula.length === 1 ? 'allievo aggiunto' : 'allievi aggiunti'} in aula dal docente, da verificare:</strong>
        ${inAula.map((i) => `${esc(i.nominativo)}${i.impresa_txt && !i.impresa_id ? ' <span class="hint">(impresa scritta a mano: ' + esc(i.impresa_txt) + ')' : ''}`).join(', ')}.
        <span class="hint">Controlla anagrafica e impresa (un'impresa scritta a mano va agganciata dalla scheda dell'iscritto), poi</span>
        <button class="btn btn-ghost btn-sm" id="co-verifica-aula" style="margin-left:6px" title="Segna verificati gli allievi aggiunti in aula: l'avviso sparisce">✔ Verificati</button></div>` : '';
    })()}
`,
    iscrizioni: `
    ${sezioneIscr(c, iscr)}
`,
    firme: `
    ${sezionePres(c, presQr, iscritti, giornate || [])}
`,
    quest: `
    ${sezioneQuest(c, quest, iscritti)}
    ${sezioneTest(c, test, iscritti)}
`,
    documenti: `
    ${sezioneMateriali(c)}

    ${c.tipologia_id ? `<hr style="margin:12px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">📁 Fascicolo del corso <span class="hint">(Accordo CSR 59/2025, parte I punto 7)</span></h4>
    ${sezioneFascicolo(c, verbale, firmaProg, firmaVerb, iscritti || [])}` : ''}
    ${sezioneFascicoloDrive(c, fasc)}

    <hr style="margin:12px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">📄 Documenti del corso</h4>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn btn-ghost btn-sm" id="co-registro">📋 Registro presenze (PDF)</button>
      <button class="btn btn-ghost btn-sm" id="co-anagrafiche">👥 Allegato 1 e analisi aula (PDF)</button>
      ${c.rilascio_attestato ? `<button class="btn btn-primary btn-sm" id="co-attestati">🎓 Genera attestati (serie N/${(c.data_fine || c.data_inizio || oggiIso()).slice(0, 4)})</button>` : ''}
      ${c.rilascio_attestato ? '<button class="btn btn-ghost btn-sm" id="co-invia-att">✉️ Invia attestati</button>' : ''}
    </div>
    <p class="hint" style="margin-top:8px">L'impresa dell'iscritto è uno <strong>snapshot al momento del corso</strong>,
      proposta dal rapporto attivo in anagrafica: se la persona cambia datore dopo, l'attestato resta giusto.
      Gli attestati prendono la <strong>serie dedicata N/anno</strong>, finiscono in
      <code>2_AREE/Formazione/attestati_emessi/&lt;anno&gt;/</code> su Drive e il numero resta sulla riga dell'iscritto.
      ${c.riconosciuto_regione ? 'Corso riconosciuto: il logo Regione va sull\'attestato (img/logo-regione.png).' : 'Il logo Regione NON va su questo attestato (corso non riconosciuto).'}
      La lettera di incarico si genera dalla riga dell'incarico (protocollo OUT nel registro unico).</p>
`,
  };
  apriDrawer(`${TIPI[c.tipo] || 'Corso'} n° ${c.id} — ${c.titolo}`, '', htmlScheda({ corsoId: c.id, apertura, numeri, parti }));
  $('#drawer').classList.add('drawer-pieno');   /* a tutta pagina: qui vivono tabelle vere (proposta A, 18/11/2026) */

  /* ── eventi ── */
  /* le linguette, la barra dei numeri e la rilettura delle firme ogni 30 secondi */
  collegaScheda($('#drawer-body'), { sb, esc, oraRoma, corso: c, numeri, firme: presQr.firme,
    ricarica: (scheda) => apriCorso(c.id, scheda) });
  collegaIscr(c, iscr, () => apriCorso(c.id));
  collegaQuest(c, quest, iscritti, () => apriCorso(c.id));
  collegaTest(c, test, iscritti, () => apriCorso(c.id));
  collegaPres(c, presQr, iscritti, giornate || [], () => apriCorso(c.id));
  collegaFascicoloDrive(c, fasc, () => apriCorso(c.id), { giornate: giornate || [], interventi: interventi || [], iscritti: iscritti || [], incarichi: incarichi || [],
    /* chiuso il fascicolo il corso è chiuso: si chiude anche il modulo sul portale, come dalla tendina dello stato */
    chiudiIscrizioni: c.iscr_codice ? () => chiudiIscrizioniSeServe(c.id) : null });
  collegaProm(c, giornate || [], () => apriCorso(c.id));
  $('#co-dati').addEventListener('click', () => formCorso(c));
  $('#co-stato').addEventListener('change', async (e) => {
    const stato = e.target.value;
    const { error } = await sb.from('s_corsi').update({ stato, aggiornato_da: state.email, updated_at: new Date().toISOString() }).eq('id', c.id);
    if (error) return toast(error.message, 'err');
    toast('Stato aggiornato.', 'ok');
    /* ⚠️ Un corso svolto, chiuso o annullato non deve lasciare il modulo
       aperto sul portale: chi ha il link continuerebbe a iscriversi a una cosa
       già fatta. Il portale legge una COPIA, quindi non se ne accorge da sé
       (trovato il 19/09/2026 ripulendo le prove). */
    if (c.iscr_codice && ['svolto', 'chiuso', 'annullato'].includes(stato)) await chiudiIscrizioniSeServe(c.id);
    await render();
  });

  $('#co-addg').addEventListener('click', () => formGiornata(c, null));
  $('#drawer-body').querySelectorAll('[data-mod-g]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    formGiornata(c, (giornate || []).find((g) => g.id === Number(a.dataset.modG)));
  }));
  $('#drawer-body').querySelectorAll('[data-del-g]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!confirm('Elimino la giornata (con le sue presenze)?')) return;
    await scrivi(sb.from('s_corsi_giornate').delete().eq('id', Number(a.dataset.delG)), 's_corsi_giornate: riga non eliminata');
    apriCorso(c.id);
  }));

  $('#co-addint').addEventListener('click', () => formIntervento(c, giornate || [], null));
  $('#drawer-body').querySelectorAll('[data-mod-int]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    formIntervento(c, giornate || [], (interventi || []).find((x) => x.id === Number(a.dataset.modInt)));
  }));
  $('#drawer-body').querySelectorAll('[data-del-int]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    await scrivi(sb.from('s_corsi_interventi').delete().eq('id', Number(a.dataset.delInt)), 's_corsi_interventi: riga non eliminata');
    apriCorso(c.id);
  }));

  $('#co-geninc').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    await proponiIncarichi(c, interventi || [], incarichi || []);
    attendi(btn, false);
    apriCorso(c.id);
  });
  $('#co-addinc').addEventListener('click', () => formIncarico(c, null, interventi || []));
  $('#drawer-body').querySelectorAll('[data-fatt-inc]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    const k = (incarichi || []).find((x) => x.id === Number(a.dataset.fattInc));
    if (!k) return;
    const mod = await import('./fatture-tecnici.js');
    if (a.dataset.fattId) {
      /* la scheda della fattura vive nella sua vista: la si apre di là,
         con lo stesso evento che usa la home */
      document.dispatchEvent(new CustomEvent('apri-pratica', { detail: { vista: 'fatture-tecnici', id: Number(a.dataset.fattId) } }));
      return;
    }
    /* ⚠️ per un tecnico dell'ente la docenza NON si fattura a parte:
       entra nel riepilogo attività da fatturare del suo mese */
    const { tecnicoId, email } = await datiTecnico(k.persona_id);
    if (tecnicoId && !confirm(`${k.nominativo} è un tecnico dell'ente: questa docenza entra da sola nel riepilogo attività da fatturare del mese (scheda «Incarichi e fatture tecnici»), non serve registrare una fattura a parte.

Registro lo stesso una fattura qui?`)) return;
    await mod.fatturaDaIncaricoDocenza({
      esterno: !tecnicoId, tecnico_id: tecnicoId || null,
      nominativo: k.nominativo, persona_id: k.persona_id, soggetto_email: tecnicoId ? '' : email,
      corso_incarico_id: k.id, importo: k.corrispettivo ?? '',
    });
  }));
  $('#drawer-body').querySelectorAll('[data-mod-inc]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    formIncarico(c, (incarichi || []).find((x) => x.id === Number(a.dataset.modInc)), interventi || []);
  }));
  $('#drawer-body').querySelectorAll('[data-del-inc]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    const k = (incarichi || []).find((x) => x.id === Number(a.dataset.delInc));
    /* una riga già protocollata ha la sua lettera fuori: eliminarla
       lascerebbe un protocollo senza pratica, quindi si chiede */
    if (k?.protocollo_out_id && !confirm(`Per ${k.nominativo} la lettera è già uscita protocollata: elimino comunque la riga? Il protocollo resta nel registro.`)) return;
    await scrivi(sb.from('s_corsi_incarichi').delete().eq('id', Number(a.dataset.delInc)), 's_corsi_incarichi: riga non eliminata');
    apriCorso(c.id);
  }));

  $('#co-addiscr').addEventListener('click', () => formIscritto(c, null));

  /* ⚠️ Un dato che C'È in anagrafica e non sulla riga del corso non si
     chiede a nessuno: si copia. Chiedere all'impresa un codice fiscale
     che abbiamo gia' e' la figura peggiore che si possa fare. */
  $('#co-copia-dati')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true, 'Copio…');
    try {
      let n = 0;
      for (const i of daCopiare) {
        const agg = {};
        for (const r of esitoDati[i.id].recuperabili) agg[r.campo] = r.valore;
        if (!Object.keys(agg).length) continue;
        agg.updated_at = new Date().toISOString();
        const { error } = await sb.from('s_corsi_iscritti').update(agg).eq('id', i.id);
        if (error) throw new Error(error.message);
        n += 1;
      }
      toast(`${n} ${n === 1 ? 'riga completata' : 'righe completate'} dall'anagrafica.`, 'ok');
      apriCorso(c.id);
    } catch (e) { toast(e.message, 'err'); attendi(btn, false); }
  });

  $('#co-chiedi-dati')?.addEventListener('click', () => chiediDatiAttestato(c, incompleti, esitoDati, anagDi, impDi));
  $('#co-excel-iscritti')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const r = await scaricaExcelIscritti(sb, c, iscritti || []);
      toast(`Excel scaricato: ${r.iscritti} iscritti${r.conMancanze ? `, ${r.conMancanze} con dati mancanti per l’attestato` : ', nessun dato mancante per l’attestato'}${r.coda ? ` · ${r.coda} in richieste da confermare` : ''}.`, r.conMancanze ? 'err' : 'ok');
    } catch (e) {
      toast('Excel non scaricato: ' + (e.message || e), 'err');
    } finally { btn.disabled = false; }
  });
  $('#co-verifica-aula')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const ids = (iscritti || []).filter((i) => i.aggiunto_in_aula_il && !i.verificato_da_segreteria_il).map((i) => i.id);
    if (!ids.length) return;
    attendi(btn, true);
    const { error } = await sb.from('s_corsi_iscritti').update({ verificato_da_segreteria_il: new Date().toISOString() }).in('id', ids);
    attendi(btn, false);
    if (error) return toast('Non segnati: ' + error.message, 'err');
    toast(`${ids.length} allievi segnati verificati.`, 'ok');
    apriCorso(c.id);
  });

  $('#drawer-body').querySelectorAll('[data-mod-iscr]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    formIscritto(c, (iscritti || []).find((x) => x.id === Number(a.dataset.modIscr)));
  }));
  /* (09/12/2026) la scheda in anagrafica di un iscritto che non ce l'ha: dal modulo
     dell'iscrizione, o agganciando quella che ha lo stesso codice fiscale */
  $('#drawer-body').querySelectorAll('[data-crea-anag]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    const { data, error } = await sb.rpc('corso_iscritto_crea_anagrafica', { p_iscritto: Number(a.dataset.creaAnag) });
    if (error) return toast(error.message, 'err');
    toast(data?.esito === 'creata'
      ? `Scheda creata in anagrafica${data.rapporto ? ', col rapporto con l’impresa' : ''}: data e luogo di nascita dal codice fiscale.`
      : data?.esito === 'agganciata' ? 'In anagrafica c’era già una scheda con questo codice fiscale: agganciata.'
        : 'L’iscritto era già agganciato a una scheda.', 'ok');
    apriCorso(c.id);
  }));
  $('#drawer-body').querySelectorAll('[data-del-iscr]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!confirm('Tolgo l\'iscritto dal corso?')) return;
    await scrivi(sb.from('s_corsi_iscritti').delete().eq('id', Number(a.dataset.delIscr)), 's_corsi_iscritti: riga non eliminata');
    apriCorso(c.id);
  }));
  $('#drawer-body').querySelectorAll('[data-pres]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const i = (iscritti || []).find((x) => x.id === Number(a.dataset.pres));
    formPresenze(c, i, giornate || [], pres.filter((r) => r.iscritto_id === i.id));
  }));
  $('#drawer-body').querySelectorAll('[data-rist]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    const i = (iscritti || []).find((x) => x.id === Number(a.dataset.rist));
    if (i) await ristampaAttestato(c, i, giornate || [], interventi || []);
  }));
  $('#drawer-body').querySelectorAll('[data-invia]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    const i = (iscritti || []).find((x) => x.id === Number(a.dataset.invia));
    if (i) await inviaAttestatoSingolo(c, i, giornate || [], interventi || [], anagDi, impDi);
  }));
  $('#drawer-body').querySelectorAll('[data-revoca]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    const i = (iscritti || []).find((x) => x.id === Number(a.dataset.revoca));
    if (i) await revocaAttestato(c, i);
  }));

  $('#co-tuttipresenti').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!(giornate || []).length) return toast('Un corso ha sempre almeno una giornata: aggiungila prima.', 'err');
    if (!(iscritti || []).length) return toast('Nessun iscritto.', 'err');
    if (!confirm(`Segno presenti tutti i ${iscritti.length} iscritti in tutte le ${giornate.length} giornate, con gli orari previsti di ciascuna (sovrascrive le presenze già salvate). Poi togli la presenza a chi non c'era, dalla sua scheda «presenze». Procedo?`)) return;
    attendi(btn, true, 'Salvo…');
    await segnaTuttiPresenti(giornate || [], iscritti || []);
    attendi(btn, false);
    toast('Tutti segnati presenti: togli chi non c\'era, poi ricalcola le frequenze.', 'ok');
    apriCorso(c.id);
  });

  $('#co-calcola').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true, 'Calcolo…');
    await calcolaFrequenze(c, giornate || [], iscritti || [], pres);
    attendi(btn, false);
    toast('Frequenze ricalcolate.', 'ok');
    apriCorso(c.id);
  });

  $('#co-registro').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!(giornate || []).length) return toast('Un corso ha sempre almeno una giornata: aggiungila prima del registro.', 'err');
    attendi(btn, true, 'Genero…');
    try {
      const { pdfRegistro, scaricaPdf } = await import('./corsi-doc.js');
      /* col questionario aperto, in coda al registro esce il foglio col QR:
         ultima pagina, non numerata e fuori dal conteggio delle pagine */
      /* (lotto 4) con le firme dal QR aperte: QR in copertina e foglio da
         esporre in coda; i codici personali NON stanno più accanto ai nomi
         (14/10/2026): vanno sui biglietti, da consegnare a ciascuno */
      const byte = await pdfRegistro(c, giornate || [], interventi || [], iscritti || [], conf,
        c.quest_codice ? { ...quest.link, domande: quest.domande } : null,
        c.test_codice ? { codice: c.test_codice, link: test.link, domande: test.domande } : null,
        c.pres_codice ? { codice: c.pres_codice, link: presQr.link?.link || '' } : null);
      scaricaPdf(byte, `${(c.data_inizio || oggiIso()).replace(/-/g, '')}_Registro_corso-${c.id}.pdf`);
      toast(c.pres_codice
        ? 'Registro scaricato: QR delle firme in copertina. I codici personali vanno consegnati con i biglietti («🎟 Biglietti dei codici»).'
        : c.quest_codice
        ? 'Registro scaricato, col foglio del questionario in coda.'
        : 'Registro scaricato: stamparlo per le firme in aula/cantiere.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
    attendi(btn, false);
  });
  /* (14/10/2026) i codici fiscali stanno qui, non sul registro che gira in aula */
  $('#co-anagrafiche')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true, 'Genero…');
    try {
      const { pdfAnagrafichePartecipanti, scaricaPdf } = await import('./corsi-doc.js');
      const byte = await pdfAnagrafichePartecipanti(c, giornate || [], interventi || [], iscritti || [], conf);
      scaricaPdf(byte, `${(c.data_inizio || oggiIso()).replace(/-/g, '_')}_ELEN_Formedil-Padova_allegato1-anagrafiche-e-analisi-aula_corso-${c.id}.pdf`);
      /* (18/12/2026) conta chi non ha né ruolo né mansione: nel PDF esce «non indicato» */
      const senza = (iscritti || []).filter((i) => !['annullato', 'sostituito'].includes(i.esito || '')
        && !(i.mansione || '').trim() && !String(i.ruolo || '').replace('—', '').trim()).length;
      toast(senza ? `Scaricato. ${senza} partecipant${senza === 1 ? 'e' : 'i'} senza ruolo né mansione: nell'analisi aula esce «non indicato».` : 'Allegato 1 e analisi aula scaricati.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
    attendi(btn, false);
  });
  $('#co-attestati')?.addEventListener('click', (ev) =>
    generaAttestati(c, giornate || [], interventi || [], iscritti || [], ev.currentTarget, esitoDati));
  $('#co-invia-att')?.addEventListener('click', () =>
    inviaAttestati(c, giornate || [], interventi || [], iscritti || [], anagDi, impDi));
  $('#drawer-body').querySelector('#fs-prog-pdf')?.addEventListener('click', (e) => { e.preventDefault(); apriPdfDocumento('progetto_formativo', c.id); });
  $('#drawer-body').querySelector('#fs-prog-firma')?.addEventListener('click', async (e) => { e.preventDefault(); if (await mandaInFirmaProgetto(c)) apriCorso(c.id); });
  $('#drawer-body').querySelector('#fs-verb-pdf')?.addEventListener('click', (e) => { e.preventDefault(); if (verbale) apriPdfDocumento('verbale_verifica', verbale.id); });
  $('#drawer-body').querySelector('#fs-verb-firma')?.addEventListener('click', async (e) => { e.preventDefault(); if (await mandaInFirmaVerbale(c, verbale)) apriCorso(c.id); });
  $('#drawer-body').querySelectorAll('[data-lett-inc]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const k = (incarichi || []).find((x) => x.id === Number(a.dataset.lettInc));
    if (k) letteraIncarico(c, k, interventi || [], giornate || [], firmeInc.get(`docenza:${k.id}`) || null);
  }));
}

/* ── (lotto 3) la sezione FASCICOLO della scheda corso: i pezzi dell'Accordo e il loro stato ── */
function sezioneFascicolo(c, verbale, firmaProg, firmaVerb, iscritti) {
  const tp = tipologiaDi(c.tipologia_id);
  const accordo = !!(tp?.accordo_2025 && (c.tipo !== 'conferenza_cantiere' || c.formativa));
  const riga = (icona, titolo, stato, azioni) => `<div class="dt-doc-riga" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${icona}</span><span style="flex:1;min-width:220px"><strong>${titolo}</strong><br><span class="hint">${stato}</span></span><span style="white-space:nowrap">${azioni}</span></div>`;
  const senzaMansione = iscritti.filter((i) => !['annullato', 'sostituito'].includes(i.esito || '') && !(i.mansione || '').trim()).length;
  const schedaTxt = etichettaTipologia(c);
  const progStato = `${STATI_PROG[c.progetto_stato] || c.progetto_stato || 'da fare'}${firmaProg ? ' · ' + etichettaFirma(firmaProg) : ''}${c.progetto_firmato_il ? ' · firmato il ' + dataIt(c.progetto_firmato_il) : ''}`;
  const verbStato = verbale ? `v${verbale.versione}: ${verbale.stato === 'firmato' ? 'firmato il ' + dataIt(verbale.firmato_il) : verbale.stato}${firmaVerb ? ' · ' + etichettaFirma(firmaVerb) : ''}` : 'non preparato (lo prepara il responsabile del progetto formativo dalla pagina Formazione)';
  return `
    ${!accordo ? '<p class="hint" style="margin:0 0 6px">Corso fuori dall\'Accordo (o conferenza non formativa): fascicolo ridotto, basta il registro delle presenze.</p>' : ''}
    ${riga('📋', 'Scheda formativa della tipologia', schedaTxt || 'nessuna', '')}
    ${riga('📝', 'Progetto formativo dell\'edizione (Allegato 3)', progStato + (senzaMansione ? ` · <span style="color:#a01f00">${senzaMansione} iscritt${senzaMansione === 1 ? 'o' : 'i'} senza mansione</span>` : ''),
      `<a href="#" id="fs-prog-pdf">📄 PDF</a>${c.progetto_stato === 'pronto' ? ' · <a href="#" id="fs-prog-firma">✍️ in firma</a>' : ''}`)}
    ${riga('🪪', 'Dati anagrafici dei partecipanti (Allegato 1)', 'con i codici fiscali, a parte dal registro: «👥 Allegato 1 e analisi aula» in «Documenti del corso»', '')}
    ${riga('👥', 'Registro presenze con firme (Allegato 2)', c.pres_codice
      ? `si stampa da «Documenti del corso»; firme dal QR aperte (${c.pres_codice}): le confermate scrivono le presenze`
      : 'si stampa da «Documenti del corso»; le firme dal QR si aprono dalla sezione «📲 Firme di presenza»', '')}
    ${riga('📑', 'Verbale di verifica finale (Allegato 4)', !accordo && !c.test_previsto && !verbale ? 'non previsto: il corso non ha una verifica finale, solo il questionario di gradimento' : verbStato,
      verbale ? `<a href="#" id="fs-verb-pdf">📄 PDF</a>${verbale.stato === 'pronto' ? ' · <a href="#" id="fs-verb-firma">✍️ in firma</a>' : ''}` : '')}
    ${accordo && !(verbale && verbale.stato === 'firmato') ? '<p class="hint" style="margin:6px 0 0;color:#a01f00">⚠ Corso dell\'Accordo: gli attestati si emettono solo col verbale di verifica firmato (lo rifiuta anche il database).</p>' : ''}`;
}

/* ── LETTERA DI INCARICO: protocollo OUT + PDF + firma del Presidente ──
   Dal 04/10/2026 la lettera non esce più con la firma del Presidente
   stampata da sola: si protocolla, si genera senza firma e va al
   Presidente da firmare nell'app (firme-presidente.js), con la mail che
   lo avvisa. Firmata, lo stesso pulsante deposita la versione firmata
   e prepara la bozza mail al docente, che manda la segreteria.
   Dal 14/10/2026 (chiesto dall'utente) dopo il Presidente la firma
   «per accettazione» il DOCENTE, sulla stessa lettera, se ha un accesso
   alle app (tecnico in servizio o ruolo docente): prima accettava con
   un foglio a parte. Senza accesso firma su carta, come prima.
   Una lettera già protocollata si rigenera COL SUO NUMERO: prima ogni
   clic ne prendeva uno nuovo. */
async function letteraIncarico(c, k, interventi, giornate, firma) {
  if (firma?.stato === 'firmata') return mailLetteraFirmata(c, k, firma);
  /* ⚠️ il modello è quello della DOCENZA (contratto d'opera, i dieci
     obblighi del docente, l'accordo quadro): per un relatore ospite o
     un moderatore lo si può usare, ma va detto prima — scelta
     dell'utente 19/09/2026, in attesa di un modello vero per gli ospiti */
  if (k.qualita && !['docente', 'codocente'].includes(k.qualita)
    && !confirm(`${k.nominativo} è registrato come «${QUALITA[k.qualita] || k.qualita}», ma la lettera è il modello della DOCENZA (contratto d'opera, obblighi del docente, accordo quadro). La uso lo stesso?`)) return;
  const compenso = forfait(k)
    ? `compenso forfettario di € ${k.corrispettivo}`
    : `${k.ore ?? '?'} ore a € ${k.tariffa_oraria ?? '?'}/h`;
  const rifare = !!k.protocollo_out_id;
  if (!confirm(rifare
    ? `La lettera per ${k.nominativo} ha già il suo protocollo: la rigenero con lo stesso numero (${compenso}) e la mando al Presidente da firmare nell'app${firma?.stato === 'in_attesa' ? ', al posto di quella che aspetta già la firma' : ''}. Al Presidente non parte nessuna mail adesso: la lettera aspetta nel suo spazio firme, e il riepilogo glielo mandi tu dal cruscotto («✉️ Avvisa il Presidente») quando hai preparato tutto. Procedo?`
    : `Genero la lettera di incarico per ${k.nominativo} (${compenso}), protocollata in uscita nel registro unico, e la metto fra le firme del Presidente nell'app. Al Presidente non parte nessuna mail adesso: la lettera aspetta nel suo spazio firme, e il riepilogo glielo mandi tu dal cruscotto («✉️ Avvisa il Presidente») quando hai preparato tutto. Procedo?`)) return;
  try {
    const giornataDi = Object.fromEntries(giornate.map((g) => [g.id, g.data]));
    const miei = interventi
      .filter((x) => (k.persona_id && x.persona_id === k.persona_id) || x.nominativo === k.nominativo)
      .map((x) => ({ ...x, giornata_data: giornataDi[x.giornata_id] || null }));

    let prot;
    if (rifare) {
      const { data, error } = await sb.from('s_protocollo').select('*').eq('id', k.protocollo_out_id).maybeSingle();
      if (error || !data) throw new Error('Non trovo il protocollo della lettera: ' + (error?.message || `id ${k.protocollo_out_id}`));
      prot = data;
    } else {
      const { data: nuovo, error: errProt } = await sb.rpc('s_crea_protocollo', { p: {
        direzione: 'OUT',
        data_prot: oggiIso(),
        data_doc: k.data_incarico || oggiIso(),
        persona: k.nominativo, ...ENTE,
        oggetto: `Lettera di incarico per attività di docenza — ${c.titolo}`,
        sintesi: `Incarico ${QUALITA[k.qualita] || 'docenza'} corso n° ${c.id} (${TIPI[c.tipo] || c.tipo}): ${compenso}${!forfait(k) && k.corrispettivo ? `, corrispettivo € ${k.corrispettivo}` : ''}.`,
        ufficio: 'Segreteria Area Sicurezza e Salute',
        mezzo: 'e-mail',
        tipo_doc_txt: 'Lettera di incarico docenza',
        cartella: `2_AREE/Formazione`,
      } });
      if (errProt) throw new Error('Protocollazione non riuscita: ' + errProt.message);
      prot = nuovo;
      const { error: eInc } = await sb.from('s_corsi_incarichi').update({
        protocollo_out_id: nuovo.id, data_incarico: k.data_incarico || oggiIso(),
      }).eq('id', k.id);
      if (eInc) throw new Error(`Protocollata ${codiceProtocollo(nuovo)}, ma non collegata all'incarico: ${eInc.message}`);
      k = { ...k, protocollo_out_id: nuovo.id, data_incarico: k.data_incarico || oggiIso() };
    }

    let anagDoc = null;
    if (k.persona_id) {
      const { data: p } = await sb.from('persone')
        .select('comune_nascita, data_nascita, cf').eq('persona_id', k.persona_id).maybeSingle();
      if (p) anagDoc = { nato_luogo: p.comune_nascita, nato_il: p.data_nascita, cf: p.cf };
    }

    const { pdfLetteraIncarico } = await import('./corsi-doc.js');
    const esito = {};
    const byte = await pdfLetteraIncarico(c, k, miei, conf, codiceProtocollo(prot), null, anagDoc, esito);
    const nome = `${(k.data_incarico || oggiIso()).replace(/-/g, '_')}_INC_${k.nominativo}_docenza-corso-${c.id}.pdf`;
    /* (13/10/2026) il registro delle firme è generale: si dice chi firma
       (il Presidente) e di quale corso è il documento */
    const docenteInApp = await accessoDocente(k.persona_id);
    const firmatari = [{ ruolo: 'presidente', riquadro: esito.riquadro }];
    if (docenteInApp) firmatari.push({ ruolo: 'docente', persona_id: k.persona_id, riquadro: esito.riquadroDocente });
    const r = await chiediFirma([{
      tipo: 'incarico_docenza', rif: `docenza:${k.id}`, protocollo_id: prot.id, corso_id: c.id,
      titolo: `Lettera di incarico di docenza a ${k.nominativo} — corso n° ${c.id} «${c.titolo}»`,
      destinatario: k.nominativo, nome_file: nome, byte, firmatari,
    }]);
    toast(...esitoAvvisi(r, `Lettera ${codiceProtocollo(prot)}`));
    if (!docenteInApp) toast(`${k.nominativo} non ha un accesso alle app: firmerà la lettera per accettazione su carta.`, 'warn');
    apriCorso(c.id);
  } catch (e) {
    toast(e.message, 'err');
  }
}

/* Il docente può firmare nell'app? Stessa ricerca di firma-documenti
   (emailFirmatario): un tecnico in servizio o un accesso attivo con
   quella persona. Se la lettura non riesce si dice «no»: la lettera
   parte lo stesso col solo Presidente, e il docente firma su carta. */
async function accessoDocente(personaId) {
  if (!personaId) return false;
  const { data: t, error: eT } = await sb.from('tecnici').select('email').eq('persona_id', personaId).eq('attivo', true).limit(1);
  if (!eT && t?.[0]?.email) return true;
  const { data: a, error: eA } = await sb.from('app_ruoli').select('email').eq('persona_id', personaId).eq('stato', 'attivo').limit(1);
  if (eT || eA) console.warn('accesso del docente non letto:', eT?.message || eA?.message);
  return !eA && !!a?.[0]?.email;
}

/* La lettera FIRMATA dal Presidente: si deposita su Drive (la prima volta),
   si collega al protocollo e si prepara la bozza mail al docente. */
async function mailLetteraFirmata(c, k, firma) {
  try {
    const byte = await scaricaFirmata(firma);
    const { data: prot, error: eP } = await sb.from('s_protocollo').select('*').eq('id', firma.protocollo_id || k.protocollo_out_id).maybeSingle();
    if (eP || !prot) throw new Error('Non trovo il protocollo della lettera: ' + (eP?.message || ''));
    const compenso = forfait(k)
      ? `compenso forfettario di € ${k.corrispettivo}`
      : `${k.ore ?? '?'} ore a € ${k.tariffa_oraria ?? '?'}/h`;
    const nome = `${(k.data_incarico || oggiIso()).replace(/-/g, '_')}_INC_${k.nominativo}_docenza-corso-${c.id}_firmata.pdf`;

    /* deposito su Drive nella cartella del protocollo + aggancio, una volta sola */
    if (!firma.usata_il) {
      try {
        const cart = await risolviCartella('2_AREE/Formazione');
        if (cart.id) {
          const su = await caricaByte(prot, nome, byte, 'application/pdf', cart.id);
          await scrivi(sb.from('s_prot_allegati').insert({
            protocollo_id: prot.id, nome: su.file_name || nome, mime: 'application/pdf',
            dimensione: byte.length, principale: true, created_by: state.email,
            drive_file_id: su.drive_file_id, drive_url: su.drive_url,
          }), 's_prot_allegati: riga non inserita');
        }
        await scrivi(sb.rpc('s_firma_usata', { p_id: firma.id }), 's_firma_usata: non riuscita');
      } catch (e) { toast('Bozza pronta, ma il deposito su Drive non è riuscito: ' + e.message, 'err'); }
    }

    let emailDoc = '';
    if (k.persona_id) {
      const { data: p } = await sb.from('persone').select('email').eq('persona_id', k.persona_id).maybeSingle();
      emailDoc = p?.email || '';
    }
    scaricaEml({
      protocollo: { id: prot.id, codice: codiceProtocollo(prot) },
      to: emailDoc,
      oggetto: `Formedil Padova - Area Sicurezza e Salute - Lettera di incarico docenza ${codiceProtocollo(prot)} - ${c.titolo}`,
      corpo: `Egr. ${k.nominativo},

in allegato la lettera di incarico per l'attività in oggetto (${compenso}). La preghiamo di restituirla firmata per accettazione.

Distinti saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome, byte }],
      nomeFile: `incarico-docenza-corso-${c.id}-${k.id}.eml`,
    });
    toast(`Lettera firmata ${codiceProtocollo(prot)}: bozza mail scaricata.`, 'ok');
    apriCorso(c.id);
  } catch (e) {
    toast(e.message, 'err');
  }
}

/* ── giornata ── */
function formGiornata(c, g) {
  apriDrawer(g ? `Giornata del ${dataIt(g.data)}` : `Nuova giornata — corso n° ${c.id}`, '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Data *</label><input type="date" id="fg-data" value="${g?.data || c.data_inizio || ''}"></div>
      <div class="field"><label>Aula</label><input id="fg-aula" value="${esc(g?.aula || (c.modalita === 'cantiere' ? 'c/o cantiere' : ''))}"></div>
      <div class="field"><label>Mattino dalle</label><input type="time" id="fg-dalle" value="${orario(g?.dalle)}"></div>
      <div class="field"><label>alle</label><input type="time" id="fg-alle" value="${orario(g?.alle)}"></div>
      <div class="field"><label>Pomeriggio dalle</label><input type="time" id="fg-dalle2" value="${orario(g?.dalle2)}"></div>
      <div class="field"><label>alle</label><input type="time" id="fg-alle2" value="${orario(g?.alle2)}"></div>
    </div>
    <div class="field"><label>Sede (se diversa dal corso)</label><input id="fg-sede" value="${esc(g?.sede || c.sede || '')}"></div>
    <button class="btn btn-primary" id="fg-salva" style="margin-top:10px">${g ? 'Salva' : 'Aggiungi'}</button>`);
  $('#fg-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!$('#fg-data').value) return toast('Serve la data.', 'err');
    attendi(btn, true);
    const dati = {
      data: $('#fg-data').value,
      dalle: $('#fg-dalle').value || null, alle: $('#fg-alle').value || null,
      dalle2: $('#fg-dalle2').value || null, alle2: $('#fg-alle2').value || null,
      sede: $('#fg-sede').value.trim() || null, aula: $('#fg-aula').value.trim() || null,
    };
    const { error } = g
      ? await sb.from('s_corsi_giornate').update(dati).eq('id', g.id)
      : await sb.from('s_corsi_giornate').insert({ ...dati, corso_id: c.id });
    attendi(btn, false);
    if (error) return toast(error.message, 'err');
    apriCorso(c.id);
  });
}

/* ── intervento docente, con ricerca in anagrafica ── */
function formIntervento(c, giornate, i) {
  apriDrawer(i ? 'Modifica intervento' : `Nuovo intervento — corso n° ${c.id}`, '', `
    <div class="field"><label>Docente / relatore — cerca in anagrafica</label>
      <input id="fi-cerca" placeholder="cognome, nome o CF…" value="">
      <div id="fi-risultati"></div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Nominativo *</label><input id="fi-nome" value="${esc(i?.nominativo || '')}"></div>
      <div class="field"><label>Qualità</label>
        <select id="fi-qualita">${opzioniTendina(Object.entries(QUALITA), i ? i.qualita : 'docente')}</select></div>
      <div class="field"><label>Giornata</label>
        <select id="fi-giornata"><option value="">—</option>${giornate.map((g) =>
          `<option value="${g.id}" ${i?.giornata_id === g.id ? 'selected' : ''}>${dataIt(g.data)}</option>`).join('')}</select></div>
      <div class="field"><label>Materia</label><input id="fi-materia" value="${esc(i ? (i.materia || '') : 'Salute e sicurezza sul lavoro')}"></div>
      <div class="field"><label>Dalle</label><input type="time" id="fi-dalle" value="${orario(i?.dalle)}"></div>
      <div class="field"><label>Alle</label><input type="time" id="fi-alle" value="${orario(i?.alle)}"></div>
    </div>
    <div class="field"><label>Argomenti trattati</label><textarea id="fi-argomenti" rows="2">${esc(i?.argomenti || '')}</textarea></div>
    <button class="btn btn-primary" id="fi-salva" style="margin-top:10px">${i ? 'Salva' : 'Aggiungi'}</button>`);

  let personaId = i?.persona_id || null;
  collegaRicercaPersone('#fi-cerca', '#fi-risultati', (p) => {
    personaId = p.persona_id;
    $('#fi-nome').value = [p.cognome, p.titolo, p.nome].filter(Boolean).join(' ');
    $('#fi-risultati').innerHTML = `<p class="hint">agganciato all'anagrafica ✓</p>`;
  });

  $('#fi-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const nome = $('#fi-nome').value.trim();
    if (!nome) return toast('Serve il nominativo.', 'err');
    attendi(btn, true);
    const dati = {
      qualita: $('#fi-qualita').value,
      persona_id: personaId,
      nominativo: nome,
      giornata_id: $('#fi-giornata').value ? Number($('#fi-giornata').value) : null,
      materia: $('#fi-materia').value.trim() || null,
      argomenti: $('#fi-argomenti').value.trim() || null,
      dalle: $('#fi-dalle').value || null,
      alle: $('#fi-alle').value || null,
    };
    const { error } = i
      ? await sb.from('s_corsi_interventi').update(dati).eq('id', i.id)
      : await sb.from('s_corsi_interventi').insert({ ...dati, corso_id: c.id });
    attendi(btn, false);
    if (error) return toast(error.message, 'err');
    apriCorso(c.id);
  });
}

/* ── incarichi proposti dal programma: ore sommate dagli interventi,
      tariffa secondo il tipo di corso (vedi corsi-compensi.js).
      È una PROPOSTA: ore, tariffa e corrispettivo si correggono
      dalla riga con «modifica» — chiesto dall'utente il 19/09/2026,
      perché il toast diceva «correggi se serve» e da correggere non
      c'era niente. ── */
async function proponiIncarichi(c, interventi, esistenti) {
  const docenti = new Map();
  for (const i of interventi) {
    if (!['docente', 'codocente'].includes(i.qualita)) continue;
    const k = i.persona_id || i.nominativo;
    const d = docenti.get(k) || { persona_id: i.persona_id, nominativo: i.nominativo, qualita: i.qualita, ore: 0 };
    d.ore += oreDa(i.dalle, i.alle);
    docenti.set(k, d);
  }
  const giaFatti = new Set(esistenti.map((k) => k.persona_id || k.nominativo));
  const def = Number(conf.docenza_tariffa_default || 65);
  const tariffe = await leggiTariffe();
  const progetto = progetti.find((p) => p.id === c.progetto_id) || null;
  const data = c.data_inizio || oggiIso();
  const motivi = new Set();
  let creati = 0;
  for (const d of docenti.values()) {
    if (giaFatti.has(d.persona_id || d.nominativo)) continue;
    const { tariffaContratto } = await datiTecnico(d.persona_id);
    const { importo, motivo } = proponiTariffa({
      corso: c, progetto, tariffe, tariffaContratto, tariffaDefault: def, data,
    });
    motivi.add(motivo);
    const ore = d.ore || null;
    await scrivi(sb.from('s_corsi_incarichi').insert({
      corso_id: c.id, persona_id: d.persona_id, nominativo: d.nominativo,
      qualita: d.qualita === 'codocente' ? 'codocente' : 'docente',
      ore, tariffa_oraria: importo,
      corrispettivo: calcolaCorrispettivo(ore, importo),
      data_incarico: oggiIso(),
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }), 's_corsi_incarichi: riga non inserita');
    creati += 1;
  }
  toast(creati
    ? `${creati} incarichi proposti (${[...motivi].join('; ')}): controlla e correggi con «modifica».`
    : 'Nessun docente nuovo nel programma.', 'ok');
}

/* le tariffe si leggono una volta sola per giro: s_tariffe è
   leggibile dal personale, mentre la funzione s_tariffa del
   database la può chiamare solo il service_role */
let tariffeCache = null;
async function leggiTariffe() {
  if (!tariffeCache) {
    const { data } = await sb.from('s_tariffe').select('codice, importo, valido_dal, valido_al, tecnico_id');
    tariffeCache = data || [];
  }
  return tariffeCache;
}

/* persona → tecnico: serve la tariffa del suo contratto, se ce l'ha */
async function datiTecnico(personaId) {
  if (!personaId) return { tariffaContratto: null, tecnicoId: null, email: '' };
  const { data: p } = await sb.from('persone').select('email').eq('persona_id', personaId).maybeSingle();
  if (!p?.email) return { tariffaContratto: null, tecnicoId: null, email: '' };
  const { data: t } = await sb.from('tecnici').select('tecnico_id, tariffa_docenza').ilike('email', p.email).maybeSingle();
  return { tariffaContratto: t?.tariffa_docenza ?? null, tecnicoId: t?.tecnico_id || null, email: p.email };
}

/* ── incarico / compenso: la proposta si corregge, e una riga si
      aggiunge a mano per chi non è un docente del programma
      (relatore ospite, moderatore), anche a forfait ── */
function formIncarico(c, k, interventi) {
  const nuovo = !k;
  const protocollata = !!k?.protocollo_out_id;
  apriDrawer(nuovo ? `Nuovo incarico / compenso — corso n° ${c.id}` : `Incarico — ${k.nominativo}`, '', `
    ${protocollata ? `<div class="dt-doc-riga" style="border-left:3px solid var(--arancio);padding-left:8px;margin-bottom:8px">
      ⚠️ La lettera è <strong>già uscita protocollata</strong>: il foglio che ha in mano dice questi numeri.
      Si corregge lo stesso, ma la variazione resta scritta nelle note.</div>` : ''}
    <div class="field"><label>${k?.persona_id ? "Agganciato all’anagrafica ✓ — cerca per cambiare persona" : "Cerca in anagrafica"}</label>
      <input id="fk-cerca" placeholder="cognome, nome o CF…">
      <div id="fk-risultati"></div></div>
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px">
      <div class="field"><label>Nominativo *</label><input id="fk-nome" value="${esc(k?.nominativo || '')}"></div>
      <div class="field"><label>Qualità</label>
        <select id="fk-qualita">${Object.entries(QUALITA).map(([v, l]) =>
          `<option value="${v}" ${(k?.qualita || 'docente') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px">
      <div class="field"><label>Ore</label><input type="number" step="0.5" min="0" id="fk-ore" value="${k?.ore ?? ''}"></div>
      <div class="field"><label>Tariffa oraria €</label><input type="number" step="0.01" min="0" id="fk-tariffa" value="${k?.tariffa_oraria ?? ''}"></div>
      <div class="field"><label>Corrispettivo €</label><input type="number" step="0.01" min="0" id="fk-corr" value="${k?.corrispettivo ?? ''}"></div>
      <div class="field"><label>Data incarico</label><input type="date" id="fk-data" value="${k?.data_incarico || c.data_inizio || oggiIso()}"></div>
    </div>
    <p class="hint" id="fk-spiega" style="margin:-4px 0 6px"></p>
    <div class="field"><label>Note</label><textarea id="fk-note" rows="2">${esc(k?.note || '')}</textarea></div>
    <button class="btn btn-primary" id="fk-salva" style="margin-top:10px">${nuovo ? 'Aggiungi' : 'Salva'}</button>`);

  let personaId = k?.persona_id || null;
  collegaRicercaPersone('#fk-cerca', '#fk-risultati', async (p) => {
    personaId = p.persona_id;
    $('#fk-nome').value = [p.cognome, p.titolo, p.nome].filter(Boolean).join(' ');
    $('#fk-risultati').innerHTML = '<p class="hint">agganciato all\'anagrafica ✓</p>';
    /* ore dal programma, se questa persona ha già interventi */
    const miei = (interventi || []).filter((x) => x.persona_id === p.persona_id);
    const ore = miei.reduce((s, x) => s + oreDa(x.dalle, x.alle), 0);
    if (ore && !$('#fk-ore').value) $('#fk-ore').value = ore;
    await proponi();
  });

  /* la tariffa proposta si vede e si può accettare, ma resta scritta
     la ragione: chi corregge deve sapere che numero sta correggendo */
  async function proponi() {
    const tariffe = await leggiTariffe();
    const { tariffaContratto } = await datiTecnico(personaId);
    const { importo, motivo } = proponiTariffa({
      corso: c, progetto: progetti.find((p) => p.id === c.progetto_id) || null,
      tariffe, tariffaContratto, tariffaDefault: Number(conf.docenza_tariffa_default || 65),
      data: $('#fk-data').value || c.data_inizio || oggiIso(),
    });
    if (!$('#fk-tariffa').value) { $('#fk-tariffa').value = importo; ricalcola(); }
    $('#fk-spiega').innerHTML = `Tariffa proposta <strong>€ ${importo}</strong> (${esc(motivo)}) — correggibile.
      Per un <strong>compenso forfettario</strong> lascia vuote ore e tariffa e scrivi solo il corrispettivo.`;
  }
  const ricalcola = () => {
    const v = calcolaCorrispettivo($('#fk-ore').value, $('#fk-tariffa').value);
    if (v != null) $('#fk-corr').value = v;
  };
  /* il corrispettivo si ricalcola finché non lo si scrive a mano:
     è il modo di tenere il forfait senza che un ricalcolo lo cancelli */
  let corrAMano = false;
  $('#fk-corr').addEventListener('input', () => { corrAMano = true; });
  ['#fk-ore', '#fk-tariffa'].forEach((s) => $(s).addEventListener('input', () => { if (!corrAMano) ricalcola(); }));
  proponi();   /* anche in modifica: chi corregge vede la tariffa di riferimento */

  $('#fk-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const nome = $('#fk-nome').value.trim();
    if (!nome) return toast('Serve il nominativo.', 'err');
    const num = (sel) => ($(sel).value === '' ? null : Number($(sel).value));
    const dati = {
      nominativo: nome, persona_id: personaId,
      qualita: $('#fk-qualita').value,
      ore: num('#fk-ore'), tariffa_oraria: num('#fk-tariffa'), corrispettivo: num('#fk-corr'),
      data_incarico: $('#fk-data').value || null,
      note: $('#fk-note').value.trim() || null,
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    };
    if (dati.corrispettivo == null && dati.ore == null && dati.tariffa_oraria == null
      && !confirm('Salvo la riga senza nessun compenso?')) return;
    /* lettera già uscita: si conferma e la variazione si scrive nelle note */
    if (protocollata) {
      const riga = variazioneNote(k, dati, state.email, dataIt(oggiIso()),
        k.protocollo_out_id ? `Prot. id ${k.protocollo_out_id}` : null);
      if (riga) {
        if (!confirm(`La lettera di ${k.nominativo} è già protocollata. Salvo la correzione (${riga})?\n\nSe il compenso cambia davvero, va rifatta anche la lettera.`)) return;
        dati.note = [dati.note, riga].filter(Boolean).join('\n');
      }
    }
    attendi(btn, true);
    const { error } = nuovo
      ? await sb.from('s_corsi_incarichi').insert({ ...dati, corso_id: c.id })
      : await sb.from('s_corsi_incarichi').update(dati).eq('id', k.id);
    attendi(btn, false);
    if (error) return toast(error.message, 'err');
    toast(nuovo ? 'Incarico aggiunto.' : 'Incarico aggiornato.', 'ok');
    apriCorso(c.id);
  });
}

/* ── iscritto: persona dall'anagrafica, impresa proposta dal
      rapporto attivo alla data del corso (snapshot sulla riga) ── */
function formIscritto(c, i) {
  apriDrawer(i ? `Iscritto — ${i.nominativo}` : `Iscrivi al corso n° ${c.id}`, '', `
    ${i ? '' : `<div class="field"><label>Cerca in anagrafica *</label>
      <input id="fp-cerca" placeholder="cognome, nome o CF…">
      <div id="fp-risultati"></div></div>`}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Nominativo *</label><input id="fp-nome" value="${esc(i?.nominativo || '')}" ${i ? '' : 'readonly'}></div>
      <div class="field"><label>Codice fiscale</label><input id="fp-cf" value="${esc(i?.cf || '')}" readonly></div>
    </div>
    <div class="field"><label>Impresa (snapshot al corso)</label>
      <input id="fp-impresa" value="${esc(i?.impresa_txt || '')}">
      <div id="fp-impresa-hint" class="hint"></div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>In qualità di</label>
        <select id="fp-ruolo">${opzioniTendina(RUOLI_AZ, i ? i.ruolo : 'DIPENDENTE')}</select></div>
      <div class="field"><label>Mansione</label><input id="fp-mansione" value="${esc(i?.mansione || '')}"></div>
      <div class="field"><label>Esito</label>
        <select id="fp-esito">${Object.entries(ESITI_ISCR).map(([k, l]) =>
          `<option value="${k}" ${(i?.esito || 'in_attesa') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>Valutazione test</label><input id="fp-val" value="${esc(i?.valutazione || '')}" placeholder="es. 28/30"></div>
    </div>
    <div class="field"><label>Email (per l'invio dell'attestato)</label><input id="fp-email" data-mail="1" data-mail-chi="${esc(i?.nominativo || '')}" value="${esc(i?.email_iscrizione || '')}"></div>
    <div id="fp-att-hint"></div>
    <button class="btn btn-primary" id="fp-salva" style="margin-top:10px" ${i ? '' : 'disabled'}>${i ? 'Salva' : 'Iscrivi'}</button>`);

  collegaDoppioClickMail($('#drawer-body'));

  let personaId = i?.persona_id || null;
  let impresaId = i?.impresa_id || null;

  /* ⚠️ Lo si dice QUI, mentre lo si iscrive: è il momento in cui il dato
     si può ancora chiedere. La ricerca in anagrafica non restituisce
     nascita e luogo, quindi si va a leggerli. */
  const avvisaDati = async () => {
    const box = $('#fp-att-hint');
    if (!box) return;
    let persona = null;
    if (personaId) {
      const { data, error } = await sb.from('persone')
        .select('cf, data_nascita, comune_nascita').eq('persona_id', personaId).maybeSingle();
      /* un errore di lettura non è «non ha i dati»: si dice */
      if (error) {
        box.innerHTML = `<p class="hint" style="color:#a01f00">Non riesco a leggere l'anagrafica: ${esc(error.message)}</p>`;
        return;
      }
      persona = data;
    }
    const e = datiMancantiAttestato({
      cf: $('#fp-cf')?.value, impresa_txt: $('#fp-impresa')?.value,
      ruolo: $('#fp-ruolo')?.value, mansione: $('#fp-mansione')?.value, persona_id: personaId,
    }, persona, c);
    if (e.recuperabili.length && $('#fp-cf') && !$('#fp-cf').value) {
      const cf = e.recuperabili.find((x) => x.campo === 'cf');
      if (cf) $('#fp-cf').value = cf.valore;     /* c'è in anagrafica: si copia, non si chiede */
    }
    box.innerHTML = e.mancanti.length
      ? `<div class="dt-doc-riga" style="border-left:3px solid #c0392b;padding-left:8px;margin-top:8px">
           <strong style="color:#a01f00">Per l'attestato manca: ${esc(riassuntoMancanti(e))}.</strong>
           ${e.senzaAnagrafica
             ? ' Questo iscritto non è agganciato a nessuna scheda in anagrafica: i dati non si possono ricavare.'
             : ' Va completata la <strong>scheda in anagrafica</strong> (pagina Persone), oppure si chiedono all\'impresa dal riquadro in fondo alla scheda del corso.'}
           <span class="hint" style="display:block">L'attestato si può emettere lo stesso, ma quei campi uscirebbero con «—».</span>
         </div>`
      : '';
  };

  if (!i) {
    collegaRicercaPersone('#fp-cerca', '#fp-risultati', async (p) => {
      personaId = p.persona_id;
      $('#fp-nome').value = [p.cognome, p.titolo, p.nome].filter(Boolean).join(' ');
      $('#fp-cf').value = p.cf || '';
      $('#fp-email').value = $('#fp-email').value || p.email || '';
      $('#fp-email').dataset.mailChi = $('#fp-nome').value;
      $('#fp-salva').disabled = false;
      $('#fp-risultati').innerHTML = '<p class="hint">agganciato all\'anagrafica ✓</p>';
      // impresa dal rapporto attivo alla data del corso
      const rif = c.data_inizio || oggiIso();
      const { data: rapporti } = await sb.from('persone_imprese')
        .select('impresa_id, mansione, qualifica, data_assunzione, data_cessazione')
        .eq('persona_id', p.persona_id);
      const attivi = (rapporti || [])
        .filter((r) => !r.data_cessazione || r.data_cessazione >= rif)
        .sort((a, b) => String(b.data_assunzione || '').localeCompare(String(a.data_assunzione || '')));
      if (attivi.length) {
        const r = attivi[0];
        impresaId = r.impresa_id;
        const { data: imp } = await sb.from('imprese').select('impresa_nome').eq('impresa_id', r.impresa_id).maybeSingle();
        $('#fp-impresa').value = imp?.impresa_nome || r.impresa_id;
        if (r.mansione || r.qualifica) $('#fp-mansione').value = r.mansione || r.qualifica;
        $('#fp-impresa-hint').textContent = `proposta dal rapporto attivo al ${dataIt(rif)}${attivi.length > 1 ? ` (${attivi.length} rapporti attivi: controlla)` : ''} — correggibile`;
      } else {
        $('#fp-impresa-hint').textContent = 'nessun rapporto attivo in anagrafica alla data del corso: scrivi l\'impresa a mano (e valuta di registrare il rapporto).';
      }
      avvisaDati().catch(() => {});
    });
  } else {
    avvisaDati().catch(() => {});
  }

  $('#fp-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    const dati = {
      nominativo: $('#fp-nome').value.trim(),
      cf: $('#fp-cf').value.trim() || null,
      impresa_id: impresaId,
      impresa_txt: $('#fp-impresa').value.trim() || null,
      ruolo: $('#fp-ruolo').value || null,
      mansione: $('#fp-mansione').value.trim() || null,
      esito: $('#fp-esito').value,
      valutazione: $('#fp-val').value.trim() || null,
      email_iscrizione: $('#fp-email').value.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = i
      ? await sb.from('s_corsi_iscritti').update(dati).eq('id', i.id)
      : await sb.from('s_corsi_iscritti').insert({ ...dati, corso_id: c.id, persona_id: personaId, data_iscrizione: oggiIso() });
    attendi(btn, false);
    if (error) return toast(error.message, 'err');
    apriCorso(c.id);
  });
}

/* ── segna presenti TUTTI gli iscritti in TUTTE le giornate, con gli
   orari previsti di ciascuna giornata (25/09/2026, chiesto dall'utente:
   con un elenco lungo conviene confermare tutti insieme e poi togliere
   la presenza ai due o tre che non c'erano, dalla loro scheda). Un solo
   upsert per tutte le righe: sovrascrive quanto già salvato. */
async function segnaTuttiPresenti(giornate, iscritti) {
  const righe = [];
  for (const i of iscritti) {
    for (const g of giornate) {
      righe.push({
        iscritto_id: i.id, giornata_id: g.id, presente: true,
        ingresso1: g.dalle || null, uscita1: g.alle || null,
        ingresso2: g.dalle2 || null, uscita2: g.alle2 || null,
        ore: oreGiornata(g),
      });
    }
  }
  const { error } = await sb.from('s_corsi_presenze').upsert(righe, { onConflict: 'iscritto_id,giornata_id' });
  if (error) toast('Presenze non salvate: ' + error.message, 'err');
}

/* ── presenze per giornata di un iscritto ── */
function formPresenze(c, iscritto, giornate, righe) {
  const perG = Object.fromEntries(righe.map((r) => [r.giornata_id, r]));
  apriDrawer(`Presenze — ${iscritto.nominativo}`, '', `
    ${giornate.map((g) => {
      const r = perG[g.id] || {};
      return `<div style="border:1px solid var(--bordo);border-radius:8px;padding:8px;margin-bottom:8px" data-g="${g.id}">
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
          <input type="checkbox" class="pr-pres" ${r.presente !== false ? 'checked' : ''}>
          <strong>${dataIt(g.data)}</strong>
          <span class="hint">${orarioGiornata(g, fasciaOraria)}</span>
        </label>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
          <div class="field"><label>Ingresso</label><input type="time" class="pr-i1" value="${orario(r.ingresso1) || orario(g.dalle)}"></div>
          <div class="field"><label>Uscita</label><input type="time" class="pr-u1" value="${orario(r.uscita1) || orario(g.alle)}"></div>
          <div class="field"><label>Ingr. pom.</label><input type="time" class="pr-i2" value="${orario(r.ingresso2) || orario(g.dalle2)}"></div>
          <div class="field"><label>Usc. pom.</label><input type="time" class="pr-u2" value="${orario(r.uscita2) || orario(g.alle2)}"></div>
        </div>
      </div>`;
    }).join('') || '<p class="empty">Prima aggiungi le giornate del corso.</p>'}
    <button class="btn btn-primary" id="pr-salva">Salva le presenze</button>`);

  $('#pr-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    for (const blocco of $('#drawer-body').querySelectorAll('[data-g]')) {
      const gid = Number(blocco.dataset.g);
      const dati = {
        iscritto_id: iscritto.id, giornata_id: gid,
        presente: blocco.querySelector('.pr-pres').checked,
        ingresso1: blocco.querySelector('.pr-i1').value || null,
        uscita1: blocco.querySelector('.pr-u1').value || null,
        ingresso2: blocco.querySelector('.pr-i2').value || null,
        uscita2: blocco.querySelector('.pr-u2').value || null,
      };
      dati.ore = dati.presente ? oreDa(dati.ingresso1, dati.uscita1) + oreDa(dati.ingresso2, dati.uscita2) : 0;
      await scrivi(sb.from('s_corsi_presenze').upsert(dati, { onConflict: 'iscritto_id,giornata_id' }), 's_corsi_presenze: riga non salvata');
    }
    attendi(btn, false);
    toast('Presenze salvate.', 'ok');
    apriCorso(c.id);
  });
}

/* ── ore frequentate vs durata → % e ammissione ── */
async function calcolaFrequenze(c, giornate, iscritti, pres) {
  const oreTot = c.durata_ore || giornate.reduce((s, g) => s + oreGiornata(g), 0);
  for (const i of iscritti) {
    const mie = pres.filter((r) => r.iscritto_id === i.id);
    if (!mie.length && i.esito === 'in_attesa') continue;   // niente da calcolare
    const ore = mie.reduce((s, r) => s + Number(r.ore || 0), 0);
    const perc = oreTot ? Math.min(100, (ore / oreTot) * 100) : null;
    const dati = { ore_frequentate: Math.round(ore * 100) / 100, perc_frequenza: perc != null ? Math.round(perc * 10) / 10 : null, updated_at: new Date().toISOString() };
    if (perc != null && ['in_attesa', 'presente', 'freq_insufficiente'].includes(i.esito)) {
      dati.esito = perc >= (c.perc_freq_min || 90) ? 'presente' : 'freq_insufficiente';
    }
    await scrivi(sb.from('s_corsi_iscritti').update(dati).eq('id', i.id), 's_corsi_iscritti: riga non aggiornata');
  }
}

/* ── ricerca condivisa in anagrafica persone ── */

/* ══════════ progetti finanziati ══════════ */

function vistaProgetti() {
  apriDrawer('Progetti finanziati (rendicontazione)', '', `
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Titolo</th><th>Anno sanzioni</th><th>Ente</th><th>Finanziamento</th><th>Stato</th><th></th></tr></thead>
      <tbody>${progetti.map((p) => `<tr>
        <td><strong>${esc(p.titolo.slice(0, 50))}</strong></td>
        <td>${esc(p.anno_sanzioni || '—')}</td>
        <td>${esc(p.ente_finanziatore || '—')}</td>
        <td>${p.finanziamento != null ? `€ ${p.finanziamento}` : '—'}</td>
        <td>${esc(p.stato)}</td>
        <td><a href="#" data-mod-p="${p.id}">modifica</a> ·
            <a href="#" data-rend-p="${p.id}">📊 rendicontazione</a></td>
      </tr>`).join('') || '<tr><td colspan="6" class="empty">Nessun progetto.</td></tr>'}</tbody>
    </table></div>
    <button class="btn btn-primary btn-sm" id="pg-nuovo" style="margin-top:8px">+ Nuovo progetto</button>
    <p class="hint" style="margin-top:8px">I corsi si collegano al progetto dalla loro scheda; le prestazioni dei
      tecnici dal campo progetto della prestazione. La rendicontazione somma le due cose — attivita dei tecnici e
      docenze — come il report del vecchio gestionale (per i progetti SPISAL vale il periodo delle sanzioni).</p>`);
  $('#pg-nuovo').addEventListener('click', () => formProgetto(null));
  $('#drawer-body').querySelectorAll('[data-mod-p]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    formProgetto(progetti.find((p) => p.id === Number(a.dataset.modP)));
  }));
  $('#drawer-body').querySelectorAll('[data-rend-p]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    rendicontazione(progetti.find((p) => p.id === Number(a.dataset.rendP)));
  }));
}

/* ── rendicontazione di un progetto ──
   Due popolazioni distinte, come nel report Access: le prestazioni
   dei tecnici (s_prestazioni.progetto_id) e le docenze dei corsi
   collegati (s_corsi_incarichi). Non si sommano a occhio: il
   quadro le tiene separate e somma in fondo. */
async function rendicontazione(p) {
  if (!p) return;
  apriDrawer(`Rendicontazione — ${p.desc_breve || p.titolo.slice(0, 40)}`, '',
    '<p class="hint">Raccolgo prestazioni e docenze…</p>');

  const corsiDelProgetto = corsi.filter((c) => c.progetto_id === p.id);
  const ids = corsiDelProgetto.map((c) => c.id);
  const [{ data: prest }, { data: inc }, { data: fisc }, { data: tec }] = await Promise.all([
    sb.from('s_prestazioni')
      .select('*, s_fatture_tecnici(numero)')
      .eq('progetto_id', p.id).order('data'),
    ids.length
      ? sb.from('s_corsi_incarichi').select('*').in('corso_id', ids).order('corso_id')
      : Promise.resolve({ data: [] }),
    sb.from('s_tecnici_fiscale').select('*'),
    sb.from('tecnici').select('tecnico_id, tecnico_cognome'),
  ]);

  /* ore del personale dell'ufficio sul progetto (02/10/2026): righe di
     dettaglio attività delle presenze collegate, con la quota se la riga
     è divisa fra più progetti. Lettura fallita = si dice, non «nessuna ora». */
  const { data: lk, error: errOre } = await sb.from('s_presenze_extra_progetti')
    .select('extra_id, quota, s_presenze_extra(id, dipendente, data, causale, ore_min, note)')
    .eq('progetto_id', p.id);
  let orePersonale = [];
  if (!errOre) {
    const extraIds = (lk || []).map((x) => x.extra_id);
    const { data: altri } = extraIds.length
      ? await sb.from('s_presenze_extra_progetti').select('extra_id, progetto_id').in('extra_id', extraIds).neq('progetto_id', p.id)
      : { data: [] };
    const nomeProg = Object.fromEntries(progetti.map((x) => [x.id, x.desc_breve || x.titolo]));
    orePersonale = (lk || []).filter((x) => x.s_presenze_extra).map((x) => ({
      ...x.s_presenze_extra, quota: Number(x.quota),
      condivisa_con: (altri || []).filter((a) => a.extra_id === x.extra_id).map((a) => nomeProg[a.progetto_id] || `progetto ${a.progetto_id}`).join(', ') || null,
    })).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  }
  const minOre = orePersonale.reduce((t, r) => t + (r.ore_min || 0) * r.quota, 0);
  const hmOre = (m) => `${Math.floor(Math.round(m) / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;

  const prestazioni = (prest || []).map((r) => ({
    ...r,
    fattura_numero: r.s_fatture_tecnici?.numero || null,
    /* la nota porta davanti la provenienza Access («Access T_Soft id»,
       «Access 0T id»): in stampa serve quello che ha scritto il
       tecnico, non l'id della riga da cui e' stata importata */
    nota_breve: String(r.note || '').split('; ').filter((s) => s
      && !/^Access /.test(s) && !/^fattura Access/.test(s) && !/^doc: /.test(s)).join('; ') || null,
  }));
  /* il numero di protocollo della lettera non e' sulla riga: protocollo_out_id
     punta a s_protocollo (nessuna FK dichiarata, quindi niente embed) e sul
     report va il NUMERO del registro, non l'id della riga. */
  const incarichi = inc || [];
  const protIds = [...new Set(incarichi.map((i) => i.protocollo_out_id).filter(Boolean))];
  if (protIds.length) {
    const { data: prot } = await sb.from('s_protocollo')
      .select('id, numero, direzione, esercizio, codice').in('id', protIds);
    const di = Object.fromEntries((prot || []).map((x) => [x.id, x]));
    for (const i of incarichi) {
      i.protocollo_numero = i.protocollo_out_id ? codiceProtocollo(di[i.protocollo_out_id]) || null : null;
    }
  }

  const somma = (arr, campo) => arr.reduce((t, x) => t + Number(x[campo] || 0), 0);
  const nettoP = somma(prestazioni, 'importo');
  const nettoD = somma(incarichi, 'corrispettivo');
  const perTipo = {};
  for (const r of prestazioni) perTipo[r.tipo] = (perTipo[r.tipo] || 0) + 1;
  const eur = (n) => (Number(n) || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  apriDrawer(`Rendicontazione — ${p.desc_breve || p.titolo.slice(0, 40)}`, '', `
    <p style="margin:0 0 10px"><strong>${esc(p.titolo)}</strong><br>
      <span class="hint">${[p.delibera_num ? `delibera ${esc(p.delibera_num)}` : null,
        p.anno_sanzioni ? `sanzioni ${esc(p.anno_sanzioni)}` : null,
        p.ente_finanziatore ? esc(p.ente_finanziatore) : null].filter(Boolean).join(' · ')}</span></p>
    <div class="table-wrap"><table class="tbl">
      <tbody>
        <tr><td>Attivita dei tecnici</td><td>${prestazioni.length} prestazioni</td>
            <td style="text-align:right"><strong>€ ${eur(nettoP)}</strong></td></tr>
        <tr><td>Docenze (lettere di incarico)</td><td>${incarichi.length} su ${corsiDelProgetto.length} corsi</td>
            <td style="text-align:right"><strong>€ ${eur(nettoD)}</strong></td></tr>
        <tr><td colspan="2"><strong>Totale imponibile</strong></td>
            <td style="text-align:right"><strong>€ ${eur(nettoP + nettoD)}</strong></td></tr>
        <tr><td>Ore del personale dell'ufficio</td><td>${errOre ? '⚠ non lette' : `${orePersonale.length} righe`}</td>
            <td style="text-align:right">${errOre ? '' : `<strong>${hmOre(minOre)} ore</strong> <span class="hint">(non a costo)</span>`}</td></tr>
        ${p.finanziamento ? `<tr><td colspan="2">Finanziamento ammesso</td>
            <td style="text-align:right">€ ${eur(p.finanziamento)}</td></tr>` : ''}
      </tbody>
    </table></div>
    <p class="hint" style="margin-top:8px">${Object.entries(perTipo)
      .map(([k, n]) => `${esc(k.replace(/_/g, ' '))}: ${n}`).join(' · ') || 'Nessuna prestazione collegata.'}</p>
    <button class="btn btn-primary" id="rd-pdf" style="margin-top:10px">📄 Rendicontazione in PDF</button>
    <p class="hint" style="margin-top:8px">Il PDF ricalca il report del vecchio gestionale: prima le attivita dei
      tecnici riga per riga con la fattura che le ha pagate, poi le docenze raggruppate per corso, e in fondo il
      costo complessivo lordo (cassa e IVA secondo il regime di ciascun tecnico alla data).</p>`);

  $('#rd-pdf').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    try {
      const { pdfRendicontazione } = await import('./rendicontazione-doc.js');
      const { scaricaPdf } = await import('./corsi-doc.js');
      if (errOre) throw new Error("Non sono riuscito a leggere le ore del personale sul progetto: rendicontazione non generata. Riprova.");
      const byte = await pdfRendicontazione(p, prestazioni, corsiDelProgetto, incarichi, fisc || [], tec || [], orePersonale);
      scaricaPdf(byte, `rendicontazione-progetto-${p.id}.pdf`);
    } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
  });
}

function formProgetto(p) {
  const campo = (id, label, val, tipo = 'text') =>
    `<div class="field"><label>${label}</label><input type="${tipo}" id="pg-${id}" value="${esc(val ?? '')}"></div>`;
  apriDrawer(p ? 'Modifica progetto' : 'Nuovo progetto finanziato', '', `
    <div class="field"><label>Titolo *</label><input id="pg-titolo" value="${esc(p?.titolo || '')}"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${campo('breve', 'Descrizione breve', p?.desc_breve)}
      ${campo('sanzioni', 'Anno/periodo sanzioni', p?.anno_sanzioni, 'text')}
      ${campo('delibera', 'N° delibera', p?.delibera_num)}
      ${campo('deliberadata', 'Data delibera', p?.delibera_data, 'date')}
      ${campo('ente', 'Ente finanziatore', p?.ente_finanziatore ?? 'AZIENDA ULSS 6 EUGANEA')}
      ${campo('finanz', 'Finanziamento €', p?.finanziamento, 'number')}
      ${campo('inizio', 'Inizio', p?.data_inizio, 'date')}
      ${campo('fine', 'Fine', p?.data_fine, 'date')}
      ${campo('rendi', 'Rendicontazione', p?.data_rendicontazione, 'date')}
      ${campo('accimp', 'Acconto €', p?.acconto_importo, 'number')}
      ${campo('accdata', 'Data acconto', p?.acconto_data, 'date')}
      ${campo('saldoimp', 'Saldo €', p?.saldo_importo, 'number')}
      ${campo('saldodata', 'Data saldo', p?.saldo_data, 'date')}
    </div>
    <div class="field"><label>Stato</label>
      <select id="pg-stato">${['attivo', 'rendicontato', 'chiuso'].map((s) =>
        `<option ${(p?.stato || 'attivo') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="field"><label>Note</label><textarea id="pg-note" rows="2">${esc(p?.note || '')}</textarea></div>
    <button class="btn btn-primary" id="pg-salva" style="margin-top:8px">${p ? 'Salva' : 'Crea'}</button>`);
  $('#pg-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const titolo = $('#pg-titolo').value.trim();
    if (!titolo) return toast('Serve il titolo.', 'err');
    attendi(btn, true);
    const num = (id) => $(id).value ? Number($(id).value) : null;
    const dati = {
      titolo, desc_breve: $('#pg-breve').value.trim() || null,
      anno_sanzioni: $('#pg-sanzioni').value.trim() || null,
      delibera_num: $('#pg-delibera').value.trim() || null,
      delibera_data: $('#pg-deliberadata').value || null,
      ente_finanziatore: $('#pg-ente').value.trim() || null,
      finanziamento: num('#pg-finanz'),
      data_inizio: $('#pg-inizio').value || null,
      data_fine: $('#pg-fine').value || null,
      data_rendicontazione: $('#pg-rendi').value || null,
      acconto_importo: num('#pg-accimp'), acconto_data: $('#pg-accdata').value || null,
      saldo_importo: num('#pg-saldoimp'), saldo_data: $('#pg-saldodata').value || null,
      stato: $('#pg-stato').value, note: $('#pg-note').value.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = p
      ? await sb.from('s_progetti_formativi').update(dati).eq('id', p.id)
      : await sb.from('s_progetti_formativi').insert(dati);
    attendi(btn, false);
    if (error) return toast(error.message, 'err');
    toast(p ? 'Progetto aggiornato.' : 'Progetto creato.', 'ok');
    await carica();
    vistaProgetti();
  });
}
