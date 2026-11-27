/* ============================================================
   AMMINISTRAZIONE — i mandati di pagamento dei tecnici.
   (16/09/2026, chiesto dall'utente: niente giri di carta)

   È la pagina con cui Patrizia Bertin (amministrazione@formedilpadova.it,
   ruolo «amministrazione» in app_ruoli) lavora dentro l'app segreteria.
   La vede anche la segreteria, dal menu.

   Il giro:
   1. la segreteria emette il mandato (scheda «Mandati» di fatture-tecnici)
      e la bozza mail per l'Amministrazione porta il link #mandato-<id>;
   2. l'Amministrazione apre il mandato e preme «Presa visione»: il visto
      si registra nel database (s_mandato_presa_visione, solo lei può) e
      l'app rigenera il PDF del mandato col visto e la firma, depositandolo
      accanto all'originale — è la copia firmata che torna all'ufficio;
   3. segna «Pagato il…» sul mandato intero o su alcune fatture
      (s_fatture_segna_pagate);
   4. al tecnico parte DA SOLO l'avviso di avvenuto pagamento (edge
      function avviso-pagamento). Se non parte, lo dice il cruscotto e si
      ritenta da qui.

   L'Amministrazione vede solo le fatture che stanno in un mandato: le
   fatture in stand-by, e il loro motivo, restano fuori (le policy lo
   impongono, non questa pagina).

   (19/10/2026) Anche le RICHIESTE DI FERIE, PERMESSI E RECUPERI APPROVATE,
   in sola lettura, con la presa visione (s_ferie_presa_visione). Rilievo del
   Direttore: «Patrizia non ha alcuna documentazione di riscontro». Prima il
   modulo col visto andava solo su Drive. La policy sgr_ferie_amm_sel le fa
   vedere solo approvate; da quali ore si scala un recupero sta sulla
   richiesta stessa (fotografia), perché le presenze l'Amministrazione non le
   legge.
   ============================================================ */

import { sb, state, $, esc, dataIt, toast, attendi, apriDrawer, esercizioDi } from './core.js';
import { risolviCartella, creaCartella, leggiByte } from './drive.js';
import { MESI, euro } from './fatture-tecnici-doc.js';
import { bancaRichiesta, righeTestoBanca, testoSaldoRichiesta, righeTestoVisita } from './presenze-doc.js';

const CARTELLA_FATTURE = '2_AREE/Amministrazione/fatture/tecnici';

const b64 = (byte) => { let s = ''; for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode(...byte.subarray(i, i + 0x8000)); return btoa(s); };
const oraIt = (ts) => ts ? new Date(ts).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const oggi = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
const pill = (classe, testo) => `<span class="dt-cella ${classe}" style="padding:1px 7px">${esc(testo)}</span>`;

let ruoloAmm = null;
async function eAmministrazione() {
  if (ruoloAmm === null) {
    const { data } = await sb.rpc('is_amministrazione');
    ruoloAmm = data === true;
  }
  return ruoloAmm;
}

/* ── i dati del mandato, come li stampa il PDF ────────────────
   Usato all'emissione (fatture-tecnici.js) e alla presa visione: il
   documento col visto è lo stesso mandato, rigenerato. */
export async function datiMandato(ids) {
  const { data: ff, error } = await sb.from('s_fatture_tecnici').select('*').in('id', ids);
  if (error) throw new Error(error.message);
  const incIds = [...new Set((ff || []).map((f) => f.incarico_mensile_id).filter(Boolean))];
  const { data: inc } = incIds.length ? await sb.from('s_incarichi_mensili').select('*').in('id', incIds) : { data: [] };
  const incDi = Object.fromEntries((inc || []).map((i) => [i.id, i]));
  const { data: pp } = await sb.from('s_prestazioni').select('fattura_id, visita_id').in('fattura_id', ids);
  const visitati = {};
  for (const p of pp || []) if (p.visita_id) visitati[p.fattura_id] = (visitati[p.fattura_id] || 0) + 1;
  return {
    fatture: (ff || []).map((f) => ({ ...f, incarico: incDi[f.incarico_mensile_id] || null, cantieri_visitati: visitati[f.id] || f.cantieri_fatturati })),
    incIds,
  };
}

/* ── l'avviso di pagamento al tecnico ─────────────────────────
   Parte da solo dopo il pagamento. Non lancia: dice com'è andata. */
