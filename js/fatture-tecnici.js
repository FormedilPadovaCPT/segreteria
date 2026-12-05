/* ============================================================
   INCARICHI MENSILI E FATTURE DEI TECNICI.
   Sostituisce le tabelle Access «Comunicazione Visite in cantiere»
   e «T_ComunicVisiteFatt» e i quattro «pezzettini» da ricordare a
   mano quando arriva una fattura (Ks_Fatt copiato su visite,
   richieste, lettere di incarico e t_ASS).

   Il perno è la tabella s_prestazioni: OGNI cosa che il tecnico fa e
   che l'ente gli paga (visita, docenza, servizio, asseverazione) è
   una riga, con il mese di incarico e — quando arriva — la fattura
   che l'ha pagata. La domanda «con quale fattura è stata pagata
   questa visita?» ha una sola risposta, in un posto solo.

   Quattro schede (dal 26/09/2026 MESE resta qui con la vista e lo stato
   comune; FATTURE, MANDATI e PRESTAZIONI stanno in
   fatture-tecnici-fatture.js, -mandati.js, -prestazioni.js):
   - MESE: per ogni tecnico il mese in corso — lettera di incarico
     (protocollo OUT tipo 62, deposito in Sopralluoghi/incarichi_visite,
     bozza .eml) e CHIUSURA del mese: la funzione s_prestazioni_calcola
     propone le prestazioni dal gestionale (visite), dai corsi
     (docenze), dai servizi (incarichi con corrispettivo) e dalle
     pratiche di asseverazione; la segreteria controlla, congela, e
     parte il RIEPILOGO ATTIVITÀ DA FATTURARE (protocollo OUT tipo 63,
     deposito in Amministrazione/fatture/tecnici/ES_aaaa-aaaa, .eml al
     tecnico con cc Amministrazione). L'invio resta a una persona.
   - FATTURE: registrazione della fattura ricevuta (protocollo IN
     tipo 61 dalla maschera precompilata), aggancio automatico delle
     prestazioni del mese, poi il giro: verifica segreteria →
     approvazione del coordinatore (o stand-by, con motivo) → mandato.
   - MANDATI: il mandato di pagamento all'Amministrazione (Patrizia):
     documento interno senza protocollo, PDF + bozza .eml col link
     all'app. Dal 16/09/2026 Patrizia entra nell'app (pagina
     «Amministrazione», js/amministrazione.js): presa visione con firma,
     pagamento, e l'avviso al tecnico parte da solo.
   - PRESTAZIONI: la situazione storica, per tecnico e anno: cosa è
     stato pagato con quale fattura e cosa è ancora aperto. Anche
     inserimento manuale (regola delle maschere).

   Storico Access importato il 04/09/2026: 904 incarichi mensili
   (2011-2026, numerazione che prosegue da 929), 860 fatture, 1.349
   visite dal 01/04/2025 con la loro fattura.
   ============================================================ */

import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, apriDrawer, chiudiDrawer,
  codiceProtocollo, esercizioDi, scrivi } from './core.js';
import { risolviCartella, creaCartella, caricaByte, cestina } from './drive.js';
import { riepilogoRifacibile } from './comune.js';
import { scaricaEml, FIRMA_SEGRETERIA } from './eml.js';
import { ENTE } from './protocollo-testo-mail.js';
import { MESI, TIPI_PRESTAZIONE, euro, lordoDi } from './fatture-tecnici-doc.js';
/* le schede Fatture, Mandati e Prestazioni stanno in file loro (26/09/2026) */
import { renderFatture, formFattura, dettaglioFattura } from './fatture-tecnici-fatture.js';
import { renderMandati } from './fatture-tecnici-mandati.js';
import { renderPrestazioni } from './fatture-tecnici-prestazioni.js';

const CARTELLA_INCARICHI = '2_AREE/Sopralluoghi/incarichi_visite';
const CARTELLA_FATTURE = '2_AREE/Amministrazione/fatture/tecnici';
const TIPO_DOC_FATTURA = 61;
const TIPO_DOC_LETTERA = 62;
const TIPO_DOC_RIEPILOGO = 63;

const STATI_FATT = {
  attesa: ['dt-senzadata', 'in attesa'],
  ricevuta: ['dt-senzadata', 'RICEVUTA'],
  verificata: ['dt-senzadata', 'verificata'],
  approvata: ['dt-ok', 'APPROVATA'],
  standby: ['dt-scaduto', 'STAND-BY'],
  mandato: ['dt-ok', 'in mandato'],
  pagata: ['dt-ok', 'pagata'],
  annullata: ['dt-scaduto', 'annullata'],
  non_registrata: ['', 'non registrata'],
};
const STATI_INC = {
  aperto: ['dt-senzadata', 'aperto'],
  chiuso: ['dt-ok', 'chiuso'],
  fatturato: ['dt-ok', 'fatturato'],
  pagato: ['dt-ok', 'pagato'],
  annullato: ['dt-scaduto', 'annullato'],
};

let tab = 'mese';
let cursore = oggiIso().slice(0, 7);
let tecnici = [];
let conf = {};
let fiscale = [];
let filtroTec = '';
let annoPrest = new Date().getFullYear();
let incarichiMese = [];
/* filtroTec e annoPrest li cambiano anche le schede Fatture e Prestazioni,
   che stanno in file loro: una variabile importata non si può riassegnare
   da fuori, quindi passano da qui. */
const impostaFiltroTec = (v) => { filtroTec = v; };
const impostaAnnoPrest = (v) => { annoPrest = v; };

const nomeTec = (t) => t ? [t.tecnico_cognome, t.titolo, t.tecnico_nome].filter(Boolean).join(' ') : '';
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fileTec = (t) => slug(`${t.tecnico_cognome}-${t.tecnico_nome}`);
const pill = (mappa, stato) => { const [c, l] = mappa[stato] || ['', stato || '—']; return `<span class="dt-cella ${c}" style="padding:1px 7px">${esc(l)}</span>`; };
const b64 = (byte) => { let s = ''; for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode(...byte.subarray(i, i + 0x8000)); return btoa(s); };
const scaricaPdf = (byte, nome) => {
  const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};
const fiscDi = (tecId, data) => {
  const d = data || oggiIso();
  return fiscale.filter((f) => f.tecnico_id === tecId && (!f.valido_dal || f.valido_dal <= d) && (!f.valido_al || f.valido_al >= d))
    .sort((a, b) => String(b.valido_dal || '').localeCompare(String(a.valido_dal || '')))[0] || null;
};
const meseRange = (anno, mese) => ({
  da: `${anno}-${String(mese).padStart(2, '0')}-01`,
  a: `${anno}-${String(mese).padStart(2, '0')}-${String(new Date(anno, mese, 0).getDate()).padStart(2, '0')}`,
});

async function caricaBase() {
  const [{ data: tt }, { data: cfg }, { data: ff }] = await Promise.all([
    sb.from('tecnici').select('tecnico_id, tecnico_cognome, tecnico_nome, titolo, email, attivo, tariffa_docenza')
      .eq('attivo', true).or('elimina.is.null,elimina.neq.1').order('tecnico_cognome'),
    sb.from('s_config').select('chiave, valore').in('chiave', ['coordinatore_email', 'coordinatore_nome', 'amministrazione_email',
      'direttore_email', 'incarico_visite_testo', 'rlst_minimo_pct']),
    sb.from('s_tecnici_fiscale').select('*'),
  ]);
  /* i tecnici veri: fuori le caselle di servizio e l'account di prova */
  tecnici = (tt || []).filter((t) => !/^(cpt|prova)/i.test(t.email || ''));
  /* ...più chi non è più attivo ma ha ancora qualcosa in corso di pagamento
     (26/09/2026, l'utente: «se vedo solo i tecnici attivi devo vedere le cose
     che stanno in pagamento»). Canova, uscito il 15/07, aveva luglio aperto e
     prestazioni non fatturate: il cruscotto lo dava da chiudere, qui spariva.
     In pagamento = mese aperto, prestazione senza fattura e non chiusa, fattura
     non ancora pagata né annullata. */
  const [{ data: im }, { data: pr }, { data: fa }] = await Promise.all([
    sb.from('s_incarichi_mensili').select('tecnico_id').eq('stato', 'aperto'),
    sb.from('s_prestazioni').select('tecnico_id').is('fattura_id', null).is('chiusa_il', null).limit(5000),
    sb.from('s_fatture_tecnici').select('tecnico_id').not('tecnico_id', 'is', null).not('stato', 'in', '(pagata,annullata,non_registrata)'),
  ]);
  const inCorso = new Set([...(im || []), ...(pr || []), ...(fa || [])].map((r) => r.tecnico_id).filter(Boolean));
  const mancano = [...inCorso].filter((id) => !tecnici.some((t) => t.tecnico_id === id));
  if (mancano.length) {
    const { data: ex } = await sb.from('tecnici').select('tecnico_id, tecnico_cognome, tecnico_nome, titolo, email, attivo, tariffa_docenza').in('tecnico_id', mancano);
    tecnici = [...tecnici, ...(ex || []).map((t) => ({ ...t, exTecnico: true }))];
  }
  conf = Object.fromEntries((cfg || []).map((r) => [r.chiave, r.valore]));
  fiscale = ff || [];
}

/* ── la fattura di una docenza si registra anche dalla scheda del corso:
      là si vede chi ha fatto la lezione e con quale compenso, ed è lì che
      arriva la fattura dell'esterno (chiesto dall'utente 19/09/2026).
      ⚠️ Per un TECNICO dell'ente non si registra una fattura a parte: la
      docenza entra nel riepilogo attività da fatturare del suo mese. ── */
export async function fatturaDaIncaricoDocenza(prefill) {
  if (!tecnici.length) await caricaBase();
  return formFattura(null, prefill);
}

/* ══════════ ingresso ══════════ */

