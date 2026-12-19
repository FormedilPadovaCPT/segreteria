/* ============================================================
   Servizio di Consulenza e Informazione.

   Due corsie, decise dai dati storici (331 pratiche 2013-2026,
   tre quarti risolte al telefono o allo sportello):

   CORSIA IMMEDIATA — telefono, mail, sportello. La registra la
   segreteria; se il quesito è tecnico lo GIRA AL COORDINATORE
   (bozza mail), il coordinatore risponde, la segreteria TRASMETTE
   la risposta all'impresa (bozza mail). Nessuna autorizzazione
   del Direttore: non c'è spesa, la prestazione è già erogata.
   Il protocollo è facoltativo: scatta solo se un documento varca
   la porta (una telefonata non si protocolla — regola del confine).

   CORSIA CON USCITA — consulenza in sede impresa o in cantiere:
   comporta spesa → stesso telaio di autorizzazione delle
   segnalazioni (PDF + mail al Direttore con «Autorizza dall'app»,
   visto registrato dall'app, deposito automatico nel vault).
   Riscontro all'impresa: solo mail di conferma (scelta utente).

   Pre-istruttoria identica all'RLST: aggancio impresa per P.IVA,
   esito CEIV (con la precedenza CEIV che decide l'ordine di
   lavorazione), settore edile dall'ATECO.
   ============================================================ */

import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, apriDrawer, chiudiDrawer, codiceProtocollo, siglaProtocollo, impresaPerPiva, testoSpesa, opzioniTendina, scrivi } from './core.js';
import { APP_URL } from './config.js';
import { risolviCartella, caricaByte, leggiByte, idDaLink } from './drive.js';
import { scaricaEml, allargaDestinatari, FIRMA_SEGRETERIA } from './eml.js';
import { preparaBozzaProtocollata, scaricaByteEml } from './bozza-protocollata.js';
import { chiHaRisposto, copiaRisposta } from './consulenze-destinatari.js';
import { RUBRICA_INTERNA } from './lookups.js';
import { caricaPassi, passoHtml } from './passo-tecnico.js';
import { ordinaPerPrecedenza, filtroDiLavoro, notaPrecedenzaHtml } from './precedenza-ceiv.js';

let pratiche = [];
let passi = null;              // il passo del tecnico sugli incarichi delle pratiche aperte (30/09/2026)
let tecnici = [];
let conf = {};
let protDi = {};
let filtro = 'aperte';

const STATI = {
  ricevuta: 'Ricevuta', girata: 'Girata, in attesa di risposta', risposta_pronta: 'Risposta pronta',
  autorizzata: 'Autorizzata', eseguita: 'Eseguita', chiusa: 'Chiusa', scartata: 'Scartata',
};
const ESITI = {
  iscritta: ['dt-ok', 'iscritta CEIV'],
  non_iscritta: ['dt-scaduto', 'NON iscritta'],
  da_verificare: ['dt-senzadata', 'da verificare'],
};
const AUT = {
  non_necessaria: ['dt-ok', '—'],
  da_richiedere: ['dt-senzadata', 'da richiedere'],
  richiesta: ['dt-senzadata', 'dal Direttore'],
  approvata: ['dt-ok', 'APPROVATA'],
  respinta: ['dt-scaduto', 'respinta'],
};
const LUOGHI = { telefonica: 'Telefonica', sede_cpt: 'In sede CPT', sede_impresa: 'In sede impresa', cantiere: 'In cantiere' };
const FONTI = ['telefono', 'email', 'pec', 'sportello', 'altro'];
const PERCORSO_VAULT = '2_AREE/Servizi_CPT/richieste/Richiesta CONSULENZE';
const TIPO_DOC_CONS = 55;   // s_tipo_doc «Consulenza sicurezza»

const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(srls?|snc|sas|spa|scarl|s\.r\.l\.s?|s\.n\.c\.|s\.a\.s\.|s\.p\.a\.)\b/gi, '')
  .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

const coordinatore = () => RUBRICA_INTERNA.find((x) => /coordinatore/i.test(x.nome)) || null;

/* a chi si puo' girare un quesito (25/09/2026): il coordinatore per primo, poi i
   tecnici in servizio, poi la rubrica interna; il nome di chi ce l'ha in mano */
function destinatariQuesito() {
  const c = coordinatore();
  const out = [];
  const visti = new Set();
  const aggiungi = (email, nome) => { const e = (email || '').toLowerCase(); if (!e || visti.has(e)) return; visti.add(e); out.push({ email, nome }); };
  if (c) aggiungi(c.email, c.nome);
  tecnici.slice().sort((a, b) => (a.tecnico_cognome || '').localeCompare(b.tecnico_cognome || '')).forEach((t) => aggiungi(t.email, nomeTecnico(t.email)));
  RUBRICA_INTERNA.forEach((r) => { if (!/segreteria/i.test(r.nome)) aggiungi(r.email, r.nome); });
  return out;
}
const nomeGirata = (email) => {
  if (!email) return '';
  const d = destinatariQuesito().find((x) => x.email.toLowerCase() === email.toLowerCase());
  return d ? d.nome : email;
};

async function carica() {
  const [{ data: p }, { data: t }, { data: c }] = await Promise.all([
    sb.from('s_consulenze').select('*').order('id', { ascending: false }),
    sb.from('tecnici').select('email, tecnico_cognome, tecnico_nome, titolo, attivo').eq('attivo', true),
    sb.from('s_config').select('chiave, valore').in('chiave', ['direttore_email', 'direttore_nome', 'direttore_firma_id']),
  ]);
  pratiche = p || [];
  passi = await caricaPassi(sb, pratiche);
  tecnici = t || [];
  conf = Object.fromEntries((c || []).map((r) => [r.chiave, r.valore]));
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
  return {
    tipo: p.luogo === 'cantiere' ? 'Consulenza in Cantiere' : 'Consulenza in sede Impresa',
    tipologia: p.luogo === 'cantiere' ? 'Richiesta Consulenza in Cantiere' : 'Richiesta Consulenza in sede Impresa',
    tecnicoEmail: email, tecnicoNome: nomeTecnico(email),
    richiedente: [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.ragione_sociale].filter(Boolean).join(' — '),
    testo: p.quesito || p.note_modulo,
    impresa: p.ragione_sociale, impresaId: p.impresa_id,
    oggetto: p.tipi_consulenza || 'Consulenza', mezzo: p.fonte,
    /* chi chiamare per l'appuntamento (24/09/2026: l'incarico nasceva senza) */
    referente: [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.email].filter(Boolean).join(' — ') || null,
    cellReferente: [p.cellulare, p.telefono].filter(Boolean).join(' / ') || null,
  };
}
/* la consulenza in sede si fa all'indirizzo dell'impresa: la pratica non ce l'ha,
   lo sa l'anagrafica (chiave impresa_id, o la P.IVA per le ditte individuali) */
async function sedeImpresa(p) {
  if (p.luogo !== 'sede_impresa') return {};
  const { data, error } = p.impresa_id
    ? await sb.from('imprese').select('indirizzo, comune').eq('impresa_id', p.impresa_id).maybeSingle()
    : await impresaPerPiva(p.partita_iva, 'indirizzo, comune');
  if (error) { toast('Non sono riuscito a leggere l\'indirizzo dell\'impresa: scrivilo nella lettera.', 'err'); return {}; }
  return data ? { indirizzo: data.indirizzo || null, comune: data.comune || null } : {};
}

/* ══════════ elenco ══════════ */