export async function inviaAvvisoPagamento(ids) {
  if (!ids?.length) return null;
  const { data, error } = await sb.functions.invoke('avviso-pagamento', { body: { fatture: ids } });
  if (error || data?.error) {
    toast(`Pagamento registrato, ma l'avviso al tecnico non è partito: ${data?.error || error.message}. Si ritenta dal mandato.`, 'err');
    return null;
  }
  const n = (data.inviati || []).length;
  if (data.errori?.length) {
    toast(`Avviso inviato a ${n} tecnic${n === 1 ? 'o' : 'i'}; non partito per: ${data.errori.map((e) => `${e.tecnico} (${e.errore})`).join('; ')}`, 'err');
  } else if (n) {
    toast(`Avviso di pagamento inviato a ${data.inviati.map((i) => i.tecnico).join(', ')}.`, 'ok');
  }
  return data;
}

/* ══════════ elenco ══════════ */

export async function render() {
  const host = $('#amministrazione-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  const amm = await eAmministrazione();
  const [{ data: mm, error }, { data: ff }, { data: fe, error: errFe }] = await Promise.all([
    sb.from('s_mandati_pagamento').select('*').order('id', { ascending: false }).limit(120),
    sb.from('s_fatture_tecnici').select('id, mandato_id, tecnico_nome, stato, importo, avviso_pagamento_il, pagata_il')
      .not('mandato_id', 'is', null).order('id'),
    sb.from('s_ferie_richieste').select('*').eq('aut_stato', 'approvata').order('id', { ascending: false }).limit(80),
  ]);
  if (error) { host.innerHTML = `<p class="empty">Non riesco a leggere i mandati: ${esc(error.message)}</p>`; return; }
  const perMandato = {};
  for (const f of ff || []) (perMandato[f.mandato_id] = perMandato[f.mandato_id] || []).push(f);

  const daVedere = []; const daPagare = []; const pagati = [];
  for (const m of mm || []) {
    const fatt = perMandato[m.id] || [];
    if (!m.visto_il) daVedere.push(m);
    else if (fatt.some((f) => f.stato === 'mandato')) daPagare.push(m);
    else pagati.push(m);
  }
  const avvisiMancanti = (ff || []).filter((f) => f.stato === 'pagata' && f.pagata_il && !f.avviso_pagamento_il).length;

  const tabella = (righe, vuoto) => `<div class="table-wrap"><table class="tbl" style="min-width:0">
    <thead><tr><th>N°</th><th>Data</th><th>Tecnici</th><th>Fatture</th><th>Totale</th><th>Visto</th><th>Pagato</th></tr></thead>
    <tbody>${righe.map((m) => {
      const fatt = perMandato[m.id] || [];
      const pagate = fatt.filter((f) => f.stato === 'pagata').length;
      return `<tr data-m="${m.id}" style="cursor:pointer">
        <td><strong>${m.id}</strong></td><td>${dataIt(m.data)}</td>
        <td>${esc([...new Set(fatt.map((f) => (f.tecnico_nome || '').split(' ')[0]))].join(', '))}</td>
        <td>${fatt.length}</td><td><strong>${euro(m.totale)}</strong></td>
        <td>${m.visto_il ? pill('dt-ok', `${dataIt(String(m.visto_il).slice(0, 10))}${m.visto_fonte === 'carta' ? ' su carta' : ''}`) : pill('dt-senzadata', 'da vedere')}</td>
        <td>${m.pagato_il ? pill('dt-ok', dataIt(m.pagato_il)) : pagate ? pill('dt-senzadata', `${pagate} di ${fatt.length}`) : '—'}</td></tr>`;
    }).join('') || `<tr><td colspan="7" class="empty">${vuoto}</td></tr>`}</tbody></table></div>`;

  /* (12/10/2026, chiesto da Patrizia) il pulsante della presa visione si vedeva poco: in cima alla
     pagina un avviso grande che apre il mandato più vecchio ancora da firmare */
  const primo = daVedere[daVedere.length - 1];
  const ferie = fe || [];
  /* approvata ma NON USATA (27/11/2026): resta in elenco con l'etichetta, ma non chiede la presa visione */
  const ferieDaVedere = ferie.filter((r) => !r.amm_visto_il && !r.non_usata_il);
  const primaFerie = ferieDaVedere[ferieDaVedere.length - 1];
  host.innerHTML = `
    ${amm && primo ? `<div class="mp-firma-box">
      <div class="mp-firma-testo"><span class="mp-freccia" aria-hidden="true">👉</span>
        <span>${daVedere.length === 1 ? 'C’è <strong>1 mandato</strong> che aspetta' : `Ci sono <strong>${daVedere.length} mandati</strong> che aspettano`} la vostra presa visione.</span></div>
      <button class="btn btn-primary mp-firma-btn" id="mp-apri-primo">✍️ Apri ${daVedere.length === 1 ? 'il mandato' : 'il primo'} da firmare</button>
    </div>` : ''}
    <p class="hint" style="margin:0 0 10px">${amm
      ? 'I mandati di pagamento delle fatture dei tecnici. Aprite un mandato per la <strong>presa visione</strong> (firma) e, a pagamento fatto, per segnarlo: il tecnico riceve l\'avviso da solo.'
      : 'La pagina dell\'Amministrazione: qui si vede a che punto sono presa visione e pagamenti dei mandati emessi.'}</p>
    ${avvisiMancanti ? `<div class="dt-doc-riga" style="color:#a01f00;margin-bottom:10px"><strong>${avvisiMancanti}</strong> fatture pagate senza avviso al tecnico: aprite il mandato per ritentare.</div>` : ''}
    <h4 style="margin:6px 0">✍️ Da vedere (${daVedere.length})</h4>
    ${tabella(daVedere, 'Nessun mandato in attesa di presa visione.')}
    <h4 style="margin:14px 0 6px">💰 Da pagare (${daPagare.length})</h4>
    ${tabella(daPagare, 'Nessun mandato da pagare.')}
    <h4 style="margin:14px 0 6px">✅ Pagati (${pagati.length})</h4>
    ${tabella(pagati.slice(0, 40), 'Nessun mandato pagato.')}
    <h4 style="margin:22px 0 6px">🏖 Ferie, permessi e recuperi approvati</h4>
    ${amm && primaFerie ? `<div class="mp-firma-box">
      <div class="mp-firma-testo"><span class="mp-freccia" aria-hidden="true">👉</span>
        <span>${ferieDaVedere.length === 1 ? 'C’è <strong>1 richiesta approvata</strong>' : `Ci sono <strong>${ferieDaVedere.length} richieste approvate</strong>`} da prendere in visione per il registro presenze.</span></div>
      <button class="btn btn-primary mp-firma-btn" id="fe-amm-primo">✍️ Apri ${ferieDaVedere.length === 1 ? 'la richiesta' : 'la prima'}</button>
    </div>` : ''}
    <p class="hint" style="margin:0 0 6px">Le richieste del personale con il nulla osta del Direttore: modulo col visto e, per i recuperi,
      da quali ore supplementari si scala e il saldo della banca ore. Sono il riscontro per il registro presenze.</p>
    ${errFe ? `<p class="empty">⚠ Non sono riuscito a leggere le richieste approvate: ${esc(errFe.message)}. Riprovate.</p>` : tabellaFerie(ferie)}`;
  host.querySelectorAll('tr[data-m]').forEach((tr) => tr.addEventListener('click', () => dettaglioMandato(Number(tr.dataset.m))));
  host.querySelectorAll('tr[data-fe]').forEach((tr) => tr.addEventListener('click', () => dettaglioFerie(Number(tr.dataset.fe))));
  $('#mp-apri-primo')?.addEventListener('click', () => dettaglioMandato(primo.id));
  $('#fe-amm-primo')?.addEventListener('click', () => dettaglioFerie(primaFerie.id));
}

/* ══════════ richieste di ferie, permessi e recuperi approvate ══════════ */

const TIPO_FERIE = {
  ferie: 'Ferie', permesso: 'Permesso', permesso_rsu: 'Permesso sindacale RSU', riunione_sindacale: 'Riunione sindacale',
  legge104: 'Permesso legge 104/92', recupero: 'Recupero', supplementari: 'Ore supplementari',
  visita_medica: 'Permesso per visita medica',
};
const MONTE_FERIE = {
  ferie: 'Ferie', permessi: 'Permessi retribuiti (contratto)', permessi_rsu: 'Permessi sindacali RSU',
  permessi_sindacali: 'Permessi sindacali', legge104: 'Permessi legge 104/92', banca_ore: 'Banca ore (recupero)',
  visite_mediche: 'Visite mediche (art. 45 c.4: 18 ore l’anno, in proporzione al part-time)',
};
const periodoFerie = (r) => `${dataIt(r.data_inizio)}${r.data_fine && r.data_fine !== r.data_inizio ? ' → ' + dataIt(r.data_fine) : ''}`
  + `${r.ora_dalle ? ` dalle ${String(r.ora_dalle).slice(0, 5)} alle ${String(r.ora_alle || '').slice(0, 5)}` : ''}`;

function tabellaFerie(righe) {
  return `<div class="table-wrap"><table class="tbl" style="min-width:0">
    <thead><tr><th>N°</th><th>Dipendente</th><th>Tipo</th><th>Periodo</th><th>Ore</th><th>Nulla osta</th><th>Presa visione</th></tr></thead>
    <tbody>${righe.map((r) => `<tr data-fe="${r.id}" style="cursor:pointer">
      <td><strong>${r.id}</strong></td><td>${esc(r.dipendente)}</td><td>${esc(TIPO_FERIE[r.tipo] || r.tipo)}${r.non_usata_il ? ` ${pill('dt-scaduto', 'non usata')}` : ''}</td>
      <td>${esc(periodoFerie(r))}</td><td>${r.ore ?? '—'}</td>
      <td>${r.data_autorizzazione ? dataIt(r.data_autorizzazione) : ''}${r.aut_modalita === 'cartacea' ? ' ✍️ carta' : ''}</td>
      <td>${r.amm_visto_il ? pill('dt-ok', dataIt(String(r.amm_visto_il).slice(0, 10))) : r.non_usata_il ? '<span class="hint">non serve</span>' : pill('dt-senzadata', 'da vedere')}</td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nessuna richiesta approvata.</td></tr>'}</tbody></table></div>`;
}

export async function dettaglioFerie(id) {
  const amm = await eAmministrazione();
  const { data: r, error } = await sb.from('s_ferie_richieste').select('*').eq('id', id).eq('aut_stato', 'approvata').maybeSingle();
  if (error) return toast('Non riesco a leggere la richiesta: ' + error.message, 'err');
  if (!r) return toast('Richiesta non trovata, o non ancora approvata dal Direttore.', 'err');
  const banca = bancaRichiesta(r);
  apriDrawer(`Richiesta n° ${r.id} — ${TIPO_FERIE[r.tipo] || r.tipo} — ${r.dipendente}`, '', `
    ${r.non_usata_il ? `<div class="dt-doc-riga" style="color:#a01f00"><strong>Non usata:</strong> la richiesta era approvata ma il permesso non è stato usato
      (registrato dalla segreteria il ${dataIt(String(r.non_usata_il).slice(0, 10))}${r.non_usata_motivo ? ` — ${esc(r.non_usata_motivo)}` : ''}): non scala niente.</div>` : ''}
    ${amm && !r.amm_visto_il && !r.non_usata_il ? `<div class="mp-firma-box">
      <div class="mp-firma-testo"><span class="mp-freccia" aria-hidden="true">👉</span>
        <span>Richiesta approvata dal Direttore: guardate i dati e il modulo, poi registrate la <strong>presa visione</strong>.</span></div>
      <button class="btn btn-primary mp-firma-btn" id="fa-visto">✍️ Prendo visione</button>
    </div>` : ''}
    <div class="dt-doc-riga"><strong>Periodo:</strong> ${esc(periodoFerie(r))}</div>
    <div class="dt-doc-riga"><strong>Ore:</strong> ${r.ore ?? '—'} — ${r.tipo === 'supplementari'
      ? `scelta del lavoratore: <strong>${r.compenso === 'paga' ? 'da pagare in busta paga' : r.compenso === 'recupero' ? 'da recuperare (banca ore)' : 'non indicata'}</strong>`
      : `scalate da: <strong>${esc(MONTE_FERIE[r.monte] || r.monte || '—')}</strong>`}</div>
    ${banca ? `<div class="dt-doc-riga"><strong>Banca ore:</strong><br>${righeTestoBanca(banca).map(esc).join('<br>')}</div>` : ''}
    ${r.visita_foto ? `<div class="dt-doc-riga"><strong>Visita medica:</strong><br>${righeTestoVisita(r.visita_foto).map(esc).join('<br>')}</div>` : ''}
    ${r.saldo_foto ? `<div class="dt-doc-riga"><strong>Saldo:</strong> ${esc(testoSaldoRichiesta(r.saldo_foto))}${r.saldo_foto.al ? ` <span class="hint">(al ${esc(r.saldo_foto.al)})</span>` : ''}</div>` : ''}
    ${r.motivo ? `<div class="dt-doc-riga"><strong>Note:</strong> ${esc(r.motivo)}</div>` : ''}
    <div class="dt-doc-riga"><strong>Nulla osta:</strong> ${r.aut_modalita === 'assemblea' ? 'non serve — assemblea sindacale indetta, il lavoratore ha comunicato la partecipazione' : 'del Direttore'}${r.data_autorizzazione ? `, il ${dataIt(r.data_autorizzazione)}` : ''}${r.aut_modalita === 'app' ? ' dall’app' : ''}
      ${r.aut_modalita === 'cartacea' ? ' — <span class="hint">su carta: l’originale firmato lo consegna la segreteria</span>' : ''}</div>
    <div class="dt-doc-riga"><strong>Presa visione:</strong> ${r.amm_visto_il
      ? `${pill('dt-ok', 'vista')} ${esc(r.amm_visto_nome || '')}, ${oraIt(r.amm_visto_il)} <span class="hint">(${esc(r.amm_visto_da || '')})</span>`
      : pill('dt-senzadata', 'da fare')}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">
      ${r.aut_drive_id ? '<button class="btn btn-ghost btn-sm" id="fa-pdf">📄 Modulo col visto (PDF)</button>' : ''}
    </div>
    ${!amm && !r.amm_visto_il ? '<p class="hint">La presa visione la mette l’Amministrazione dal suo accesso.</p>' : ''}`);
  $('#fa-pdf')?.addEventListener('click', (ev) => apriPdf(r.aut_drive_id, ev.currentTarget));
  $('#fa-visto')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!confirm(`Confermate la presa visione della richiesta n° ${r.id} di ${r.dipendente}?`)) return;
    attendi(btn, true, 'Registro…');
    const { error: e } = await sb.rpc('s_ferie_presa_visione', { p_id: r.id });
    attendi(btn, false);
    if (e) return toast('Presa visione: ' + e.message, 'err');
    toast('Presa visione registrata.', 'ok');
    dettaglioFerie(r.id);
    if (state.vistaCorrente === 'amministrazione') render();
  });
}