export async function render() {
  const host = $('#fatture-tecnici-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  await caricaBase();
  host.innerHTML = `
    <div class="dt-barra" style="margin-bottom:10px">
      <div class="seg" id="ft-tab">
        ${[['mese', '📅 Mese e incarichi'], ['fatture', '🧾 Fatture'], ['mandati', '🏦 Mandati'], ['prestazioni', '📒 Prestazioni e storico']].map(([v, l]) =>
          `<button class="seg-btn ${tab === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
    </div>
    <div id="ft-corpo"></div>`;
  $('#ft-tab').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { tab = b.dataset.val; render(); }
  });
  const corpo = $('#ft-corpo');
  if (tab === 'mese') return renderMese(corpo);
  if (tab === 'fatture') return renderFatture(corpo);
  if (tab === 'mandati') return renderMandati(corpo);
  return renderPrestazioni(corpo);
}

/* ══════════ scheda MESE ══════════ */

async function renderMese(hostArg) {
  const host = hostArg || $('#ft-corpo');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  const [anno, mese] = cursore.split('-').map(Number);
  const { da, a } = meseRange(anno, mese);
  const [{ data: inc }, { data: vs }, { data: ff }, avv, fp, aum] = await Promise.all([
    sb.from('s_incarichi_mensili').select('*').eq('anno', anno).eq('mese', mese).order('tecnico_nome'),
    sb.from('visite').select('tecnico_id, rlst_sn').gte('data_visita', da).lte('data_visita', a).or('elimina.is.null,elimina.neq.1'),
    sb.from('s_fatture_tecnici').select('id, incarico_mensile_id, numero, stato, importo').not('incarico_mensile_id', 'is', null),
    /* l'avviso di questo mese e l'ultimo prima, da riproporre (07/10/2026) */
    sb.from('s_incarichi_avvisi').select('*').lte('anno', anno).order('anno', { ascending: false }).order('mese', { ascending: false }).limit(24),
    /* visite fuori procedura del mese, per tecnico (13/10/2026, chiesto dall'utente: «una colonna dopo le visite fatte»).
       Le approva solo il Coordinatore nel gestionale; qui la segreteria le vede. */
    sb.rpc('fp_riepilogo', { p_dal: da, p_al: a }),
    /* visite del mese aumentate dal Coordinatore nel gestionale (16/10/2026) */
    sb.from('s_incarichi_mensili_aumenti').select('incarico_id, da, a, motivo, fatto_il').eq('anno', anno).eq('mese', mese).order('fatto_il'),
  ]);
  const fpDi = {};
  for (const r of fp.data || []) fpDi[r.tecnico_id] = r;
  incarichiMese = inc || [];
  const aumDi = {};
  for (const r of aum.data || []) (aumDi[r.incarico_id] = aumDi[r.incarico_id] || []).push(r);
  const avvisoQui = (avv.data || []).find((x) => x.anno === anno && x.mese === mese) || null;
  const avvisoPrima = avvisoQui ? null : (avv.data || []).find((x) => x.anno * 100 + x.mese < anno * 100 + mese) || null;
  /* quante prestazioni del mese sono ancora senza fattura: un mese puo'
     essere pagato da piu' fatture, e finche' ne resta di aperta il mese
     non e' chiuso davvero */
  const aperteDi = {};
  if (incarichiMese.length) {
    const { data: ap } = await sb.from('s_prestazioni').select('incarico_mensile_id')
      .in('incarico_mensile_id', incarichiMese.map((x) => x.id)).is('fattura_id', null);
    for (const r of ap || []) aperteDi[r.incarico_mensile_id] = (aperteDi[r.incarico_mensile_id] || 0) + 1;
  }
  const visite = {};
  for (const v of vs || []) {
    const r = (visite[v.tecnico_id] = visite[v.tecnico_id] || { n: 0, rlst: 0 });
    r.n += 1; if (v.rlst_sn) r.rlst += 1;
  }
  const fattDi = {};
  for (const f of ff || []) (fattDi[f.incarico_mensile_id] = fattDi[f.incarico_mensile_id] || []).push(f);

  const prec = new Date(anno, mese - 2, 1); const succ = new Date(anno, mese, 1);
  const isoM = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  /* chi non è più attivo compare solo nei mesi in cui ha un incarico o visite */
  const righe = tecnici.filter((t) => !t.exTecnico || incarichiMese.some((x) => x.tecnico_id === t.tecnico_id) || visite[t.tecnico_id]).map((t) => {
    const i = incarichiMese.find((x) => x.tecnico_id === t.tecnico_id);
    const v = visite[t.tecnico_id] || { n: 0, rlst: 0 };
    const fatt = i ? (fattDi[i.id] || []) : [];
    const pct = v.n ? Math.round((v.rlst / v.n) * 100) : 0;
    return `<tr data-tec="${t.tecnico_id}">
      <td><strong>${esc(nomeTec(t))}</strong>${t.exTecnico ? ' <span class="hint">non più attivo</span>' : ''}${i?.area_zona ? ` <span class="hint">area ${esc(String(i.area_zona))}</span>` : ''}</td>
      <td>${i ? `n° ${i.id} · ${dataIt(i.data_lettera)}${i.lettera_protocollo_id ? ' · 📤' : ''}` : '<span class="hint">—</span>'}</td>
      <td>${i ? `${i.cantieri_assegnati ?? 0}${i.seconde_visite ? ` +${i.seconde_visite} 2ª` : ''}${i.altro ? ` +${i.altro} altro` : ''}` : '—'}${i && aumDi[i.id]
        ? ` <span class="hint" style="color:#2d7a06" title="${esc(aumDi[i.id].map((r) => `${dataIt(String(r.fatto_il).slice(0, 10))}: da ${r.da} a ${r.a} — ${r.motivo}`).join('\n'))}">↑ dal Coordinatore</span>` : ''}</td>
      <td><strong>${v.n}</strong> <span class="hint">RLST ${pct}%</span></td>
      <td>${fp.error ? '<span class="hint" style="color:var(--rosso,#c0392b)" title="' + esc(fp.error.message) + '">non lette</span>'
        : (fpDi[t.tecnico_id]?.n_fuori
          ? `<strong style="color:#b35c00">${fpDi[t.tecnico_id].n_fuori}</strong> <span class="hint">${fpDi[t.tecnico_id].n_attesa} in attesa · ${fpDi[t.tecnico_id].n_approvate} appr. · ${fpDi[t.tecnico_id].n_non_approvate} no</span>`
          : '<span class="hint">—</span>')}</td>
      <td>${i ? pill(STATI_INC, i.stato) : '<span class="hint">senza incarico</span>'}${i?.totale_lordo ? ` <span class="hint">${euro(i.totale_lordo)}</span>` : ''}${i && fatt.length && aperteDi[i.id] ? ` <span class="dt-cella dt-senzadata" style="padding:0 5px" title="Prestazioni del mese non ancora coperte da una fattura">${aperteDi[i.id]} da fatturare</span>` : ''}</td>
      <td>${fatt.length ? fatt.map((f) => `${esc(f.numero || '?')} ${pill(STATI_FATT, f.stato)}`).join('<br>') : '<span class="hint">—</span>'}</td>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-az="lettera" title="Lettera di incarico del mese">✉️</button>
        <button class="btn btn-primary btn-sm" data-az="chiudi" title="Chiudi il mese: calcolo prestazioni e riepilogo da fatturare">📋 Chiudi</button>
      </td>
    </tr>`;
  }).join('');

  const boxAvviso = avv.error
    ? `<div class="ft-avviso"><p class="hint" style="color:var(--rosso,#c0392b)">Non sono riuscito a leggere l'avviso del mese (${esc(avv.error.message)}): prima di preparare le lettere ricarica la pagina.</p></div>`
    : `<div class="ft-avviso">
      <label for="ft-avviso"><strong>📣 Avviso del mese</strong> — esce in tutte le lettere di ${MESI[mese - 1]} ${anno}</label>
      <textarea id="ft-avviso" rows="2" placeholder="Es. ATTENZIONE – NUOVE ZONE dal 7 ottobre. Vuoto = nessun avviso.">${esc(avvisoQui?.testo || avvisoPrima?.testo || '')}</textarea>
      <div class="ft-avviso-piede">
        <span class="hint" id="ft-avviso-stato">${avvisoQui
          ? `Salvato${avvisoQui.aggiornato_da ? ` da ${esc(avvisoQui.aggiornato_da)}` : ''} il ${dataIt(String(avvisoQui.aggiornato_il).slice(0, 10))}.`
          : avvisoPrima
            ? `<strong>Ripreso da ${MESI[avvisoPrima.mese - 1]} ${avvisoPrima.anno} e non ancora salvato: nelle lettere non esce.</strong> Controllalo e premi Salva, oppure cancellalo.`
            : 'Nessun avviso per questo mese.'}</span>
        <span style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" id="ft-avviso-salva">💾 Salva avviso</button>
          <button class="btn btn-ghost btn-sm" id="ft-testo-fisso">✏️ Testo fisso della lettera</button>
        </span>
      </div>
    </div>`;

  host.innerHTML = `
    ${boxAvviso}
    <div class="dt-barra">
      <div style="display:flex;gap:6px;align-items:center">
        <button class="btn btn-ghost btn-sm" id="ft-prec">‹</button>
        <strong style="min-width:150px;text-align:center">${MESI[mese - 1]} ${anno}</strong>
        <button class="btn btn-ghost btn-sm" id="ft-succ">›</button>
      </div>
      <div class="hint">Lettera = protocollo OUT + deposito in Sopralluoghi/incarichi_visite + bozza mail · Chiudi = prestazioni congelate + riepilogo da fatturare (OUT) al tecnico, cc Amministrazione</div>
    </div>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Tecnico</th><th>Incarico del mese</th><th>Assegnati</th><th>Visite fatte</th><th title="Visite ordinarie tornate su un cantiere archiviato dalla procedura prima del tempo adeguato, o più di una settimana prima del rientro dovuto. Le approva solo il Coordinatore, nel gestionale visite.">Fuori procedura</th><th>Stato mese</th><th>Fattura</th><th></th></tr></thead>
        <tbody>${righe || '<tr><td colspan="8" class="empty">Nessun tecnico attivo.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:8px">Il numero dell'incarico prosegue la serie Access (929 in poi). Il massimo visite del mese
      nel gestionale (card «obiettivo del mese» del tecnico) si aggiorna da solo dai cantieri assegnati.</p>`;

  $('#ft-avviso-salva')?.addEventListener('click', (e) => salvaAvviso(anno, mese, !!avvisoQui, e.currentTarget));
  $('#ft-testo-fisso')?.addEventListener('click', apriTestoFisso);
  $('#ft-prec').addEventListener('click', () => { cursore = isoM(prec); renderMese(); });
  $('#ft-succ').addEventListener('click', () => { cursore = isoM(succ); renderMese(); });
  host.querySelectorAll('tbody tr[data-tec]').forEach((tr) => {
    const t = tecnici.find((x) => x.tecnico_id === tr.dataset.tec);
    const i = incarichiMese.find((x) => x.tecnico_id === t.tecnico_id) || null;
    tr.querySelector('[data-az="lettera"]').addEventListener('click', (e) => { e.stopPropagation(); formIncarico(t, i); });
    tr.querySelector('[data-az="chiudi"]').addEventListener('click', (e) => { e.stopPropagation(); chiudiMese(t, i); });
    tr.addEventListener('click', () => i ? dettaglioIncarico(i, t) : formIncarico(t, null));
  });
}

/* ── la coda della lettera (07/10/2026, proposta approvata dall'utente) ──
   Tre parti: l'AVVISO DEL MESE (uno per mese, in tutte le lettere), la NOTA per il singolo tecnico e il TESTO FISSO
   («Modalità visite e consulenze», s_config, ogni cambio in s_config_storia). L'avviso del mese prima si ripropone
   a video ma non esce finché non si salva: un avviso vecchio non deve partire da solo. */
async function salvaAvviso(anno, mese, esiste, btn) {
  const testo = ($('#ft-avviso')?.value || '').trim();
  if (!testo && !esiste) return toast('Nessun avviso da salvare: il mese resta senza.', 'ok');
  attendi(btn, true);
  const { error } = testo
    ? await sb.from('s_incarichi_avvisi').upsert({ anno, mese, testo, aggiornato_da: state.email, aggiornato_il: new Date().toISOString() })
    : await sb.from('s_incarichi_avvisi').delete().eq('anno', anno).eq('mese', mese);
  attendi(btn, false);
  if (error) return toast('Avviso non salvato: ' + error.message, 'err');
  toast(testo ? `Avviso di ${MESI[mese - 1]} ${anno} salvato: esce in tutte le lettere del mese non ancora protocollate.` : `Avviso di ${MESI[mese - 1]} ${anno} tolto.`, 'ok');
  renderMese();
}

async function apriTestoFisso() {
  const [{ data: cfg, error }, { data: st }] = await Promise.all([
    sb.from('s_config').select('valore, updated_by, updated_at').eq('chiave', 'incarico_visite_testo').maybeSingle(),
    sb.from('s_config_storia').select('cambiato_da, cambiato_il').eq('chiave', 'incarico_visite_testo').order('cambiato_il', { ascending: false }).limit(5),
  ]);
  if (error || !cfg) return toast('Non sono riuscito a leggere il testo fisso: ' + (error?.message || 'manca in s_config'), 'err');
  apriDrawer('Testo fisso della lettera mensile', '', `
    <p class="hint">Esce in fondo a <strong>tutte</strong> le lettere di incarico, dopo l'avviso del mese e la nota del tecnico.
      Un cambio vale per le lettere che si preparano da adesso: quelle già protocollate restano come sono.
      Le righe vuote separano i paragrafi; niente emoji, il PDF non le sa stampare.
      Dove scrivete <code>nome.cognome@did.formedilpadova.it</code>, nella lettera di ciascun tecnico esce il suo account.</p>
    <div class="field"><textarea id="ft-tf" rows="16" style="font-family:inherit">${esc(cfg.valore || '')}</textarea></div>
    ${(st || []).length ? `<p class="hint">Ultimi cambi: ${(st || []).map((r) => `${dataIt(String(r.cambiato_il).slice(0, 10))} (${esc(r.cambiato_da || '?')})`).join(' · ')}</p>` : ''}
    <div class="drawer-azioni"><button type="button" class="btn btn-primary" id="ft-tf-salva">💾 Salva il testo fisso</button></div>`);
  $('#ft-tf-salva').addEventListener('click', async (e) => {
    const v = $('#ft-tf').value.trim();
    if (!v) return toast('Il testo fisso non può essere vuoto: se non serve, lascia almeno una riga.', 'err');
    if (v === (cfg.valore || '').trim()) return toast('Nessun cambiamento.', 'ok');
    const btn = e.currentTarget;
    attendi(btn, true);
    const { error: e2 } = await sb.from('s_config').update({ valore: v, updated_by: state.email, updated_at: new Date().toISOString() }).eq('chiave', 'incarico_visite_testo');
    attendi(btn, false);
    if (e2) return toast('Testo non salvato: ' + e2.message, 'err');
    conf.incarico_visite_testo = v;
    toast('Testo fisso salvato: vale dalle prossime lettere.', 'ok');
    chiudiDrawer();
  });
}

async function comuniDi(t) {
  const { data } = await sb.from('tecnici_zone').select('comune_nome').ilike('email', t.email || '—').order('comune_nome');
  return (data || []).map((r) => r.comune_nome);
}

// L'area/zona non e' del tecnico ma del PERIODO: cambia quando l'ente ridisegna
// le zone (Caon: 32 fino al 2020, 43, 46, poi 52 dall'agosto 2022). Si propone
// quindi l'ultima assegnata in ordine di tempo, che e' quella in vigore.
async function ultimaArea(t) {
  const { data } = await sb.from('s_incarichi_mensili')
    .select('area_zona, anno, mese')
    .eq('tecnico_id', t.tecnico_id)
    .not('area_zona', 'is', null)
    .order('anno', { ascending: false }).order('mese', { ascending: false })
    .limit(1);
  return data?.[0]?.area_zona ?? null;
}

function formIncarico(t, i) {
  const [anno, mese] = cursore.split('-').map(Number);
  apriDrawer(i ? `Incarico n° ${i.id} — ${nomeTec(t)} — ${MESI[mese - 1]} ${anno}` : `Nuovo incarico — ${nomeTec(t)} — ${MESI[mese - 1]} ${anno}`, 'OUT', `
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
      <div class="field"><label>Data lettera *</label><input type="date" id="fi-data" value="${i?.data_lettera || oggiIso()}"></div>
      <div class="field"><label>Area / zona</label><input id="fi-area" value="${esc(i?.area_zona ?? '')}" placeholder="es. 53"></div>
      <div class="field"><label>Cantieri assegnati *</label><input type="number" id="fi-cant" min="0" value="${i?.cantieri_assegnati ?? 30}"></div>
      <div class="field"><label>Seconde visite</label><input type="number" id="fi-sec" min="0" value="${i?.seconde_visite ?? 0}"></div>
      <div class="field"><label>Altro (stage, segnalazioni…)</label><input type="number" id="fi-altro" min="0" value="${i?.altro ?? 0}"></div>
      <div class="field"><label>Stato</label>
        <select id="fi-stato">${Object.entries(STATI_INC).map(([v, [, l]]) => `<option value="${v}" ${(i?.stato || 'aperto') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
    <div class="field" style="margin-top:8px"><label>Comuni di competenza (uno per riga o separati da virgola — proposti dalle zone del gestionale)</label>
      <textarea id="fi-comuni" rows="3">${esc(Array.isArray(i?.comuni) ? i.comuni.join(', ') : (i?.comuni || ''))}</textarea></div>
    <div class="field" style="margin-top:6px"><label>Nota per questo tecnico (va nella sua lettera; l'avviso per tutti si scrive sopra l'elenco dei tecnici)</label><textarea id="fi-note" rows="2">${esc(i?.note || '')}</textarea></div>
    ${i?.note_interne ? `<p class="hint">Annotazioni interne (non vanno in lettera): ${esc(i.note_interne)}</p>` : ''}
    <label class="hint" style="display:flex;gap:6px;align-items:flex-start;margin-top:6px"><input type="checkbox" id="fi-senza-elenco" ${i?.lettera_protocollo_id ? 'disabled' : ''}>
      <span>Senza l'elenco dei cantieri da richiudere: la lettera porta solo i cantieri assegnati. Per un tecnico che ha ricevuto una zona con rientri non suoi; vale per questa lettera, non si salva.</span></label>
    <div style="display:flex;gap:8px;justify-content:space-between;margin-top:12px;flex-wrap:wrap">
      <button class="btn btn-primary" id="fi-salva">💾 Salva</button>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-ghost" id="fi-pdf" ${i ? '' : 'disabled'}>📄 Anteprima PDF</button>
        <button class="btn btn-primary" id="fi-invia" ${i ? '' : 'disabled'}>📤 ${i?.lettera_protocollo_id ? 'Prepara integrazione (stesso protocollo)' : 'Protocolla, deposita e prepara la mail'}</button>
      </div>
    </div>
    <p class="hint" style="margin-top:8px">La lettera porta comuni, cantieri con ritorno previsto (stessa regola dello scadenzario del gestionale:
      n° accesso + IPC, con la data del tecnico se c'è), richieste in attesa (incarichi aperti del tecnico, anche quelli storici senza email),
      altri incarichi in sospeso (docenze, conferenze, asseverazioni), poi l'avviso del mese, la nota per il tecnico e il testo fisso. Salva prima, poi protocolla.
      ${i?.lettera_protocollo_id ? `<br><strong>Già protocollata</strong>${i.lettera_drive_url ? ` · <a href="${esc(i.lettera_drive_url)}" target="_blank" rel="noopener">documento su Drive</a>` : ''}${i.lettera_mail_at ? ` · bozza mail del ${dataIt(i.lettera_mail_at.slice(0, 10))}` : ''}` : ''}</p>`);

  if (!i) comuniDi(t).then((cc) => { const el = $('#fi-comuni'); if (el && !el.value) el.value = cc.join(', '); });
  if (!i?.area_zona) ultimaArea(t).then((a) => { const el = $('#fi-area'); if (el && !el.value && a != null) el.value = a; });

  const leggi = () => ({
    tecnico_id: t.tecnico_id, tecnico_nome: nomeTec(t), tecnico_email: t.email, anno, mese,
    data_lettera: $('#fi-data').value, area_zona: $('#fi-area').value.trim() || null,
    cantieri_assegnati: Number($('#fi-cant').value || 0), seconde_visite: Number($('#fi-sec').value || 0),
    altro: Number($('#fi-altro').value || 0), stato: $('#fi-stato').value,
    comuni: $('#fi-comuni').value.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean),
    note: $('#fi-note').value.trim() || null,
    aggiornato_da: state.email, updated_at: new Date().toISOString(),
  });
  $('#fi-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const d = leggi();
    if (!d.data_lettera) return toast('Serve la data della lettera.', 'err');
    attendi(btn, true);
    /* (16/10/2026) si salvano solo i campi cambiati: il Coordinatore può aumentare le visite dal
       gestionale mentre questa maschera è aperta, e salvarla non deve rimettere il numero di prima */
    const cambiati = i ? Object.fromEntries(Object.entries(d).filter(([k, v]) => k === 'aggiornato_da' || k === 'updated_at'
      || JSON.stringify(v ?? null) !== JSON.stringify(i[k] ?? null))) : d;
    const q = i ? sb.from('s_incarichi_mensili').update(cambiati).eq('id', i.id).select('*').single()
      : sb.from('s_incarichi_mensili').insert({ ...d, creato_da: state.email }).select('*').single();
    const { data: salvato, error } = await q;
    attendi(btn, false);
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 'err');
    toast(`Incarico n° ${salvato.id} salvato.`, 'ok');
    await renderMese();
    formIncarico(t, salvato);
  });
  const senzaElenco = () => !!$('#fi-senza-elenco')?.checked;
  $('#fi-pdf')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    try {
      const d = togliElenco(await datiLettera(t, { ...i, ...leggi() }), senzaElenco());
      const { pdfLetteraIncarico } = await import('./fatture-tecnici-doc.js');
      const byte = await pdfLetteraIncarico({ ...i, ...leggi() }, { anteprima: true, data_prot: oggiIso() }, d);
      scaricaPdf(byte, `anteprima-incarico-${fileTec(t)}-${cursore}.pdf`);
    } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
  });
  $('#fi-invia')?.addEventListener('click', (ev) => inviaLettera(t, { ...i, ...leggi() }, ev.currentTarget, { senzaElenco: senzaElenco() }));
}

/* (02/12/2026, chiesto dall'utente per Barellas e Simonetto, una visita a testa a dicembre) una lettera
   può uscire senza l'elenco dei cantieri da richiudere: i rientri della zona ricevuta non sono loro.
   Resta il numero dei cantieri assegnati; richieste in attesa e altri incarichi escono come sempre. */
function togliElenco(d, senza) {
  return senza ? { ...d, ncAperte: [], senzaElenco: true, ncNonRiportati: d.ncAperte.length } : d;
}

/* Stessa regola dello scadenzario del gestionale visite (calcRientroFormedil):
   e' l'esito dell'ULTIMA visita del cantiere (n. accesso + IPC) a dire se serve
   un rientro e quando. data_ritorno, quando c'e', decide solo il QUANDO. */
/* (20/10/2026) Dal 1° ottobre 2026 la regola si legge sulla VISITA DEL CICLO: i giorni
   li ha scritti il database (visite.ciclo_rientro_giorni, null = nessun rientro:
   archiviazione, ciclo fermo o critico); sullo storico resta la regola per accesso. */
function rientroVisita(v) {
  if (v && v.ciclo_visita != null) {
    const g = +v.ciclo_rientro_giorni || 0;
    if (!g || !v.data_visita) return null;
    const d = new Date(v.data_visita); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + g);
    return d;
  }
  return rientroFormedil(v.data_visita, v.acc_cant, v.ipc);
}
function rientroFormedil(dataVisita, acc, ipc) {
  const n = +acc || 1;
  const i = String(ipc || '').trim().toUpperCase() || 'NR';   // (05/12/2026) come ciclo_regola e fp_regola_giorni
  let giorni = null;
  if (n === 1) giorni = i === 'ALTO' ? 3 : (i === 'MEDIO' || i === 'BASSO') ? 22 : null;
  else if (n === 2) giorni = i === 'ALTO' ? 3 : i === 'MEDIO' ? 22 : null;
  else giorni = i === 'ALTO' ? 3 : null;
  if (!giorni || !dataVisita) return null;
  const d = new Date(dataVisita); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + giorni);
  return d;
}
const isoData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* TUTTE le visite, paginate come nello scadenzario del gestionale: l'ultima visita di
   un cantiere puo' essere di un altro tecnico (che l'ha gia' richiuso), e un taglio a
   tempo nasconderebbe proprio i cantieri vecchi mai richiamati. Sono ~2.300 righe.
   (04/12/2026, controllo di coerenza) se una pagina non si legge la lettera NON si fa: prima l'errore finiva
   in console e la lettera usciva con le sole visite lette fino a lì, cioè con meno cantieri da richiudere. */
async function tutteLeVisite() {
  const PAGE = 1000;
  let out = [];
  for (let off = 0; ; off += PAGE) {
    const { data, error } = await sb.from('visite')
      .select('visita_id, nr_verbale, data_visita, data_ritorno, ipc, acc_cant, ciclo_visita, ciclo_rientro_giorni, tecnico_id, cantiere_id, impresa_id, impresa_rl_nome')
      .eq('elimina', 0)
      /* a parità di data (due verbali lo stesso giorno sullo stesso cantiere) vale il
         numero di verbale più alto: senza questo spareggio ogni app sceglieva a caso e
         le liste non coincidevano (08/09/2026, caso Caon: 0567/0568, 0796/0797/0799) */
      .order('data_visita', { ascending: false }).order('nr_verbale', { ascending: false }).range(off, off + PAGE - 1);
    if (error) throw new Error('non sono riuscito a leggere le visite (lettera non preparata): ' + error.message);
    if (!data || !data.length) break;
    out = out.concat(data);
    if (data.length < PAGE) break;
  }
  return out;
}

/* Attivita' affidate al tecnico e non ancora concluse, oltre alle richieste di visita:
   docenze e conferenze su corsi aperti, pratiche di asseverazione in corso.
   Per le docenze il legame e' per NOME ("Cognome Titolo Nome"), la forma con cui s_corsi_incarichi
   registra il docente. Per le asseverazioni (04/12/2026, controllo di coerenza) il legame e' per ID:
   dal 09/2026 l'app asseverazione scrive in tecnico_principale l'id del tecnico e il gruppo di verifica
   sta in a_pratica_gdv; cercando il cognome le pratiche in corso non uscivano mai. Il cognome resta
   solo per le pratiche vecchie, dove i campi portano ancora il nome.
   Una lettura che non riesce si dice: la lettera non esce con meno incarichi di quelli che ci sono. */
async function sospesiDelTecnico(t) {
  const cognome = (t.tecnico_cognome || '').trim().toLowerCase();
  if (!cognome) return [];
  const oggi = oggiIso();
  /* (04/12/2026, B23) una pratica deliberata («Delibera», delibera_cptc) non è più lavoro del tecnico:
     la Commissione ha deciso, resta solo la trasmissione a FORMEDIL Italia, che fa la segreteria */
  const fuori = ['delibera_cptc', 'asseverata', 'diniego', 'archiviata'];
  const [corsi, prat, gdv] = await Promise.all([
    sb.from('s_corsi').select('id, titolo, tipo, stato, data_inizio, data_fine').or(`stato.neq.chiuso,data_fine.gte.${oggi}`),
    sb.from('a_pratica').select('id, numero_protocollo, tipo, stato, impresa_id, data_incarico, tecnico_principale, tecnico_secondario, tecnico_verificatore2, prossimo_asseveratore')
      .not('stato', 'in', `(${fuori.join(',')})`),
    sb.from('a_pratica_gdv').select('pratica_id, ruolo, rgv').eq('tecnico_id', t.tecnico_id),
  ]);
  for (const [cosa, r] of [['i corsi', corsi], ['le pratiche di asseverazione', prat], ['i gruppi di verifica delle asseverazioni', gdv]]) {
    if (r.error) throw new Error(`non sono riuscito a leggere ${cosa} (lettera non preparata): ${r.error.message}`);
  }

  const out = [];
  /* (07/10/2026) una docenza è «in sospeso» finché la lezione non c'è stata: un corso già tenuto ma non ancora
     chiuso (stato «svolto», compensi da sistemare) non è lavoro da fare per il tecnico. Prima bastava che il corso
     non fosse «chiuso», e la Formazione tecnici del 23/09 usciva ancora nella lettera di ottobre a De Marco. */
  const finito = (c) => c.stato === 'annullato'
    || ((c.data_fine || c.data_inizio) ? (c.data_fine || c.data_inizio) < oggi : ['svolto', 'chiuso'].includes(c.stato));
  const idCorsi = (corsi?.data || []).filter((c) => !finito(c)).map((c) => c.id);
  if (idCorsi.length) {
    const { data: inc } = await sb.from('s_corsi_incarichi').select('id, corso_id, nominativo, ore, corrispettivo, data_incarico').in('corso_id', idCorsi);
    const perId = Object.fromEntries((corsi.data || []).map((c) => [c.id, c]));
    for (const r of inc || []) {
      if (!(r.nominativo || '').toLowerCase().includes(cognome)) continue;
      const c = perId[r.corso_id] || {};
      out.push({ cosa: c.tipo === 'conferenza' ? 'Conferenza di cantiere' : 'Docenza',
        rif: `corso ${r.corso_id}`, titolo: c.titolo || '', data: c.data_inizio || r.data_incarico,
        dettaglio: [r.ore ? `${r.ore} h` : '', c.data_fine && c.data_fine !== c.data_inizio ? `fino al ${c.data_fine}` : ''].filter(Boolean).join(' · ') });
    }
  }
  const imprese = {};
  const idImp = [...new Set((prat?.data || []).map((p) => p.impresa_id).filter(Boolean))];
  if (idImp.length) {
    const { data: ii } = await sb.from('imprese').select('impresa_id, impresa_nome').in('impresa_id', idImp);
    (ii || []).forEach((i) => { imprese[i.impresa_id] = i.impresa_nome; });
  }
  for (const p of prat?.data || []) {
    const ruolo = ruoloInPratica(p, t, gdv?.data || []);
    if (!ruolo) continue;
    out.push({ cosa: 'Asseverazione', rif: p.numero_protocollo || `pratica ${p.id}`,
      titolo: imprese[p.impresa_id] || p.impresa_id || '', data: p.data_incarico, dettaglio: `${ruolo} · stato: ${p.stato}` });
  }
  return out.sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));
}

/* (04/12/2026) che cosa fa il tecnico nella pratica di asseverazione, o '' se non c'entra: il gruppo di verifica
   (a_pratica_gdv, per id) vince; poi tecnico_principale e tecnico_secondario, che dal 09/2026 portano l'id;
   il cognome solo sui campi delle pratiche vecchie, che portano il nome */
export function ruoloInPratica(p, t, gdv) {
  const id = String(t?.tecnico_id || '');
  const g = (gdv || []).find((r) => r.pratica_id === p.id);
  if (g) return g.rgv ? 'responsabile del gruppo di verifica' : (g.ruolo || 'gruppo di verifica');
  if (id && [p.tecnico_principale, p.tecnico_secondario].includes(id)) return 'gruppo di verifica';
  const cognome = String(t?.tecnico_cognome || '').trim().toLowerCase();
  const nomi = [p.tecnico_principale, p.tecnico_verificatore2, p.prossimo_asseveratore].filter(Boolean).join(' | ').toLowerCase();
  return cognome && nomi.includes(cognome) ? 'gruppo di verifica' : '';
}

/* cantieri con ritorno previsto e richieste in attesa, dal gestionale */
/* (02/12/2026, chiesto dall'utente) nel testo fisso «nome.cognome@did.formedilpadova.it» è il segnaposto
   dell'account: nella lettera di ciascun tecnico esce il suo indirizzo, se è un account did; altrimenti resta
   com'è scritto, mai un indirizzo indovinato */
function conAccount(testo, email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@did\.formedilpadova\.it$/.test(e)) return testo;
  return String(testo).replace(/nome\.cognome@did\.formedilpadova\.it/gi, e);
}

async function datiLettera(t, inc) {
  const cognome = (t.tecnico_cognome || '').trim().toLowerCase();
  const [vs, { data: rqAll, error: eRq }, sospesi] = await Promise.all([
    tutteLeVisite(),
    sb.from('incarichi').select('id, data_richiesta, tipologia_richiesta, tipo_richiesta, impresa, comune, tecnico_email, tecnico_nome')
      .eq('stato', 'aperto').order('data_richiesta'),
    sospesiDelTecnico(t),
  ]);
  /* (04/12/2026, controllo di coerenza) gli incarichi aperti escono in lettera come «Richieste in attesa»:
     se non si leggono la lettera non si fa, invece di uscire senza */
  if (eRq) throw new Error('non sono riuscito a leggere le richieste in attesa (lettera non preparata): ' + eRq.message);
  /* lo storico importato da Access ha solo tecnico_nome ("De Marco Arch. Nicola"),
     senza email: filtrando sulla sola email le richieste sparivano */
  const email = (t.email || '').trim().toLowerCase();
  const rq = (rqAll || []).filter((r) => {
    const e = (r.tecnico_email || '').trim().toLowerCase();
    if (e) return email && e === email;
    return cognome && (r.tecnico_nome || '').toLowerCase().includes(cognome);
  });

  /* ultima visita di ogni cantiere (vs e' gia' ordinato per data decrescente);
     resta al tecnico solo il cantiere la cui ultima visita e' sua */
  const ultima = {};
  for (const v of vs || []) if (v.cantiere_id && !ultima[v.cantiere_id]) ultima[v.cantiere_id] = v;
  /* pratiche passate a un altro tecnico (27/09/2026, scheda «Tecnici e zone»):
     il verbale resta di chi l'ha fatto, ma a tornare in cantiere è il nuovo */
  const { data: pt, error: ept } = await sb.from('v_pendenze_titolari').select('visita_id, a_tecnico_id');
  if (ept) throw new Error('non sono riuscito a leggere le pratiche passate ad altri tecnici: ' + ept.message);
  const titolare = {};
  for (const r of pt || []) titolare[r.visita_id] = r.a_tecnico_id;
  const suoi = Object.values(ultima).filter((v) => (titolare[v.visita_id] || v.tecnico_id) === t.tecnico_id);
  const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
  const limite = new Date(oggi); limite.setDate(limite.getDate() + 60);

  const candidate = [];
  for (const v of suoi) {
    const calc = rientroVisita(v);   // (20/10/2026) sulla visita del ciclo, se c'è; null = nessun rientro dovuto (archiviazione, ciclo fermo o critico)
    if (!calc) continue; // esito da archiviazione: nessun rientro dovuto
    let dr = calc, calcolata = true;
    if (v.data_ritorno) { dr = new Date(v.data_ritorno); dr.setHours(0, 0, 0, 0); calcolata = false; }
    const ipc = v.ipc || 'NR';
    const scaduto = dr <= oggi;
    if (scaduto && ipc === 'NR') continue;      // come nello scadenzario
    if (!scaduto && dr > limite) continue;      // oltre 60 giorni: pianificazione futura
    candidate.push({ ...v, dr, calcolata, scaduto });
  }

  const ids = [...new Set(candidate.map((v) => v.cantiere_id))];
  const impIds = [...new Set(candidate.map((v) => v.impresa_id).filter(Boolean))];
  const [{ data: cc }, { data: ii }] = await Promise.all([
    ids.length ? sb.from('cantieri').select('cantiere_id, cantiere_etichetta, comune_nome, cantiere_chiuso').in('cantiere_id', ids) : { data: [] },
    impIds.length ? sb.from('imprese').select('impresa_id, impresa_nome').in('impresa_id', impIds) : { data: [] },
  ]);
  const cant = Object.fromEntries((cc || []).map((c) => [c.cantiere_id, c]));
  const imp = Object.fromEntries((ii || []).map((c) => [c.impresa_id, c.impresa_nome]));
  /* (23/10/2026) il cantiere che un tecnico ha proposto di chiudere perché finito non è un rientro da
     assegnare, finché non si decide: come nella pagina Scadenze e nel promemoria del lunedì (le tre
     liste coincidono). Se non si legge, la lettera non si fa: altrimenti uscirebbe con quei cantieri */
  const proposti = new Set();
  if (ids.length) {
    const { data: pc, error: ePc } = await sb.from('cantieri_proposte_chiusura').select('cantiere_id').is('esito', null).in('cantiere_id', ids);
    if (ePc) throw new Error('non sono riuscito a leggere le proposte di chiusura dei cantieri: ' + ePc.message);
    for (const r of pc || []) proposti.add(r.cantiere_id);
  }
  const ncAperte = candidate
    .filter((v) => !cant[v.cantiere_id]?.cantiere_chiuso && !proposti.has(v.cantiere_id))
    .map((v) => ({ nr_verbale: (v.nr_verbale || '').replace(/^CPT\//, ''), data_visita: v.data_visita, ritorno: isoData(v.dr),
      calcolata: v.calcolata, scaduto: v.scaduto, ipc: v.ipc,
      impresa: imp[v.impresa_id] || v.impresa_rl_nome || cant[v.cantiere_id]?.cantiere_etichetta || '', comune: cant[v.cantiere_id]?.comune_nome || '' }))
    .sort((a, b) => String(a.ritorno).localeCompare(String(b.ritorno)));
  /* l'avviso del mese: se non si legge la lettera non si fa, altrimenti uscirebbe senza (07/10/2026) */
  const { data: av, error: eAv } = await sb.from('s_incarichi_avvisi').select('testo').eq('anno', inc.anno).eq('mese', inc.mese).maybeSingle();
  if (eAv) throw new Error('Non sono riuscito a leggere l\'avviso del mese: ' + eAv.message);
  return {
    tecnico: nomeTec(t), comuni: inc.comuni?.length ? inc.comuni : await comuniDi(t),
    ncAperte, richieste: rq, sospesi, avviso: av?.testo || '', testo: conAccount(conf.incarico_visite_testo || '', t.email), coordinatore: conf.coordinatore_nome || '',
  };
}

async function inviaLettera(t, inc, btn, opz = {}) {
  if (!inc.id) return toast('Salva prima l\'incarico.', 'err');
  const integrazione = !!inc.lettera_protocollo_id;
  if (integrazione && !confirm('La lettera è già protocollata.\n\nPreparo un\'INTEGRAZIONE con lo stesso numero di protocollo?\n(il numero non si consuma due volte per lo stesso documento)')) return;
  attendi(btn, true, integrazione ? 'Preparo l\'integrazione…' : 'Protocollo e preparo…');
  try {
    const d = togliElenco(await datiLettera(t, inc), !integrazione && opz.senzaElenco);
    const oggetto = `${integrazione ? 'Integrazione alla c' : 'C'}omunicazione visite in cantiere — mese di ${MESI[inc.mese - 1]} ${inc.anno}`;
    const percorso = `${CARTELLA_INCARICHI}/${inc.anno}-${String(inc.mese).padStart(2, '0')}`;
    /* l'integrazione viaggia sotto il protocollo gia' assegnato: si rilegge, non si ricrea */
    const { data: prot, error: errP } = integrazione
      ? await sb.from('s_protocollo').select('*').eq('id', inc.lettera_protocollo_id).single()
      : await sb.rpc('s_crea_protocollo', { p: {
      direzione: 'OUT', data_prot: oggiIso(), data_doc: inc.data_lettera || oggiIso(),
      persona: nomeTec(t), oggetto, ...ENTE,
      note: `Cantieri assegnati: ${inc.cantieri_assegnati ?? 0}${inc.seconde_visite ? `, seconde visite: ${inc.seconde_visite}` : ''}${inc.altro ? `, altro: ${inc.altro}` : ''}. Comuni: ${(d.comuni || []).join(', ')}.${inc.note ? `\n${inc.note}` : ''}`,
      sintesi: `Incarico mensile n° ${inc.id} a ${nomeTec(t)}: ${d.senzaElenco ? `elenco dei cantieri da richiudere non riportato, scelta della segreteria (nello scadenzario ${d.ncNonRiportati})` : `${d.ncAperte.length} cantieri con ritorno previsto`}, ${d.richieste.length} richieste in attesa, ${d.sospesi.length} altri incarichi in sospeso.`,
      ufficio: 'Segreteria Area Sicurezza e Salute', mezzo: 'e-mail',
      tipo_doc_id: TIPO_DOC_LETTERA, tipo_doc_txt: 'Comunicazione visite mensili al tecnico', cartella: percorso,
    } });
    if (errP) throw new Error((integrazione ? 'Protocollo di origine non leggibile: ' : 'Protocollazione non riuscita: ') + errP.message);

    const { pdfLetteraIncarico } = await import('./fatture-tecnici-doc.js');
    const byte = await pdfLetteraIncarico(inc, prot, { ...d, integrazione });
    const nomeFile = `${(integrazione ? oggiIso() : (inc.data_lettera || oggiIso())).replace(/-/g, '_')}_COMU_${fileTec(t)}_visite-cantiere-${MESI[inc.mese - 1]}-${inc.anno}${integrazione ? '_integrazione' : ''}.pdf`;
    const base = await risolviCartella(CARTELLA_INCARICHI);
    if (!base.id) throw new Error('Cartella incarichi_visite non trovata su Drive');
    const sub = await creaCartella(base.id, `${inc.anno}-${String(inc.mese).padStart(2, '0')}`);
    const su = await caricaByte(prot, nomeFile, byte, 'application/pdf', sub.id || base.id);
    /* (13/11/2026) da qui il numero di protocollo è già consumato e il PDF è su
       Drive: ogni passo che non riesce si dice, col numero, invece di lasciare
       un protocollo senza documento di cui nessuno sa niente */
    const cod = codiceProtocollo(prot);
    await scrivi(sb.from('s_prot_allegati').insert({ protocollo_id: prot.id, nome: su.file_name || nomeFile, mime: 'application/pdf',
      dimensione: byte.length, principale: !integrazione, created_by: state.email, drive_file_id: su.drive_file_id, drive_url: su.drive_url }),
      `${cod}: il PDF è su Drive ma non è stato collegato al protocollo (collegalo dal registro)`);
    if (!integrazione) {
      await scrivi(sb.from('s_protocollo').update({ drive_file_id: su.drive_file_id, drive_url: su.drive_url }).eq('id', prot.id),
        `${cod}: il collegamento al PDF non è stato scritto sul protocollo`);
    } else {
      /* il documento principale resta la lettera di origine: qui si annota solo l'integrazione */
      await scrivi(sb.from('s_protocollo').update({
        sintesi: `${prot.sintesi || ''}\nIntegrazione del ${dataIt(oggiIso())}: ${d.ncAperte.length} cantieri con ritorno previsto, ${d.richieste.length} richieste in attesa, ${d.sospesi.length} altri incarichi in sospeso (non riportati nella prima stesura).`.trim(),
      }).eq('id', prot.id), `${cod}: l'integrazione non è stata annotata sul protocollo`);
    }
    await scrivi(sb.from('s_incarichi_mensili').update({
      lettera_protocollo_id: prot.id,
      ...(integrazione ? {} : { lettera_drive_id: su.drive_file_id, lettera_drive_url: su.drive_url }),
      lettera_mail_at: new Date().toISOString(), aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', inc.id), `${cod} è fatto e il PDF è su Drive, ma l'incarico mensile non lo riporta: NON ripremere (consumerebbe un altro numero), avvisa chi segue l'app`);

    scaricaEml({
      protocollo: { id: prot.id, codice: codiceProtocollo(prot) },
      to: t.email, cc: [conf.coordinatore_email].filter(Boolean),
      oggetto: `FORMEDIL PADOVA - Area Sicurezza e Salute - ${oggetto} - ${codiceProtocollo(prot)} - alla c.a. ${nomeTec(t)}`,
      corpo: `Gent.mo ${nomeTec(t)},

${integrazione ? `a integrazione della comunicazione ${codiceProtocollo(prot)} già trasmessa, invio l'elenco completo: nella prima stesura i cantieri con ritorno previsto e le altre attività in sospeso non erano stati riportati per un errore dell'applicazione. Il numero di protocollo resta lo stesso.

` : ''}in allegato la comunicazione delle visite in cantiere per il mese di ${MESI[inc.mese - 1]} ${inc.anno} (${codiceProtocollo(prot)}):
cantieri assegnati ${inc.cantieri_assegnati ?? 0}${inc.seconde_visite ? `, seconde visite ${inc.seconde_visite}` : ''}${inc.altro ? `, altro ${inc.altro}` : ''}.
Comuni di competenza: ${(d.comuni || []).join(', ') || '—'}.
${d.ncAperte.length ? `\nCantieri con ritorno previsto da richiudere: ${d.ncAperte.length} (elenco in lettera).` : ''}${d.richieste.length ? `\nRichieste in attesa: ${d.richieste.length} (elenco in lettera).` : ''}${d.sospesi.length ? `\nAltri incarichi in sospeso: ${d.sospesi.length} (elenco in lettera).` : ''}
${d.avviso ? `\n${d.avviso}\n` : ''}${inc.note ? `\n${inc.note}\n` : ''}
${d.testo ? `${d.testo}\n` : ''}
Cordiali saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: su.file_name || nomeFile, byte }],
      nomeFile: `incarico-visite-${fileTec(t)}-${inc.anno}-${String(inc.mese).padStart(2, '0')}${integrazione ? '-integrazione' : ''}.eml`,
    });
    toast(integrazione
      ? `Integrazione preparata sotto ${codiceProtocollo(prot)} (nessun numero nuovo): bozza scaricata, aprila da Outlook e premi Invia.`
      : `Lettera protocollata (${codiceProtocollo(prot)}) e depositata: bozza scaricata, aprila da Outlook e premi Invia.`, 'ok');
    chiudiDrawer();
    await renderMese();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

async function dettaglioIncarico(i, t) {
  const [{ data: pp }, { data: ff }] = await Promise.all([
    sb.from('s_prestazioni').select('*').eq('incarico_mensile_id', i.id).order('data'),
    sb.from('s_fatture_tecnici').select('*').eq('incarico_mensile_id', i.id).order('id'),
  ]);
  const prest = pp || []; const fatt = ff || [];
  apriDrawer(`Incarico n° ${i.id} — ${esc(i.tecnico_nome)} — ${MESI[i.mese - 1]} ${i.anno}`, 'OUT', `
    <div class="dt-doc-riga"><strong>Lettera:</strong> ${dataIt(i.data_lettera)} · cantieri ${i.cantieri_assegnati ?? 0}${i.seconde_visite ? ` + ${i.seconde_visite} seconde` : ''}${i.altro ? ` + ${i.altro} altro` : ''}${i.area_zona ? ` · area ${esc(String(i.area_zona))}` : ''}
      ${i.lettera_protocollo_id ? ` · protocollata${i.lettera_drive_url ? ` · <a href="${esc(i.lettera_drive_url)}" target="_blank" rel="noopener">PDF</a>` : ''}` : ''}</div>
    <div class="dt-doc-riga"><strong>Stato:</strong> ${pill(STATI_INC, i.stato)}${i.chiuso_il ? ` chiuso il ${dataIt(i.chiuso_il.slice(0, 10))}` : ''}
      ${i.totale_netto != null ? ` · netto ${euro(i.totale_netto)} · lordo ${euro(i.totale_lordo)}` : ''}
      ${i.riepilogo_drive_url ? ` · <a href="${esc(i.riepilogo_drive_url)}" target="_blank" rel="noopener">riepilogo PDF</a>` : ''}</div>
    ${Array.isArray(i.comuni) && i.comuni.length ? `<div class="dt-doc-riga"><strong>Comuni:</strong> ${esc(i.comuni.join(', '))}</div>` : ''}
    ${i.note ? `<div class="dt-doc-riga"><strong>Nota in lettera:</strong> ${esc(i.note)}</div>` : ''}
    ${i.note_interne ? `<div class="dt-doc-riga"><strong>Annotazioni interne:</strong> ${esc(i.note_interne)}</div>` : ''}
    ${i.cantieri_visitati != null ? `<div class="dt-doc-riga"><strong>Cantieri visitati (Access):</strong> ${i.cantieri_visitati}</div>` : ''}
    <hr style="margin:10px 0;border:0;border-top:1px solid var(--bordo)">
    <h4 style="margin:0 0 4px">Prestazioni del mese (${prest.length})</h4>
    ${tabellaPrestazioni(prest, fatt)}
    <h4 style="margin:10px 0 4px">Fatture collegate (${fatt.length})</h4>
    ${fatt.length ? fatt.map((f) => `<div class="dt-doc-riga" data-fatt="${f.id}" style="cursor:pointer">🧾 n° ${esc(f.numero || '?')} del ${dataIt(f.data_fattura || f.data_ricevimento)} — ${euro(f.importo)} ${pill(STATI_FATT, f.stato)}</div>`).join('') : '<p class="hint">Nessuna fattura registrata per questo mese.</p>'}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="btn btn-ghost" id="di-mod">✏️ Modifica / lettera</button>
      <button class="btn btn-primary" id="di-chiudi">📋 ${i.stato === 'aperto' ? 'Chiudi il mese' : 'Ricalcola / riapri la chiusura'}</button>
      <button class="btn btn-ghost" id="di-fatt">🧾 Registra la fattura di questo mese</button>
    </div>`);
  $('#di-mod').addEventListener('click', () => formIncarico(t || tecnici.find((x) => x.tecnico_id === i.tecnico_id), i));
  $('#di-chiudi').addEventListener('click', () => chiudiMese(t || tecnici.find((x) => x.tecnico_id === i.tecnico_id), i));
  $('#di-fatt').addEventListener('click', () => formFattura(null, { tecnico_id: i.tecnico_id, incarico_mensile_id: i.id }));
  $('#drawer-body').querySelectorAll('[data-fatt]').forEach((el) => el.addEventListener('click', () => dettaglioFattura(Number(el.dataset.fatt))));
}

function tabellaPrestazioni(prest, fatt) {
  const fDi = Object.fromEntries((fatt || []).map((f) => [f.id, f]));
  if (!prest.length) return '<p class="hint">Nessuna prestazione congelata.</p>';
  return `<div class="table-wrap"><table class="tbl" style="min-width:0">
    <thead><tr><th>Data</th><th>Tipo</th><th>Descrizione</th><th>Q.tà</th><th>Netto</th><th>Fattura</th></tr></thead>
    <tbody>${prest.map((p) => `<tr data-prest="${p.id}">
      <td>${dataIt(p.data)}</td><td>${esc(TIPI_PRESTAZIONE[p.tipo] || p.tipo)}</td>
      <td>${esc((p.descrizione || '').slice(0, 70))}${p.note ? ` <span class="hint" title="${esc(p.note)}">ⓘ</span>` : ''}</td>
      <td>${p.quantita ?? 1} ${esc(p.unita || '')}</td><td><strong>${euro(p.importo)}</strong></td>
      <td>${p.fattura_id ? `<span class="dt-cella dt-ok" style="padding:1px 6px">n° ${esc(fDi[p.fattura_id]?.numero || p.fattura_id)}</span>` : '<span class="dt-cella dt-senzadata" style="padding:1px 6px">aperta</span>'}</td>
    </tr>`).join('')}</tbody></table></div>`;
}

/* ── l'avviso al coordinatore: «ci sono verbali che fermano la fattura» ──
   (21/09/2026, chiesto dall'utente: «rischia che solo con l'app non la
   veda»; dal 02/12/2026 la fattura la approva la segreteria). La mail parte
   DA SOLA dalla edge function avviso-approvazione, è interna e va al
   coordinatore solo se un verbale ferma la fattura: lui chiude quei verbali
   dalla Zona Coordinatore del gestionale visite, nell'app segreteria non entra.
   Non lancia: restituisce com'è andata, perché la verifica della
   fattura vale comunque anche se la mail non parte. */
async function avvisaCoordinatore(ids, { rimanda = false } = {}) {
  const { data, error } = await sb.functions.invoke('avviso-approvazione', { body: { fatture: ids, rimanda } });
  if (error || data?.error) return { inviata: false, errore: data?.error || error.message };
  return data || { inviata: false, errore: 'nessuna risposta' };
}

/* ── chiusura del mese ── */
async function chiudiMese(t, inc) {
  const [anno, mese] = inc ? [inc.anno, inc.mese] : cursore.split('-').map(Number);
  chiudiDrawer();
  apriDrawer(`Chiusura mese — ${nomeTec(t)} — ${MESI[mese - 1]} ${anno}`, 'OUT', '<p class="empty">Calcolo le prestazioni dal gestionale, dai corsi, dai servizi e dalle asseverazioni…</p>');
  $('#drawer').classList.add('drawer-xl');
  const { data: calc, error } = await sb.rpc('s_prestazioni_calcola', { p_tecnico: t.tecnico_id, p_anno: anno, p_mese: mese });
  if (error) return toast('Calcolo non riuscito: ' + error.message, 'err');

  /* ARRETRATE — il riepilogo che va al tecnico deve elencare le attivita'
     svolte che NON hanno ancora un aggancio a una fattura, non «quelle del
     mese»: se una fattura precedente ne aveva coperta solo una parte, il
     resto va rimesso in conto adesso, altrimenti non verrebbe pagato mai.
     Restano attribuite al loro mese vero (non si spostano): entrano solo
     nel riepilogo e nel suo totale. */
  const { da: daMese } = meseRange(anno, mese);
  const { data: arr } = await sb.from('s_prestazioni')
    .select('*').eq('tecnico_id', t.tecnico_id).is('fattura_id', null)
    .is('chiusa_il', null)          /* le chiuse non si fatturano piu' (21/09/2026) */
    .lt('data', daMese).order('data');
  const arretrate = (arr || []).map((r) => ({
    prestazione_id: r.id, arretrata: true,
    sorgente: `arretrata ${MESI[(r.mese || 1) - 1]} ${r.anno}`,
    data: r.data, tipo: r.tipo, descrizione: r.descrizione, quantita: r.quantita,
    unita: r.unita, tariffa_codice: r.tariffa_codice, tariffa_unitaria: r.tariffa_unitaria,
    importo: r.importo, visita_id: r.visita_id, visita_stage_id: r.visita_stage_id,
    incarico_id: r.incarico_id, corso_incarico_id: r.corso_incarico_id,
    a_pratica_id: r.a_pratica_id, progetto_id: r.progetto_id, fattura_id: null,
  }));

  /* MAI REGISTRATE (07/10/2026, proposta approvata dall'utente) — attività dei mesi già chiusi che alla chiusura del
     loro mese non sono state registrate (spunta tolta, o incarico arrivato dopo): da lì nessuna chiusura le riproponeva.
     Caso: la docenza di De Marco alla Formazione tecnici del 23/09. Arrivano SENZA spunta, perché alcune possono essere
     state lasciate fuori apposta: la segreteria decide se pagarle qui o registrarle come chiuse, col motivo.
     Lettura fallita ≠ «nessuna»: lo si dice nella finestra. */
  const { data: mai, error: eMai } = await sb.rpc('s_prestazioni_mai_registrate', { p_tecnico: t.tecnico_id, p_anno: anno, p_mese: mese });
  const maiReg = (mai || []).map((r) => ({ ...r, mai: true, sorgente: `mai registrata ${MESI[(r.origine_mese || 1) - 1]} ${r.origine_anno}` }));

  /* una riga CHIUSA (non si fattura piu', 21/09/2026) non si ripropone
     spuntata: resta visibile perche' si sappia che c'e', e si riapre
     dalla scheda «Prestazioni e storico». */
  /* BOZZE (05/12/2026, deciso dall'utente: «senza spunta»; controllo di coerenza, rapporto 4 punto B3) — il calcolo
     prende ogni visita non eliminata del mese, anche col verbale che il tecnico non ha ancora chiuso, e la riga nasceva
     spuntata: salvando, si pagava un verbale non finito. Ora si vede, senza spunta e con la casella spenta. Quando il
     tecnico lo chiude torna normale; se il mese intanto è chiuso, ricompare fra le «mai registrate». Una visita già
     congelata e poi riaperta non è affar suo: la ferma la riapertura sul pagamento. Il database rifiuta comunque una
     prestazione nuova su un verbale in bozza (trigger s_tg_prestazione_verbale_chiuso). */
  const inBozza = (r) => !!r.visita_id && !!r.stato_visita && r.stato_visita !== 'definitivo' && !r.prestazione_id;
  const righe = [...arretrate, ...maiReg, ...(calc || [])].map((r, k) => ({ ...r, k, bozza: inBozza(r), sel: !r.fattura_id && !r.chiusa_il && !r.mai && !inBozza(r), gia: !!r.prestazione_id }));
  const nBozze = righe.filter((r) => r.bozza).length;
  const fisc = fiscDi(t.tecnico_id, meseRange(anno, mese).a);

  /* PENDENZE (02/12/2026, chiesto dall'utente) — i verbali che fermeranno la fattura (fuori procedura da decidere,
     questione aperta, verbale riaperto) si dicono qui, non all'arrivo della fattura. Chiusura e riepilogo non si
     fermano: il blocco resta sul pagamento (trg_fatture_blocco_questioni), con la stessa regola del database. */
  const visiteMese = [...new Set(righe.filter((r) => r.visita_id && !r.fattura_id && !r.chiusa_il).map((r) => r.visita_id))];
  const pend = visiteMese.length ? await sb.rpc('visite_pendenze_aperte', { p_visite: visiteMese }) : { data: [] };
  const pendDi = {};
  for (const p of pend.data || []) (pendDi[p.visita_id] ||= []).push(p.motivo);
  const pendSel = () => righe.filter((r) => r.sel && pendDi[r.visita_id]);

  const disegna = () => {
    const tot = righe.filter((r) => r.sel).reduce((s, r) => s + Number(r.importo || 0), 0);
    const nVis = righe.filter((r) => r.sel && String(r.tipo).startsWith('visita_')).length;
    const nRlst = righe.filter((r) => r.sel && String(r.tipo).startsWith('visita_') && r.rlst).length;
    const pct = nVis ? Math.round((nRlst / nVis) * 100) : 0;
    $('#drawer-body').innerHTML = `
      <p class="hint" style="margin:0 0 8px">Spunta le prestazioni da mettere nel riepilogo. Le righe già fatturate restano fuori; quelle già congelate
        (da una chiusura precedente o dall'import Access) si aggiornano al mese. Quantità e tariffa si possono correggere qui.</p>
      ${arretrate.length ? `<div class="dt-doc-riga" style="margin-bottom:8px"><strong>${arretrate.length} attività di mesi precedenti</strong>
        non ancora coperte da una fattura: sono in testa all'elenco e restano attribuite al loro mese, ma entrano in questo riepilogo
        — altrimenti non verrebbero pagate. Togli la spunta se non devono andarci.
        <br><button class="btn btn-ghost btn-sm" id="cm-chiudi-arr" style="margin-top:6px">🗄 Chiudi le arretrate senza spunta (non si fatturano più)</button>
        <span class="hint">Non le cancella: restano in archivio con il motivo, e si riaprono dalla scheda «Prestazioni e storico».</span></div>` : ''}
      ${pend.error ? `<div class="dt-doc-riga" style="margin-bottom:8px;color:#a01f00">Non sono riuscito a controllare se ci sono verbali che fermeranno la fattura (${esc(pend.error.message)}): il blocco sul pagamento vale lo stesso.</div>`
        : (pend.data || []).length ? `<div class="dt-doc-riga" style="margin-bottom:8px;color:#a01f00"><strong>⛔ La fattura di questo riepilogo si fermerà:</strong>
        ${(pend.data || []).map((p) => `<strong>${esc(p.nr_verbale || '')}</strong> (${esc(p.motivo)})`).join(', ')}.
        <br><span class="hint" style="color:inherit">Il mese si chiude e il riepilogo parte lo stesso, ma la fattura che copre questi verbali non potrà essere approvata né andare in mandato finché il Coordinatore non decide, nella Zona Coordinatore del gestionale («Verbali da sistemare» o «Visite fuori procedura»). Se togli la spunta, la riga resta da fatturare in un mese successivo.</span></div>` : ''}
      ${nBozze ? `<div class="dt-doc-riga" style="margin-bottom:8px"><strong>${nBozze === 1 ? '1 verbale del mese è ancora in bozza' : `${nBozze} verbali del mese sono ancora in bozza`}</strong>:
        il tecnico non ${nBozze === 1 ? 'l’ha' : 'li ha'} ancora chius${nBozze === 1 ? 'o' : 'i'}, quindi ${nBozze === 1 ? 'resta' : 'restano'} in elenco senza spunta e non si ${nBozze === 1 ? 'può' : 'possono'} pagare.
        Quando il tecnico chiude il verbale la riga torna normale; se nel frattempo il mese è chiuso, ricompare in una chiusura successiva fra le attività mai registrate.</div>` : ''}
      ${eMai ? `<div class="dt-doc-riga" style="margin-bottom:8px;color:var(--rosso,#c0392b)">Non sono riuscito a cercare le attività dei mesi passati mai registrate (${esc(eMai.message)}): questa chiusura potrebbe non vederle tutte.</div>` : ''}
      ${maiReg.length ? `<div class="dt-doc-riga" style="margin-bottom:8px"><strong>${maiReg.length} attività di mesi già chiusi mai entrate in un riepilogo</strong>
        (per esempio una spunta tolta, o un incarico arrivato dopo la chiusura). Sono <strong>senza spunta</strong>: alcune possono essere
        state lasciate fuori apposta. Spunta quelle da pagare in questo riepilogo: restano del loro mese.
        <br><button class="btn btn-ghost btn-sm" id="cm-chiudi-mai" style="margin-top:6px">🗄 Registra come non da fatturare quelle senza spunta</button>
        <span class="hint">Restano in archivio con il motivo e non tornano più; si riaprono dalla scheda «Prestazioni e storico».</span></div>` : ''}
      <div class="table-wrap"><table class="tbl" style="min-width:0">
        <thead><tr><th></th><th>Fonte</th><th>Data</th><th>Tipo</th><th>Descrizione</th><th>Q.tà</th><th>Tariffa</th><th>Netto</th><th>Stato</th></tr></thead>
        <tbody>${righe.map((r) => `<tr data-k="${r.k}" ${r.fattura_id ? 'style="opacity:.55"' : ''}>
          <td><input type="checkbox" data-sel="${r.k}" ${r.sel ? 'checked' : ''} ${r.fattura_id || r.chiusa_il || r.bozza ? 'disabled' : ''}></td>
          <td class="hint">${esc(r.sorgente)}</td>
          <td>${dataIt(String(r.data || '').slice(0, 10))}</td>
          <td><select data-tipo="${r.k}" class="inp inp-sm">${Object.entries(TIPI_PRESTAZIONE).map(([v, l]) => `<option value="${v}" ${r.tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td>${esc((r.descrizione || '').slice(0, 60))}${r.nr_verbale ? ` <span class="hint">${esc(r.nr_verbale)}</span>` : ''}${r.avviso ? `<br><span class="dt-cella dt-senzadata" style="padding:0 5px">${esc(r.avviso)}</span>` : ''}${r.bozza ? `<br><span class="dt-cella dt-scaduto" style="padding:0 5px">✎ verbale in bozza: il tecnico non l’ha ancora chiuso, non si può pagare</span>` : ''}${pendDi[r.visita_id] && !r.fattura_id ? `<br><span class="dt-cella dt-scaduto" style="padding:0 5px">⛔ ferma la fattura: ${esc(pendDi[r.visita_id].join('; '))}</span>` : ''}</td>
          <td><input type="number" step="0.5" min="0" data-q="${r.k}" value="${r.quantita ?? 1}" style="width:58px"></td>
          <td><input type="number" step="0.01" min="0" data-t="${r.k}" value="${r.tariffa_unitaria ?? ''}" style="width:72px"></td>
          <td><strong data-imp="${r.k}">${euro(r.importo)}</strong></td>
          <td>${r.fattura_id ? '<span class="dt-cella dt-ok" style="padding:0 5px">fatturata</span>' : r.chiusa_il ? '<span class="dt-cella dt-scaduto" style="padding:0 5px">chiusa</span>' : r.bozza ? '<span class="dt-cella dt-senzadata" style="padding:0 5px">bozza</span>' : r.gia ? '<span class="dt-cella dt-senzadata" style="padding:0 5px">congelata</span>' : '<span class="hint">nuova</span>'}</td>
        </tr>`).join('') || '<tr><td colspan="9" class="empty">Nessuna prestazione trovata nel mese.</td></tr>'}</tbody></table></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
        <span class="dt-cella dt-ok" style="padding:4px 10px">Selezionate: <strong id="cm-n">${righe.filter((r) => r.sel).length}</strong> · netto <strong id="cm-tot">${euro(tot)}</strong> · lordo <strong id="cm-lordo">${euro(lordoDi(tot, fisc))}</strong>
          <span class="hint">(${fisc ? `${fisc.regime || 'ordinario'}: cassa ${fisc.cassa_pct}% + IVA ${fisc.iva_pct}%` : 'regime non impostato: cassa 4% + IVA 22%'})</span></span>
        <span class="dt-cella ${pct >= Number(conf.rlst_minimo_pct || 20) ? 'dt-ok' : 'dt-scaduto'}" style="padding:4px 10px">RLST ${pct}% su ${nVis} visite (minimo ${conf.rlst_minimo_pct || 20}%)</span>
      </div>
      <div class="field"><label>Note per il tecnico (vanno nel riepilogo)</label><input id="cm-note" value="${esc(inc?.note_riepilogo || '')}"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button class="btn btn-ghost" id="cm-anteprima">📄 Anteprima riepilogo (senza protocollo)</button>
        <button class="btn btn-primary" id="cm-congela">🧊 Congela le prestazioni, protocolla il riepilogo e prepara la mail</button>
      </div>
      ${inc && inc.stato === 'aperto' ? `<div class="dt-doc-riga" style="margin-top:12px"><strong>Nel mese non c'è niente da fatturare?</strong>
        <button class="btn btn-ghost btn-sm" id="cm-senza" style="margin-left:6px" data-aiuto="Chiude il mese dell'incarico senza riepilogo: niente protocollo, niente mail al tecnico, totale zero. Il motivo resta scritto sull'incarico; si riapre dalla scheda dell'incarico.">🗂 Chiudi il mese senza attività</button>
        <br><span class="hint">Per un tecnico che nel mese non ha fatto nulla: il mese si chiude a zero con il motivo, senza riepilogo né mail. Le prestazioni eventualmente spuntate qui sopra non vengono toccate.</span></div>` : ''}
      <p class="hint" style="margin-top:8px">Il riepilogo va al tecnico con cc Amministrazione (${esc(conf.amministrazione_email || 'amministrazione@formedilpadova.it')}); l'invio resta a te da Outlook.
        Le prestazioni congelate restano «aperte» finché non arriva la fattura che le paga.</p>`;

    const ricalcola = () => {
      let tt = 0; let n = 0;
      for (const r of righe) {
        const q = Number($(`[data-q="${r.k}"]`)?.value ?? r.quantita ?? 1);
        const ta = $(`[data-t="${r.k}"]`)?.value;
        r.quantita = q; r.tariffa_unitaria = ta === '' || ta == null ? null : Number(ta);
        r.tipo = $(`[data-tipo="${r.k}"]`)?.value || r.tipo;
        if (r.tariffa_unitaria != null) r.importo = Math.round(q * r.tariffa_unitaria * 100) / 100;
        const cb = $(`[data-sel="${r.k}"]`); r.sel = cb ? cb.checked && !cb.disabled : false;
        const imp = $(`[data-imp="${r.k}"]`); if (imp) imp.textContent = euro(r.importo);
        if (r.sel) { tt += Number(r.importo || 0); n += 1; }
      }
      $('#cm-n').textContent = n; $('#cm-tot').textContent = euro(tt); $('#cm-lordo').textContent = euro(lordoDi(tt, fisc));
    };
    $('#drawer-body').addEventListener('input', ricalcola);
    $('#drawer-body').addEventListener('change', ricalcola);
    $('#cm-anteprima').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      attendi(btn, true);
      try {
        ricalcola();
        const incX = inc || { anno, mese, cantieri_assegnati: 0, altro: 0 };
        const { pdfRiepilogo } = await import('./fatture-tecnici-doc.js');
        const byte = await pdfRiepilogo(incX, { anteprima: true, data_prot: oggiIso() }, datiRiepilogo(t, righe.filter((r) => r.sel), fisc, $('#cm-note').value));
        scaricaPdf(byte, `anteprima-riepilogo-${fileTec(t)}-${anno}-${String(mese).padStart(2, '0')}.pdf`);
      } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
    });
    $('#cm-congela').addEventListener('click', async (ev) => {
      ricalcola();
      const ferme = pendSel();
      if (ferme.length && !confirm(`Attenzione: ${ferme.length === 1 ? 'un verbale fermerà' : `${ferme.length} verbali fermeranno`} la fattura di questo riepilogo: ${ferme.map((r) => `${r.nr_verbale || r.visita_id} (${pendDi[r.visita_id].join('; ')})`).join(', ')}.\n\nIl riepilogo parte lo stesso, ma la fattura non potrà essere approvata né andare in mandato finché il Coordinatore non decide. Vado avanti?`)) return;
      await congelaEInvia(t, inc, anno, mese, righe.filter((r) => r.sel), fisc, $('#cm-note').value, ev.currentTarget);
    });
    /* ── mese senza attività (26/09/2026) ──
       Il congela esige almeno una prestazione: un tecnico che nel mese non ha
       fatto nulla (Camuffo ad agosto) restava «mese da chiudere» per sempre.
       Si chiude a zero, scrivendo perché, senza protocollo né mail: un
       riepilogo vuoto al tecnico non serve a nessuno. */
    $('#cm-senza')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      ricalcola();
      const nSel = righe.filter((r) => r.sel).length;
      const motivo = prompt(`Perché il mese di ${MESI[mese - 1]} ${anno} di ${nomeTec(t)} si chiude senza attività?\nResta scritto sull'incarico.`,
        'Nessuna attività svolta nel mese: niente da fatturare.');
      if (motivo == null) return;
      if (!motivo.trim()) return toast('Serve il motivo.', 'err');
      if (!confirm(`Chiudo ${MESI[mese - 1]} ${anno} di ${nomeTec(t)} a zero, senza riepilogo né mail.${nSel ? `\n\nAttenzione: ${nSel} prestazioni sono spuntate e NON verranno congelate; restano da fatturare in un mese successivo.` : ''}`)) return;
      attendi(btn, true, 'Chiudo…');
      try {
        const nota = `${oggiIso().split('-').reverse().join('/')} chiuso senza attività da ${state.email}: ${motivo.trim()}`;
        const { error } = await sb.from('s_incarichi_mensili').update({
          stato: 'chiuso', chiuso_il: new Date().toISOString(), chiuso_da: state.email,
          totale_netto: 0, totale_lordo: 0, cantieri_visitati: 0,
          note_interne: inc.note_interne ? `${inc.note_interne}\n${nota}` : nota,   // non va in lettera (07/10/2026)
          aggiornato_da: state.email, updated_at: new Date().toISOString(),
        }).eq('id', inc.id).eq('stato', 'aperto');
        if (error) throw new Error(error.message);
        toast(`${MESI[mese - 1]} ${anno} di ${nomeTec(t)} chiuso senza attività.`, 'ok');
        chiudiDrawer();
        await renderMese();
      } catch (e) { toast(e.message, 'err'); attendi(btn, false); }
    });
    /* ── «non si fatturano più» ──
       Le arretrate a cui si è tolta la spunta non spariscono da sole: al
       giro dopo tornerebbero tutte. Qui si dichiara che non vanno pagate,
       scrivendo perché: la riga resta in archivio (regola d'oro 4) e si
       riapre quando serve. Chiesto dall'utente il 21/09/2026, guardando
       le 42 arretrate del vecchio Access di Camuffo. */
    $('#cm-chiudi-arr')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      ricalcola();
      const daChiudere = righe.filter((r) => r.arretrata && !r.sel && r.prestazione_id && !r.chiusa_il);
      if (!daChiudere.length) return toast('Togli la spunta alle arretrate che non si devono fatturare, poi riprova.', 'err');
      const tot = daChiudere.reduce((x, r) => x + Number(r.importo || 0), 0);
      const motivo = prompt(`Perché queste ${daChiudere.length} attività (${euro(tot)}) non si fatturano più?\nÈ la riga che rileggerà chi le ritroverà fra due anni.`,
        'Arretrati del vecchio gestionale Access: nulla da fatturare.');
      if (motivo == null) return;
      if (!motivo.trim()) return toast('Serve il motivo.', 'err');
      if (!confirm(`Chiudo ${daChiudere.length} attività di ${nomeTec(t)} per ${euro(tot)}: non entreranno più nei riepiloghi.\nSi riaprono dalla scheda «Prestazioni e storico».`)) return;
      attendi(btn, true, 'Chiudo…');
      try {
        const { data, error } = await sb.rpc('s_prestazioni_chiudi', { p_ids: daChiudere.map((r) => r.prestazione_id), p_motivo: motivo.trim() });
        if (error) throw new Error(error.message);
        toast(`${data} attività chiuse: non si fatturano più.`, 'ok');
        chiudiMese(t, inc);
      } catch (e) { toast(e.message, 'err'); attendi(btn, false); }
    });
    $('#cm-chiudi-mai')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      ricalcola();
      const daChiudere = righe.filter((r) => r.mai && !r.sel);
      if (!daChiudere.length) return toast('Sono tutte spuntate: niente da registrare come non da fatturare.', 'err');
      const tot = daChiudere.reduce((x, r) => x + Number(r.importo || 0), 0);
      const motivo = prompt(`Perché queste ${daChiudere.length} attività (${euro(tot)}) non si fatturano?\nÈ la riga che rileggerà chi le ritroverà.`, '');
      if (motivo == null) return;
      if (!motivo.trim()) return toast('Serve il motivo.', 'err');
      if (!confirm(`Registro ${daChiudere.length} attività di ${nomeTec(t)} per ${euro(tot)} come NON da fatturare: non torneranno più nelle chiusure.\nSi riaprono dalla scheda «Prestazioni e storico».`)) return;
      attendi(btn, true, 'Registro…');
      try {
        const { data: ins, error } = await sb.from('s_prestazioni').insert(daChiudere.map((r) => rigaPrestazione(t, r, null,
          `mai registrata alla chiusura di ${MESI[(r.origine_mese || 1) - 1]} ${r.origine_anno}: registrata come non da fatturare nella chiusura di ${MESI[mese - 1]} ${anno}`))).select('id');
        if (error) throw new Error('Non registrate: ' + error.message);
        const { data: n, error: e2 } = await sb.rpc('s_prestazioni_chiudi', { p_ids: (ins || []).map((x) => x.id), p_motivo: motivo.trim() });
        if (e2) throw new Error('Registrate ma non chiuse (le ritrovi fra le arretrate): ' + e2.message);
        toast(`${n} attività registrate come non da fatturare.`, 'ok');
        chiudiMese(t, inc);
      } catch (e) { toast(e.message, 'err'); attendi(btn, false); }
    });
  };
  disegna();
}

/* la riga di s_prestazioni per un'attività calcolata. Una «mai registrata» resta del suo mese d'origine
   (07/10/2026): l'anno e il mese sono quelli in cui è stata fatta, non quelli della chiusura che la paga. */
function rigaPrestazione(t, r, incaricoId, nota = null) {
  const [anno, mese] = r.mai ? [r.origine_anno, r.origine_mese] : cursore.split('-').map(Number);
  return {
    tecnico_id: t.tecnico_id, tecnico_nome: nomeTec(t), data: String(r.data || '').slice(0, 10) || meseRange(anno, mese).da,
    anno, mese, tipo: r.tipo, descrizione: r.descrizione, quantita: r.quantita ?? 1, unita: r.unita || 'visita',
    tariffa_codice: r.tariffa_codice || null, tariffa_unitaria: r.tariffa_unitaria, importo: r.importo,
    visita_id: r.visita_id || null, visita_stage_id: r.visita_stage_id || null, incarico_id: r.incarico_id || null, corso_incarico_id: r.corso_incarico_id || null,
    a_pratica_id: r.a_pratica_id || null, progetto_id: r.progetto_id || null, incarico_mensile_id: incaricoId,
    origine: 'chiusura', creato_da: state.email, ...(nota ? { note: nota } : {}),
  };
}

function datiRiepilogo(t, sel, fisc, note) {
  const visite = sel.filter((r) => String(r.tipo).startsWith('visita_'));
  const nRlst = visite.filter((r) => r.rlst).length;
  const tot = sel.reduce((s, r) => s + Number(r.importo || 0), 0);
  const cantieri = new Set(visite.map((r) => r.cantiere_id).filter(Boolean));
  return {
    tecnico: nomeTec(t),
    prestazioni: sel.map((r) => ({ ...r, impresa: r.impresa || (r.descrizione || '').split(' — ')[0] })),
    fisc, rlstPct: visite.length ? Math.round((nRlst / visite.length) * 100) : 0, rlstMinimo: Number(conf.rlst_minimo_pct || 20),
    totNetto: tot, totLordo: lordoDi(tot, fisc), cantieriVisitati: cantieri.size || visite.length, note,
    arretrate: sel.filter((r) => r.arretrata).length,
  };
}

async function congelaEInvia(t, inc, anno, mese, sel, fisc, note, btn) {
  if (!sel.length) return toast('Nessuna prestazione selezionata.', 'err');

  /* Il mese ha già un riepilogo protocollato? Se non è mai uscito dall'ufficio
     (non spedito, non annullato) si RIFÀ SULLO STESSO NUMERO: cambia il PDF, il
     protocollo resta quello e non se ne consuma uno nuovo (30/09/2026). Se invece
     è partito, o è stato annullato, il riepilogo nuovo prende un numero nuovo.
     Lettura fallita ≠ «non c'è»: ci si ferma, non si protocolla due volte. */
  let protDaRifare = null;
  if (inc?.riepilogo_protocollo_id) {
    const [pv, iv] = await Promise.all([
      sb.from('s_protocollo').select('*').eq('id', inc.riepilogo_protocollo_id).maybeSingle(),
      sb.from('s_prot_invii').select('id, inviata_at').eq('protocollo_id', inc.riepilogo_protocollo_id),
    ]);
    if (pv.error || iv.error) return toast('Non sono riuscito a leggere il riepilogo già protocollato per questo mese: ' + (pv.error || iv.error).message, 'err');
    if (riepilogoRifacibile(pv.data, iv.data)) protDaRifare = pv.data;
  }

  if (!confirm(protDaRifare
    ? `Congelo ${sel.length} prestazioni di ${nomeTec(t)} per ${MESI[mese - 1]} ${anno} e RIFACCIO il riepilogo sullo stesso protocollo ${codiceProtocollo(protDaRifare)}, che non è mai stato spedito: il PDF di prima va nel cestino di Drive e al suo posto entra quello nuovo. Poi preparo la mail. Procedo?`
    : `Congelo ${sel.length} prestazioni di ${nomeTec(t)} per ${MESI[mese - 1]} ${anno}, protocollo il riepilogo e preparo la mail?`)) return;
  attendi(btn, true, protDaRifare ? 'Congelo e rifaccio il riepilogo…' : 'Congelo e protocollo…');
  try {
    /* l'incarico mensile deve esistere: se manca nasce ora, senza lettera */
    let incarico = inc;
    if (!incarico) {
      const { data: nuovo, error } = await sb.from('s_incarichi_mensili').insert({
        tecnico_id: t.tecnico_id, tecnico_nome: nomeTec(t), tecnico_email: t.email, anno, mese, data_lettera: meseRange(anno, mese).da,
        cantieri_assegnati: 0, stato: 'aperto', note: 'Creato alla chiusura del mese, senza lettera di incarico.', creato_da: state.email,
      }).select('*').single();
      if (error) throw new Error(error.message);
      incarico = nuovo;
    }
    const tot = sel.reduce((s, r) => s + Number(r.importo || 0), 0);
    const lordo = lordoDi(tot, fisc);

    /* prestazioni: nuove in insert, esistenti aggiornate al mese */
    const nuove = sel.filter((r) => !r.prestazione_id).map((r) => ({
      ...rigaPrestazione(t, r, incarico.id, r.mai ? `mai registrata alla chiusura di ${MESI[(r.origine_mese || 1) - 1]} ${r.origine_anno}: pagata nella chiusura di ${MESI[mese - 1]} ${anno}` : null),
      ...(r.mai ? {} : { anno, mese }),
    }));
    if (nuove.length) {
      const { error } = await sb.from('s_prestazioni').insert(nuove);
      if (error) throw new Error('Prestazioni non salvate: ' + error.message);
    }
    for (const r of sel.filter((x) => x.prestazione_id)) {
      /* un'arretrata resta del suo mese: spostarla qui falserebbe sia il
         conteggio delle visite di quel mese sia quello di questo */
      const d = { tipo: r.tipo, quantita: r.quantita ?? 1, tariffa_unitaria: r.tariffa_unitaria, importo: r.importo };
      if (!r.arretrata) d.incarico_mensile_id = incarico.id;
      await scrivi(sb.from('s_prestazioni').update(d).eq('id', r.prestazione_id), 'Prestazione non aggiornata (il riepilogo non è stato protocollato)');
    }

    /* protocollo OUT del riepilogo */
    const esercizio = esercizioDi(meseRange(anno, mese).a);
    const percorso = `${CARTELLA_FATTURE}/ES_20${esercizio.replace('-', '-20')}`;
    const oggetto = `Comunicazione riepilogo attività da fatturare — ${MESI[mese - 1]} ${anno}`;
    const notaProt = `${sel.length} prestazioni: netto ${euro(tot)}, totale oneri e IVA inclusi ${euro(lordo)}.${note ? `\n${note}` : ''}`;
    const sintesiProt = `Riepilogo del mese per la fattura del tecnico (incarico mensile n° ${incarico.id}). ${sel.filter((r) => String(r.tipo).startsWith('visita_')).length} visite, ${sel.filter((r) => !String(r.tipo).startsWith('visita_')).length} altre attività.`;
    let prot = null; let allegatiVecchi = [];
    if (protDaRifare) {
      /* stesso numero: si aggiorna la riga del registro e si tiene da parte il PDF di prima */
      /* solo il documento principale: un allegato aggiunto a mano al protocollo non si tocca */
      const { data: av, error: errAv } = await sb.from('s_prot_allegati').select('id, drive_file_id, nome').eq('protocollo_id', protDaRifare.id).eq('principale', true);
      if (errAv) throw new Error('Non sono riuscito a leggere il PDF del riepilogo da sostituire: ' + errAv.message);
      allegatiVecchi = av || [];
      const { data: agg, error: errAgg } = await sb.from('s_protocollo').update({
        note: `${notaProt}\nRiepilogo rifatto il ${dataIt(oggiIso())} sullo stesso numero: il precedente, del ${dataIt(protDaRifare.data_doc || protDaRifare.data_prot)}, non era stato spedito.`,
        sintesi: sintesiProt, data_doc: oggiIso(), cartella: percorso, aggiornato_da: state.email, updated_at: new Date().toISOString(),
      }).eq('id', protDaRifare.id).select('*').single();
      if (errAgg) throw new Error('Protocollo non aggiornato: ' + errAgg.message);
      prot = agg;
    } else {
      const { data: nuovoProt, error: errP } = await sb.rpc('s_crea_protocollo', { p: {
        direzione: 'OUT', data_prot: oggiIso(), data_doc: oggiIso(), persona: nomeTec(t), oggetto, ...ENTE,
        note: notaProt, sintesi: sintesiProt,
        ufficio: 'Segreteria Area Sicurezza e Salute', mezzo: 'e-mail',
        tipo_doc_id: TIPO_DOC_RIEPILOGO, tipo_doc_txt: 'Riepilogo attività da fatturare', cartella: percorso,
      } });
      if (errP) throw new Error('Protocollazione non riuscita: ' + errP.message);
      prot = nuovoProt;
    }

    const { pdfRiepilogo } = await import('./fatture-tecnici-doc.js');
    const byte = await pdfRiepilogo(incarico, prot, datiRiepilogo(t, sel, fisc, note));
    const nomeFile = `${oggiIso().replace(/-/g, '_')}_COMU_${fileTec(t)}_riepilogo-attivita-da-fatturare-${MESI[mese - 1]}-${anno}.pdf`;
    const base = await risolviCartella(CARTELLA_FATTURE);
    if (!base.id) throw new Error('Cartella fatture/tecnici non trovata su Drive');
    const sub = await creaCartella(base.id, `ES_20${esercizio.replace('-', '-20')}`);
    const su = await caricaByte(prot, nomeFile, byte, 'application/pdf', sub.id || base.id);
    const { error: errAll } = await sb.from('s_prot_allegati').insert({ protocollo_id: prot.id, nome: su.file_name || nomeFile, mime: 'application/pdf',
      dimensione: byte.length, principale: true, created_by: state.email, drive_file_id: su.drive_file_id, drive_url: su.drive_url });
    if (errAll) throw new Error('Il PDF nuovo è su Drive ma non è stato collegato al protocollo: ' + errAll.message);
    /* il PDF di prima: via dal protocollo e nel cestino di Drive (si recupera). Solo DOPO che
       quello nuovo è al suo posto; se qualcosa non riesce lo si dice, non si finge sostituito */
    for (const a of allegatiVecchi) {
      const { error: errDel } = await sb.from('s_prot_allegati').delete().eq('id', a.id);
      if (errDel) { toast(`Il PDF di prima («${a.nome || ''}») è rimasto collegato al protocollo: toglilo a mano dal registro. ${errDel.message}`, 'err'); continue; }
      if (a.drive_file_id && a.drive_file_id !== su.drive_file_id) {
        try { await cestina(a.drive_file_id); } catch (e) { toast(`Il PDF di prima è rimasto su Drive accanto a quello nuovo: spostalo nel cestino a mano. ${e.message}`, 'err'); }
      }
    }
    await scrivi(sb.from('s_protocollo').update({ drive_file_id: su.drive_file_id, drive_url: su.drive_url }).eq('id', prot.id),
      `${codiceProtocollo(prot)}: il collegamento al PDF non è stato scritto sul protocollo`);
    await scrivi(sb.from('s_incarichi_mensili').update({
      stato: 'chiuso', chiuso_il: new Date().toISOString(), chiuso_da: state.email,
      totale_netto: tot, totale_lordo: lordo, cantieri_visitati: datiRiepilogo(t, sel, fisc, note).cantieriVisitati,
      riepilogo_protocollo_id: prot.id, riepilogo_drive_id: su.drive_file_id, riepilogo_drive_url: su.drive_url,
      riepilogo_mail_at: new Date().toISOString(), aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', incarico.id), `Il riepilogo ${codiceProtocollo(prot)} è protocollato e su Drive, ma il mese NON risulta chiuso: avvisa chi segue l'app prima di ripremere`);

    const visite = sel.filter((r) => String(r.tipo).startsWith('visita_'));
    const perTipo = {};
    for (const r of sel) perTipo[r.tipo] = (perTipo[r.tipo] || 0) + 1;
    scaricaEml({
      protocollo: { id: prot.id, codice: codiceProtocollo(prot), coda: protDaRifare ? `Riepilogo rifatto il ${dataIt(oggiIso())} sullo stesso numero: il precedente, del ${dataIt(protDaRifare.data_doc || protDaRifare.data_prot)}, non era stato spedito.` : '' },
      to: t.email, cc: [conf.amministrazione_email || 'amministrazione@formedilpadova.it'],
      oggetto: `FORMEDIL PADOVA - Area Sicurezza e Salute - ${oggetto} - ${codiceProtocollo(prot)} - alla c.a. ${nomeTec(t)}`,
      corpo: `Gent.mo ${nomeTec(t)},

in allegato il riepilogo delle attività da fatturare per il mese di ${MESI[mese - 1]} ${anno} (${codiceProtocollo(prot)}):
${Object.entries(perTipo).map(([k, n]) => `- ${TIPI_PRESTAZIONE[k] || k}: ${n}`).join('\n')}
${sel.filter((r) => r.arretrata).length ? `\nComprende ${sel.filter((r) => r.arretrata).length} attività di mesi precedenti non ancora fatturate.\n` : ''}
Totale netto ${euro(tot)} — totale oneri e IVA inclusi ${euro(lordo)}${fisc ? ` (${fisc.regime || 'ordinario'}: cassa ${fisc.cassa_pct}%${fisc.iva_pct ? `, IVA ${fisc.iva_pct}%` : ', IVA non dovuta'})` : ''}.
${visite.length ? `Visite con RLST: ${Math.round((visite.filter((r) => r.rlst).length / visite.length) * 100)}% (minimo ${conf.rlst_minimo_pct || 20}%).` : ''}
${note ? `\n${note}\n` : ''}
Le diciture da riportare in fattura sono nel riepilogo. Una volta emessa la fattura si prega di inviarne copia anche a cpt@formedilpadova.it.

Cordiali saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: su.file_name || nomeFile, byte }],
      nomeFile: `riepilogo-${fileTec(t)}-${anno}-${String(mese).padStart(2, '0')}.eml`,
    });
    toast(`Mese chiuso: ${sel.length} prestazioni congelate, riepilogo ${codiceProtocollo(prot)} depositato, bozza scaricata.`, 'ok');
    chiudiDrawer();
    await renderMese();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

/* dal cruscotto / dal link profondo #fattura-<id> */
export async function apriPratica(id) {
  if (!tecnici.length) await caricaBase();
  return dettaglioFattura(Number(id));
}

/* ciò che serve alle schede Fatture, Mandati e Prestazioni. `tecnici` e
   `conf` le riassegna solo caricaBase(), qui: di là si vede sempre il
   valore corrente (binding vivo, sola lettura). dettaglioFattura resta
   esportata anche da qui, come prima. */
export { CARTELLA_FATTURE, TIPO_DOC_FATTURA, STATI_FATT, tecnici, conf, filtroTec, annoPrest,
  impostaFiltroTec, impostaAnnoPrest, nomeTec, pill, b64, fiscDi,
  dettaglioIncarico, tabellaPrestazioni, avvisaCoordinatore, dettaglioFattura };
