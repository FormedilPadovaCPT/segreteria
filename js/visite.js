/* ============================================================
   Richiesta VISITA o SERIE di VISITE.

   Il servizio per cui esisteva la stampa Access «Richiesta di
   autorizzazione» (serie richieste 95/2014 → 1082/2026): ogni
   visita chiesta da un'impresa comporta una spesa e passa dal
   Direttore — stesso telaio delle segnalazioni e delle consulenze
   con uscita (PDF + «Autorizza dall'app», visto depositato nel
   vault, deep link #visita-<id>).

   Le richieste arrivano dalla scheda «Visita in Cantiere» del
   foglio (la serie di visite arriva dalla stessa scheda: la
   distingue il tipo o la nota dell'impresa) oppure a mano
   (telefono, mail, PEC). Pre-istruttoria come RLST: P.IVA →
   CEIV → ATECO, precedenza alle iscritte CEIV; tecnico proposto
   dalla zona del cantiere.

   Dopo l'autorizzazione: conferma via mail all'impresa, incarico
   al tecnico; il verbale poi vive nel gestionale visite.
   ============================================================ */

import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, apriDrawer, chiudiDrawer, codiceProtocollo, impresaPerPiva, testoSpesa, opzioniTendina } from './core.js';
import { APP_URL } from './config.js';
import { risolviCartella, leggiByte, idDaLink } from './drive.js';
import { scaricaEml, FIRMA_SEGRETERIA } from './eml.js';
import { RUBRICA_INTERNA } from './lookups.js';
import { caricaPassi, passoHtml } from './passo-tecnico.js';
import { ordinaPerPrecedenza, filtroDiLavoro, notaPrecedenzaHtml } from './precedenza-ceiv.js';
import { collegaRicercaImprese, collegaRicercaPersone, nomePersona } from './ricerca-anagrafica.js';
import { sezioneHtml as cantiereIncaricoHtml, collega as collegaCantiereIncarico } from './cantiere-incarico.js';
import { leggiVisitePreviste, visitePrevisteDi, visitePrevisteIncarico, VISITE_SERIE_BASE, VISITE_SERIE_MAX, tipoRichiestaCambio } from './serie-visite.js';
import { committenteTesto, importoTesto } from './cantiere-incarico-regole.js';

let pratiche = [];
let passi = null;              // il passo del tecnico sugli incarichi delle pratiche aperte (30/09/2026)
let tecnici = [];
let zone = [];
let conf = {};
let protDi = {};
/* le tendine del gestionale Access: tipo di richiesta, tipologia (col
   codice CNCPT) e oggetti — i servizi, che si spuntano in piu' d'uno */
let tipiRichiesta = [];
let tipologie = [];
let oggetti = [];
let filtro = 'aperte';

const STATI = {
  ricevuta: 'Ricevuta', autorizzata: 'Autorizzata', assegnata: 'Assegnata',
  in_corso: 'In corso', eseguita: 'Eseguita', chiusa: 'Chiusa', scartata: 'Scartata',
};
const ESITI = {
  iscritta: ['dt-ok', 'iscritta CEIV'],
  non_iscritta: ['dt-scaduto', 'NON iscritta'],
  da_verificare: ['dt-senzadata', 'da verificare'],
};
const AUT = {
  da_richiedere: ['dt-senzadata', 'da richiedere'],
  richiesta: ['dt-senzadata', 'dal Direttore'],
  approvata: ['dt-ok', 'APPROVATA'],
  respinta: ['dt-scaduto', 'respinta'],
};
const FONTI = ['telefono', 'email', 'pec', 'altro'];
const PERCORSO_VAULT = '2_AREE/Servizi_CPT/richieste/Richiesta VISITA o SERIE di VISITE';
const TIPO_DOC_VIS = 56;   // s_tipo_doc «Richiesta visita cantiere»

const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(srls?|snc|sas|spa|scarl|s\.r\.l\.s?|s\.n\.c\.|s\.a\.s\.|s\.p\.a\.)\b/gi, '')
  .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

const coordinatore = () => RUBRICA_INTERNA.find((x) => /coordinatore/i.test(x.nome)) || null;

async function carica() {
  const [{ data: p }, { data: t }, { data: z }, { data: c }] = await Promise.all([
    sb.from('s_visite_richieste').select('*').order('id', { ascending: false }),
    sb.from('tecnici').select('email, tecnico_cognome, tecnico_nome, titolo, attivo').eq('attivo', true),
    zone.length ? Promise.resolve({ data: zone }) : sb.from('tecnici_zone').select('email, comune_nome'),
    sb.from('s_config').select('chiave, valore').in('chiave', ['direttore_email', 'direttore_nome', 'direttore_firma_id']),
  ]);
  pratiche = p || [];
  passi = await caricaPassi(sb, pratiche);
  tecnici = t || [];
  zone = z || [];
  conf = Object.fromEntries((c || []).map((r) => [r.chiave, r.valore]));
  if (!tipiRichiesta.length) {
    const [{ data: tr }, { data: tp }, { data: og }] = await Promise.all([
      sb.from('s_tipo_richiesta').select('*').eq('attivo', true).order('ordine'),
      sb.from('s_tipologia_richiesta').select('*').eq('attivo', true).order('id'),
      sb.from('s_oggetto').select('*').eq('attivo', true).order('descrizione'),
    ]);
    tipiRichiesta = tr || []; tipologie = tp || []; oggetti = og || [];
  }
  const ids = [...new Set(pratiche.flatMap((x) => [x.protocollo_in_id, x.protocollo_out_id]).filter(Boolean))];
  protDi = {};
  if (ids.length) {
    const { data: pr } = await sb.from('s_protocollo').select('*').in('id', ids);
    for (const r of pr || []) protDi[r.id] = r;
  }
}

const nomeTecnico = (email) => {
  const t = tecnici.find((x) => x.email === email);
  return t ? [t.tecnico_cognome, t.titolo, t.tecnico_nome].filter(Boolean).join(' ') : (email || '');
};

/* i campi dell'incarico al tecnico (gestionale visite) per questa pratica */
function campiIncarico(p, email) {
  const cc = cantieriDi(p);
  return {
    tipo: p.tipo_richiesta === 'serie' ? 'Serie di visite' : 'Sopralluogo in Cantiere - Visita singola',
    /* la tipologia scelta in maschera; dal modulo online e' una richiesta dell'impresa */
    tipologia: tipologie.find((x) => x.id === p.tipologia_id)?.descrizione
      || (p.tipo_richiesta === 'serie' ? 'Richiesta Serie di Visite' : 'Richiesta Visita da Impresa'),
    tecnicoEmail: email, tecnicoNome: nomeTecnico(email),
    richiedente: [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.ragione_sociale].filter(Boolean).join(' — '),
    testo: p.note_modulo,
    impresa: p.ragione_sociale, impresaId: p.impresa_id,
    indirizzo: cc[0]?.indirizzo || null, comune: cc[0]?.comune || null,
    oggetto: p.tipo_richiesta === 'serie' ? 'Serie di visite' : `Visita richiesta dall'impresa`,
    referente: [p.ref_titolo, p.ref_nome, p.ref_cognome].filter(Boolean).join(' ') || null,
    cellReferente: p.ref_tel || null,
    /* (29/10/2026) una richiesta, un cantiere: il cantiere (o il lotto, o tutti i lotti) lo sceglie la segreteria
       nella pratica, e senza non si crea l'incarico. (06/11/2026) Le visite previste di una serie sono quelle
       della pratica, se la segreteria ne ha indicate di diverse; vuoto = la base del database (10) */
    mezzo: p.fonte, visitePreviste: visitePrevisteIncarico(p),
    cantiereId: p.cantiere_id || null, tuttiLotti: !!p.tutti_i_lotti, serveCantiere: true,
  };
}