/* ══════════ dettaglio ══════════ */

async function apriPdf(driveFileId, btn) {
  attendi(btn, true, 'Apro…');
  try {
    const byte = await leggiByte(driveFileId);
    const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { toast('PDF non leggibile: ' + e.message, 'err'); } finally { attendi(btn, false); }
}

export async function dettaglioMandato(id) {
  const amm = await eAmministrazione();
  const [{ data: m }, { data: ff }] = await Promise.all([
    sb.from('s_mandati_pagamento').select('*').eq('id', id).maybeSingle(),
    sb.from('s_fatture_tecnici').select('*').eq('mandato_id', id).order('tecnico_nome').order('id'),
  ]);
  if (!m) return toast('Mandato non trovato.', 'err');
  const fatture = ff || [];
  const incIds = [...new Set(fatture.map((f) => f.incarico_mensile_id).filter(Boolean))];
  const { data: ii } = incIds.length ? await sb.from('s_incarichi_mensili').select('id, anno, mese').in('id', incIds) : { data: [] };
  const incDi = Object.fromEntries((ii || []).map((i) => [i.id, i]));
  const daPagare = fatture.filter((f) => f.stato === 'mandato');
  const senzaAvviso = fatture.filter((f) => f.stato === 'pagata' && f.pagata_il && !f.avviso_pagamento_il);
  const possoPagare = m.visto_il || !amm;
  /* il visto arrivato su carta non si comporta come quello messo nell'app:
     non ha un'ora, e non genera un PDF col visto (21/09/2026) */
  const suCarta = m.visto_fonte === 'carta';

  apriDrawer(`Mandato di pagamento n° ${m.id} del ${dataIt(m.data)}`, '', `
    ${!m.visto_il && amm ? `<div class="mp-firma-box">
      <div class="mp-firma-testo"><span class="mp-freccia" aria-hidden="true">👉</span>
        <span>Questo mandato aspetta la vostra <strong>presa visione</strong>: guardate il PDF qui sotto, poi premete il pulsante.</span></div>
      <button class="btn btn-primary mp-firma-btn" id="mp-visto">✍️ Prendo visione e firmo</button>
    </div>` : ''}
    <div class="dt-doc-riga"><strong>Totale:</strong> ${euro(m.totale)} · ${fatture.length} fatture
      ${m.pagato_il ? ` · ${pill('dt-ok', `pagato il ${dataIt(m.pagato_il)}`)}` : ''}</div>
    <div class="dt-doc-riga"><strong>Presa visione:</strong> ${m.visto_il
      ? `${pill('dt-ok', suCarta ? 'vista su carta' : 'vista')} ${esc(m.visto_nome || '')}, ${suCarta ? dataIt(String(m.visto_il).slice(0, 10)) : oraIt(m.visto_il)} <span class="hint">(${suCarta ? 'registrata da ' : ''}${esc(m.visto_da || '')})</span>`
      : pill('dt-senzadata', 'da fare')}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">
      ${m.drive_file_id ? '<button class="btn btn-ghost btn-sm" id="mp-pdf">📄 Mandato (PDF)</button>' : ''}
      ${m.visto_drive_file_id ? '<button class="btn btn-ghost btn-sm" id="mp-pdf-visto">📄 Mandato con il visto (PDF)</button>' : ''}
      ${!m.visto_il && !amm ? '<button class="btn btn-ghost btn-sm" id="mp-carta">🖊 Registra il visto ricevuto su carta</button>' : ''}
      ${m.visto_il && !m.visto_drive_file_id && !suCarta ? '<button class="btn btn-ghost btn-sm" id="mp-rigenera">🔁 Genera il PDF col visto</button>' : ''}
    </div>
    ${!m.visto_il && !amm ? `<p class="hint">La presa visione la mette l'Amministrazione dal suo accesso: la segreteria non la firma al suo posto.
      Se invece il mandato è stato firmato <strong>su carta</strong>, qui si registra che è arrivato — dicendo chi ha firmato e quando.</p>` : ''}
    ${suCarta ? `<p class="hint">Il mandato è stato firmato su carta: il documento che vale è il foglio firmato, e l'app non ne stampa una copia con un visto digitale che nessuno ha messo.</p>` : ''}

    <div class="table-wrap"><table class="tbl" style="min-width:0">
      <thead><tr><th></th><th>Tecnico</th><th>Fattura</th><th>Mese</th><th>Importo</th><th>Stato</th><th>Avviso al tecnico</th></tr></thead>
      <tbody>${fatture.map((f) => {
        const inc = incDi[f.incarico_mensile_id];
        return `<tr>
          <td>${f.stato === 'mandato' ? `<input type="checkbox" data-f="${f.id}" ${possoPagare ? '' : 'disabled'}>` : ''}</td>
          <td>${esc(f.tecnico_nome || '')}</td>
          <td><strong>${esc(f.numero || '?')}</strong>${f.data_fattura ? ` <span class="hint">del ${dataIt(f.data_fattura)}</span>` : ''}</td>
          <td>${inc ? `${MESI[inc.mese - 1]} ${inc.anno}` : '—'}</td>
          <td><strong>${euro(f.importo)}</strong></td>
          <td>${f.stato === 'pagata'
            ? `${pill('dt-ok', f.pagata_il ? `pagata ${dataIt(f.pagata_il)}` : 'pagata')}${f.pagamento_estremi ? `<div class="hint">${esc(f.pagamento_estremi)}</div>` : ''}`
            : f.stato === 'mandato' ? pill('dt-senzadata', 'da pagare') : pill('', f.stato)}</td>
          <td>${f.avviso_pagamento_il
            ? pill('dt-ok', `✓ ${dataIt(String(f.avviso_pagamento_il).slice(0, 10))}`)
            : f.avviso_pagamento_esito ? `<span class="hint" title="${esc(f.avviso_pagamento_esito)}">${esc(f.avviso_pagamento_esito.slice(0, 60))}</span>` : '—'}</td></tr>`;
      }).join('')}</tbody></table></div>

    ${daPagare.length ? `
      <h4 style="margin:14px 0 6px">💰 Registra il pagamento</h4>
      ${possoPagare ? '' : '<p class="hint" style="color:#a01f00">Prima la presa visione del mandato, poi il pagamento.</p>'}
      <div style="display:grid;grid-template-columns:160px 1fr;gap:8px;align-items:end">
        <div class="field"><label>Pagato il</label><input type="date" id="mp-data" value="${oggi()}" max="${oggi()}" ${possoPagare ? '' : 'disabled'}></div>
        <div class="field"><label>Estremi del bonifico (facoltativo, restano in ufficio)</label><input id="mp-estremi" placeholder="es. CRO / data valuta" ${possoPagare ? '' : 'disabled'}></div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        <button class="btn btn-primary btn-sm" id="mp-paga-tutto" ${possoPagare ? '' : 'disabled'}>💰 Pagato tutto il mandato (${daPagare.length})</button>
        <button class="btn btn-ghost btn-sm" id="mp-paga-sel" ${possoPagare ? '' : 'disabled'}>💰 Pagate le fatture spuntate</button>
      </div>
      <p class="hint" style="margin-top:6px">A pagamento registrato, ogni tecnico riceve da solo la mail di avvenuto pagamento, con numero, importo e data della sua fattura.</p>` : ''}
    ${senzaAvviso.length ? `<div style="margin-top:10px"><button class="btn btn-ghost btn-sm" id="mp-riavvisa">📧 Invia l'avviso ai tecnici non ancora avvisati (${senzaAvviso.length})</button></div>` : ''}`);

  $('#mp-pdf')?.addEventListener('click', (ev) => apriPdf(m.drive_file_id, ev.currentTarget));
  $('#mp-pdf-visto')?.addEventListener('click', (ev) => apriPdf(m.visto_drive_file_id, ev.currentTarget));

  $('#mp-visto')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!confirm(`Confermate la presa visione del mandato n° ${m.id} (${euro(m.totale)})?\nIl visto con la vostra firma resta registrato e torna alla segreteria.`)) return;
    attendi(btn, true, 'Registro il visto…');
    try {
      const { data: v, error } = await sb.rpc('s_mandato_presa_visione', { p_id: m.id });
      if (error) throw new Error(error.message);
      await documentoVisto(v, fatture.map((f) => f.id));
      toast('Presa visione registrata: il mandato firmato è in archivio.', 'ok');
    } catch (e) {
      toast('Presa visione: ' + e.message, 'err');
    } finally {
      attendi(btn, false);
      dettaglioMandato(m.id);
      if (state.vistaCorrente === 'amministrazione') render();
    }
  });

  /* il giro di carta: il mandato è stato stampato, firmato e riportato in
     ufficio. Non è una presa visione messa dall'app e non deve sembrarlo —
     si registra chi ha firmato e quando, e resta scritto che è stata di
     carta (s_mandato_visto_cartaceo). Stessa doppia strada delle
     autorizzazioni del Direttore. */
  $('#mp-carta')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const nome = prompt('Chi ha firmato il mandato su carta?', m.visto_nome || 'Bertin Patrizia');
    if (nome == null) return;
    if (!nome.trim()) return toast('Serve il nome di chi ha firmato.', 'err');
    const risposta = prompt('Data della firma (gg/mm/aaaa). Se non la sai, lascia quella di oggi: è la data in cui lo stai registrando.', dataIt(oggi()));
    if (risposta == null) return;
    const q = risposta.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    const data = q ? `${q[3]}-${q[2].padStart(2, '0')}-${q[1].padStart(2, '0')}` : '';
    if (!data || data > oggi()) return toast('Data non valida (e non può essere nel futuro).', 'err');
    attendi(btn, true, 'Registro…');
    try {
      const { error } = await sb.rpc('s_mandato_visto_cartaceo', { p_id: m.id, p_nome: nome.trim(), p_data: data });
      if (error) throw new Error(error.message);
      toast('Visto su carta registrato.', 'ok');
    } catch (e) { toast(e.message, 'err'); } finally {
      attendi(btn, false);
      dettaglioMandato(m.id);
      if (state.vistaCorrente === 'amministrazione') render();
    }
  });

  $('#mp-rigenera')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true, 'Genero il PDF…');
    try {
      await documentoVisto(m, fatture.map((f) => f.id));
      toast('PDF col visto depositato.', 'ok');
      dettaglioMandato(m.id);
    } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
  });

  const paga = async (btn, soloSpuntate) => {
    const ids = soloSpuntate ? [...$('#drawer-body').querySelectorAll('input[data-f]:checked')].map((i) => Number(i.dataset.f)) : null;
    if (soloSpuntate && !ids.length) return toast('Spuntate le fatture pagate.', 'err');
    const data = $('#mp-data').value;
    if (!data) return toast('Serve la data del pagamento.', 'err');
    const quante = soloSpuntate ? ids.length : daPagare.length;
    if (!confirm(`Registro il pagamento di ${quante} fattur${quante === 1 ? 'a' : 'e'} in data ${dataIt(data)}?\nI tecnici ricevono subito l'avviso via mail.`)) return;
    attendi(btn, true, 'Registro…');
    try {
      const { data: pagate, error } = await sb.rpc('s_fatture_segna_pagate', {
        p_mandato_id: m.id, p_fatture: ids, p_data: data, p_estremi: $('#mp-estremi').value.trim() || null,
      });
      if (error) throw new Error(error.message);
      const nuove = (pagate || []).map(Number);
      toast(`${nuove.length} fatture segnate pagate.`, 'ok');
      await inviaAvvisoPagamento(nuove);
    } catch (e) { toast('Pagamento: ' + e.message, 'err'); } finally {
      attendi(btn, false);
      dettaglioMandato(m.id);
      if (state.vistaCorrente === 'amministrazione') render();
    }
  };
  $('#mp-paga-tutto')?.addEventListener('click', (ev) => paga(ev.currentTarget, false));
  $('#mp-paga-sel')?.addEventListener('click', (ev) => paga(ev.currentTarget, true));

  $('#mp-riavvisa')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true, 'Invio…');
    try { await inviaAvvisoPagamento(senzaAvviso.map((f) => f.id)); } finally { attendi(btn, false); dettaglioMandato(m.id); }
  });
}