export async function render() {
  const host = $('#consulenze-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  await carica();

  /* sotto «Chiuse» compaiono anche le storiche di Access, marcate 📜 */
  let storicoDati = [];
  let storicoRighe = '';
  if (filtro === 'chiuse') {
    const { caricaStorico, righeStorico } = await import('./servizi-storico.js');
    storicoDati = (await caricaStorico()).filter((r) => /consulenza/i.test(r.tipologia || ''));
    storicoRighe = righeStorico(storicoDati, 7);
  }

  const aperte = pratiche.filter((p) => !['chiusa', 'scartata'].includes(p.stato));
  const dalCoord = aperte.filter((p) => p.stato === 'girata');
  const daAutorizzare = aperte.filter((p) => ['da_richiedere', 'richiesta'].includes(p.aut_stato));

  /* nelle liste di lavoro decide la precedenza C.E.I.V., non l'arrivo (punto B12, 04/12/2026) */
  const visibili = (filtroDiLavoro(filtro) ? ordinaPerPrecedenza : (x) => x)(pratiche.filter((p) =>
    filtro === 'tutte' ? true :
    filtro === 'aperte' ? !['chiusa', 'scartata'].includes(p.stato) :
    filtro === 'coordinatore' ? p.stato === 'girata' :
    filtro === 'autorizzare' ? (!['chiusa', 'scartata'].includes(p.stato) && ['da_richiedere', 'richiesta'].includes(p.aut_stato)) :
    ['chiusa', 'scartata'].includes(p.stato)));

  const righe = visibili.map((p) => {
    const [cCeiv, lCeiv] = ESITI[p.esito_ceiv] || ['', p.esito_ceiv || '—'];
    const [cAut, lAut] = AUT[p.aut_stato] || ['', p.aut_stato];
    const corsia = p.corsia === 'uscita'
      ? `🚧 uscita <span class="dt-cella ${cAut}" style="padding:1px 6px">${esc(lAut)}</span>`
      : `💬 ${esc(LUOGHI[p.luogo] || 'immediata')}`;
    const prot = [
      p.protocollo_in_id ? (protDi[p.protocollo_in_id] ? `IN ${codiceProtocollo(protDi[p.protocollo_in_id])}` : 'IN ✓') : null,
      p.protocollo_out_id ? (protDi[p.protocollo_out_id] ? `OUT ${codiceProtocollo(protDi[p.protocollo_out_id])}` : 'OUT ✓') : null,
    ].filter(Boolean).join('<br>') || '—';
    return `<tr data-id="${p.id}">
      <td>${p.progressivo ?? `m${p.id}`}</td>
      <td>${p.timestamp_modulo ? dataIt(p.timestamp_modulo.slice(0, 10)) : '—'}</td>
      <td><strong>${esc(p.ragione_sociale || '?')}</strong></td>
      <td><span class="dt-cella ${cCeiv}" style="padding:2px 8px">${esc(lCeiv)}</span></td>
      <td>${corsia}</td>
      <td class="hint" style="white-space:nowrap">${prot}</td>
      <td>${p.stato === 'girata' && p.girata_a ? `Girata a ${esc(nomeGirata(p.girata_a).split(' — ')[0])}` : esc(STATI[p.stato] || p.stato)}${passoHtml(p, passi)}</td>
    </tr>`;
  }).join('');

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <span class="dt-cella ${dalCoord.length ? 'dt-senzadata' : 'dt-ok'}" style="padding:4px 10px">📨 ${dalCoord.length} girate, in attesa di risposta</span>
      <span class="dt-cella ${daAutorizzare.length ? 'dt-senzadata' : 'dt-ok'}" style="padding:4px 10px">⏳ ${daAutorizzare.length} da autorizzare (uscite)</span>
      <span class="dt-cella dt-ok" style="padding:4px 10px">🗂 ${aperte.length} aperte in tutto</span>
    </div>
    <div class="dt-barra">
      <div class="seg" id="cn-f">
        ${[['aperte', 'Da lavorare'], ['coordinatore', '📨 Girate'], ['autorizzare', '⏳ Da autorizzare'], ['tutte', 'Tutte'], ['chiuse', 'Chiuse']].map(([v, l]) =>
          `<button class="seg-btn ${filtro === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-ghost btn-sm" id="cn-storico">📜 Storico Access</button>
        <button class="btn btn-primary btn-sm" id="cn-nuova">+ Registra consulenza</button>
      </div>
    </div>
    ${notaPrecedenzaHtml(filtro)}
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>N°</th><th>Data</th><th>Impresa</th><th>CEIV</th><th>Corsia</th><th>Protocollo</th><th>Stato</th></tr></thead>
        <tbody>${(righe + storicoRighe) || '<tr><td colspan="7" class="empty">Nessuna consulenza con questo filtro.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:10px">
      La corsia immediata si registra e si chiude qui (quesito tecnico → coordinatore → risposta all'impresa);
      l'uscita in sede o in cantiere passa dall'autorizzazione del Direttore. Precedenza alle imprese iscritte CEIV.
      Lo storico Access delle consulenze si consulta dalla pagina Segnalazioni, scheda «Storico Access».
    </p>`;

  $('#cn-f').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { filtro = b.dataset.val; render(); }
  });
  $('#cn-nuova').addEventListener('click', nuovaConsulenza);
  $('#cn-storico').addEventListener('click', async () => {
    const { apriStoricoServizi } = await import('./servizi-storico.js');
    apriStoricoServizi(host, { titolo: 'Consulenze storiche (Access, 2013-2026)',
      filtra: (r) => /consulenza/i.test(r.tipologia || ''), indietro: render });
  });
  host.querySelectorAll('tbody tr[data-id]').forEach((tr) =>
    tr.addEventListener('click', () => apriPratica(Number(tr.dataset.id))));
  if (storicoDati.length) {
    const { collegaRigheStorico } = await import('./servizi-storico.js');
    collegaRigheStorico(host, storicoDati);
  }
}

/* ══════════ registrazione manuale ══════════ */

function nuovaConsulenza() {
  const campo = (id, label, tipo = 'text', ph = '') =>
    `<div class="field"><label>${label}</label><input type="${tipo}" id="nc-${id}" placeholder="${ph}"></div>`;
  apriDrawer('Registra consulenza / informazione', '', `
    <p class="hint" style="margin:0 0 10px">Per le richieste arrivate per telefono, mail o allo sportello.
      Se la risposta l'hai già data, compila anche il campo risposta e chiudi subito.</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Arrivata per *</label>
        <select id="nc-fonte">${FONTI.map((f) => `<option value="${f}">${f}</option>`).join('')}</select></div>
      <div class="field"><label>Modalità</label>
        <select id="nc-luogo">${Object.entries(LUOGHI).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
    </div>
    ${campo('ragione', 'Impresa / richiedente *')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${campo('piva', 'Partita IVA', 'text', '11 cifre — aggancia CEIV e anagrafica')}${campo('ceiv', 'Codice CEIV dichiarato')}
      ${campo('tel', 'Telefono')}${campo('email', 'Email')}
    </div>
    <div class="field"><label>Quesito *</label><textarea id="nc-quesito" rows="3" placeholder="Che cosa chiede l'impresa"></textarea></div>
    <div class="field"><label>Risposta già data (se chiusa al momento)</label><textarea id="nc-risposta" rows="2"></textarea></div>
    ${campo('tipi', 'Temi (es. ponteggi; DVR; formazione)')}
    <button class="btn btn-primary" id="nc-crea" style="margin-top:10px">Crea la pratica</button>`);

  $('#nc-crea').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const ragione = $('#nc-ragione').value.trim();
    const quesito = $('#nc-quesito').value.trim();
    if (!ragione || !quesito) return toast('Servono impresa e quesito.', 'err');
    attendi(btn, true);
    const m = $('#nc-piva').value.match(/\d{10,11}/);
    const piva = m ? m[0].padStart(11, '0') : null;
    let impresaId = null;
    let esito = 'da_verificare';
    if (piva) {
      const { data: imp } = await impresaPerPiva(piva, 'impresa_id, cod_ceiv, stato_cassa');
      if (imp) {
        impresaId = imp.impresa_id;
        esito = imp.cod_ceiv && /attiv/i.test(imp.stato_cassa || '') ? 'iscritta' : 'non_iscritta';
      }
    }
    const luogo = $('#nc-luogo').value;
    const uscita = ['sede_impresa', 'cantiere'].includes(luogo);
    const risposta = $('#nc-risposta').value.trim() || null;
    const { data: nuova, error } = await sb.from('s_consulenze').insert({
      fonte: $('#nc-fonte').value,
      timestamp_modulo: new Date().toISOString(),
      ragione_sociale: ragione,
      partita_iva: piva || $('#nc-piva').value.trim() || null,
      codice_ceiv_dich: $('#nc-ceiv').value.trim() || null,
      telefono: $('#nc-tel').value.trim() || null,
      email: $('#nc-email').value.trim() || null,
      quesito,
      risposta,
      risposta_da: risposta ? state.email : null,
      trasmessa_il: risposta ? new Date().toISOString() : null,
      tipi_consulenza: $('#nc-tipi').value.trim() || null,
      luogo,
      corsia: uscita ? 'uscita' : 'immediata',
      aut_stato: uscita ? 'da_richiedere' : 'non_necessaria',
      stato: risposta && !uscita ? 'chiusa' : 'ricevuta',
      impresa_id: impresaId,
      esito_ceiv: esito,
      ceiv_verificato_il: new Date().toISOString(),
      aggiornato_da: state.email,
    }).select('id').single();
    attendi(btn, false);
    if (error) return toast('Creazione non riuscita: ' + error.message, 'err');
    toast(risposta && !uscita ? 'Consulenza registrata e chiusa.' : 'Pratica creata.', 'ok');
    await render();
    if (!(risposta && !uscita)) apriPratica(nuova.id);
  });
}