/* vince la zona più specifica (stessa regola dell'import v10) */
const normComune = (s) => String(s || '').toUpperCase().replace(/\(.*$/, '').replace(/\s+/g, ' ').trim();
function tecnicoDiZona(comune) {
  const c = normComune(comune);
  if (!c) return null;
  const match = zone.filter((z) => {
    const zc = normComune(z.comune_nome);
    return zc === c || c.startsWith(zc + ' ') || zc.startsWith(c + ' ');
  });
  if (!match.length) return null;
  const maxLen = Math.max(...match.map((z) => normComune(z.comune_nome).length));
  const email = [...new Set(match.filter((z) => normComune(z.comune_nome).length === maxLen).map((z) => z.email))];
  return email.length === 1 ? email[0] : null;
}

const cantieriDi = (p) => Array.isArray(p.cantieri) ? p.cantieri : [];
const luogoBreve = (p) => {
  const cc = cantieriDi(p);
  if (!cc.length) return '—';
  const primo = [cc[0].indirizzo, cc[0].comune].filter(Boolean).join(', ');
  return cc.length > 1 ? `${primo} (+${cc.length - 1})` : primo;
};

/* ══════════ elenco ══════════ */

export async function render() {
  const host = $('#visite-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  await carica();

  /* sotto «Chiuse» compaiono anche le storiche di Access, marcate 📜 */
  let storicoDati = [];
  let storicoRighe = '';
  if (filtro === 'chiuse') {
    const { caricaStorico, righeStorico } = await import('./servizi-storico.js');
    storicoDati = (await caricaStorico()).filter((r) => /visit/i.test(r.tipologia || ''));
    storicoRighe = righeStorico(storicoDati, 9);
  }

  const aperte = pratiche.filter((p) => !['chiusa', 'scartata'].includes(p.stato));
  const daAutorizzare = aperte.filter((p) => ['da_richiedere', 'richiesta'].includes(p.aut_stato));
  const daEseguire = aperte.filter((p) => p.aut_stato === 'approvata' && !['eseguita'].includes(p.stato));

  /* nelle liste di lavoro decide la precedenza C.E.I.V., non l'arrivo (punto B12, 04/12/2026) */
  const visibili = (filtroDiLavoro(filtro) ? ordinaPerPrecedenza : (x) => x)(pratiche.filter((p) =>
    filtro === 'tutte' ? true :
    filtro === 'aperte' ? !['chiusa', 'scartata'].includes(p.stato) :
    filtro === 'autorizzare' ? (!['chiusa', 'scartata'].includes(p.stato) && ['da_richiedere', 'richiesta'].includes(p.aut_stato)) :
    ['chiusa', 'scartata'].includes(p.stato)));

  const righe = visibili.map((p) => {
    const [cCeiv, lCeiv] = ESITI[p.esito_ceiv] || ['', p.esito_ceiv || '—'];
    const [cAut, lAut] = AUT[p.aut_stato] || ['', p.aut_stato];
    const prot = [
      p.protocollo_in_id ? (protDi[p.protocollo_in_id] ? `IN ${codiceProtocollo(protDi[p.protocollo_in_id])}` : 'IN ✓') : null,
      p.protocollo_out_id ? (protDi[p.protocollo_out_id] ? `OUT ${codiceProtocollo(protDi[p.protocollo_out_id])}` : 'OUT ✓') : null,
    ].filter(Boolean).join('<br>') || '—';
    return `<tr data-id="${p.id}">
      <td>${p.progressivo ?? `m${p.id}`}${p.tipo_richiesta === 'serie' ? ' <span class="hint">serie</span>' : ''}</td>
      <td>${p.timestamp_modulo ? dataIt(p.timestamp_modulo.slice(0, 10)) : '—'}</td>
      <td><strong>${esc(p.ragione_sociale || '?')}</strong></td>
      <td>${esc(luogoBreve(p))}</td>
      <td><span class="dt-cella ${cCeiv}" style="padding:2px 8px">${esc(lCeiv)}</span></td>
      <td><span class="dt-cella ${cAut}" style="padding:2px 8px">${esc(lAut)}</span></td>
      <td>${esc(nomeTecnico(p.tecnico_assegnato || p.tecnico_proposto) || '—')}${!p.tecnico_assegnato && p.tecnico_proposto ? ' <span class="hint">(proposto)</span>' : ''}</td>
      <td class="hint" style="white-space:nowrap">${prot}</td>
      <td>${esc(STATI[p.stato] || p.stato)}${passoHtml(p, passi)}</td>
    </tr>`;
  }).join('');

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <span class="dt-cella ${daAutorizzare.length ? 'dt-senzadata' : 'dt-ok'}" style="padding:4px 10px">⏳ ${daAutorizzare.length} da autorizzare</span>
      <span class="dt-cella ${daEseguire.length ? 'dt-senzadata' : 'dt-ok'}" style="padding:4px 10px">🏗️ ${daEseguire.length} autorizzate da eseguire</span>
      <span class="dt-cella dt-ok" style="padding:4px 10px">🗂 ${aperte.length} aperte in tutto</span>
    </div>
    <div class="dt-barra">
      <div class="seg" id="vs-f">
        ${[['aperte', 'Da lavorare'], ['autorizzare', '⏳ Da autorizzare'], ['tutte', 'Tutte'], ['chiuse', 'Chiuse']].map(([v, l]) =>
          `<button class="seg-btn ${filtro === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-ghost btn-sm" id="vs-storico">📜 Storico Access</button>
        <button class="btn btn-primary btn-sm" id="vs-nuova">+ Nuova richiesta</button>
      </div>
    </div>
    ${notaPrecedenzaHtml(filtro)}
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>N°</th><th>Data</th><th>Impresa</th><th>Cantiere</th><th>CEIV</th><th>Autorizzazione</th><th>Tecnico</th><th>Protocollo</th><th>Stato</th></tr></thead>
        <tbody>${(righe + storicoRighe) || '<tr><td colspan="9" class="empty">Nessuna richiesta con questo filtro.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:10px">
      Ogni visita richiesta da un'impresa passa dall'autorizzazione del Direttore (regola dei servizi CPT).
      Precedenza alle iscritte CEIV; il verbale della visita vive poi nel gestionale.
      Lo storico Access si consulta dalla pagina Segnalazioni, scheda «Storico Access».
    </p>`;

  $('#vs-f').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { filtro = b.dataset.val; render(); }
  });
  $('#vs-nuova').addEventListener('click', nuovaRichiesta);
  $('#vs-storico').addEventListener('click', async () => {
    const { apriStoricoServizi } = await import('./servizi-storico.js');
    apriStoricoServizi(host, { titolo: 'Richieste visita storiche (Access, 2011-2026)',
      filtra: (r) => /visit/i.test(r.tipologia || ''), indietro: render });
  });
  host.querySelectorAll('tbody tr[data-id]').forEach((tr) =>
    tr.addEventListener('click', () => apriPratica(Number(tr.dataset.id))));
  if (storicoDati.length) {
    const { collegaRigheStorico } = await import('./servizi-storico.js');
    collegaRigheStorico(host, storicoDati);
  }
}

/* ══════════ inserimento manuale ══════════ */

function nuovaRichiesta() {
  const campo = (id, label, tipo = 'text', ph = '') =>
    `<div class="field"><label>${label}</label><input type="${tipo}" id="nv-${id}" placeholder="${ph}"></div>`;
  /* l'impresa scelta dall'anagrafica: se c'e', la pratica nasce gia'
     agganciata e non si ricopia niente a mano */
  let impresaScelta = null;
  let personaScelta = null;

  apriDrawer('Nuova richiesta di visita (manuale)', '', `
    <p class="hint" style="margin:0 0 10px">Per le richieste arrivate fuori dal modulo online (telefono, mail, PEC).
      Cerca prima in anagrafica: quello che c'è già non si riscrive.</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Arrivata per *</label>
        <select id="nv-fonte">${FONTI.map((f) => `<option value="${f}">${f}</option>`).join('')}</select></div>
      <div class="field"><label>Tipo di richiesta *</label>
        <select id="nv-tipo">${tipiRichiesta.map((t) =>
          `<option value="${t.id}"${t.id === 1 ? ' selected' : ''}>${esc(t.descrizione)}</option>`).join('')}</select></div>
    </div>
    <div class="field"><label>Tipologia <span class="hint">(come si classifica la visita — porta il codice CNCPT)</span></label>
      <select id="nv-tipologia"><option value="">— non indicata —</option>${tipologie.map((t) =>
        `<option value="${t.id}"${t.id === 4 ? ' selected' : ''}>${esc(t.descrizione)}${t.codice_cncpt ? ` [CNCPT ${t.codice_cncpt}]` : ''}</option>`).join('')}</select></div>

    <div class="field" style="margin-top:10px"><label>Impresa * <span class="hint">(cerca in anagrafica: ragione sociale, P.IVA o CEIV)</span></label>
      <input type="text" id="nv-cerca-imp" placeholder="almeno 3 caratteri"></div>
    <div id="nv-imp-risultati"></div>
    ${campo('ragione', 'Ragione sociale *')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${campo('piva', 'Partita IVA', 'text', '11 cifre — aggancia CEIV e anagrafica')}${campo('ceiv', 'Codice CEIV dichiarato')}
      ${campo('tel', 'Telefono')}${campo('email', 'Email')}
    </div>
    ${campo('indcant', 'Indirizzo cantiere')}
    ${campo('comcant', 'Comune cantiere', 'text', 'es. PADOVA - Q3 Est, oppure il comune')}

    <div class="field" style="margin-top:10px"><label>Referente <span class="hint">(cerca in anagrafica persone)</span></label>
      <input type="text" id="nv-cerca-per" placeholder="cognome, nome o codice fiscale"></div>
    <div id="nv-per-risultati"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${campo('refnome', 'Referente sopralluogo')}${campo('reftel', 'Cell. referente')}
    </div>

    <div class="field" style="margin-top:10px"><label>Oggetto — i servizi chiesti
      <span class="hint">(se ne spunta più d'uno)</span></label>
      <input type="text" id="nv-ogg-filtro" placeholder="filtra l'elenco…" style="margin-bottom:6px">
      <div id="nv-oggetti" style="max-height:190px;overflow:auto;border:1px solid var(--bordo);border-radius:6px;padding:6px">
        ${oggetti.map((o) => `<label data-ogg="${esc(o.descrizione.toLowerCase())}" style="display:flex;gap:7px;align-items:flex-start;padding:2px 0;font-size:13px">
          <input type="checkbox" value="${o.id}" style="margin-top:3px"><span>${esc(o.descrizione)}</span></label>`).join('')}
      </div>
      <div class="hint" id="nv-ogg-conto" style="margin-top:4px">nessuno spuntato</div></div>

    <div class="field" style="margin-top:10px"><label>Spesa</label>
      <select id="nv-spesa">
        <option value="ordinaria" selected>Ordinaria — rientra nelle visite già assegnate al tecnico</option>
        <option value="corrispettivo">A corrispettivo — la prestazione si paga a parte</option>
      </select></div>
    <div id="nv-spesa-campi" style="display:none;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Ore previste</label><input type="number" step="0.5" min="0" id="nv-ore"></div>
      <div class="field"><label>Tariffa €/ora</label><input type="number" step="0.01" min="0" id="nv-corr"></div>
    </div>
    <p class="hint" style="margin:4px 0 8px">È il dato su cui il Direttore autorizza, e finisce nel foglio della richiesta:
      «ordinaria» gli dice che la prestazione è già coperta dal monte visite del mese e non costa in più.</p>

    <div class="field"><label>Note (preferenze sul tecnico, dettagli della telefonata…)</label><textarea id="nv-note" rows="3"></textarea></div>
    <button class="btn btn-primary" id="nv-crea" style="margin-top:10px">Crea la pratica</button>`);

  /* ── anagrafica: si cerca, e alla scelta i campi si riempiono ── */
  collegaRicercaImprese('#nv-cerca-imp', '#nv-imp-risultati', (i) => {
    impresaScelta = i;
    $('#nv-ragione').value = i.impresa_nome || '';
    $('#nv-piva').value = i.piva || i.impresa_id || '';
    $('#nv-ceiv').value = i.cod_ceiv || '';
    $('#nv-tel').value = i.impresa_telefono || i.cellulare || i.impresa_telefono2 || '';
    $('#nv-email').value = i.impresa_email_ref || i.pec || i.impresa_email2 || '';
    if (!$('#nv-comcant').value) $('#nv-comcant').value = i.comune || '';
    $('#nv-imp-risultati').innerHTML = `<p class="hint">agganciata all'anagrafica ✓ ${esc(i.impresa_nome || '')}`
      + `${i.cod_ceiv ? ` — CEIV ${esc(i.cod_ceiv)}` : ''}${i.stato_cassa ? ` (${esc(i.stato_cassa)})` : ''}</p>`;
  });
  collegaRicercaPersone('#nv-cerca-per', '#nv-per-risultati', (p) => {
    personaScelta = p;
    $('#nv-refnome').value = nomePersona(p);
    if (!$('#nv-reftel').value) $('#nv-reftel').value = p.telefono || p.telefono2 || '';
    $('#nv-per-risultati').innerHTML = `<p class="hint">agganciato all'anagrafica ✓ ${esc(nomePersona(p))}</p>`;
  });

  /* i campi importo servono solo se c'e' un corrispettivo */
  $('#nv-spesa').addEventListener('change', (e) => {
    const aCorr = e.target.value === 'corrispettivo';
    $('#nv-spesa-campi').style.display = aCorr ? 'grid' : 'none';
    if (!aCorr) { $('#nv-ore').value = ''; $('#nv-corr').value = ''; }
  });

  /* ── oggetti: filtro e contatore ── */
  const contaOggetti = () => {
    const n = $('#nv-oggetti').querySelectorAll('input:checked').length;
    $('#nv-ogg-conto').textContent = n ? `${n} spuntat${n === 1 ? 'o' : 'i'}` : 'nessuno spuntato';
  };
  $('#nv-oggetti').addEventListener('change', contaOggetti);
  $('#nv-ogg-filtro').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    $('#nv-oggetti').querySelectorAll('[data-ogg]').forEach((l) => {
      l.style.display = !q || l.dataset.ogg.includes(q) || l.querySelector('input').checked ? '' : 'none';
    });
  });

  $('#nv-crea').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const ragione = $('#nv-ragione').value.trim();
    if (!ragione) return toast('Serve l\'impresa.', 'err');
    attendi(btn, true);
    const m = $('#nv-piva').value.match(/\d{10,11}/);
    const piva = m ? m[0].padStart(11, '0') : null;
    /* se l'impresa e' stata scelta dall'anagrafica l'aggancio c'e' gia';
       altrimenti si tenta con la partita IVA, come prima */
    let impresaId = impresaScelta?.impresa_id || null;
    let ceivDati = impresaScelta;
    if (!impresaId && piva) {
      const { data: imp } = await impresaPerPiva(piva, 'impresa_id, cod_ceiv, stato_cassa');
      if (imp) { impresaId = imp.impresa_id; ceivDati = imp; }
    }
    const esito = ceivDati
      ? (ceivDati.cod_ceiv && /attiv/i.test(ceivDati.stato_cassa || '') ? 'iscritta' : 'non_iscritta')
      : 'da_verificare';

    const comune = $('#nv-comcant').value.trim() || null;
    const indirizzo = $('#nv-indcant').value.trim() || null;
    const tipoId = Number($('#nv-tipo').value) || null;
    const tipo = tipiRichiesta.find((t) => t.id === tipoId);
    const oggSel = [...$('#nv-oggetti').querySelectorAll('input:checked')].map((i) => Number(i.value));

    const { data: nuova, error } = await sb.from('s_visite_richieste').insert({
      fonte: $('#nv-fonte').value,
      /* ⚠️ tipo_richiesta resta il vecchio 'visita'/'serie': tutta la
         vista lo confronta cosi' (elenco, dettaglio, PDF di
         autorizzazione, oggetto della mail). La voce vera dell'Access
         sta in tipo_richiesta_id, che e' il dato ricco. */
      tab_origine: 'visita',
      tipo_richiesta: /serie/i.test(tipo?.descrizione || '') ? 'serie' : 'visita',
      tipo_richiesta_id: tipoId,
      tipologia_id: Number($('#nv-tipologia').value) || null,
      oggetti: oggSel.length ? oggSel : null,
      timestamp_modulo: new Date().toISOString(),
      ragione_sociale: ragione,
      partita_iva: piva || $('#nv-piva').value.trim() || null,
      codice_ceiv_dich: $('#nv-ceiv').value.trim() || null,
      telefono: $('#nv-tel').value.trim() || null,
      email: $('#nv-email').value.trim() || null,
      cantieri: (indirizzo || comune) ? [{ indirizzo, comune }] : null,
      ref_nome: $('#nv-refnome').value.trim() || null,
      ref_tel: $('#nv-reftel').value.trim() || null,
      note_modulo: $('#nv-note').value.trim() || null,
      spesa_ordinaria: $('#nv-spesa').value === 'ordinaria',
      ore: $('#nv-ore').value ? Number($('#nv-ore').value) : null,
      corrispettivo: $('#nv-corr').value ? Number($('#nv-corr').value) : null,
      impresa_id: impresaId,
      persona_id: personaScelta?.persona_id || null,
      esito_ceiv: esito,
      ceiv_verificato_il: new Date().toISOString(),
      tecnico_proposto: tecnicoDiZona(comune),
      aggiornato_da: state.email,
    }).select('id').single();
    attendi(btn, false);
    if (error) return toast('Creazione non riuscita: ' + error.message, 'err');
    toast('Pratica creata.', 'ok');
    await render();
    apriPratica(nuova.id);
  });
}