/* Le firme della Segreteria e del Coordinatore per il mandato (12/10/2026).
   Stanno su Drive (_SISTEMA/firme/) con l'id in s_config, come quelle del
   Direttore: le legge anche l'Amministrazione, che rigenera il PDF col visto
   e non può leggere il bucket «firme-tecnici». Se una lettura non riesce la
   firma manca e resta la riga da firmare a mano: il mandato parte lo stesso. */
export async function firmeMandato() {
  const chiavi = ['segreteria_firma_id', 'segreteria_firma_nome', 'coordinatore_firma_id', 'coordinatore_nome'];
  const { data: cfg, error } = await sb.from('s_config').select('chiave, valore').in('chiave', chiavi);
  if (error) {
    toast('Non sono riuscito a leggere le firme del mandato: righe da firmare a mano.', 'err');
    return null;
  }
  const v = (k) => (cfg || []).find((r) => r.chiave === k)?.valore || null;
  const leggi = async (id) => { if (!id) return null; try { return await leggiByte(id); } catch { return null; } };
  const [bs, bc] = await Promise.all([leggi(v('segreteria_firma_id')), leggi(v('coordinatore_firma_id'))]);
  return {
    segreteria: { nome: v('segreteria_firma_nome'), byte: bs },
    coordinatore: { nome: v('coordinatore_nome'), byte: bc },
  };
}