/* ══════════ dettaglio e flusso ══════════ */

export async function apriPratica(id) {
  const p = pratiche.find((x) => x.id === id);
  if (!p) return;

  /* quadro CEIV/anagrafica/ATECO, lo stesso dell'RLST */
  let imp = null;
  if (p.partita_iva && /^\d{11}$/.test(p.partita_iva)) {
    const { data } = await impresaPerPiva(p.partita_iva, 'impresa_id, impresa_nome, cod_ceiv, cassa_edile, stato_cassa, data_agg_access');
    imp = data;
  }
  let ateco = [];
  if (imp) {
    const { data } = await sb.from('imprese_ateco').select('codice')
      .eq('impresa_id', imp.impresa_id);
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
  const uscita = p.corsia === 'uscita';
  const [cAut, lAut] = AUT[p.aut_stato] || ['', p.aut_stato];
  const coord = coordinatore();
  /* corsia con uscita: dopo l'autorizzazione conta il tecnico — l'incarico
     l'ha visto, l'ha accettato? (24/09/2026) */
  let inc = null, incErr = false;
  if (p.incarico_id) {
    const { data, error } = await sb.from('incarichi')
      .select('stato, tecnico_nome, presa_visione_il, accettato_il, rifiutato_il, rifiuto_motivo, eseguito_il')
      .eq('id', p.incarico_id).maybeSingle();
    inc = data; incErr = !!error;
  }
  /* (19/12/2026) il rapporto di consulenza o la risposta al quesito scritti dal tecnico nel gestionale:
     numerati per esercizio, partono dal gestionale senza protocollo in uscita */
  let rapp = null, rappErr = false;
  if (p.incarico_id) {
    const { data, error } = await sb.from('consulenze_rapporti')
      .select('id, tipo, stato, numero, esercizio, versione, data, inviato_il, inviato_a, pdf_drive_url, riaperto_il, motivo_riapertura')
      .eq('incarico_id', p.incarico_id).maybeSingle();
    rapp = data; rappErr = !!error;
  }
  const quando = (t) => t ? dataIt(String(t).slice(0, 10)) : '';
  const statoInc = !p.incarico_id ? ''
    : incErr ? `incarico n° ${p.incarico_id} — non sono riuscito a leggerne lo stato`
    : !inc ? `incarico n° ${p.incarico_id} non trovato nel gestionale`
    : inc.eseguito_il || inc.stato === 'eseguito' ? `incarico n° ${p.incarico_id}: 🔧 eseguito da ${esc(inc.tecnico_nome || 'il tecnico')}`
    : inc.rifiutato_il ? `incarico n° ${p.incarico_id}: ❌ RIFIUTATO da ${esc(inc.tecnico_nome || 'il tecnico')} il ${quando(inc.rifiutato_il)}${inc.rifiuto_motivo ? ' — ' + esc(inc.rifiuto_motivo) : ''}`
    : inc.accettato_il ? `incarico n° ${p.incarico_id}: ✅ accettato da ${esc(inc.tecnico_nome || 'il tecnico')} il ${quando(inc.accettato_il)}`
    : inc.presa_visione_il ? `incarico n° ${p.incarico_id}: 👁 visto da ${esc(inc.tecnico_nome || 'il tecnico')} il ${quando(inc.presa_visione_il)}, non ancora accettato`
    : `incarico n° ${p.incarico_id}: ⏳ ${esc(inc.tecnico_nome || 'il tecnico')} non l'ha ancora aperto`;
  const campo = (l, v) => v ? `<div class="dt-doc-riga"><strong>${l}:</strong> ${esc(v)}</div>` : '';
  const cosaRapp = rapp?.tipo === 'quesito' ? 'Risposta al quesito' : 'Rapporto di consulenza';
  const rappHtml = !p.incarico_id ? ''
    : rappErr ? '<p class="hint" style="margin:0 0 10px">Non sono riuscito a leggere il rapporto del gestionale: riapri la pratica.</p>'
    : !rapp ? ''
    : rapp.stato === 'storico' ? `<p class="hint" style="margin:0 0 10px;background:#f2f3f5;border-left:3px solid #565c66;padding:6px 9px">🗂️ <strong>${cosaRapp} dello storico</strong>, ricostruito nel gestionale dai documenti${rapp.inviato_il ? ` (inviato il ${quando(rapp.inviato_il)})` : ''}: non ha un numero di consulenza e non si modifica. Si legge dall'incarico nel gestionale.</p>`
    : rapp.stato === 'riaperto' ? `<p class="hint" style="margin:0 0 10px;background:#fff4e5;border-left:3px solid #e7500f;padding:6px 9px">↩️ <strong>${cosaRapp} n. ${esc(rapp.numero + '/' + rapp.esercizio)}</strong> riaperto il ${quando(rapp.riaperto_il)}${rapp.motivo_riapertura ? ': «' + esc(rapp.motivo_riapertura) + '»' : ''}. Il tecnico lo corregge nel gestionale («✏️ Correggi il rapporto»); rimandato, parte come rettifica con lo stesso numero.</p>`
    : rapp.stato !== 'definitivo' ? `<p class="hint" style="margin:0 0 10px">📝 ${cosaRapp}: il tecnico lo sta scrivendo nel gestionale (bozza).</p>`
    : `<p class="hint" style="margin:0 0 10px;background:#eef7dd;border-left:3px solid #95C22F;padding:6px 9px">📄 <strong>${cosaRapp} n. ${esc(rapp.numero + '/' + rapp.esercizio)}${(rapp.versione || 1) > 1 ? ' (rettifica, versione ' + rapp.versione + ')' : ''}</strong> del ${dataIt(rapp.data)}
        ${rapp.inviato_il ? `— inviato dal gestionale il ${quando(rapp.inviato_il)} a ${esc((rapp.inviato_a || []).join(', '))}, con l'ufficio in copia: non serve un protocollo in uscita.` : '— <strong>definitivo ma la mail non è ancora partita</strong>: il tecnico la rimanda dal gestionale.'}
        ${rapp.pdf_drive_url ? ` <a href="${esc(rapp.pdf_drive_url)}" target="_blank" rel="noopener">Apri il PDF</a>` : ''}
        <br><button type="button" class="btn btn-ghost btn-sm" id="cn-rapp-riapri" data-aiuto="Riapre il rapporto definitivo perché il tecnico lo corregga: chiede il motivo, che resta interno. Il numero non cambia; rimandato dal gestionale, parte come rettifica anche a chi aveva ricevuto la versione di prima.">↩️ Riapri per correggere</button></p>`;

  apriDrawer(`Consulenza n° ${p.progressivo ?? `m${p.id}`} — ${p.ragione_sociale || ''}`, '', `
    <div class="dt-quadro-riga">
      <span class="dt-dot ${imp && p.esito_ceiv === 'iscritta' ? 'dt-ok' : imp ? 'dt-scaduto' : 'dt-senzadata'}"></span>
      <span class="dt-quadro-req">CEIV</span>
      <span class="dt-quadro-stato">${imp
        ? `${imp.cod_ceiv ? `cod. ${esc(imp.cod_ceiv)} — ${esc(imp.stato_cassa || '')}` : 'nessun codice in anagrafica'}${imp.data_agg_access ? ` · lista al ${dataIt(imp.data_agg_access)}` : ''}`
        : `non in anagrafica (dichiarato: ${esc(p.codice_ceiv_dich || '—')}) — la precedenza CEIV decide l'ordine di lavorazione`}</span>
    </div>
    <div class="dt-quadro-riga">
      <span class="dt-dot ${edile === true ? 'dt-ok' : edile === false ? 'dt-scaduto' : 'dt-senzadata'}"></span>
      <span class="dt-quadro-req">Settore edile (ATECO)</span>
      <span class="dt-quadro-stato">${edile === true ? 'sì' : edile === false ? 'fuori dalle costruzioni' : 'da verificare'}</span>
    </div>
    ${uscita ? `
    <div class="dt-quadro-riga">
      <span class="dt-dot ${cAut}"></span>
      <span class="dt-quadro-req">Autorizzazione Direttore</span>
      <span class="dt-quadro-stato">${esc(lAut)}${p.autorizzata_da ? ` — ${esc(p.autorizzata_da)} il ${p.data_autorizzazione ? dataIt(p.data_autorizzazione) : '?'}` : ''}
        ${p.aut_drive_url ? ` · <a href="${esc(p.aut_drive_url)}" target="_blank" rel="noopener">documento</a>` : ''}</span>
    </div>` : `
    <div class="dt-quadro-riga">
      <span class="dt-dot ${p.stato === 'girata' ? 'dt-senzadata' : p.risposta ? 'dt-ok' : 'dt-mancante'}"></span>
      <span class="dt-quadro-req">Quesito</span>
      <span class="dt-quadro-stato">${p.stato === 'girata'
        ? `girato a <strong>${esc(nomeGirata(p.girata_a) || 'coordinatore')}</strong>${p.girata_il ? ` il ${dataIt(p.girata_il.slice(0, 10))}` : ''} — in attesa di risposta`
        : p.trasmessa_il ? `risposta trasmessa il ${dataIt(p.trasmessa_il.slice(0, 10))}`
        : p.risposta ? 'risposta pronta, da trasmettere' : 'in attesa di risposta'}</span>
    </div>`}

    <hr style="margin:14px 0;border:0;border-top:1px solid var(--bordo)">
    ${campo('Arrivata', [p.fonte, p.timestamp_modulo ? dataIt(p.timestamp_modulo.slice(0, 10)) : null].filter(Boolean).join(' — '))}
    ${campo('P.IVA', p.partita_iva)}
    ${campo('Referente', [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.telefono, p.cellulare, p.email].filter(Boolean).join(' — '))}
    ${campo('RSPP', p.rspp_ruolo)}
    ${campo('Temi', p.tipi_consulenza)}
    ${campo('Note del modulo', p.note_modulo)}

    <hr style="margin:14px 0;border:0;border-top:1px solid var(--bordo)">
    <div class="field"><label>Quesito</label>
      <textarea id="cn-quesito" rows="3">${esc(p.quesito || '')}</textarea></div>
    <div class="field" style="margin-top:8px"><label>Risposta${p.risposta_da ? ` (di ${esc(p.risposta_da)})` : ''}</label>
      <textarea id="cn-risposta" rows="4" placeholder="La risposta da trasmettere all'impresa">${esc(p.risposta || '')}</textarea></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px">
      <div class="field"><label>Stato pratica</label>
        <select id="cn-stato">${opzioniTendina(Object.entries(STATI), p.stato)}</select></div>
      <div class="field"><label>Modalità</label>
        <select id="cn-luogo">${Object.entries(LUOGHI).map(([k, l]) =>
          `<option value="${k}" ${p.luogo === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>Esito CEIV${esitoProposto !== p.esito_ceiv ? ' <span class="hint">(dall’anagrafica: Salva per confermare)</span>' : ''}</label>
        <select id="cn-esitoceiv">${Object.keys(ESITI).map((k) =>
          `<option value="${k}" ${esitoProposto === k ? 'selected' : ''}>${ESITI[k][1]}</option>`).join('')}</select></div>
      <div class="field"><label>Codice CEIV</label>
        <input id="cn-codceiv" value="${esc(codiceProposto)}"></div>
      ${uscita ? `
      <div class="field"><label>Tecnico assegnato</label>
        <select id="cn-tecnico">${opzioniTendina(tecnici.map((t) => [t.email, nomeTecnico(t.email)]), p.tecnico_assegnato, { vuota: true })}</select></div>
      <div class="field"><label>Data intervento</label>
        <input type="date" id="cn-dataint" value="${esc(p.data_intervento || '')}"></div>
      <div class="field"><label>Spesa</label>
        <select id="cn-spesa">
          <option value="ordinaria" ${p.spesa_ordinaria === false ? '' : 'selected'}>Ordinaria — nessun costo in più</option>
          <option value="corrispettivo" ${p.spesa_ordinaria === false ? 'selected' : ''}>A corrispettivo</option>
        </select></div>
      <div class="field"><label>Ore</label>
        <input type="number" step="0.5" id="cn-ore" value="${p.ore ?? ''}"></div>
      <div class="field"><label>Tariffa €/ora</label>
        <input type="number" step="0.01" id="cn-corr" value="${p.corrispettivo ?? ''}"></div>` : ''}
    </div>
    ${uscita ? `<div class="field" style="margin-top:8px"><label>Esito intervento</label>
      <textarea id="cn-esitoint" rows="2">${esc(p.esito_intervento || '')}</textarea></div>` : ''}
    <div class="field" style="margin-top:8px"><label>Note dell'ufficio</label>
      <textarea id="cn-note">${esc(p.note_ufficio || '')}</textarea></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px">
      <button class="btn btn-primary" id="cn-salva">Salva</button>
    </div>

    <hr style="margin:16px 0;border:0;border-top:1px solid var(--bordo)">
    ${!uscita ? `
    ${rappHtml}<h4 style="margin:0 0 6px">Il giro del quesito</h4>
    <p class="hint" style="margin:0 0 10px">Quesito tecnico → a chi lo scegli (di norma il coordinatore; può chiedere di girarlo a un altro tecnico). <strong>A un tecnico</strong> il quesito arriva come incarico nel gestionale: risponde da lì e la risposta parte all'impresa col numero di consulenza, senza protocollo. <strong>A un altro indirizzo</strong> parte una mail, e la risposta la trasmetti tu, <strong>protocollata in uscita</strong>, con in copia il coordinatore e chi ha risposto.
      Se invece serve un sopralluogo, si passa alla corsia con autorizzazione.</p>
    ${p.stato === 'girata' && p.girata_a ? `<p class="hint" style="margin:0 0 8px">Adesso è in mano a <strong>${esc(nomeGirata(p.girata_a))}</strong>${p.girata_il ? ` dal ${dataIt(p.girata_il.slice(0, 10))}` : ''}: girandolo a un altro, la pratica passa a lui e la data riparte.</p>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <select id="cn-gira-a" style="max-width:320px">${destinatariQuesito().map((d) =>
        `<option value="${esc(d.email)}" ${(p.girata_a || coord?.email || '').toLowerCase() === d.email.toLowerCase() ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}<option value="__altro">Altro indirizzo…</option></select>
      <button class="btn btn-ghost" id="cn-gira">📧 Gira il quesito</button>
      ${rapp?.inviato_il ? '' : `<button class="btn btn-primary" id="cn-trasmetti">📧 Trasmetti la risposta all'impresa</button>`}
      <button class="btn btn-ghost" id="cn-uscita">🚧 Serve un'uscita → richiedi autorizzazione</button>
    </div>` : `
    ${rappHtml}<h4 style="margin:0 0 6px">Autorizzazione del Direttore (uscita)</h4>
    ${['approvata', 'respinta'].includes(p.aut_stato) ? `
      <p class="hint" style="margin:0 0 10px">Autorizzazione ${p.aut_stato} da <strong>${esc(p.autorizzata_da || '?')}</strong>${p.data_autorizzazione ? ` il ${dataIt(p.data_autorizzazione)}` : ''}
        (${p.aut_modalita === 'app' ? 'dall’app' : 'giro cartaceo'}).
        ${p.aut_drive_url ? `<a href="${esc(p.aut_drive_url)}" target="_blank" rel="noopener">Apri il documento</a>.` : ''}</p>
      ${p.aut_stato === 'approvata' ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary" id="cn-conferma">📧 Mail di conferma all'impresa</button>
        ${state.soloDirettore ? '' : `<button class="btn btn-primary" id="cn-lettera">📨 Lettera di incarico al tecnico</button>`}
      </div>
      <p class="hint" style="margin:8px 0 0">
        ${p.trasmessa_il ? `📧 Conferma all'impresa preparata il ${quando(p.trasmessa_il)}.` : '📧 Conferma all\'impresa non ancora preparata.'}<br>
        ${statoInc || '📨 Lettera di incarico al tecnico non ancora preparata.'}</p>` : ''}` : `
      <p class="hint" style="margin:0 0 10px">La consulenza in sede o in cantiere comporta una spesa:
        non è lavorabile finché il Direttore non autorizza.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-ghost" id="cn-autpdf">📄 Richiesta di autorizzazione (PDF + mail)</button>
        ${sonoDirettore ? `
          <button class="btn btn-primary" id="cn-approva">✅ Approva (Direttore)</button>
          <button class="btn btn-ghost" id="cn-respingi">⛔ Respingi</button>` : `
          <button class="btn btn-ghost" id="cn-cartacea">✍️ Registra l'esito del giro cartaceo</button>`}
      </div>`}`}

    <hr style="margin:16px 0;border:0;border-top:1px solid var(--bordo)">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${!p.protocollo_in_id ? '<button class="btn btn-ghost btn-sm" id="cn-protin">📥 Protocolla la richiesta (IN)</button>' : ''}
      ${!p.protocollo_out_id && p.risposta ? '<button class="btn btn-ghost btn-sm" id="cn-protout">📤 Protocolla la risposta (OUT)</button>' : ''}
    </div>
    <p class="hint" style="margin-top:6px">Il protocollo è facoltativo: scatta se un documento varca la porta
      (la mail del modulo, una PEC, la risposta scritta). La telefonata non si protocolla.</p>
  `);

  $('#cn-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    const agg = {
      quesito: $('#cn-quesito').value.trim() || null,
      risposta: $('#cn-risposta').value.trim() || null,
      stato: $('#cn-stato').value,
      luogo: $('#cn-luogo').value,
      esito_ceiv: $('#cn-esitoceiv').value,
      codice_ceiv_dich: $('#cn-codceiv').value.trim() || null,
      note_ufficio: $('#cn-note').value.trim() || null,
      aggiornato_da: state.email,
      updated_at: new Date().toISOString(),
    };
    if (uscita) {
      agg.tecnico_assegnato = $('#cn-tecnico')?.value || null;
      agg.data_intervento = $('#cn-dataint')?.value || null;
      agg.ore = $('#cn-ore')?.value ? Number($('#cn-ore').value) : null;
      agg.corrispettivo = $('#cn-corr')?.value ? Number($('#cn-corr').value) : null;
      if ($('#cn-spesa')) agg.spesa_ordinaria = $('#cn-spesa').value === 'ordinaria';
      agg.esito_intervento = $('#cn-esitoint')?.value.trim() || null;
    }
    /* chi salva non è chi ha risposto: se il quesito è stato girato, la risposta è di quella persona */
    if (agg.risposta && !p.risposta_da) agg.risposta_da = chiHaRisposto(p, state.email);
    const { error } = await sb.from('s_consulenze').update(agg).eq('id', p.id);
    attendi(btn, false);
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 'err');
    toast('Pratica aggiornata.', 'ok');
    /* (19/12/2026) ore e tariffa seguono la pratica anche sull'incarico già creato */
    if (uscita && p.incarico_id) {
      const { allineaCorrispettivoIncarico } = await import('./incarico-tecnico.js');
      await allineaCorrispettivoIncarico({ tabella: 's_consulenze', pratica: { ...p, ...agg } });
    }
    /* tecnico cambiato con l'incarico già creato: riassegna e avvisa entrambi (08/09/2026) */
    if (uscita && p.incarico_id && agg.tecnico_assegnato) {
      const { riassegnaTecnico } = await import('./incarico-tecnico.js');
      await riassegnaTecnico({ tabella: 's_consulenze', pratica: p, nuovoEmail: agg.tecnico_assegnato,
        noteAttuali: agg.note_ufficio });
    }
    /* la scheda resta aperta sullo stesso oggetto: senza questo i bottoni
       successivi (PDF al Direttore) lavoravano coi dati di prima del
       salvataggio — spesa «ordinaria» sul foglio di una pratica a
       corrispettivo, consulenza n. 1 del 24/09/2026. Dopo la
       riassegnazione, che confronta il tecnico vecchio col nuovo. */
    Object.assign(p, agg);
    await render();
  });

  /* ── corsia immediata: il giro del quesito ── */
  /* (19/12/2026) la segreteria riapre il rapporto se il tecnico ha sbagliato o dimenticato qualcosa */
  $('#cn-rapp-riapri')?.addEventListener('click', async (ev) => {
    const motivo = prompt(`Perché riapri ${cosaRapp.toLowerCase()} n. ${rapp.numero}/${rapp.esercizio}? Che cosa va corretto?\n(Resta interno: non va nel PDF né nella mail.)`);
    if (motivo == null) return;
    if (motivo.trim().length < 5) { toast('Scrivi che cosa va corretto', 'warn'); return; }
    const btn = ev.currentTarget;
    attendi(btn, true, 'Riapro…');
    try {
      const { error } = await sb.rpc('consulenza_riapri', { p_id: rapp.id, p_motivo: motivo.trim() });
      if (error) throw new Error(error.message);
      toast('Riaperto: il tecnico lo trova negli Incarichi del gestionale. Rimandato, parte come rettifica.', 'ok');
      chiudiDrawer();
    } catch (e) {
      toast('Non riaperto: ' + e.message, 'err');
    } finally { attendi(btn, false); }
  });

  $('#cn-gira')?.addEventListener('click', async () => {
    const quesito = $('#cn-quesito').value.trim() || p.quesito;
    if (!quesito) return toast('Scrivi prima il quesito.', 'err');
    /* a chi: dalla tendina (25/09/2026), oppure un indirizzo scritto a mano */
    let email = $('#cn-gira-a')?.value || coord?.email || '';
    let nome = nomeGirata(email);
    if (email === '__altro') {
      email = (prompt('Indirizzo e-mail a cui girare il quesito:') || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Indirizzo non valido.', 'err');
      nome = email;
    }
    if (!email) return toast('Scegli a chi girare il quesito.', 'err');
    const precedente = p.stato === 'girata' && p.girata_a && p.girata_a.toLowerCase() !== email.toLowerCase() ? nomeGirata(p.girata_a) : null;
    const eTecnico = tecnici.some((t) => (t.email || '').toLowerCase() === email.toLowerCase());
    /* (19/12/2026, deciso dall'utente) a un tecnico il quesito arriva come INCARICO nel gestionale:
       risponde dalla maschera «Rispondi al quesito», la risposta prende il numero di consulenza
       (n. N/AA-AA, niente protocollo in uscita) e parte all'impresa con l'ufficio in copia.
       Agli altri indirizzi (FORMEDIL Italia, colleghi fuori dal gestionale) resta la mail. */
    if (eTecnico) {
      if (!confirm(`Il quesito diventa un incarico per ${nome} nel gestionale visite.
Risponde dalla maschera «Rispondi al quesito»: la risposta parte all'impresa col numero di consulenza, senza protocollo in uscita, con l'ufficio in copia.
Procedo?`)) return;
      const btn = $('#cn-gira');
      attendi(btn, true, 'Incarico…');
      try {
        const nota = precedente ? `${new Date().toLocaleDateString('it-IT')}: quesito girato a ${nome} su indicazione di ${precedente}.` : null;
        await scrivi(sb.from('s_consulenze').update({
          stato: 'girata', girata_a: email, girata_il: new Date().toISOString(),
          quesito, aggiornato_da: state.email, updated_at: new Date().toISOString(),
          ...(nota ? { note_ufficio: [p.note_ufficio, nota].filter(Boolean).join('\n') } : {}),
        }).eq('id', p.id), 's_consulenze: riga non aggiornata');
        p.quesito = quesito;
        if (!p.incarico_id) {
          const { creaIncaricoDaPratica } = await import('./incarico-tecnico.js');
          await creaIncaricoDaPratica({ tabella: 's_consulenze', pratica: p, ...campiIncarico(p, email),
            tipo: 'Quesito tecnico', tipologia: 'Richiesta Consulenza telefonica-informazioni',
            testo: quesito, oggetto: 'Quesito tecnico' });
        } else {
          /* l'incarico c'è già: passa al nuovo tecnico, se non ha già cominciato a rispondere */
          const [{ data: i, error: eI }, { data: r, error: eR }] = await Promise.all([
            sb.from('incarichi').select('id, stato, tecnico_email, note_comunicazione').eq('id', p.incarico_id).maybeSingle(),
            sb.from('consulenze_rapporti').select('id, stato').eq('incarico_id', p.incarico_id).maybeSingle(),
          ]);
          if (eI || eR) throw new Error('non sono riuscito a leggere l\'incarico n° ' + p.incarico_id + ': ' + (eI || eR).message);
          if (!i) throw new Error('l\'incarico n° ' + p.incarico_id + ' non c\'è più nel gestionale');
          if (r) throw new Error(`sull'incarico n° ${i.id} c'è già una risposta ${r.stato === 'definitivo' ? 'definitiva' : r.stato === 'storico' ? 'dello storico' : 'in bozza'} del tecnico: non si riassegna da qui`);
          if (i.stato !== 'aperto') throw new Error(`l'incarico n° ${i.id} non è più aperto (${i.stato})`);
          if ((i.tecnico_email || '').toLowerCase() !== email.toLowerCase()) {
            await scrivi(sb.from('incarichi').update({
              tecnico_email: email, tecnico_nome: nomeTecnico(email),
              note_comunicazione: [i.note_comunicazione, `${new Date().toLocaleDateString('it-IT')}: quesito passato a ${nome} dalla segreteria (${state.email}).`].filter(Boolean).join('\n'),
            }).eq('id', i.id), 'incarico non riassegnato');
            toast(`Incarico n° ${i.id} passato a ${nome} nel gestionale visite.`, 'ok');
          } else toast(`L'incarico n° ${i.id} è già di ${nome}.`, 'ok');
        }
      } catch (e) {
        toast('Quesito non girato: ' + e.message, 'err');
      } finally {
        attendi(btn, false);
      }
      await render();
      return;
    }
    scaricaEml({
      to: email,
      cc: precedente && coord && coord.email.toLowerCase() !== email.toLowerCase() ? [coord.email] : [],
      oggetto: `Formedil Padova - Quesito tecnico da ${p.ragione_sociale || 'impresa'} - consulenza n. ${p.progressivo ?? `m${p.id}`}`,
      corpo: `${eTecnico ? 'Ciao' : 'Buongiorno'},

${precedente ? `su indicazione di ${precedente}, ti giro il` : 'quesito tecnico arrivato'} ${p.fonte === 'modulo' ? 'dal modulo online' : `per ${p.fonte}`} da ${p.ragione_sociale || '?'}${p.partita_iva ? ` (P.IVA ${p.partita_iva})` : ''}:

${quesito}

Ti chiedo una risposta scritta, rispondendo a questa mail${eTecnico ? ` oppure riportandola nella pratica:
${APP_URL}#consulenza-${p.id}` : ''}: la trasmette la segreteria all'impresa.

Grazie.

${FIRMA_SEGRETERIA}`,
      nomeFile: `quesito-consulenza-${p.progressivo ?? `m${p.id}`}.eml`,
    });
    const nota = precedente ? `${new Date().toLocaleDateString('it-IT')}: quesito girato a ${nome} su indicazione di ${precedente}.` : null;
    await scrivi(sb.from('s_consulenze').update({
      stato: 'girata', girata_a: email, girata_il: new Date().toISOString(),
      quesito, aggiornato_da: state.email, updated_at: new Date().toISOString(),
      ...(nota ? { note_ufficio: [p.note_ufficio, nota].filter(Boolean).join('\n') } : {}),
    }).eq('id', p.id), 's_consulenze: riga non aggiornata');
    toast(`Bozza per ${nome} scaricata: aprila da Outlook e premi Invia.`, 'ok');
    await render();
  });

  /* La risposta all'impresa esce PROTOCOLLATA, con in copia il coordinatore e chi
     ha fornito la risposta (28/09/2026, regola dell'utente dopo la consulenza n. 2:
     era partita senza numero e con in copia il solo coordinatore). Il numero si
     chiede prima di comporre la mail; se la pratica ne ha già uno si riusa quello. */
  $('#cn-trasmetti')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const risposta = $('#cn-risposta').value.trim();
    if (!risposta) return toast('Scrivi (o incolla) prima la risposta.', 'err');
    if (!p.email && !confirm('La pratica non ha un indirizzo email: la bozza nascerà senza destinatario. Procedo?')) return;
    const quesito = $('#cn-quesito').value.trim() || p.quesito || '';
    const autore = chiHaRisposto(p, state.email);
    /* allargati ai secondi indirizzi di chi non legge la casella d'ufficio: così la conferma,
       il protocollo e la mail depositata dicono gli stessi destinatari della bozza */
    const dest = allargaDestinatari({ to: p.email || '', cc: copiaRisposta({ pratica: p, coordinatore: coord?.email, emailSegreteria: state.email }) });
    const cc = dest.cc;
    const n = p.progressivo ?? `m${p.id}`;
    if (!confirm(`${p.protocollo_out_id ? 'La risposta ha già un protocollo in uscita: lo riuso e rifaccio la bozza' : 'Protocollo in uscita la risposta e preparo la bozza'} per ${p.email || '(nessun indirizzo)'}.
In copia: ${cc.join(', ') || 'nessuno'}.
Risposta di: ${nomeGirata(autore) || autore}.
Procedo?`)) return;

    attendi(btn, true, 'Protocollo…');
    try {
      const rl = [p.rl_titolo || 'Sig.', p.rl_nome, p.rl_cognome].filter(Boolean).join(' ');
      let prot;
      if (p.protocollo_out_id) {
        const r = await sb.from('s_protocollo').select('*').eq('id', p.protocollo_out_id).single();
        if (r.error) throw new Error('Non sono riuscito a leggere il protocollo già collegato: ' + r.error.message);
        prot = r.data;
      } else {
        const r = await sb.rpc('s_crea_protocollo', { p: {
          direzione: 'OUT', data_prot: oggiIso(), data_doc: oggiIso(),
          impresa_nome: p.ragione_sociale || null, impresa_id: p.impresa_id || null,
          persona: [p.rl_cognome, p.rl_nome].filter(Boolean).join(' ') || null,
          oggetto: 'Riscontro alla richiesta di consulenza',
          note: risposta,
          sintesi: `Risposta alla consulenza n° ${n} (risposta di ${nomeGirata(autore) || autore}). A: ${p.email || '—'}; cc: ${cc.join(', ') || '—'}.`,
          ufficio: 'Segreteria Area Sicurezza e Salute', mezzo: 'e-mail',
          tipo_doc_id: TIPO_DOC_CONS, cartella: PERCORSO_VAULT,
        } });
        if (r.error) throw new Error('Protocollazione non riuscita: ' + r.error.message);
        prot = r.data;
        /* il numero è preso: si lega subito alla pratica, così se quel che segue
           fallisce il prossimo tentativo riusa questo e non ne consuma un altro */
        const lega = await sb.from('s_consulenze').update({ protocollo_out_id: prot.id,
          aggiornato_da: state.email, updated_at: new Date().toISOString() }).eq('id', p.id);
        if (lega.error) throw new Error(`Protocollo ${codiceProtocollo(prot)} preso, ma non collegato alla pratica: ${lega.error.message}`);
        p.protocollo_out_id = prot.id;
      }

      /* La bozza la prepara la funzione di «Invia protocollato» (18/11/2026):
         cartiglio col QR, firma, oggetto nella forma di sempre, testo completo
         nelle note del protocollo. Prima la mail si componeva qui e il
         protocollo usciva come una riga di testo (consulenza m10). */
      const bozza = await preparaBozzaProtocollata({
        protocollo: prot, to: p.email || '', cc,
        saluto: `Spett.le ${(p.ragione_sociale || '').toUpperCase()},${rl ? `\nalla c.a. ${rl},` : ''}`,
        messaggio: `con riferimento al Vostro quesito${p.timestamp_modulo ? ` del ${dataIt(p.timestamp_modulo.slice(0, 10))}` : ''}:

${quesito}

Vi rispondiamo quanto segue:

${risposta}

Restiamo a disposizione per ulteriori chiarimenti.
Distinti saluti.`,
        oggettoMail: 'Riscontro alla Vostra richiesta di consulenza',
      });

      /* la mail protocollata va anche nel vault: il protocollo è una mappa e deve
         poter dire dov'è finito il documento. Se il deposito non riesce la bozza
         si scarica lo stesso, e lo si dice. Rifacendo la bozza di un protocollo
         che ne aveva già una depositata, la riga principale passa al file nuovo. */
      let depositata = bozza.avvisi.length ? ` ⚠️ ${bozza.avvisi.join('; ')}.` : '';
      try {
        const byte = bozza.byte;
        const cart = await risolviCartella(PERCORSO_VAULT);
        if (!cart.id) throw new Error('cartella delle consulenze non trovata su Drive');
        const nomeFile = `${oggiIso().replace(/-/g, '_')}_COMU_${slug(p.ragione_sociale) || 'impresa'}_riscontro-consulenza-${n}.eml`;
        const su = await caricaByte(prot, nomeFile, byte, 'message/rfc822', cart.id);
        const riga = { nome: su.file_name || nomeFile, mime: 'message/rfc822', dimensione: byte.length,
          drive_file_id: su.drive_file_id, drive_url: su.drive_url };
        const prima = await sb.from('s_prot_allegati').select('id').eq('protocollo_id', prot.id)
          .eq('principale', true).eq('mime', 'message/rfc822').limit(1);
        if (prima.error) throw new Error(prima.error.message);
        const a = prima.data?.length
          ? await sb.from('s_prot_allegati').update(riga).eq('id', prima.data[0].id)
          : await sb.from('s_prot_allegati').insert({ ...riga, protocollo_id: prot.id, principale: true, created_by: state.email });
        if (a.error) throw new Error(a.error.message);
        const u = await sb.from('s_protocollo').update({ drive_file_id: su.drive_file_id, drive_url: su.drive_url }).eq('id', prot.id);
        if (u.error) throw new Error(u.error.message);
        if (prima.data?.length) depositata += ' La mail depositata prima resta su Drive accanto alla nuova: va tolta a mano.';
      } catch (e) {
        depositata += ` ⚠️ La mail NON è stata depositata nel vault (${e.message}): aggiungila a mano al protocollo.`;
      }

      scaricaByteEml(bozza.byte, `risposta-consulenza-${n}_${siglaProtocollo(prot)}.eml`);
      const chiudi = await sb.from('s_consulenze').update({
        quesito: quesito || null, risposta, risposta_da: autore,
        trasmessa_il: new Date().toISOString(), stato: 'chiusa',
        aggiornato_da: state.email, updated_at: new Date().toISOString(),
      }).eq('id', p.id);
      if (chiudi.error) throw new Error(`Bozza scaricata e protocollata (${codiceProtocollo(prot)}), ma la pratica non si è chiusa: ${chiudi.error.message}`);
      toast(`Risposta protocollata (${codiceProtocollo(prot)}). Bozza scaricata, in copia ${cc.join(', ') || 'nessuno'}: aprila da Outlook e premi Invia. Pratica chiusa.${depositata}`, depositata ? 'err' : 'ok');
      await render();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      attendi(btn, false);
    }
  });

  $('#cn-uscita')?.addEventListener('click', async () => {
    if (!confirm('Passo la pratica alla corsia con uscita: servirà l\'autorizzazione del Direttore. Procedo?')) return;
    await scrivi(sb.from('s_consulenze').update({
      corsia: 'uscita', aut_stato: 'da_richiedere',
      luogo: ['sede_impresa', 'cantiere'].includes($('#cn-luogo').value) ? $('#cn-luogo').value : 'sede_impresa',
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id), 's_consulenze: riga non aggiornata');
    toast('Pratica passata alla corsia con autorizzazione.', 'ok');
    await render();
    apriPratica(p.id);
  });

  /* ── corsia con uscita: autorizzazione ── */
  $('#cn-autpdf')?.addEventListener('click', (ev) => richiestaAutorizzazione(p, ev.currentTarget));
  $('#cn-approva')?.addEventListener('click', (ev) => decidiDaApp(p, 'approvata', ev.currentTarget));
  $('#cn-respingi')?.addEventListener('click', (ev) => decidiDaApp(p, 'respinta', ev.currentTarget));
  $('#cn-cartacea')?.addEventListener('click', () => registraCartacea(p));
  $('#cn-conferma')?.addEventListener('click', () => mailConferma(p));
  $('#cn-lettera')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    const { letteraIncaricoTecnico } = await import('./incarico-tecnico.js');
    const id = await letteraIncaricoTecnico({ tabella: 's_consulenze', pratica: p,
      campi: { ...campiIncarico(p, $('#cn-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto), ...(await sedeImpresa(p)) },
      oggettoPratica: `consulenza n° ${p.progressivo ?? p.id} ${LUOGHI[p.luogo] ? '(' + LUOGHI[p.luogo].toLowerCase() + ') ' : ''}presso ${p.ragione_sociale || '?'}`,
      spesaTxt: testoSpesa(daMaschera(p)) });
    attendi(btn, false);
    if (id) { await render(); apriPratica(p.id); }
  });

  /* ── protocollo facoltativo ── */
  $('#cn-protin')?.addEventListener('click', () => protocolla(p, 'IN'));
  $('#cn-protout')?.addEventListener('click', () => protocolla(p, 'OUT'));
}

/* La pratica con i campi come sono A VIDEO nella maschera, anche se non
   ancora salvati: il foglio al Direttore dice quello che l'ufficio ha
   scelto, non quello che c'era nel database all'apertura (24/09/2026). */
function daMaschera(p) {
  const q = { ...p };
  if ($('#cn-esitoceiv')) q.esito_ceiv = $('#cn-esitoceiv').value;
  if ($('#cn-codceiv')) q.codice_ceiv_dich = $('#cn-codceiv').value.trim() || null;
  if ($('#cn-spesa')) {
    q.spesa_ordinaria = $('#cn-spesa').value === 'ordinaria';
    q.ore = $('#cn-ore')?.value ? Number($('#cn-ore').value) : null;
    q.corrispettivo = $('#cn-corr')?.value ? Number($('#cn-corr').value) : null;
  }
  return q;
}
const voce = (campi, etichetta) => campi.find(([l]) => l === etichetta)?.[1] || '—';

function campiConsulenza(p) {
  return [
    ['Pratica', `Consulenza n° ${p.progressivo || p.id}${p.fonte && p.fonte !== 'modulo' ? ` (arrivata per ${p.fonte})` : ' (modulo online)'}`],
    ['Data richiesta', p.timestamp_modulo ? p.timestamp_modulo.slice(0, 10).split('-').reverse().join('/') : '—'],
    ['Tipologia richiesta', `Richiesta Consulenza ${p.luogo === 'cantiere' ? 'in Cantiere' : 'in sede Impresa'}`],
    ['Impresa', [p.ragione_sociale, p.partita_iva ? `P.IVA ${p.partita_iva}` : ''].filter(Boolean).join(' — ')],
    ['CEIV', p.esito_ceiv === 'iscritta' ? `iscritta (cod. ${p.codice_ceiv_dich || '—'})` : p.esito_ceiv === 'non_iscritta' ? 'NON iscritta' : 'da verificare'],
    ['Referente', [[p.rl_titolo, p.rl_nome, p.rl_cognome].filter(Boolean).join(' '), p.telefono, p.cellulare, p.email].filter(Boolean).join(' — ')],
    ['Quesito', p.quesito],
    ['Temi', p.tipi_consulenza],
    /* Il Direttore autorizza una SPESA, e deve vederla: tariffa oraria e
       totale, oppure «ordinaria» (testoSpesa in core.js) */
    ['Spesa prevista', testoSpesa(p)],
    ['Note', p.note_modulo],
  ];
}

async function richiestaAutorizzazione(p, btn) {
  attendi(btn, true, 'Preparo…');
  try {
    const tecnico = nomeTecnico($('#cn-tecnico')?.value || p.tecnico_assegnato);
    const q = daMaschera(p);
    const campi = campiConsulenza(q);
    const { pdfRichiestaAutCampi } = await import('./segnalazioni-doc.js');
    const byte = await pdfRichiestaAutCampi(campi, tecnico,
      'Ai sensi della procedura sui servizi CPT, si chiede al Direttore l’autorizzazione a effettuare la consulenza presso l’impresa richiedente.');
    const n = p.progressivo ?? `m${p.id}`;
    scaricaEml({
      to: conf.direttore_email || 'direzione@formedilpadova.it',
      cc: coordinatore() ? [coordinatore().email] : [],
      oggetto: `Formedil Padova - Area Sicurezza e Salute - Richiesta di autorizzazione - consulenza n. ${n}`,
      corpo: `Egr. Direttore,

vogliate trovare in allegato la richiesta di autorizzazione per la consulenza n. ${n} presso ${p.ragione_sociale || '?'} (${LUOGHI[p.luogo] || 'in sede impresa'}).
Tecnico proposto: ${tecnico || 'da assegnare'}.
Spesa prevista: ${voce(campi, 'Spesa prevista')}.
CEIV: ${voce(campi, 'CEIV')}.

>>>> ✅ Apri la pratica e autorizza (pratica da autorizzare: si apre direttamente nell'app):
${APP_URL}#consulenza-${p.id}

In alternativa resta il giro cartaceo: firmare il foglio allegato e restituirlo alla Segreteria.

Distinti saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: `richiesta-autorizzazione_consulenza-${n}_${slug(p.ragione_sociale)}.pdf`, byte }],
      nomeFile: `richiesta-autorizzazione-consulenza-${n}.eml`,
    });
    /* quello che è uscito sul foglio si salva: pratica e documento dicono la stessa cosa */
    const { error: errAgg } = await sb.from('s_consulenze').update({
      aut_stato: p.aut_stato === 'da_richiedere' ? 'richiesta' : p.aut_stato,
      aut_richiesta_il: new Date().toISOString(),
      esito_ceiv: q.esito_ceiv, codice_ceiv_dich: q.codice_ceiv_dich,
      spesa_ordinaria: q.spesa_ordinaria, ore: q.ore, corrispettivo: q.corrispettivo,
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

async function decidiDaApp(p, esito, btn) {
  if (!confirm(`${esito === 'approvata' ? 'APPROVI' : 'RESPINGI'} la consulenza n° ${p.progressivo ?? p.id} presso ${p.ragione_sociale}? Il visto col tuo nome finisce nel documento.`)) return;
  const note = esito === 'respinta' ? (prompt('Motivo (facoltativo):') || null) : null;
  attendi(btn, true, 'Registro il visto…');
  try {
    const tecnico = nomeTecnico($('#cn-tecnico')?.value || p.tecnico_assegnato);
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
    const { pdfAutorizzazioneCampi } = await import('./segnalazioni-doc.js');
    const byte = await pdfAutorizzazioneCampi(campiConsulenza(daMaschera(p)), tecnico, visto, firmaByte,
      'Autorizzazione consulenza presso l’impresa');

    const cart = await risolviCartella(PERCORSO_VAULT);
    if (!cart.id) throw new Error('Cartella delle consulenze non trovata su Drive');
    const data = oggiIso().replace(/-/g, '_');
    const n = p.progressivo ?? `m${p.id}`;
    const nomeFile = `${data}_AUT_CPT-Padova_consulenza-${n}-${slug(p.ragione_sociale)}${esito === 'respinta' ? '_respinta' : ''}.pdf`;
    const { data: su, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
      body: { action: 'upload', filename: nomeFile, mime_type: 'application/pdf',
        base64: btoa(Array.from(byte, (b) => String.fromCharCode(b)).join('')), parent_id: cart.id },
    });
    if (errUp || su?.error) throw new Error('Deposito su Drive non riuscito: ' + (su?.error || errUp.message));

    const { error } = await sb.from('s_consulenze').update({
      aut_stato: esito,
      aut_modalita: 'app',
      autorizzata_da: `${visto.nome} (${state.email})`,
      data_autorizzazione: oggiIso(),
      aut_note: note,
      aut_drive_id: su.drive_file_id,
      aut_drive_url: su.drive_url,
      tecnico_assegnato: $('#cn-tecnico')?.value || p.tecnico_assegnato,
      stato: esito === 'approvata' ? 'autorizzata' : 'scartata',
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    if (error) throw new Error(error.message);
    if (esito === 'approvata') {
      const { creaIncaricoDaPratica } = await import('./incarico-tecnico.js');
      await creaIncaricoDaPratica({ tabella: 's_consulenze', pratica: p,
        ...campiIncarico(p, $('#cn-tecnico')?.value || p.tecnico_assegnato || p.tecnico_proposto) });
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
  apriDrawer(`Esito cartaceo — consulenza n° ${p.progressivo ?? p.id}`, '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Esito *</label>
        <select id="cc-esito"><option value="approvata">Approvata</option><option value="respinta">Respinta</option></select></div>
      <div class="field"><label>Data della firma *</label><input type="date" id="cc-data" value="${oggiIso()}"></div>
    </div>
    <div class="field"><label>Firmata da</label><input id="cc-chi" value="${esc(conf.direttore_nome || '')}"></div>
    <div class="field"><label>Link Drive della scansione (facoltativo)</label><input id="cc-link"></div>
    <button class="btn btn-primary" id="cc-salva" style="margin-top:10px">Registra</button>`);
  $('#cc-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const esito = $('#cc-esito').value;
    attendi(btn, true);
    const fid = idDaLink($('#cc-link').value);
    const { error } = await sb.from('s_consulenze').update({
      aut_stato: esito, aut_modalita: 'cartacea',
      autorizzata_da: $('#cc-chi').value.trim() || conf.direttore_nome || 'Il Direttore',
      data_autorizzazione: $('#cc-data').value || oggiIso(),
      aut_drive_id: fid, aut_drive_url: fid ? $('#cc-link').value.trim() : null,
      stato: esito === 'approvata' ? 'autorizzata' : 'scartata',
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    attendi(btn, false);
    if (error) return toast('Registrazione non riuscita: ' + error.message, 'err');
    if (esito === 'approvata') {
      const { creaIncaricoDaPratica } = await import('./incarico-tecnico.js');
      await creaIncaricoDaPratica({ tabella: 's_consulenze', pratica: p,
        ...campiIncarico(p, p.tecnico_assegnato || p.tecnico_proposto) });
    }
    toast('Esito registrato.', 'ok');
    await render();
    apriPratica(p.id);
  });
}

/* riscontro della corsia con uscita: solo mail di conferma (scelta utente) */
async function mailConferma(p) {
  const rl = [p.rl_titolo || 'Sig.', p.rl_nome, p.rl_cognome].filter(Boolean).join(' ');
  scaricaEml({
    to: p.email || '',
    cc: coordinatore() ? [coordinatore().email] : [],
    oggetto: 'Formedil Padova - Area Sicurezza e Salute - Conferma consulenza',
    corpo: `Spett.le ${(p.ragione_sociale || '').toUpperCase()},
${rl ? `alla c.a. ${rl},` : ''}

con riferimento alla Vostra richiesta di consulenza, Vi confermiamo che l'intervento è stato autorizzato.
${p.tecnico_assegnato ? `Il tecnico incaricato è ${nomeTecnico(p.tecnico_assegnato)}, che Vi contatterà per concordare l'appuntamento.` : 'Sarete contattati per concordare l\'appuntamento.'}
${p.data_intervento ? `Data prevista: ${dataIt(p.data_intervento)}.` : ''}

Distinti saluti.

${FIRMA_SEGRETERIA}`,
    nomeFile: `conferma-consulenza-${p.progressivo ?? `m${p.id}`}.eml`,
  });
  /* la conferma e' il riscontro all'impresa della corsia con uscita: si
     registra, altrimenti l'app non sa che e' partita (Noventa 24/09/2026) */
  const { error } = await sb.from('s_consulenze').update({
    trasmessa_il: new Date().toISOString(),
    aggiornato_da: state.email, updated_at: new Date().toISOString(),
  }).eq('id', p.id);
  if (error) return toast(`Bozza scaricata, ma non sono riuscito a registrarla nella pratica: ${error.message}`, 'err');
  toast('Bozza di conferma scaricata: aprila da Outlook e premi Invia.', 'ok');
  await render();
  apriPratica(p.id);
}

/* protocollo facoltativo, precompilato; il numero si collega da solo */
async function protocolla(p, direzione) {
  chiudiDrawer();
  const mod = await import('./protocollo.js');
  const base = {
    data_prot: oggiIso(),
    data_doc: direzione === 'IN' ? (p.timestamp_modulo || '').slice(0, 10) || null : oggiIso(),
    impresa_nome: p.ragione_sociale || null,
    impresa_id: p.impresa_id || null,
    persona: [p.rl_cognome, p.rl_nome].filter(Boolean).join(' ') || null,
    tipo_doc_id: TIPO_DOC_CONS,
    mezzo: p.fonte === 'pec' ? 'PEC' : 'e-mail',
    cartella: PERCORSO_VAULT,
  };
  const dati = direzione === 'IN'
    ? { ...base,
        oggetto: `Richiesta di consulenza — ${p.tipi_consulenza || 'sicurezza sul lavoro'}`,
        note: p.quesito || p.note_modulo || null,
        sintesi: `Consulenza n° ${p.progressivo ?? `m${p.id}`}${p.fonte === 'modulo' ? ' dal modulo online' : ` arrivata per ${p.fonte}`} — corsia ${p.corsia}.` }
    : { ...base,
        oggetto: 'Riscontro alla richiesta di consulenza',
        note: p.risposta || null,
        sintesi: `Risposta alla consulenza n° ${p.progressivo ?? `m${p.id}`}${p.risposta_da ? ` (risposta di ${p.risposta_da})` : ''}.`,
        ufficio: 'Segreteria Area Sicurezza e Salute' };
  mod.apriForm(direzione, dati, true, async (nuovo) => {
    const campoId = direzione === 'IN' ? 'protocollo_in_id' : 'protocollo_out_id';
    const { error } = await sb.from('s_consulenze').update({
      [campoId]: nuovo.id,
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    if (error) throw new Error(error.message);
    toast(`Protocollo ${codiceProtocollo(nuovo)} collegato alla consulenza n° ${p.progressivo ?? `m${p.id}`}.`, 'ok');
    /* in entrata, per le richieste dal portale il documento e' il riepilogo
       del modulo, che genera l'app (13/09/2026: il portale non fa piu' il PDF) */
    if (direzione === 'IN' && p.fonte === 'modulo') {
      const { depositaRiepilogo } = await import('./riepilogo-modulo.js');
      await depositaRiepilogo('cons', p, nuovo, PERCORSO_VAULT);
    }
  });
  toast(direzione === 'IN' && p.fonte === 'modulo'
    ? 'Maschera IN precompilata: salva e il riepilogo PDF del modulo nasce da solo, col numero nel nome. Se hai un documento originale allegalo pure: resta lui il principale.'
    : `Maschera ${direzione} precompilata: allega il documento e salva — il numero si collega da solo.`, 'ok');
}