/* ══════════ dettaglio e flusso ══════════ */

export async function apriPratica(id) {
  const p = pratiche.find((x) => x.id === id);
  if (!p) return;

  let imp = null;
  if (p.partita_iva && /^\d{11}$/.test(p.partita_iva)) {
    const { data } = await impresaPerPiva(p.partita_iva, 'impresa_id, impresa_nome, cod_ceiv, cassa_edile, stato_cassa, data_agg_access');
    imp = data;
  }
  let ateco = [];
  if (imp) {
    const { data } = await sb.from('imprese_ateco').select('codice').eq('impresa_id', imp.impresa_id);
    ateco = data || [];
  }
  const edile = ateco.length ? ateco.some((a) => /^4[123]/.test(a.codice)) : null;

  /* l'esito CEIV «da verificare» si propone dall'anagrafica (lista Cassa
     Edile): la maschera lo mostra già scelto, il Salva lo conferma */
  const esitoAnag = imp ? (imp.cod_ceiv && /attiv/i.test(imp.stato_cassa || '') ? 'iscritta' : 'non_iscritta') : null;
  const esitoProposto = p.esito_ceiv === 'da_verificare' && esitoAnag ? esitoAnag : p.esito_ceiv;
  const codiceProposto = p.codice_ceiv_dich || imp?.cod_ceiv || '';
  const sonoDirettore = state.email && conf.direttore_email &&
    state.email.toLowerCase() === conf.direttore_email.toLowerCase();
  const [cAut, lAut] = AUT[p.aut_stato] || ['', p.aut_stato];
  const cc = cantieriDi(p);
  const campo = (l, v) => v ? `<div class="dt-doc-riga"><strong>${l}:</strong> ${esc(v)}</div>` : '';

  apriDrawer(`Richiesta n° ${p.progressivo ?? `m${p.id}`} — ${p.ragione_sociale || ''}`, '', `
    <div class="dt-quadro-riga">
      <span class="dt-dot ${imp && p.esito_ceiv === 'iscritta' ? 'dt-ok' : imp ? 'dt-scaduto' : 'dt-senzadata'}"></span>
      <span class="dt-quadro-req">CEIV</span>
      <span class="dt-quadro-stato">${imp
        ? `${imp.cod_ceiv ? `cod. ${esc(imp.cod_ceiv)} — ${esc(imp.stato_cassa || '')}` : 'nessun codice in anagrafica'}${imp.data_agg_access ? ` · lista al ${dataIt(imp.data_agg_access)}` : ''}`
        : `non in anagrafica (dichiarato: ${esc(p.codice_ceiv_dich || '—')}) — la precedenza CEIV decide l'ordine`}</span>
    </div>
    <div class="dt-quadro-riga">
      <span class="dt-dot ${edile === true ? 'dt-ok' : edile === false ? 'dt-scaduto' : 'dt-senzadata'}"></span>
      <span class="dt-quadro-req">Settore edile (ATECO)</span>
      <span class="dt-quadro-stato">${edile === true ? 'sì' : edile === false ? 'fuori dalle costruzioni' : 'da verificare'}</span>
    </div>
    <div class="dt-quadro-riga">
      <span class="dt-dot ${cAut}"></span>
      <span class="dt-quadro-req">Autorizzazione Direttore</span>
      <span class="dt-quadro-stato">${esc(lAut)}${p.autorizzata_da ? ` — ${esc(p.autorizzata_da)} il ${p.data_autorizzazione ? dataIt(p.data_autorizzazione) : '?'}` : ''}
        ${p.aut_drive_url ? ` · <a href="${esc(p.aut_drive_url)}" target="_blank" rel="noopener">documento</a>` : ''}</span>
    </div>
    <div class="dt-quadro-riga">
      <span class="dt-dot ${p.tecnico_assegnato ? 'dt-ok' : p.tecnico_proposto ? 'dt-senzadata' : 'dt-mancante'}"></span>
      <span class="dt-quadro-req">Tecnico</span>
      <span class="dt-quadro-stato">${p.tecnico_assegnato
        ? `assegnato: ${esc(nomeTecnico(p.tecnico_assegnato))}${p.tecnico_proposto && p.tecnico_proposto !== p.tecnico_assegnato
            ? ` — la zona proponeva ${esc(nomeTecnico(p.tecnico_proposto))} (cambio della segreteria)` : ''}`
        : p.tecnico_proposto ? `proposto dalla zona: ${esc(nomeTecnico(p.tecnico_proposto))} — da confermare o cambiare se non disponibile nei tempi` : 'da assegnare'}</span>
    </div>
    ${p.protocollo_in_id ? `
    <div class="dt-quadro-riga">
      <span class="dt-dot dt-ok"></span>
      <span class="dt-quadro-req">Protocollo IN</span>
      <span class="dt-quadro-stato"><strong>${esc(protDi[p.protocollo_in_id] ? codiceProtocollo(protDi[p.protocollo_in_id]) : 'protocollata')}</strong>${!state.soloDirettore && protDi[p.protocollo_in_id] ? ` · <a href="#" data-apri-prot="${p.protocollo_in_id}">apri nel registro</a>` : ''}</span>
    </div>` : ''}

    <hr style="margin:14px 0;border:0;border-top:1px solid var(--bordo)">
    ${campo('Arrivata', [p.fonte, p.timestamp_modulo ? dataIt(p.timestamp_modulo.slice(0, 10)) : null].filter(Boolean).join(' — '))}
    ${campo('Tipo', tipiRichiesta.find((t) => t.id === p.tipo_richiesta_id)?.descrizione
      || (p.tipo_richiesta === 'serie' ? `Serie di visite (${cc.length} cantieri)` : `Visita singola${p.tipo_visita ? ` — ${p.tipo_visita}` : ''}`))}
    ${(() => { const t = tipologie.find((x) => x.id === p.tipologia_id);
      return t ? campo('Tipologia', t.descrizione + (t.codice_cncpt ? ` — codice CNCPT ${t.codice_cncpt}` : '')) : ''; })()}
    ${p.oggetti?.length ? campo('Oggetto',
      p.oggetti.map((id) => oggetti.find((o) => o.id === id)?.descrizione || `#${id}`).join('; ')) : ''}
    ${campo('P.IVA', p.partita_iva)}
    ${campo('Sede', [p.ind_legale, p.ind_amm].filter(Boolean).join(' / '))}
    ${campo('Legale rappr.', [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.rl_cf].filter(Boolean).join(' — '))}
    ${campo('Contatti', [p.telefono, p.cellulare, p.email].filter(Boolean).join(' — '))}
    ${campo('Referente sopralluogo', [[p.ref_titolo, p.ref_nome, p.ref_cognome].filter(Boolean).join(' '), p.ref_tel].filter(Boolean).join(' — '))}
    ${cc.map((c, i) => `<div class="dt-doc-riga"><strong>Cantiere ${cc.length > 1 ? i + 1 : ''}:</strong> ${esc([c.indirizzo, c.comune].filter(Boolean).join(', ') || '—')}${committenteTesto(c.committente) ? ` — comm. ${esc(committenteTesto(c.committente))}` : ''}${importoTesto(c.importo) ? ` — ${esc(importoTesto(c.importo))}` : ''}${c.durata ? ` — ${esc(c.durata)}` : ''}</div>`).join('')}
    ${p.note_modulo ? `<div class="dt-doc-riga"><strong>Note del modulo:</strong><br>${esc(p.note_modulo)}</div>` : ''}
    ${state.soloDirettore ? '' : cantiereIncaricoHtml()}

    <hr style="margin:14px 0;border:0;border-top:1px solid var(--bordo)">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Visita singola o serie${p.tipo_visita ? ` <span class="hint">(l’impresa ha scelto: ${esc(p.tipo_visita)})</span>` : ''}</label>
        <select id="vs-tipo" ${p.incarico_id || p.aut_stato === 'approvata' ? 'disabled title="Il Direttore ha già autorizzato la pratica così: per cambiarla serve una nuova autorizzazione"' : ''}>
          <option value="visita" ${p.tipo_richiesta === 'serie' ? '' : 'selected'}>Visita singola</option>
          <option value="serie" ${p.tipo_richiesta === 'serie' ? 'selected' : ''}>Serie di visite</option>
        </select></div>
      <div class="field"><label>Stato pratica</label>
        <select id="vs-stato">${opzioniTendina(Object.entries(STATI), p.stato)}</select></div>
      <div class="field"><label>Tecnico assegnato</label>
        <select id="vs-tecnico">${opzioniTendina(tecnici.map((t) => [t.email, nomeTecnico(t.email)]), (p.tecnico_assegnato || p.tecnico_proposto), { vuota: true })}</select></div>
      <div class="field"><label>Esito CEIV${esitoProposto !== p.esito_ceiv ? ' <span class="hint">(dall’anagrafica: Salva per confermare)</span>' : ''}</label>
        <select id="vs-esitoceiv">${Object.keys(ESITI).map((k) =>
          `<option value="${k}" ${esitoProposto === k ? 'selected' : ''}>${ESITI[k][1]}</option>`).join('')}</select></div>
      <div class="field"><label>Codice CEIV</label>
        <input id="vs-codceiv" value="${esc(codiceProposto)}"></div>
      <div class="field"><label>Spesa</label>
        <select id="vs-spesa">
          <option value="ordinaria" ${p.spesa_ordinaria === false ? '' : 'selected'}>Ordinaria — già nelle visite del mese</option>
          <option value="corrispettivo" ${p.spesa_ordinaria === false ? 'selected' : ''}>A corrispettivo</option>
        </select></div>
      <div class="field"><label>Ore</label>
        <input type="number" step="0.5" id="vs-ore" value="${p.ore ?? ''}"></div>
      <div class="field"><label>Tariffa €/ora</label>
        <input type="number" step="0.01" id="vs-corr" value="${p.corrispettivo ?? ''}"></div>
      ${p.tipo_richiesta === 'serie' ? `<div class="field"><label>Visite della serie <span class="hint">(di norma ${VISITE_SERIE_BASE})</span></label>
        <input type="number" min="1" max="${VISITE_SERIE_MAX}" step="1" id="vs-previste" value="${visitePrevisteDi(p)}"
          ${p.incarico_id || p.aut_stato === 'approvata' ? 'disabled title="Il Direttore ha già autorizzato questo numero: per cambiarlo serve una nuova autorizzazione"' : ''}></div>` : ''}
    </div>
    <div class="field" style="margin-top:8px"><label>Note dell'ufficio</label>
      <textarea id="vs-note">${esc(p.note_ufficio || '')}</textarea></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px">
      <button class="btn btn-primary" id="vs-salva">Salva</button>
    </div>

    <hr style="margin:16px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 6px">Autorizzazione del Direttore</h4>
    ${['approvata', 'respinta'].includes(p.aut_stato) ? `
      <p class="hint" style="margin:0 0 10px">Autorizzazione ${p.aut_stato} da <strong>${esc(p.autorizzata_da || '?')}</strong>${p.data_autorizzazione ? ` il ${dataIt(p.data_autorizzazione)}` : ''}
        (${p.aut_modalita === 'app' ? 'dall’app' : 'giro cartaceo'}).
        ${p.aut_drive_url ? `<a href="${esc(p.aut_drive_url)}" target="_blank" rel="noopener">Apri il documento</a>.` : ''}</p>
      ${p.aut_stato === 'approvata' ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary" id="vs-conferma">📧 Mail di conferma all'impresa</button>
        ${state.soloDirettore ? '' : `<button class="btn btn-primary" id="vs-lettera">📨 Lettera di incarico al tecnico</button>`}
        ${!p.incarico_id ? `<button class="btn btn-ghost" id="vs-incarico">📌 Crea l'incarico al tecnico (gestionale)</button>` : `<span class="dt-cella dt-ok" style="padding:4px 10px">incarico n° ${p.incarico_id} nel gestionale</span>`}
      </div>` : ''}` : `
      <p class="hint" style="margin:0 0 10px">La visita richiesta da un'impresa comporta una spesa:
        non è lavorabile finché il Direttore non autorizza.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-ghost" id="vs-autpdf">📄 Richiesta di autorizzazione (PDF + mail)</button>
        ${sonoDirettore ? `
          <button class="btn btn-primary" id="vs-approva">✅ Approva (Direttore)</button>
          <button class="btn btn-ghost" id="vs-respingi">⛔ Respingi</button>` : `
          <button class="btn btn-ghost" id="vs-cartacea">✍️ Registra l'esito del giro cartaceo</button>`}
      </div>`}

    <hr style="margin:16px 0;border:0;border-top:1px solid var(--bordo)">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${!p.protocollo_in_id ? '<button class="btn btn-ghost btn-sm" id="vs-protin">📥 Protocolla la richiesta (IN)</button>' : ''}
    </div>
    <p class="hint" style="margin-top:6px">Il PDF di riepilogo del modulo è il documento da protocollare;
      il verbale della visita vive poi nel gestionale.</p>
  `);

  $('#drawer-body').querySelectorAll('[data-apri-prot]').forEach((a) =>
    a.addEventListener('click', async (e) => {
      e.preventDefault();
      chiudiDrawer();
      const mod = await import('./protocollo.js');
      mod.apriDettaglio(Number(a.dataset.apriProt));
    }));

  /* (01/12/2026) visita singola o serie: si salva subito e la maschera si ridisegna, così compare (o sparisce)
     il campo «Visite della serie» da far autorizzare. Prima il tipo non si poteva cambiare (BARZON, n. 7). */
  $('#vs-tipo')?.addEventListener('change', async (ev) => {
    const cambio = tipoRichiestaCambio(p, ev.currentTarget.value);
    if (!cambio) return;
    if (p.aut_stato === 'richiesta' && !confirm('Il foglio per il Direttore è già stato preparato come «' + (p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita singola') + '». Dopo il cambio va rifatto con «Richiesta di autorizzazione». Cambio?')) {
      ev.currentTarget.value = p.tipo_richiesta === 'serie' ? 'serie' : 'visita'; return;
    }
    const { error } = await sb.from('s_visite_richieste').update({ ...cambio, aggiornato_da: state.email, updated_at: new Date().toISOString() }).eq('id', p.id);
    if (error) { toast('Tipo non cambiato: ' + error.message, 'err'); ev.currentTarget.value = p.tipo_richiesta === 'serie' ? 'serie' : 'visita'; return; }
    toast(cambio.tipo_richiesta === 'serie' ? `Ora è una serie di visite: sotto c’è il numero di visite da far autorizzare (di norma ${VISITE_SERIE_BASE}).` : 'Ora è una visita singola.', 'ok', 6000);
    await render();
    apriPratica(p.id);
  });
  $('#vs-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    /* (06/11/2026) le visite della serie: si scrivono solo se il numero è cambiato */
    const prev = $('#vs-previste') && !$('#vs-previste').disabled ? leggiVisitePreviste($('#vs-previste').value) : null;
    if (prev?.errore) return toast(prev.errore, 'err');
    const cambiaPrev = prev && prev.valore !== (p.visite_previste ?? null);
    attendi(btn, true);
    const { error } = await sb.from('s_visite_richieste').update({
      ...(cambiaPrev ? { visite_previste: prev.valore } : {}),
      stato: $('#vs-stato').value,
      tecnico_assegnato: $('#vs-tecnico').value || null,
      esito_ceiv: $('#vs-esitoceiv').value,
      codice_ceiv_dich: $('#vs-codceiv').value.trim() || null,
      spesa_ordinaria: $('#vs-spesa').value === 'ordinaria',
      ore: $('#vs-ore').value ? Number($('#vs-ore').value) : null,
      corrispettivo: $('#vs-corr').value ? Number($('#vs-corr').value) : null,
      note_ufficio: $('#vs-note').value.trim() || null,
      aggiornato_da: state.email,
      updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    attendi(btn, false);
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 'err');
    toast('Pratica aggiornata.', 'ok');
    /* tecnico cambiato con l'incarico già creato: riassegna e avvisa entrambi (08/09/2026) */
    if (p.incarico_id && $('#vs-tecnico').value) {
      const { riassegnaTecnico } = await import('./incarico-tecnico.js');
      await riassegnaTecnico({ tabella: 's_visite_richieste', pratica: p, nuovoEmail: $('#vs-tecnico').value,
        noteAttuali: $('#vs-note').value.trim() || null });
    }
    /* la scheda resta aperta sullo stesso oggetto: senza questo i bottoni
       successivi (PDF al Direttore) lavoravano coi dati di prima del
       salvataggio (consulenza n. 1 del 24/09/2026) */
    Object.assign(p, daMaschera(p), { tecnico_assegnato: $('#vs-tecnico').value || null });
    await render();
  });

  $('#vs-autpdf')?.addEventListener('click', (ev) => richiestaAutorizzazione(p, ev.currentTarget));
  $('#vs-approva')?.addEventListener('click', (ev) => decidiDaApp(p, 'approvata', ev.currentTarget));
  $('#vs-respingi')?.addEventListener('click', (ev) => decidiDaApp(p, 'respinta', ev.currentTarget));
  $('#vs-cartacea')?.addEventListener('click', () => registraCartacea(p));
  $('#vs-conferma')?.addEventListener('click', () => mailConferma(p));
  $('#vs-lettera')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    const { letteraIncaricoTecnico } = await import('./incarico-tecnico.js');
    const id = await letteraIncaricoTecnico({ tabella: 's_visite_richieste', pratica: p,
      campi: campiIncarico(p, $('#vs-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto),
      oggettoPratica: `${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita'} n° ${p.progressivo ?? p.id} richiesta da ${p.ragione_sociale || '?'}`,
      spesaTxt: testoSpesa(daMaschera(p)) });
    attendi(btn, false);
    if (id) { await render(); apriPratica(p.id); }
  });
  $('#vs-incarico')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    /* per le autorizzazioni registrate a posteriori, che non passano dal gancio automatico */
    const email = $('#vs-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto;
    attendi(btn, true);
    const { creaIncaricoDaPratica } = await import('./incarico-tecnico.js');
    await creaIncaricoDaPratica({ tabella: 's_visite_richieste', pratica: p, ...campiIncarico(p, email) });
    attendi(btn, false);
    await render();
    apriPratica(p.id);
  });
  $('#vs-protin')?.addEventListener('click', () => protocollaIn(p));
  if (!state.soloDirettore) collegaCantiereIncarico(p, { dopo: async () => { await render(); apriPratica(p.id); } })
    .catch((e) => toast('Riquadro del cantiere non caricato: ' + (e.message || e), 'err'));
}

/* La pratica con i campi come sono A VIDEO nella maschera, anche se non
   ancora salvati: il foglio al Direttore dice quello che l'ufficio ha
   scelto, non quello che c'era nel database all'apertura (24/09/2026). */
function daMaschera(p) {
  const q = { ...p };
  if ($('#vs-esitoceiv')) q.esito_ceiv = $('#vs-esitoceiv').value;
  if ($('#vs-codceiv')) q.codice_ceiv_dich = $('#vs-codceiv').value.trim() || null;
  if ($('#vs-spesa')) {
    q.spesa_ordinaria = $('#vs-spesa').value === 'ordinaria';
    q.ore = $('#vs-ore')?.value ? Number($('#vs-ore').value) : null;
    q.corrispettivo = $('#vs-corr')?.value ? Number($('#vs-corr').value) : null;
  }
  /* (06/11/2026) le visite della serie come sono nel campo; un numero non valido resta segnato in
     erroreVisite, e il foglio al Direttore e l'incarico si fermano (visiteValide): meglio che uscire
     con un numero diverso da quello scritto */
  if ($('#vs-previste') && !$('#vs-previste').disabled) {
    const r = leggiVisitePreviste($('#vs-previste').value);
    if (r.errore) q.erroreVisite = r.errore;
    else q.visite_previste = r.valore;
  }
  return q;
}
const visiteValide = (q) => { if (q.erroreVisite) throw new Error(q.erroreVisite); return q; };
const voce = (campi, etichetta) => campi.find(([l]) => l === etichetta)?.[1] || '—';

function campiVisita(p) {
  const cc = cantieriDi(p);
  const righeCantieri = cc.map((c, i) => [
    cc.length > 1 ? `Cantiere ${i + 1}` : 'Cantiere',
    [[c.indirizzo, c.comune].filter(Boolean).join(', '), committenteTesto(c.committente) ? `comm. ${committenteTesto(c.committente)}` : null,
      importoTesto(c.importo) || null, c.durata].filter(Boolean).join(' — ') || '—',
  ]);
  return [
    ['Pratica', `Richiesta visita n° ${p.progressivo || p.id}${p.fonte && p.fonte !== 'modulo' ? ` (arrivata per ${p.fonte})` : ' (modulo online)'}`],
    ['Data richiesta', p.timestamp_modulo ? p.timestamp_modulo.slice(0, 10).split('-').reverse().join('/') : '—'],
    /* la tipologia scelta in maschera, se c'e': prima era dedotta dal solo
       «serie/visita», e sul foglio di autorizzazione usciva sempre una
       delle due voci anche quando la richiesta era un'altra cosa */
    ['Tipologia richiesta', tipologie.find((t) => t.id === p.tipologia_id)?.descrizione
      || (p.tipo_richiesta === 'serie' ? 'Richiesta Serie di Visite' : 'Richiesta Visita da Impresa')],
    ['Tipo di richiesta', tipiRichiesta.find((t) => t.id === p.tipo_richiesta_id)?.descrizione],
    /* (06/11/2026) il Direttore autorizza anche QUANTE visite: di norma 10, la segreteria può proporne altre */
    ...(p.tipo_richiesta === 'serie'
      ? [['Visite della serie', `${visitePrevisteDi(p)}${p.visite_previste ? ` (di norma ${VISITE_SERIE_BASE})` : ''}`]] : []),
    ['Oggetto', (p.oggetti || []).map((id) => oggetti.find((o) => o.id === id)?.descrizione).filter(Boolean).join('; ')],
    ['Impresa', [p.ragione_sociale, p.partita_iva ? `P.IVA ${p.partita_iva}` : ''].filter(Boolean).join(' — ')],
    ['CEIV', p.esito_ceiv === 'iscritta' ? `iscritta (cod. ${p.codice_ceiv_dich || '—'})` : p.esito_ceiv === 'non_iscritta' ? 'NON iscritta' : 'da verificare'],
    ['Legale rappr.', [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.telefono, p.cellulare, p.email].filter(Boolean).join(' — ')],
    ...righeCantieri,
    ['Referente sopralluogo', [[p.ref_titolo, p.ref_nome, p.ref_cognome].filter(Boolean).join(' '), p.ref_tel].filter(Boolean).join(' — ')],
    /* Il Direttore autorizza una SPESA, e deve vederla: tariffa oraria e
       totale, oppure «ordinaria» (testoSpesa in core.js) */
    ['Spesa prevista', testoSpesa(p)],
    ['Note', p.note_modulo],
  ];
}

async function richiestaAutorizzazione(p, btn) {
  attendi(btn, true, 'Preparo…');
  try {
    const tecnico = nomeTecnico($('#vs-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto);
    const q = visiteValide(daMaschera(p));
    const campi = campiVisita(q);
    const { pdfRichiestaAutCampi } = await import('./segnalazioni-doc.js');
    const byte = await pdfRichiestaAutCampi(campi, tecnico,
      'Ai sensi della procedura sui servizi CPT, si chiede al Direttore l’autorizzazione a effettuare la visita richiesta dall’impresa.');
    const n = p.progressivo ?? `m${p.id}`;
    scaricaEml({
      to: conf.direttore_email || 'direzione@formedilpadova.it',
      cc: coordinatore() ? [coordinatore().email] : [],
      oggetto: `Formedil Padova - Area Sicurezza e Salute - Richiesta di autorizzazione - ${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita'} n. ${n}`,
      corpo: `Egr. Direttore,

vogliate trovare in allegato la richiesta di autorizzazione per la ${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita'} n. ${n} richiesta da ${p.ragione_sociale || '?'} (${esitoBreve(q)}).
Tecnico proposto: ${tecnico || 'da assegnare'}.
${p.tipo_richiesta === 'serie' ? `Visite della serie: ${visitePrevisteDi(q)}.\n` : ''}Spesa prevista: ${voce(campi, 'Spesa prevista')}.

>>>> ✅ Apri la pratica e autorizza (pratica da autorizzare: si apre direttamente nell'app):
${APP_URL}#visita-${p.id}

In alternativa resta il giro cartaceo: firmare il foglio allegato e restituirlo alla Segreteria.

Distinti saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: `richiesta-autorizzazione_visita-${n}_${slug(p.ragione_sociale)}.pdf`, byte }],
      nomeFile: `richiesta-autorizzazione-visita-${n}.eml`,
    });
    /* quello che è uscito sul foglio si salva: pratica e documento dicono la stessa cosa */
    const { error: errAgg } = await sb.from('s_visite_richieste').update({
      aut_stato: p.aut_stato === 'da_richiedere' ? 'richiesta' : p.aut_stato,
      aut_richiesta_il: new Date().toISOString(),
      esito_ceiv: q.esito_ceiv, codice_ceiv_dich: q.codice_ceiv_dich,
      spesa_ordinaria: q.spesa_ordinaria, ore: q.ore, corrispettivo: q.corrispettivo,
      ...(p.tipo_richiesta === 'serie' && 'visite_previste' in q && q.visite_previste !== (p.visite_previste ?? null)
        ? { visite_previste: q.visite_previste } : {}),
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    if (errAgg) toast('Bozza scaricata, ma la pratica non si è aggiornata: ' + errAgg.message, 'err');
    toast('Bozza mail al Direttore scaricata: aprila da Outlook e premi Invia.', 'ok');
    await render();
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

const esitoBreve = (p) => p.esito_ceiv === 'iscritta' ? 'iscritta CEIV'
  : p.esito_ceiv === 'non_iscritta' ? 'NON iscritta CEIV' : 'CEIV da verificare';

async function decidiDaApp(p, esito, btn) {
  if (!confirm(`${esito === 'approvata' ? 'APPROVI' : 'RESPINGI'} la ${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita'} n° ${p.progressivo ?? p.id} per ${p.ragione_sociale}? Il visto col tuo nome finisce nel documento.`)) return;
  const note = esito === 'respinta' ? (prompt('Motivo (facoltativo):') || null) : null;
  attendi(btn, true, 'Registro il visto…');
  try {
    const tecnico = nomeTecnico($('#vs-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto);
    let firmaByte = null;
    if (conf.direttore_firma_id) {
      try { firmaByte = await leggiByte(conf.direttore_firma_id); } catch { /* senza firma il visto vale lo stesso */ }
    }
    const adesso = new Date();
    const visto = {
      esito,
      nome: conf.direttore_nome || 'Il Direttore',
      data_ora: `${dataIt(adesso.toISOString().slice(0, 10))} ore ${String(adesso.getHours()).padStart(2, '0')}:${String(adesso.getMinutes()).padStart(2, '0')}`,
      utente: state.email,
      note,
    };
    const q = visiteValide(daMaschera(p));
    const { pdfAutorizzazioneCampi } = await import('./segnalazioni-doc.js');
    const byte = await pdfAutorizzazioneCampi(campiVisita(q), tecnico, visto, firmaByte,
      p.tipo_richiesta === 'serie' ? 'Autorizzazione serie di visite' : 'Autorizzazione visita richiesta dall’impresa');

    const cart = await risolviCartella(PERCORSO_VAULT);
    if (!cart.id) throw new Error('Cartella delle richieste visita non trovata su Drive');
    const data = oggiIso().replace(/-/g, '_');
    const n = p.progressivo ?? `m${p.id}`;
    const nomeFile = `${data}_AUT_CPT-Padova_visita-richiesta-${n}-${slug(p.ragione_sociale)}${esito === 'respinta' ? '_respinta' : ''}.pdf`;
    const { data: su, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
      body: { action: 'upload', filename: nomeFile, mime_type: 'application/pdf',
        base64: btoa(Array.from(byte, (b) => String.fromCharCode(b)).join('')), parent_id: cart.id },
    });
    if (errUp || su?.error) throw new Error('Deposito su Drive non riuscito: ' + (su?.error || errUp.message));

    const { error } = await sb.from('s_visite_richieste').update({
      aut_stato: esito,
      aut_modalita: 'app',
      autorizzata_da: `${visto.nome} (${state.email})`,
      data_autorizzazione: oggiIso(),
      aut_note: note,
      aut_drive_id: su.drive_file_id,
      aut_drive_url: su.drive_url,
      tecnico_assegnato: $('#vs-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto,
      stato: esito === 'approvata' ? 'autorizzata' : 'scartata',
      /* (06/11/2026) le visite della serie autorizzate sono quelle scritte sul foglio col visto */
      ...(p.tipo_richiesta === 'serie' && 'visite_previste' in q && q.visite_previste !== (p.visite_previste ?? null)
        ? { visite_previste: q.visite_previste } : {}),
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    if (error) throw new Error(error.message);
    if (esito === 'approvata') {
      const { creaIncaricoDaPratica } = await import('./incarico-tecnico.js');
      await creaIncaricoDaPratica({ tabella: 's_visite_richieste', pratica: p,
        ...campiIncarico(q, $('#vs-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto) });
    }
    toast(`Autorizzazione ${esito} registrata: il documento col visto è su Drive.`, 'ok');
    await render();
    apriPratica(p.id);
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

function registraCartacea(p) {
  apriDrawer(`Esito cartaceo — richiesta n° ${p.progressivo ?? p.id}`, '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Esito *</label>
        <select id="vc-esito"><option value="approvata">Approvata</option><option value="respinta">Respinta</option></select></div>
      <div class="field"><label>Data della firma *</label><input type="date" id="vc-data" value="${oggiIso()}"></div>
    </div>
    <div class="field"><label>Firmata da</label><input id="vc-chi" value="${esc(conf.direttore_nome || '')}"></div>
    <div class="field"><label>Link Drive della scansione (facoltativo)</label><input id="vc-link"></div>
    <button class="btn btn-primary" id="vc-salva" style="margin-top:10px">Registra</button>`);
  $('#vc-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const esito = $('#vc-esito').value;
    attendi(btn, true);
    const fid = idDaLink($('#vc-link').value);
    const { error } = await sb.from('s_visite_richieste').update({
      aut_stato: esito, aut_modalita: 'cartacea',
      autorizzata_da: $('#vc-chi').value.trim() || conf.direttore_nome || 'Il Direttore',
      data_autorizzazione: $('#vc-data').value || oggiIso(),
      aut_drive_id: fid, aut_drive_url: fid ? $('#vc-link').value.trim() : null,
      stato: esito === 'approvata' ? 'autorizzata' : 'scartata',
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    attendi(btn, false);
    if (error) return toast('Registrazione non riuscita: ' + error.message, 'err');
    if (esito === 'approvata') {
      const { creaIncaricoDaPratica } = await import('./incarico-tecnico.js');
      await creaIncaricoDaPratica({ tabella: 's_visite_richieste', pratica: p,
        ...campiIncarico(p, p.tecnico_assegnato || p.tecnico_proposto) });
    }
    toast('Esito registrato.', 'ok');
    await render();
    apriPratica(p.id);
  });
}

function mailConferma(p) {
  const rl = [p.rl_titolo || 'Sig.', p.rl_nome, p.rl_cognome].filter(Boolean).join(' ');
  const tecnico = nomeTecnico(p.tecnico_assegnato);
  scaricaEml({
    to: p.email || '',
    cc: coordinatore() ? [coordinatore().email] : [],
    oggetto: `Formedil Padova - Area Sicurezza e Salute - Conferma ${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita in cantiere'}`,
    corpo: `Spett.le ${(p.ragione_sociale || '').toUpperCase()},
${rl ? `alla c.a. ${rl},` : ''}

con riferimento alla Vostra richiesta, Vi confermiamo che la ${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita in cantiere'} è stata autorizzata.
${tecnico ? `Il tecnico incaricato è ${tecnico}, che contatterà il Vostro referente per concordare l'accesso al cantiere.` : 'Sarete contattati dal tecnico incaricato per concordare l\'accesso al cantiere.'}

Distinti saluti.

${FIRMA_SEGRETERIA}`,
    nomeFile: `conferma-visita-${p.progressivo ?? `m${p.id}`}.eml`,
  });
  toast('Bozza di conferma scaricata: aprila da Outlook e premi Invia.', 'ok');
}

async function protocollaIn(p) {
  chiudiDrawer();
  const mod = await import('./protocollo.js');
  const cc = cantieriDi(p);
  mod.apriForm('IN', {
    data_prot: oggiIso(),
    data_doc: (p.timestamp_modulo || '').slice(0, 10) || null,
    impresa_nome: p.ragione_sociale || null,
    impresa_id: p.impresa_id || null,
    persona: [p.rl_cognome, p.rl_nome].filter(Boolean).join(' ') || null,
    oggetto: `Richiesta di ${p.tipo_richiesta === 'serie' ? 'serie di visite' : 'visita in cantiere'} — ${cc.map((c) => [c.indirizzo, c.comune].filter(Boolean).join(', ')).join('; ') || 'cantiere da individuare'}`,
    note: p.note_modulo || null,
    sintesi: `Richiesta visita n° ${p.progressivo ?? `m${p.id}`}${p.fonte === 'modulo' ? ' dal modulo online' : ` arrivata per ${p.fonte}`} — ${esitoBreve(p)}. ` +
      `Tecnico: ${nomeTecnico(p.tecnico_assegnato || p.tecnico_proposto) || 'da assegnare'}.`,
    tipo_doc_id: TIPO_DOC_VIS,
    mezzo: p.fonte === 'pec' ? 'PEC' : 'e-mail',
    cartella: PERCORSO_VAULT,
  }, true, async (nuovo) => {
    const { error } = await sb.from('s_visite_richieste').update({
      protocollo_in_id: nuovo.id,
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    if (error) throw new Error(error.message);
    toast(`Protocollo ${codiceProtocollo(nuovo)} collegato alla richiesta n° ${p.progressivo ?? `m${p.id}`}.`, 'ok');
    /* il riepilogo del modulo lo genera l'app (13/09/2026: il portale non fa piu' il PDF);
       solo per le richieste dal modulo: per le altre il documento e' quello arrivato */
    if (p.fonte === 'modulo') {
      const { depositaRiepilogo } = await import('./riepilogo-modulo.js');
      await depositaRiepilogo('vis', p, nuovo, PERCORSO_VAULT);
    }
  });
  toast(p.fonte === 'modulo'
    ? 'Maschera IN precompilata: salva e il riepilogo PDF del modulo nasce da solo, col numero nel nome. Se hai un documento originale (PEC, lettera) allegalo pure: resta lui il principale.'
    : 'Maschera IN precompilata: allega il documento arrivato (PEC, lettera) e salva.', 'ok');
}