/* Il PDF del mandato col visto: stesso documento, rigenerato con nome,
   data-ora, utente e firma nel riquadro «Per ricevuta Amministrazione»,
   depositato ACCANTO all'originale (che non si tocca). */
async function documentoVisto(m, idsFatture) {
  const [{ fatture }, { data: cfg }] = await Promise.all([
    datiMandato(idsFatture),
    sb.from('s_config').select('chiave, valore').in('chiave', ['amministrazione_firma_id']),
  ]);
  const firmaId = (cfg || []).find((r) => r.chiave === 'amministrazione_firma_id')?.valore;
  let firmaByte = null;
  if (firmaId) { try { firmaByte = await leggiByte(firmaId); } catch { /* senza firma il visto vale lo stesso */ } }
  const { pdfMandato } = await import('./fatture-tecnici-doc.js');
  const firme = await firmeMandato();
  const byte = await pdfMandato(m, fatture, { nome: m.visto_nome || m.visto_da, data_ora: oraIt(m.visto_il), utente: m.visto_da }, firmaByte, firme);

  const esercizio = esercizioDi(m.data);
  const nome = `${String(m.data).replace(/-/g, '_')}_PAG_Formedil-Padova_mandato-pagamento-tecnici-n${m.id}_visto-amministrazione.pdf`;
  const base = await risolviCartella(CARTELLA_FATTURE);
  if (!base.id) throw new Error('Cartella fatture/tecnici non trovata su Drive');
  const sub = await creaCartella(base.id, `ES_20${esercizio.replace('-', '-20')}`);
  const { data: su, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
    body: { action: 'upload', filename: nome, mime_type: 'application/pdf', base64: b64(byte), parent_id: sub.id || base.id },
  });
  if (errUp || su?.error) throw new Error('Visto registrato, ma il PDF non è stato depositato: ' + (su?.error || errUp.message) + ' — riprovate con «Genera il PDF col visto».');
  const { error } = await sb.rpc('s_mandato_visto_documento', { p_id: m.id, p_drive_file_id: su.drive_file_id, p_drive_url: su.drive_url });
  if (error) throw new Error(error.message);
}

/* link profondo #mandato-<id> e cruscotto */
export async function apriPratica(id) {
  return dettaglioMandato(Number(id));
}
