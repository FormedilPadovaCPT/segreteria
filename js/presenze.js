/* ============================================================
   PRESENZE del personale, banca ore e richieste ferie/permessi.
   Sostituisce le tabelle Access «Presenze» e «Straordinari_Recuperi»
   (storico 2009-2026 importato il 03/09/2026) e il modulo Word di
   richiesta ferie.

   Tre schede:
   - MESE: la griglia del mese per dipendente (entrate/uscite/totale/
     note), con la chiusura di fine mese: foglio REGP in PDF,
     deposito in fogli_presenze/ e bozza .eml all'Amministrazione
     (Patrizia) — l'invio resta a una persona da Outlook.
   - BANCA ORE: un conto solo (regola dell'utente 03/09/2026):
     le supplementari NON pagate sono il versamento, i recuperi il
     prelievo, saldo = differenza; le altre causali sono conteggi
     propri. Movimenti con pagato/recuperato/chiuso.
   - FERIE E PERMESSI: le richieste col nulla osta del Direttore.
     Due strade PER PRATICA (scelta utente 03/09/2026): telaio
     «Autorizza dall'app» (PDF + mail col link #ferie-<id>, visto
     registrato, deposito in richieste_ferie_permessi/) oppure
     giro cartaceo con sola registrazione dell'esito.
     Il registro presenze lo tiene la segreteria per tutti.
   ============================================================ */

import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, apriDrawer, chiudiDrawer, scrivi } from './core.js';
import { APP_URL } from './config.js';
import { risolviCartella, leggiByte } from './drive.js';
import { scaricaEml, FIRMA_SEGRETERIA } from './eml.js';
import { RUBRICA_INTERNA } from './lookups.js';
import { MESI, mm2hm, eRipartizione, totaleOre, famigliaCausale, contaAttivita, contaProgetti, TESTO_AVVISO,
  MONTI_SALDO, CAUSALI_SALDO, godutoPerAnno, saldoMonte, oreInMinuti, oreCentesimi,
  GIORNI_ORARIO, orarioValido, misuraOrario, testoGiorni, totaleSaldi, giorniNumero, settimaneGiorni,
  festivoDi, oreOrarioGiorno, giorniDaGenerare, causaleDaNota, incongruenzeMese, maturatoMesi, saldoAlMese,
  saldoAData, bancaAData, mesiConclusiAl,
  riscontroBusta, scadenzeFerie, CAUSALI_ASSENZA_GIORNO, CAUSALI_NON_SU_FESTIVO,
  righeDaRecuperare, proponiRighe, saldoPrimaDellaRichiesta, fotografiaBanca, bancaRichiesta, righeTestoBanca,
  chiusuraRecupero, notaRecupero, minutiRichiesta, totaleRigaGenerata, testoSaldoRichiesta,
  CAUSALE_VISITA, contaSindacali, righeDellaRichiesta, sembraIncontroRsu, annoFormativo,
  CAUSALI_INCONTRO_RSU, sembraConPresidenza, notaIncontroRsu, contaIncontriRsu, contatoreVisite, ripartisciVisita, righeTestoVisita, tettoVisite, testoTetto } from './presenze-doc.js';

const CARTELLA_FOGLI = '2_AREE/Amministrazione/personale/fogli_presenze';
const CARTELLA_RICHIESTE = '2_AREE/Amministrazione/personale/richieste_ferie_permessi';
/* Le causali sono quelle che l'ufficio usa DAVVERO: l'elenco ricalca i valori
   già presenti nello storico Access di s_presenze_extra, scritti identici.
   ⚠️ «Riunione» è la riunione di lavoro, «Riunione sindacale» è un'altra cosa e
   scala il monte RSU: non si accorpano (chiesto dall'utente il 22/09/2026). */
const CAUSALI_BASE = ['Ore supplementari', 'Recupero', 'Ferie', 'Permesso', 'Malattia', 'Riunione', 'Formazione',
  'Permesso sindacale RSU', 'Riunione sindacale', 'Permessi legge 104/92', 'Festività', 'Ex festività', 'ROL',
  'Visita medica', 'Sciopero'];
/* il testo della voce in tendina, quando la causale da sola non dice abbastanza:
   il VALORE resta la causale identica allo storico (27/11/2026) */
const VOCE_CAUSALE = { 'Riunione sindacale': 'Riunione sindacale — solo assemblea dei lavoratori (art. 17 B, 12 h per anno formativo)',
  'Permesso sindacale RSU': 'Permesso sindacale RSU — mandato RSU, anche incontri con la Presidenza chiesti dalla RSU (art. 17 A)',
  'Riunione': 'Riunione — di lavoro, anche incontro con la RSU convocato dall’ente (non scala niente)',
  'Sciopero': 'Sciopero — non retribuito' };
/* il messaggio quando un incontro RSU sta per finire sull'assemblea (27/11/2026) */
const AVVISO_ASSEMBLEA_RSU = 'Le note parlano di un incontro RSU, ma «Riunione sindacale» è solo l’ASSEMBLEA dei lavoratori (art. 17 B, 12 ore l’anno formativo).\n\n'
  + '• Incontro con la Presidenza CHIESTO dalla RSU, o riunione della RSU → «Permesso sindacale RSU» (art. 17 A).\n'
  + '• Incontro CONVOCATO dall’ente → è orario di lavoro: «Riunione», non scala niente.\n\n'
  + 'Registro lo stesso come assemblea?';

/* I tipi di richiesta e il monte da cui attingono.
   ⚠️ I DUE MONTI SINDACALI SONO DISTINTI (precisato dall'utente il 22/09/2026):
   il permesso RSU sta sul suo, la riunione sindacale sui permessi sindacali.
   Nessuno dei due tocca i permessi retribuiti del contratto. */
const TIPI_RICHIESTA = [
  { tipo: 'ferie', etichetta: 'Ferie', monte: 'ferie', causale: 'Ferie' },
  { tipo: 'permesso', etichetta: 'Permesso', monte: 'permessi', causale: 'Permesso' },
  /* art. 17 A: il mandato della RSU, compresi gli incontri con la Presidenza CHIESTI dalla RSU.
     Se l'incontro lo convoca l'ente è orario di lavoro e non serve nessuna richiesta (27/11/2026). */
  { tipo: 'permesso_rsu', etichetta: 'Permesso sindacale RSU (mandato, riunioni RSU, incontri chiesti dalla RSU)', monte: 'permessi_rsu', causale: 'Permesso sindacale RSU' },
  /* ASSEMBLEA SINDACALE (02/11/2026, decisione dell'utente): è la «Riunione sindacale» di sempre, con la
     sua causale invariata. 12 ore retribuite per ANNO FORMATIVO dal 1° settembre (art. 17 B CCNL FP;
     contatore nel database, s_assemblea_ore). Già autorizzata quando si tiene: la richiesta nasce
     approvata, senza nulla osta, e il lavoratore comunica solo se partecipa. */
  { tipo: 'riunione_sindacale', etichetta: 'Assemblea sindacale dei lavoratori (riunione sindacale)', monte: 'permessi_sindacali', causale: 'Riunione sindacale' },
  { tipo: 'legge104', etichetta: 'Permesso legge 104/92', monte: 'legge104', causale: 'Permessi legge 104/92' },
  { tipo: 'recupero', etichetta: 'Recupero', monte: 'banca_ore', causale: 'Recupero' },
  /* VISITA MEDICA (22/10/2026, art. 45 c.4 del CCNL): 18 ore l'anno, in proporzione all'orario per il
     part-time, su un contatore suo che non scala i permessi brevi né la banca ore; oltre il tetto le ore
     si recuperano (vedi presenze-doc.js §8) */
  { tipo: 'visita_medica', etichetta: 'Permesso per visita medica', monte: 'visite_mediche', causale: 'Visita medica' },
  /* ORE SUPPLEMENTARI da fare (24/09/2026, chiesto dall'utente): il lavoratore chiede
     di fermarsi e dichiara PRIMA se le recupererà (alimentano la banca ore) o se le
     vuole pagate (busta paga); passa dal nulla osta del Direttore come le altre.
     Non scala nessun monte: il campo che conta è `compenso`. */
  { tipo: 'supplementari', etichetta: 'Ore supplementari', monte: null, causale: 'Ore supplementari' },
];
const COMPENSO = { recupero: 'da recuperare — alimenta la banca ore', paga: 'da pagare — in busta paga' };
const eSuppl = (r) => r?.tipo === 'supplementari';
const etichettaTipo = (t) => TIPI_RICHIESTA.find((x) => x.tipo === t)?.etichetta || t;
const MONTI = [
  { monte: 'ferie', etichetta: 'Ferie' },
  { monte: 'permessi', etichetta: 'Permessi retribuiti (contratto)' },
  { monte: 'permessi_rsu', etichetta: 'Permessi sindacali RSU' },
  { monte: 'permessi_sindacali', etichetta: 'Permessi sindacali' },
  { monte: 'legge104', etichetta: 'Permessi legge 104/92' },
  { monte: 'banca_ore', etichetta: 'Banca ore (recupero)' },
  { monte: 'visite_mediche', etichetta: 'Visite mediche (art. 45 c.4: 18 ore l’anno, in proporzione al part-time)' },
];
const eVisita = (r) => r?.tipo === 'visita_medica';
/* approvata ma non usata (27/11/2026): esce da tutti i conteggi, il visto resta */
const eNonUsata = (r) => !!r?.non_usata_il;
const statoAut = (r) => (eNonUsata(r) ? ['dt-senzadata', 'approvata · NON USATA'] : AUT[r.aut_stato] || ['', r.aut_stato]);
const eAssemblea = (r) => r?.tipo === 'riunione_sindacale';
/* il contatore dell'assemblea sindacale, letto dal database (null se non si legge) */
async function leggiAssemblea(dip, data, escludiRichiesta = null) {
  const { data: j, error } = await sb.rpc('s_assemblea_ore', { p_dipendente: dip, p_data: data || oggiIso(), p_escludi_richiesta: escludiRichiesta });
  return error ? null : j;
}
/* il testo del contatore; chiestaMin = ore della partecipazione che si sta comunicando */
function testoAssemblea(a, chiestaMin = 0) {
  if (!a) return '';
  const oltre = Math.max(chiestaMin - a.residuo_min, 0);
  return `Anno formativo ${a.anno}: <strong>${mm2hm(a.usate_min)}</strong> registrate${a.comunicate_min ? ` e ${mm2hm(a.comunicate_min)} comunicate`
    : ''} su ${mm2hm(a.tetto_min)} retribuite, ne restano <strong>${mm2hm(a.residuo_min)}</strong>.${oltre > 0
    ? ` <span style="color:#a01f00">⚠ ${mm2hm(oltre)} di questa partecipazione vanno oltre le ${mm2hm(a.tetto_min)} retribuite dell'anno (art. 17 B CCNL): come trattarle lo decide l'ufficio personale.</span>` : ''}`;
}
/* il contatore delle visite mediche di un dipendente per l'anno della data (null se non si legge).
   Le righe già generate da questa stessa richiesta non si contano due volte. */
async function leggiVisite(dip, data, chiestaMin, escludiRichiesta = null) {
  const anno = Number(String(data || oggiIso()).slice(0, 4));
  const [{ data: righe, error }, { data: orari, error: errO }] = await Promise.all([
    sb.from('s_presenze_extra').select('data, causale, ore_min, note')
      .eq('dipendente', dip).eq('causale', CAUSALE_VISITA).gte('data', `${anno}-01-01`).lte('data', `${anno}-12-31`),
    sb.from('s_presenze_orari').select('*').eq('dipendente', dip),
  ]);
  if (error || errO) return null;
  const sua = new RegExp(`Richiesta n° ${escludiRichiesta}\\b`);
  /* il tetto sull'orario della persona alla data della richiesta: 30 ore su 36 → 15 ore (22/10/2026) */
  const tetto = tettoVisite(orarioValido(orari || [], data || oggiIso()));
  return contatoreVisite((righe || []).filter((e) => !escludiRichiesta || !sua.test(e.note || '')), anno, chiestaMin, tetto);
}
const tipoRic = (t) => TIPI_RICHIESTA.find((x) => x.tipo === t) || TIPI_RICHIESTA[0];
const etichettaMonte = (m) => (MONTI.find((x) => x.monte === m)?.etichetta || m || 'ferie');
/* I monti sindacali, contati a parte l'uno dall'altro nella scheda Ferie */
const MONTI_SINDACALI = ['permessi_rsu', 'permessi_sindacali'];
const causaliDelMonte = (m) => TIPI_RICHIESTA.filter((x) => x.monte === m).map((x) => x.causale);
/* mesi già cominciati dell'anno formativo (annoFormativo, presenze-doc.js): servono al solo confronto INDICATIVO col
   riferimento di 8 ore al mese. ⚠️ Non è il calcolo di un residuo, e non deve
   diventarlo: il monte RSU non è un tetto individuale — può essere aumentato e
   si attinge anche alle ore non usate dagli altri RSU (regola dell'utente,
   22/09/2026). Un «ore rimaste» qui sarebbe un numero falso. */
const AUT = {
  da_richiedere: ['dt-senzadata', 'da richiedere'],
  richiesta: ['dt-senzadata', 'dal Direttore'],
  approvata: ['dt-ok', 'APPROVATA'],
  respinta: ['dt-scaduto', 'respinta'],
};
/* nome file a convenzione: Cognome-Nome dei dipendenti noti */
const DIP_FILE = {
  'Renato Squizzato': 'Squizzato-Renato',
  'Ing. Paolo Balladore': 'Balladore-Paolo',
  'Nicola Arch. De Marco': 'De-Marco-Nicola',
  'Ing. Donato Chiffi': 'Chiffi-Donato',
  'Stefano Dr. Bortolami': 'Bortolami-Stefano',
  'Giampaolo Dr. Lupato': 'Lupato-Giampaolo',
  'Anna Ing. Migliolaro': 'Migliolaro-Anna',
};
const dipFile = (d) => DIP_FILE[d] || String(d || 'dipendente').replace(/[^A-Za-z0-9]+/g, '-');

let tab = 'mese';
let dipendente = 'Renato Squizzato';
let cursore = oggiIso().slice(0, 7);         /* 'aaaa-mm' */
let dipendenti = [];
let conf = {};
let filtroBanca = 'aperte';
let filtroFerie = 'aperte';
let saldiAl = '';                            /* '' = adesso; 'aaaa-mm-gg' = saldi fermi a quella data */

const hm = (t) => (t ? String(t).slice(0, 5) : '');
const hm2min = (t) => {
  const m = String(t || '').match(/^(\d{1,2})[:.](\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/* I DUE BINARI (regola dell'utente, 03/09/2026):
   - supplementare DA RECUPERARE (pagato=false) -> BANCA ORE (versamento);
   - supplementare DA PAGARE/PAGATA (pagato=true) -> circuito ORDINARIO
     (busta paga), fuori dalla banca ore;
   - RECUPERO = prelievo dalla banca ore: NON scala i permessi del
     contratto (quelli sono la causale «Permesso», conteggio proprio). */
function calcolaBanca(aperte) {
  const r = { supplementari: 0, recuperi: 0, pagate: 0, saldo: 0, altre: {} };
  for (const e of aperte) {
    const c = String(e.causale || '').toLowerCase();
    if (/suppl|straord/.test(c)) {
      if (e.pagato) r.pagate += e.ore_min || 0;
      else r.supplementari += e.ore_min || 0;
    } else if (/recupero/.test(c)) {
      r.recuperi += e.ore_min || 0;
    } else {
      r.altre[e.causale] = (r.altre[e.causale] || 0) + (e.ore_min || 0);
    }
  }
  r.saldo = r.supplementari - r.recuperi;
  return r;
}

const totDaOrari = (e1, u1, e2, u2) => {
  let tot = 0;
  const a = hm2min(e1); const b = hm2min(u1);
  const c = hm2min(e2); const d = hm2min(u2);
  if (a != null && b != null && b > a) tot += b - a;
  if (c != null && d != null && d > c) tot += d - c;
  return tot;
};

async function caricaBase() {
  const [{ data: cfg }, { data: dd }] = await Promise.all([
    sb.from('s_config').select('chiave, valore').in('chiave', ['direttore_email', 'direttore_nome', 'direttore_firma_id',
      'segreteria_firma_id', 'segreteria_firma_nome',
      'presenze_rsu_ore_mensili_indicative', 'presenze_rsu_nota_monte', 'presenze_assemblea_inizio_anno',
      'amministrazione_email', 'amministrazione_nome']),
    sb.from('s_ferie_richieste').select('dipendente'),
  ]);
  conf = Object.fromEntries((cfg || []).map((r) => [r.chiave, r.valore]));
  const insieme = new Set(Object.keys(DIP_FILE));
  for (const r of dd || []) if (r.dipendente) insieme.add(r.dipendente);
  dipendenti = [...insieme].sort((a, b) => (a === 'Renato Squizzato' ? -1 : b === 'Renato Squizzato' ? 1 : a.localeCompare(b)));
}

/* ══════════ ingresso ══════════ */

export async function render() {
  const host = $('#presenze-host');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  await caricaBase();

  /* il Direttore vede solo le richieste da autorizzare (le altre
     tabelle sono comunque chiuse dalle policy del database) */
  if (state.soloDirettore) { tab = 'ferie'; return renderFerie(host); }

  host.innerHTML = `
    <div class="dt-barra" style="margin-bottom:10px">
      <div class="seg" id="pz-tab">
        ${[['mese', '📅 Mese'], ['banca', '⏱ Banca ore'], ['contatori', '📊 Contatori attività'], ['ferie', '🏖 Ferie e permessi']].map(([v, l]) =>
          `<button class="seg-btn ${tab === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
      <div style="display:flex;gap:6px;align-items:center">
        <label class="hint">Dipendente</label>
        <select id="pz-dip" class="inp inp-sm">${dipendenti.map((d) =>
          `<option ${d === dipendente ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
      </div>
    </div>
    <div id="pz-corpo"></div>`;

  $('#pz-tab').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { tab = b.dataset.val; render(); }
  });
  $('#pz-dip').addEventListener('change', (e) => { dipendente = e.target.value; render(); });

  const corpo = $('#pz-corpo');
  if (tab === 'mese') return renderMese(corpo);
  if (tab === 'banca') return renderBanca(corpo);
  if (tab === 'contatori') return renderContatori(corpo);
  return renderFerie(corpo);
}

/* ══════════ scheda MESE ══════════ */

async function datiMese() {
  const [anno, mese] = cursore.split('-').map(Number);
  const da = `${cursore}-01`;
  const a = `${cursore}-${String(new Date(anno, mese, 0).getDate()).padStart(2, '0')}`;
  const [{ data: pres, error: e1 }, { data: extra, error: e2 }, { data: orari, error: e3 }] = await Promise.all([
    sb.from('s_presenze').select('*').eq('dipendente', dipendente).gte('data', da).lte('data', a).order('data').order('id'),
    sb.from('s_presenze_extra').select('*').eq('dipendente', dipendente).gte('data', da).lte('data', a).order('data'),
    sb.from('s_presenze_orari').select('*').eq('dipendente', dipendente),
  ]);
  /* lettura fallita: si dice, non si mostra un mese vuoto (26/09/2026) —
     un mese «senza righe» porterebbe a generare il foglio vuoto */
  if (e1 || e2 || e3) throw new Error('Non sono riuscito a leggere le presenze del mese. Riprova.');
  return { anno, mese, presenze: pres || [], extra: extra || [], orario: orarioValido(orari || [], a) };
}

async function renderMese(hostArg) {
  const host = hostArg || $('#pz-corpo');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  let dm;
  try { dm = await datiMese(); }
  catch (e) { host.innerHTML = `<p class="empty">⚠ ${esc(e.message)}</p>`; return; }
  const { anno, mese, presenze, extra, orario } = dm;
  /* griglia e banca ore devono dire la stessa cosa (02/10/2026): le differenze si mostrano */
  const incoerenze = incongruenzeMese({ presenze, extra, orario });

  const perGiorno = {};
  for (const p of presenze) (perGiorno[p.data] = perGiorno[p.data] || []).push(p);
  const nGiorni = new Date(anno, mese, 0).getDate();
  const totMese = totaleOre(presenze);   /* il permesso sindacale non si somma */
  const oggi = oggiIso();

  let righe = '';
  for (let g = 1; g <= nGiorni; g++) {
    const iso = `${cursore}-${String(g).padStart(2, '0')}`;
    const dow = new Date(anno, mese - 1, g).getDay();
    const festivo = dow === 0 || dow === 6;
    const rr = perGiorno[iso] || [null];
    rr.forEach((p, i) => {
      righe += `<tr data-id="${p ? p.id : ''}" data-data="${iso}" class="${festivo ? 'hint' : ''}" ${iso === oggi ? 'style="background:#fff6ef"' : ''}>
        <td>${i === 0 ? `<strong>${g}</strong> ${['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'][dow]}` : ''}</td>
        <td>${p ? hm(p.entra1) : ''}</td><td>${p ? hm(p.esce1) : ''}</td>
        <td>${p ? hm(p.entra2) : ''}</td><td>${p ? hm(p.esce2) : ''}</td>
        <td>${p && p.tot_min ? (eRipartizione(p) ? `<span class="hint" title="Permesso sindacale: quota della giornata, non si somma al totale">di cui ${mm2hm(p.tot_min)}</span>` : `<strong>${mm2hm(p.tot_min)}</strong>`) : ''}</td>
        <td class="hint">${p ? esc(p.note || '') : ''}</td>
      </tr>`;
    });
  }

  const [aP, mP] = cursore.split('-').map(Number);
  const prec = new Date(aP, mP - 2, 1); const succ = new Date(aP, mP, 1);
  const isoM = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  host.innerHTML = `
    <div class="dt-barra">
      <div style="display:flex;gap:6px;align-items:center">
        <button class="btn btn-ghost btn-sm" id="pz-prec">‹</button>
        <strong style="min-width:150px;text-align:center">${MESI[mese - 1]} ${anno}</strong>
        <button class="btn btn-ghost btn-sm" id="pz-succ">›</button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-ghost btn-sm" id="pz-pdf">📄 Foglio PDF</button>
        <button class="btn btn-ghost btn-sm" id="pz-periodo">🗓 Prospetto di un periodo</button>
        <button class="btn btn-primary btn-sm" id="pz-chiudi">📧 Chiudi il mese: foglio + mail ad Amministrazione</button>
        <button class="btn btn-primary btn-sm" id="pz-nuovo">+ Registra giornata</button>
      </div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      <span class="dt-cella dt-ok" style="padding:4px 10px">⏱ ${mm2hm(totMese)} ore nel mese</span>
      ${extra.length ? `<span class="dt-cella dt-senzadata" style="padding:4px 10px">📌 ${extra.length} movimenti banca ore nel mese</span>` : ''}
    </div>
    ${incoerenze.length ? `<div class="pz-inc">
      <strong>⚠ ${incoerenze.length === 1 ? 'Una cosa' : incoerenze.length + ' cose'} da guardare fra griglia e banca ore</strong>
      <ul>${incoerenze.map((x, i) => `<li><span class="num">${dataIt(x.data)}</span> ${esc(x.testo)}
        ${x.tipo === 'manca-movimento'
          ? `<button class="btn btn-ghost btn-sm" data-inc="${i}">${x.ore_min ? `➕ Crea il movimento (${mm2hm(x.ore_min)})` : '➕ Registra il movimento'}</button>`
          : x.id ? `<button class="btn btn-ghost btn-sm" data-apri="${x.id}">Apri il movimento</button>` : ''}</li>`).join('')}</ul>
      <span class="hint">Le ferie, le ex festività, i permessi e i recuperi vanno sia nella griglia sia in banca ore: è da lì che si contano i saldi.</span>
    </div>` : ''}
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Giorno</th><th>Entrata</th><th>Uscita</th><th>Entrata</th><th>Uscita</th><th>Tot.</th><th>Note / assenza</th></tr></thead>
        <tbody>${righe}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:8px">Clic su una riga per registrare o correggere la giornata.
      A fine mese «Chiudi il mese» genera il foglio REGP, lo deposita in fogli_presenze/ su Drive
      e prepara la bozza per l'Amministrazione: l'invio resta a te da Outlook.</p>`;

  $('#pz-prec').addEventListener('click', () => { cursore = isoM(prec); renderMese(); });
  $('#pz-succ').addEventListener('click', () => { cursore = isoM(succ); renderMese(); });
  $('#pz-nuovo').addEventListener('click', () => formPresenza(null, oggiIso()));
  $('#pz-pdf').addEventListener('click', (ev) => chiudiMese(ev.currentTarget, false));
  $('#pz-chiudi').addEventListener('click', (ev) => chiudiMese(ev.currentTarget, true));
  $('#pz-periodo').addEventListener('click', formPeriodo);
  host.querySelectorAll('[data-inc]').forEach((b) => b.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const x = incoerenze[Number(b.dataset.inc)];
    if (!x.ore_min) return formMovimento(null, x.causale, { data: x.data });
    attendi(b, true);
    const { error } = await sb.from('s_presenze_extra').insert({ dipendente, data: x.data, causale: x.causale, ore_min: x.ore_min,
      chiuso: famigliaCausale(x.causale) !== 'banca', note: 'dalla griglia presenze', aggiornato_da: state.email });
    attendi(b, false);
    if (error) return toast('Movimento non creato: ' + error.message, 'err');
    toast(`Registrato in banca ore: ${x.causale} ${mm2hm(x.ore_min)}.`, 'ok');
    renderMese();
  }));
  host.querySelectorAll('[data-apri]').forEach((b) => b.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const { data: e, error } = await sb.from('s_presenze_extra').select('*').eq('id', Number(b.dataset.apri)).single();
    if (error || !e) return toast('Non sono riuscito ad aprire il movimento.', 'err');
    formMovimento(e);
  }));
  host.querySelectorAll('tbody tr').forEach((tr) => tr.addEventListener('click', () => {
    const id = tr.dataset.id ? Number(tr.dataset.id) : null;
    formPresenza(id ? presenze.find((p) => p.id === id) : null, tr.dataset.data);
  }));
}

function formPresenza(p, dataIso) {
  const ora = (id, label, v) => `<div class="field"><label>${label}</label>
    <input type="time" id="pz-${id}" value="${v ? hm(v) : ''}"></div>`;
  apriDrawer(p ? `Giornata del ${dataIt(p.data)}` : 'Registra giornata', '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Data *</label><input type="date" id="pz-data" value="${esc(p ? p.data : dataIso)}"></div>
      <div class="field"><label>Datore</label><input id="pz-datore" value="${esc(p ? p.datore : 'CPT')}"></div>
      ${ora('e1', 'Entrata mattina', p?.entra1)}${ora('u1', 'Uscita mattina', p?.esce1)}
      ${ora('e2', 'Entrata pomeriggio', p?.entra2)}${ora('u2', 'Uscita pomeriggio', p?.esce2)}
    </div>
    <div class="field" style="margin-top:8px"><label>Note / motivazione assenza</label>
      <input id="pz-note" value="${esc(p?.note || '')}" list="pz-assenze">
      <datalist id="pz-assenze"><option>FERIE</option><option>MALATTIA</option><option>PERMESSO</option><option>RECUPERO</option><option>FESTIVITÀ</option></datalist></div>
    <div style="display:flex;gap:8px;justify-content:space-between;margin-top:12px">
      <div>${p ? '<button class="btn btn-ghost" id="pz-elimina">🗑 Elimina la riga</button>' : ''}</div>
      <button class="btn btn-primary" id="pz-salva">Salva</button>
    </div>
    <p class="hint" style="margin-top:8px">Il totale si calcola da solo dagli orari. Le ore oltre l'orario
      si registrano anche in Banca ore come «Ore supplementari», come si faceva in Access.</p>`);

  $('#pz-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const dati = {
      dipendente,
      data: $('#pz-data').value,
      datore: $('#pz-datore').value.trim() || 'CPT',
      entra1: $('#pz-e1').value || null, esce1: $('#pz-u1').value || null,
      entra2: $('#pz-e2').value || null, esce2: $('#pz-u2').value || null,
      note: $('#pz-note').value.trim() || null,
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    };
    if (!dati.data) return toast('Serve la data.', 'err');
    dati.tot_min = totDaOrari(dati.entra1, dati.esce1, dati.entra2, dati.esce2);
    /* ferie & co. su un festivo: in busta è festività goduta, non ferie (02/10/2026) */
    const causale = causaleDaNota(dati.note);
    const festa = festivoDi(dati.data);
    if (causale && CAUSALI_NON_SU_FESTIVO.includes(causale) && festa
      && !confirm(`Il ${dataIt(dati.data)} è festivo (${festa}): in busta paga è una festività goduta, non «${causale}». Registro lo stesso?`)) return;
    attendi(btn, true);
    const { error } = p
      ? await sb.from('s_presenze').update(dati).eq('id', p.id)
      : await sb.from('s_presenze').insert(dati);
    if (error) { attendi(btn, false); return toast('Salvataggio non riuscito: ' + error.message, 'err'); }
    /* INSERIMENTO UNICO (02/10/2026): un'assenza scritta nella griglia va anche in
       banca ore, da dove si contano i saldi. Giornata intera → il movimento si crea
       da solo con le ore dell'orario; parziale → si apre il movimento da completare. */
    let seguito = null;
    if (causale && CAUSALI_ASSENZA_GIORNO.includes(causale)) {
      const [{ data: gia }, { data: orari }] = await Promise.all([
        sb.from('s_presenze_extra').select('id').eq('dipendente', dipendente).eq('data', dati.data).eq('causale', causale),
        sb.from('s_presenze_orari').select('*').eq('dipendente', dipendente),
      ]);
      if (!(gia || []).length) {
        const ore = dati.tot_min > 0 ? null : oreOrarioGiorno(orarioValido(orari || [], dati.data), dati.data);
        if (ore) {
          const { error: errM } = await sb.from('s_presenze_extra').insert({ dipendente, data: dati.data, causale, ore_min: ore,
            chiuso: famigliaCausale(causale) !== 'banca', note: 'dalla griglia presenze', aggiornato_da: state.email });
          seguito = errM ? `Giornata registrata, ma il movimento in banca ore non è stato creato: ${errM.message}` : `Giornata registrata, e in banca ore: ${causale} ${mm2hm(ore)}.`;
        } else seguito = { causale, data: dati.data };
      }
    }
    attendi(btn, false);
    chiudiDrawer();
    renderMese();
    if (seguito && typeof seguito === 'object') {
      toast(`Giornata registrata. Scrivi le ore di «${seguito.causale}» in banca ore.`, 'ok');
      formMovimento(null, seguito.causale, { data: seguito.data });
    } else toast(seguito || 'Giornata registrata.', seguito && seguito.includes('non è stato') ? 'err' : 'ok');
  });
  $('#pz-elimina')?.addEventListener('click', async () => {
    if (!confirm('Elimino questa riga di presenza?')) return;
    const { error } = await sb.from('s_presenze').delete().eq('id', p.id);
    if (error) return toast(error.message, 'err');
    toast('Riga eliminata.', 'ok');
    chiudiDrawer();
    renderMese();
  });
}

/* righe della mail: i movimenti (banca ore, assenze) e il dettaglio attività
   in due elenchi separati — il dettaglio non è un movimento da gestire (02/10/2026) */
function testiMovimenti(extra) {
  const somma = (righe) => {
    const per = {};
    for (const e of righe) per[e.causale] = (per[e.causale] || 0) + (e.ore_min || 0);
    return Object.entries(per).map(([c, m]) => `- ${c}: ${mm2hm(m)}`).join('\n');
  };
  return {
    movimenti: somma(extra.filter((e) => famigliaCausale(e.causale) !== 'dettaglio')),
    dettaglio: somma(extra.filter((e) => famigliaCausale(e.causale) === 'dettaglio')),
  };
}

/* le richieste approvate e poi NON USATE del periodo, per il foglio e la mail
   all'Amministrazione (27/11/2026, chiesto dall'utente): il nulla osta l'ha visto,
   e senza una riga non saprebbe perché quelle ore mancano */
async function leggiNonUsate(da, a) {
  const { data, error } = await sb.from('s_ferie_richieste')
    .select('id, tipo, data_inizio, data_fine, ora_dalle, ora_alle, ore, aut_stato, data_autorizzazione, non_usata_il, non_usata_motivo')
    .eq('dipendente', dipendente).not('non_usata_il', 'is', null).lte('data_inizio', a);
  if (error) throw new Error('Non sono riuscito a leggere le richieste non usate del periodo: foglio non preparato. Riprova.');
  const { nonUsateNelPeriodo } = await import('./presenze-doc.js');
  return nonUsateNelPeriodo(data, da, a).map((r) => ({ ...r, etichetta: etichettaTipo(r.tipo) }));
}
const testoNonUsate = (nonUsate) => nonUsate.map((r) => `- n. ${r.id}, ${etichettaTipo(r.tipo).toLowerCase()} ${r.data_fine && r.data_fine !== r.data_inizio
  ? `dal ${dataIt(r.data_inizio)} al ${dataIt(r.data_fine)}` : `del ${dataIt(r.data_inizio)}`}${r.ora_dalle ? ` dalle ${hm(r.ora_dalle)} alle ${hm(r.ora_alle)}` : ''}: approvata ma NON USATA${r.non_usata_motivo ? ` (${r.non_usata_motivo})` : ''}`).join('\n');

/* fine mese: foglio REGP (+ deposito Drive e bozza mail se conMail) */
async function chiudiMese(btn, conMail) {
  attendi(btn, true, 'Preparo il foglio…');
  try {
    const { anno, mese, presenze, extra, orario } = await datiMese();
    if (!presenze.length && !confirm('Il mese non ha righe di presenza: genero comunque il foglio vuoto?')) return;
    const saldi = await saldiAFineMese(anno, mese, orario);
    const nonUsate = await leggiNonUsate(`${anno}-${String(mese).padStart(2, '0')}-01`,
      `${anno}-${String(mese).padStart(2, '0')}-${String(new Date(anno, mese, 0).getDate()).padStart(2, '0')}`);
    const { pdfFoglioPresenze } = await import('./presenze-doc.js');
    /* la firma di chi la possiede, come sul modulo ferie (30/11/2026) */
    const firma = await firmaDipendente({ dipendente });
    const byte = await pdfFoglioPresenze({ dipendente, anno, mese, presenze, extra, saldi, nonUsate, firma });
    const nomeFile = `${anno}_${String(mese).padStart(2, '0')}_01_REGP_${dipFile(dipendente)}_foglio-presenze-${MESI[mese - 1]}.pdf`;

    if (!conMail) {
      const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url; a.download = nomeFile; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Foglio scaricato.', 'ok');
      return;
    }

    /* deposito nel vault a nome convenzione REGP */
    const cart = await risolviCartella(CARTELLA_FOGLI);
    if (!cart.id) throw new Error('Cartella fogli_presenze non trovata su Drive');
    const { data: su, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
      body: { action: 'upload', filename: nomeFile, mime_type: 'application/pdf',
        base64: btoa(Array.from(byte, (b) => String.fromCharCode(b)).join('')), parent_id: cart.id },
    });
    if (errUp || su?.error) throw new Error('Deposito su Drive non riuscito: ' + (su?.error || errUp.message));

    const amm = RUBRICA_INTERNA.find((x) => /amministrazione/i.test(x.nome));
    const totMese = totaleOre(presenze);   /* il permesso sindacale non si somma */
    const { movimenti: riepilogo, dettaglio } = testiMovimenti(extra);
    const { data: aperte, error: errAp } = await sb.from('s_presenze_extra').select('causale, ore_min, pagato')
      .eq('dipendente', dipendente).eq('chiuso', false);
    /* senza i movimenti aperti la mail direbbe «saldo 0» all'Amministrazione */
    if (errAp) throw new Error("Foglio depositato su Drive, ma non sono riuscito a leggere la banca ore: bozza per l'Amministrazione non preparata. Riprova.");
    const banca = calcolaBanca(aperte || []);
    const bancaTxt = [
      `- Saldo banca ore da recuperare: ${mm2hm(banca.saldo)} (${mm2hm(banca.supplementari)} supplementari - ${mm2hm(banca.recuperi)} recuperi)`,
      banca.pagate ? `- Ore supplementari da pagare/pagate (circuito ordinario, fuori banca ore): ${mm2hm(banca.pagate)}` : null,
      ...Object.entries(banca.altre).map(([c, m]) => `- ${c}: ${mm2hm(m)} aperte`),
    ].filter(Boolean).join('\n');

    scaricaEml({
      to: amm?.email || 'amministrazione@formedilpadova.it',
      oggetto: `Formedil Padova - Foglio presenze ${MESI[mese - 1]} ${anno} - ${dipendente}`,
      corpo: `Buongiorno Patrizia,

in allegato il foglio di rilevazione presenze di ${dipendente} per il mese di ${MESI[mese - 1]} ${anno}.

Ore lavorate nel mese: ${mm2hm(totMese)}.
${riepilogo ? `\nMovimenti del mese (straordinari, permessi, recuperi):\n${riepilogo}\n` : ''}${dettaglio ? `\nDettaglio attività (ore già comprese in quelle lavorate, non si sommano):\n${dettaglio}\n` : ''}${bancaTxt ? `\nBanca ore e conteggi aperti:\n${bancaTxt}\n` : ''}${saldi.length ? `\nSaldi a fine ${MESI[mese - 1]} (da confrontare col «RESIDUO TOT.» della busta):\n${saldi.map((x) => `- ${x.nome}: ${oreCentesimi(x.residuo_min)} h${x.giorni ? ` (circa ${x.giorni} giorni)` : ''}`).join('\n')}\n` : ''}${nonUsate.length ? `\nRichieste approvate e non usate (il nulla osta resta, le ore non sono nel foglio né nei saldi):\n${testoNonUsate(nonUsate)}\n` : ''}
Il foglio è anche depositato in archivio (personale/fogli_presenze).

Cordiali saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: nomeFile, byte }],
      nomeFile: `foglio-presenze-${anno}-${String(mese).padStart(2, '0')}.eml`,
    });
    toast('Foglio depositato su Drive e bozza per l\'Amministrazione scaricata: aprila da Outlook e premi Invia.', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

/* ══════════ prospetto di un PERIODO ══════════
   Chiesto dall'utente il 01/10/2026: Nicola De Marco fattura ogni tre mesi,
   ma il periodo da mandare a Patrizia non è sempre un trimestre — con la
   scuola chiusa ad agosto si manda giugno-settembre. Si sceglie da una data
   a un'altra; di proposta, i tre mesi che finiscono con quello mostrato. */

const isoData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function formPeriodo() {
  const [anno, mese] = cursore.split('-').map(Number);
  const daProp = isoData(new Date(anno, mese - 3, 1));
  const aProp = isoData(new Date(anno, mese, 0));
  apriDrawer(`Prospetto presenze — ${dipendente}`, '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Dal *</label><input type="date" id="pp-da" value="${daProp}"></div>
      <div class="field"><label>Al *</label><input type="date" id="pp-a" value="${aProp}"></div>
    </div>
    <p class="hint" style="margin-top:6px">Un foglio solo per più mesi: in testa le ore di ogni mese e il totale,
      poi le sole giornate con presenza. I mesi senza presenze compaiono lo stesso, con «nessuna presenza registrata».</p>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px">
      <button class="btn btn-ghost" id="pp-pdf">📄 Scarica il PDF</button>
      <button class="btn btn-primary" id="pp-mail">📧 PDF + mail ad Amministrazione</button>
    </div>`);
  $('#pp-pdf').addEventListener('click', (ev) => prospettoPeriodo(ev.currentTarget, false));
  $('#pp-mail').addEventListener('click', (ev) => prospettoPeriodo(ev.currentTarget, true));
}

async function prospettoPeriodo(btn, conMail) {
  const da = $('#pp-da').value;
  const a = $('#pp-a').value;
  if (!da || !a) return toast('Servono le due date del periodo.', 'err');
  if (da > a) return toast('La data di inizio viene dopo quella di fine.', 'err');
  attendi(btn, true, 'Preparo il prospetto…');
  try {
    const [{ data: pres, error: e1 }, { data: extra, error: e2 }] = await Promise.all([
      sb.from('s_presenze').select('*').eq('dipendente', dipendente).gte('data', da).lte('data', a).order('data').order('id'),
      sb.from('s_presenze_extra').select('*').eq('dipendente', dipendente).gte('data', da).lte('data', a).order('data'),
    ]);
    /* lettura fallita: si dice, non si genera un prospetto vuoto */
    if (e1 || e2) throw new Error('Non sono riuscito a leggere le presenze del periodo. Riprova.');
    const presenze = pres || [];
    if (!presenze.length && !confirm('Nel periodo non ci sono righe di presenza: genero comunque il prospetto vuoto?')) return;
    const nonUsate = await leggiNonUsate(da, a);
    const { pdfPresenzePeriodo, raggruppaPeriodo, etichettaPeriodo } = await import('./presenze-doc.js');
    const byte = await pdfPresenzePeriodo({ dipendente, da, a, presenze, extra: extra || [], nonUsate });
    const nomeFile = `${da.replace(/-/g, '_')}_REGP_${dipFile(dipendente)}_prospetto-presenze-dal-${da}-al-${a}.pdf`;

    if (!conMail) {
      const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url; link.download = nomeFile; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Prospetto scaricato.', 'ok');
      return;
    }

    const cart = await risolviCartella(CARTELLA_FOGLI);
    if (!cart.id) throw new Error('Cartella fogli_presenze non trovata su Drive');
    const { data: su, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
      body: { action: 'upload', filename: nomeFile, mime_type: 'application/pdf',
        base64: btoa(Array.from(byte, (b) => String.fromCharCode(b)).join('')), parent_id: cart.id },
    });
    if (errUp || su?.error) throw new Error('Deposito su Drive non riuscito: ' + (su?.error || errUp.message));

    const mesi = raggruppaPeriodo(presenze, da, a);
    const perMese = mesi.map((x) => `- ${MESI[x.mese - 1]} ${x.anno}: ${x.righe.length
      ? `${mm2hm(x.totMin)} (${x.giorni} ${x.giorni === 1 ? 'giorno' : 'giorni'})` : 'nessuna presenza registrata'}`).join('\n');
    const totPeriodo = mesi.reduce((s, x) => s + x.totMin, 0);
    const { movimenti, dettaglio } = testiMovimenti(extra || []);
    const periodo = etichettaPeriodo(da, a);
    const amm = RUBRICA_INTERNA.find((x) => /amministrazione/i.test(x.nome));

    scaricaEml({
      to: amm?.email || 'amministrazione@formedilpadova.it',
      oggetto: `Prospetto presenze ${periodo} - ${dipendente}`,
      corpo: `Buongiorno Patrizia,

in allegato il prospetto delle presenze di ${dipendente} per il periodo dal ${dataIt(da)} al ${dataIt(a)}.

Ore per mese:
${perMese}

Totale del periodo: ${mm2hm(totPeriodo)}.
${movimenti ? `\nMovimenti del periodo (straordinari, permessi, recuperi):\n${movimenti}\n` : ''}${dettaglio ? `\nDettaglio attività (ore già comprese in quelle lavorate, non si sommano):\n${dettaglio}\n` : ''}${nonUsate.length ? `\nRichieste approvate e non usate (il nulla osta resta, le ore non sono nel prospetto):\n${testoNonUsate(nonUsate)}\n` : ''}
Il prospetto è anche depositato in archivio (personale/fogli_presenze).

Cordiali saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: nomeFile, byte }],
      nomeFile: `prospetto-presenze-${da}-${a}.eml`,
    });
    toast('Prospetto depositato su Drive e bozza per l\'Amministrazione scaricata: aprila da Outlook e premi Invia.', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    attendi(btn, false);
  }
}

/* ══════════ scheda CONTATORI ATTIVITÀ ══════════
   Chiesto dall'utente il 02/10/2026: quante ore per progetto (rendicontazione),
   quante riunioni, quanta formazione frequentata. Legge le righe di DETTAGLIO
   ATTIVITÀ di s_presenze_extra — le stesse che l'ufficio scrive da Access dal
   2016 — e le ore lavorate degli stessi giorni, per i controlli sullo storico:
   le anomalie si mostrano, non si correggono (regola d'oro 9). */

let contDa = `${oggiIso().slice(0, 4)}-01-01`;
let contA = oggiIso();
/* Le due date arrivano da campi della pagina: si accettano solo se sono date (aaaa-mm-gg), altrimenti resta quella di prima. */
const soloData = (v, ripiego) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : ripiego);
let contTutti = false;
const contAperte = new Set();

/* Supabase restituisce al massimo 1000 righe per chiamata: si legge a pagine,
   o un periodo lungo verrebbe contato a metà senza dirlo */
async function leggiTutte(costruisci) {
  const out = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await costruisci().range(da, da + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

async function datiContatori() {
  const filtra = (q) => (contTutti ? q : q.eq('dipendente', dipendente));
  const extra = await leggiTutte(() => filtra(sb.from('s_presenze_extra')
    .select('id, dipendente, data, causale, ore_min, pagato, recuperato, note, incontro_rsu'))
    .gte('data', contDa).lte('data', contA).order('data').order('id'));
  const giorni = new Set(extra.filter((e) => famigliaCausale(e.causale) === 'dettaglio').map((e) => e.data));
  const presenze = giorni.size ? await leggiTutte(() => filtra(sb.from('s_presenze')
    .select('id, dipendente, data, tot_min, note'))
    .gte('data', contDa).lte('data', contA).order('data').order('id')) : [];
  /* collegamenti ai progetti delle sole righe di dettaglio, a blocchi:
     una lista di id troppo lunga non sta nell'indirizzo della richiesta */
  const idsDett = extra.filter((e) => famigliaCausale(e.causale) === 'dettaglio').map((e) => e.id);
  const collegamenti = [];
  for (let i = 0; i < idsDett.length; i += 200) {
    const { data, error } = await sb.from('s_presenze_extra_progetti').select('extra_id, progetto_id, quota').in('extra_id', idsDett.slice(i, i + 200));
    if (error) throw error;
    collegamenti.push(...(data || []));
  }
  let nomiProgetti = {};
  if (collegamenti.length) {
    const { data: pr, error } = await sb.from('s_progetti_formativi').select('id, titolo, desc_breve').in('id', [...new Set(collegamenti.map((l) => l.progetto_id))]);
    if (error) throw error;
    nomiProgetti = Object.fromEntries((pr || []).map((x) => [x.id, x.desc_breve || x.titolo]));
  }
  return { attivita: contaAttivita({ extra, presenze: presenze.filter((p) => giorni.has(p.data)), collegamenti, nomiProgetti }),
    sindacali: contaSindacali(extra), incontri: contaIncontriRsu(extra) };
}

async function renderContatori(hostArg) {
  const host = hostArg || $('#pz-corpo');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  let attivita, sindacali, incontri;
  try { ({ attivita, sindacali, incontri } = await datiContatori()); }
  catch {
    host.innerHTML = '<p class="empty">⚠ Non sono riuscito a leggere le ore del periodo: nessun contatore calcolato. Riprova.</p>';
    return;
  }
  const tot = attivita.reduce((s, x) => s + x.totMin, 0);
  const daGuardare = attivita.reduce((s, x) => s + x.avvisi, 0);
  const { progetti: perProgetto, senzaProgettoMin } = contaProgetti(attivita);
  const anno = Number(oggiIso().slice(0, 4));
  const scorciatoie = [
    ['anno', `Anno ${anno}`, `${anno}-01-01`, oggiIso()],
    ['prec', `Anno ${anno - 1}`, `${anno - 1}-01-01`, `${anno - 1}-12-31`],
    ['tutto', 'Tutto lo storico', '2009-01-01', oggiIso()],
  ];

  host.innerHTML = `
    <div class="dt-barra" style="flex-wrap:wrap;gap:8px">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <label class="hint">Dal</label><input type="date" id="ct-da" class="inp inp-sm" value="${esc(contDa)}">
        <label class="hint">al</label><input type="date" id="ct-a" class="inp inp-sm" value="${esc(contA)}">
        <div class="seg" id="ct-scorc">${scorciatoie.map(([v, l, d, a]) =>
          `<button class="seg-btn ${contDa === d && contA === a ? 'is-active' : ''}" data-da="${esc(d)}" data-a="${esc(a)}">${esc(l)}</button>`).join('')}</div>
        <label style="display:flex;gap:5px;align-items:center;cursor:pointer" class="hint">
          <input type="checkbox" id="ct-tutti" ${contTutti ? 'checked' : ''} style="width:auto;margin:0"> tutti i dipendenti</label>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-ghost btn-sm" id="ct-csv">⬇ Excel (CSV)</button>
        <button class="btn btn-ghost btn-sm" id="ct-pdf">📄 PDF</button>
        <button class="btn btn-primary btn-sm" id="ct-nuovo">+ Registra un'attività</button>
      </div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      <span class="dt-cella dt-ok" style="padding:4px 10px">📊 ${mm2hm(tot)} ore di dettaglio · ${attivita.length} attività</span>
      ${daGuardare ? `<span class="dt-cella dt-senzadata" style="padding:4px 10px">⚠ ${daGuardare} righe da guardare</span>` : ''}
    </div>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Attività</th><th>Ore</th><th>Giornate</th><th>Da guardare</th></tr></thead>
        <tbody>${attivita.map((x, i) => {
          const aperta = contAperte.has(x.causale);
          const dettaglio = aperta ? x.righe.map((r) => `<tr class="ct-riga" data-id="${r.id}" style="background:var(--bg-soft, #fafafa);cursor:pointer">
              <td style="padding-left:22px">${contTutti ? `<span class="hint">${esc(r.dipendente)}</span> · ` : ''}${dataIt(r.data)}
                <span class="hint">${esc(r.note || '')}</span></td>
              <td><strong>${mm2hm(r.ore_min)}</strong></td>
              <td class="hint">${r.lavorateGiorno == null ? 'giornata non nel foglio' : `lavorate ${mm2hm(r.lavorateGiorno)}`}${r.supplGiorno ? ` · +${mm2hm(r.supplGiorno)} suppl.` : ''}${r.progetti.length ? `<br>→ ${r.progetti.map((x) => esc(x.quota < 1 ? `${x.nome} (${Math.round(x.quota * 100)}%)` : x.nome)).join(' + ')}` : ''}</td>
              <td>${r.avvisi.filter((v) => v !== 'senza-presenze').map((v) => `<span class="dt-cella dt-senzadata" style="padding:1px 6px;margin:1px">${esc(TESTO_AVVISO[v])}</span>`).join('')}</td>
            </tr>`).join('') : '';
          return `<tr class="ct-att" data-i="${i}" style="cursor:pointer">
              <td>${aperta ? '▾' : '▸'} <strong>${esc(x.causale)}</strong>${x.altreGrafie.length ? ` <span class="hint">(scritta anche: ${esc(x.altreGrafie.join(' / '))})</span>` : ''}</td>
              <td><strong>${mm2hm(x.totMin)}</strong></td>
              <td>${x.giorni}</td>
              <td>${x.avvisi ? `<span class="dt-cella dt-senzadata" style="padding:1px 6px">⚠ ${x.avvisi}</span>` : ''}</td>
            </tr>${dettaglio}`;
        }).join('') || '<tr><td colspan="4" class="empty">Nessuna attività nel periodo.</td></tr>'}</tbody>
      </table>
    </div>
    <h4 style="margin:14px 0 6px">Ore sindacali e sciopero</h4>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Voce</th><th>Ore</th><th>Giornate</th></tr></thead>
        <tbody>${sindacali.map((x) => {
          const aperta = contAperte.has(`sind|${x.causale}`);
          const righe = aperta ? x.righe.map((r) => `<tr class="ct-riga" data-id="${r.id}" style="background:var(--bg-soft, #fafafa);cursor:pointer">
              <td style="padding-left:22px">${contTutti ? `<span class="hint">${esc(r.dipendente)}</span> · ` : ''}${dataIt(r.data)}
                <span class="hint">${esc(r.note || '')}</span></td>
              <td><strong>${mm2hm(r.ore_min)}</strong></td><td></td></tr>`).join('') : '';
          return `<tr class="ct-sind" data-c="${esc(x.causale)}" style="cursor:pointer">
              <td>${x.righe.length ? (aperta ? '▾' : '▸') : '·'} <strong>${esc(x.etichetta)}</strong><br><span class="hint">${esc(x.nota)}</span></td>
              <td><strong>${mm2hm(x.totMin)}</strong></td><td>${x.giorni}</td></tr>${righe}`;
        }).join('')}</tbody>
      </table>
    </div>
    <p class="hint">Sono <strong>assenze</strong>, non dettaglio delle ore lavorate: si contano a parte, dalle righe di banca ore del periodo scelto.
      Si registrano come movimento con la loro causale, oppure scrivendo «Sciopero» nella nota della giornata (con la giornata intera
      il movimento si crea da solo). Il contatore delle 12 ore di assemblea dell'anno formativo è nella scheda Ferie e permessi.
      ⚠️ Un <strong>incontro della RSU con la Presidenza</strong> non è assemblea: se l’ha chiesto la RSU è «Permesso sindacale RSU»,
      se l’ha convocato l’ente è orario di lavoro («Riunione»).</p>
    <h4 style="margin:14px 0 6px">Incontri RSU con la Presidenza</h4>
    ${incontri.righe.length ? `<p style="margin:0 0 6px"><strong>${incontri.righe.length}</strong> incontr${incontri.righe.length === 1 ? 'o' : 'i'},
      <strong>${mm2hm(incontri.totMin)}</strong>${incontri.perChi.length ? ' — ' + incontri.perChi.map((x) =>
        `${esc(x.chi)}: ${x.n} (${mm2hm(x.totMin)})`).join(' · ') : ''}</p>` : ''}
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Data</th><th>Ore</th><th>Chi l’ha voluto</th><th>Note</th></tr></thead>
        <tbody>${incontri.righe.map((r) => `<tr class="ct-riga" data-id="${r.id}" style="cursor:pointer">
            <td>${contTutti ? `<span class="hint">${esc(r.dipendente)}</span><br>` : ''}${dataIt(r.data)}</td>
            <td><strong>${mm2hm(r.ore_min)}</strong></td>
            <td${r.causale === 'Riunione sindacale' ? ' style="color:#a01f00"' : ''}>${esc(r.chi)}</td>
            <td><span class="hint">${esc(r.note || '')}</span></td></tr>`).join('')
          || '<tr><td colspan="4" class="empty">Nessun incontro RSU con la Presidenza nel periodo.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint">Le righe di banca ore con la spunta <strong>«🤝 Incontro RSU con la Presidenza»</strong>, comunque registrate:
      con la causale «Riunione» se l’ha convocato l’ente (orario di lavoro), «Permesso sindacale RSU» se l’ha chiesto la RSU.
      La spunta si mette nel movimento; su una riga nuova la propone l’app quando la nota parla di RSU e Presidenza.
      Un clic sulla riga la apre.</p>
    ${perProgetto.length ? `<h4 style="margin:14px 0 6px">Per progetto</h4>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Progetto</th><th>Ore</th><th>Righe</th></tr></thead>
        <tbody>${perProgetto.map((g) => `<tr><td>${esc(g.nome)}</td><td><strong>${mm2hm(g.totMin)}</strong></td><td>${g.righe.length}</td></tr>`).join('')}
          <tr><td class="hint">non collegate a un progetto</td><td class="hint">${mm2hm(senzaProgettoMin)}</td><td></td></tr></tbody>
      </table>
    </div>
    <p class="hint">Una riga divisa fra più progetti conta per la sua quota: la progettazione CAM 2021-22 è metà a ciascun corso CAM.
      Le stesse ore escono nella rendicontazione del progetto (Corsi e formazione → 🎯 Progetti finanziati), nella sezione delle ore dell'ufficio.</p>` : ''}
    <p class="hint" style="margin-top:8px">Il <strong>dettaglio attività</strong> dice come sono state spese ore già comprese in quelle
      lavorate: non si somma al totale e non tocca la banca ore. Comprende tutto lo storico registrato da Access (dal 2016).
      Clic su un'attività per vedere le giornate, su una giornata per correggerla. Le righe «da guardare» sono anomalie
      dello storico — un possibile doppione, più ore di dettaglio che ore lavorate, spunte «pagata/recuperata» che al
      dettaglio non servono: <strong>l'app le segnala e non le corregge</strong>, decidi tu.</p>`;

  const ricarica = () => renderContatori();
  $('#ct-da').addEventListener('change', (e) => { contDa = soloData(e.target.value, contDa); ricarica(); });
  $('#ct-a').addEventListener('change', (e) => { contA = soloData(e.target.value, contA); ricarica(); });
  $('#ct-scorc').addEventListener('click', (e) => {
    const b = e.target.closest('[data-da]');
    if (b) { contDa = soloData(b.dataset.da, contDa); contA = soloData(b.dataset.a, contA); ricarica(); }
  });
  $('#ct-tutti').addEventListener('change', (e) => { contTutti = e.target.checked; ricarica(); });
  $('#ct-nuovo').addEventListener('click', () => formMovimento(null, 'Riunione'));
  host.querySelectorAll('tr.ct-sind').forEach((tr) => tr.addEventListener('click', () => {
    const k = `sind|${tr.dataset.c}`;
    if (contAperte.has(k)) contAperte.delete(k); else contAperte.add(k);
    ricarica();
  }));
  host.querySelectorAll('tr.ct-att').forEach((tr) => tr.addEventListener('click', () => {
    const c = attivita[Number(tr.dataset.i)].causale;
    if (contAperte.has(c)) contAperte.delete(c); else contAperte.add(c);
    ricarica();
  }));
  host.querySelectorAll('tr.ct-riga').forEach((tr) => tr.addEventListener('click', async () => {
    const { data: e, error } = await sb.from('s_presenze_extra').select('*').eq('id', Number(tr.dataset.id)).single();
    if (error || !e) return toast('Non sono riuscito ad aprire la riga.', 'err');
    formMovimento(e);
  }));
  const chi = contTutti ? 'tutti i dipendenti' : dipendente;
  const nomeBase = `contatori-attivita_${contTutti ? 'tutti' : dipFile(dipendente)}_${contDa}_${contA}`;
  $('#ct-csv').addEventListener('click', async () => {
    const { csvContatori } = await import('./presenze-doc.js');
    scaricaFile(new Blob([csvContatori(attivita, { tutti: contTutti })], { type: 'text/csv;charset=utf-8' }), `${nomeBase}.csv`);
  });
  $('#ct-pdf').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true, 'Preparo il PDF…');
    try {
      const { pdfContatori } = await import('./presenze-doc.js');
      const byte = await pdfContatori({ chi, da: contDa, a: contA, attivita, tutti: contTutti });
      scaricaFile(new Blob([byte], { type: 'application/pdf' }), `${nomeBase}.pdf`);
    } catch (e) { toast(e.message, 'err'); }
    finally { attendi(btn, false); }
  });
}

function scaricaFile(blob, nome) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = nome; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ══════════ scheda BANCA ORE ══════════ */

async function renderBanca(hostArg) {
  const host = hostArg || $('#pz-corpo');
  host.innerHTML = '<p class="empty">Un istante…</p>';
  const anno = Number(cursore.slice(0, 4));
  let q = sb.from('s_presenze_extra').select('*').eq('dipendente', dipendente).order('data', { ascending: false }).order('id', { ascending: false });
  if (filtroBanca === 'aperte') q = q.eq('chiuso', false);
  if (filtroBanca === 'anno') q = q.gte('data', `${anno}-01-01`).lte('data', `${anno}-12-31`);
  if (filtroBanca === 'tutte') q = q.limit(400);
  const { data: righe, error: errMov } = await q;
  const movimenti = righe || [];

  const { data: aperteTutte, error: errBanca } = await sb.from('s_presenze_extra').select('causale, ore_min, pagato')
    .eq('dipendente', dipendente).eq('chiuso', false);
  /* saldo e movimenti su un elenco non letto sarebbero numeri falsi (26/09/2026) */
  if (errMov || errBanca) {
    host.innerHTML = '<p class="empty">⚠ Non sono riuscito a leggere la banca ore: nessun saldo calcolato. Riprova.</p>';
    return;
  }
  /* LA BANCA ORE È UN CONTO SOLO (regola dell'utente, 03/09/2026):
     le ore supplementari NON pagate sono il versamento, i recuperi il
     prelievo, il saldo è la differenza. Le supplementari segnate pagate
     non vanno recuperate: restano solo in attesa di chiusura. */
  const saldoDi = calcolaBanca(aperteTutte || []);

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <span class="dt-cella ${saldoDi.saldo > 0 ? 'dt-senzadata' : 'dt-ok'}" style="padding:4px 10px">
        ⏱ Banca ore: <strong>${mm2hm(saldoDi.saldo)}</strong> da recuperare
        <span class="hint">(${mm2hm(saldoDi.supplementari)} supplementari − ${mm2hm(saldoDi.recuperi)} recuperi)</span></span>
      ${saldoDi.pagate ? `<span class="dt-cella dt-ok" style="padding:4px 10px">💶 ${mm2hm(saldoDi.pagate)} supplementari da pagare/pagate (ordinario, fuori banca ore)</span>` : ''}
      ${Object.entries(saldoDi.altre).map(([c, m]) =>
        `<span class="dt-cella dt-senzadata" style="padding:4px 10px">${esc(c)}: <strong>${mm2hm(m)}</strong> aperte</span>`).join('')}
    </div>
    <div class="dt-barra">
      <div class="seg" id="pz-fb">
        ${[['aperte', 'Aperte'], ['anno', `Anno ${anno}`], ['tutte', 'Ultime 400']].map(([v, l]) =>
          `<button class="seg-btn ${filtroBanca === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
      <button class="btn btn-primary btn-sm" id="pz-mov">+ Registra movimento</button>
    </div>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Data</th><th>Causale</th><th>Ore</th><th>Stato</th><th>Note</th></tr></thead>
        <tbody>${movimenti.map((e) => `<tr data-id="${e.id}">
          <td>${dataIt(e.data)}</td>
          <td>${esc(e.causale)}</td>
          <td><strong>${mm2hm(e.ore_min)}</strong></td>
          <td>${famigliaCausale(e.causale) === 'dettaglio'
            ? `<span class="hint" title="Dettaglio attività: ore già comprese in quelle lavorate, non si sommano e non toccano la banca ore">📊 dettaglio attività</span>${e.pagato || e.recuperato ? ' <span class="hint">(spunte dallo storico)</span>' : ''}`
            : `${e.chiuso ? '<span class="dt-cella dt-ok" style="padding:1px 6px">chiusa</span>' : '<span class="dt-cella dt-senzadata" style="padding:1px 6px">APERTA</span>'}
            ${/suppl|straord/i.test(e.causale || '')
              ? (e.pagato ? ' <span class="hint">💶 da pagare</span>'
                : e.recuperato ? ` <span class="hint">↩ recuperata${e.recuperato_il ? ' il ' + dataIt(e.recuperato_il) : ''}</span>`
                : ' <span class="hint">⏳ da recuperare</span>')
              : `${e.pagato ? ' 💶' : ''}${e.recuperato ? ` ↩${e.recuperato_il ? ' ' + dataIt(e.recuperato_il) : ''}` : ''}`}`}</td>
          <td class="hint">${esc(e.note || '')}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="empty">Nessun movimento con questo filtro.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:8px">Due binari: la supplementare <strong>da recuperare</strong> va in banca ore, quella
      <strong>da pagare/pagata</strong> sta nel circuito ordinario (busta paga). Il recupero preleva
      dalla banca ore e <strong>non scala i permessi del contratto</strong> (quelli sono la causale
      «Permesso»). Saldo banca ore = supplementari da recuperare − recuperi. Una partita si CHIUDE
      quando è saldata. Storico Access dal 2009 importato.</p>`;

  $('#pz-fb').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { filtroBanca = b.dataset.val; renderBanca(); }
  });
  $('#pz-mov').addEventListener('click', () => formMovimento(null));
  host.querySelectorAll('tbody tr[data-id]').forEach((tr) =>
    tr.addEventListener('click', () => formMovimento(movimenti.find((e) => e.id === Number(tr.dataset.id)))));
}

async function formMovimento(e, causaleProposta, proposta) {
  /* tendina VERA delle causali: quelle di base più tutte quelle già usate
     nello storico (i progetti SPISAL/CAM, GSuite, 104/92…), con in fondo
     «Altra causale…» per il testo libero (regola delle maschere: la
     tendina si deve aprire e mostrare le voci, non un datalist muto) */
  const { data: usate } = await sb.from('s_presenze_extra').select('causale').limit(3000);
  const altre = [...new Set((usate || []).map((r) => r.causale).filter(Boolean))]
    .filter((c) => !CAUSALI_BASE.includes(c)).sort((a, b) => a.localeCompare(b));
  const causali = [...CAUSALI_BASE, ...altre];
  const corrente = e?.causale || causaleProposta || 'Ore supplementari';
  const inLista = causali.includes(corrente);
  /* i progetti a cui collegare il dettaglio (02/10/2026): una riga può
     servire a più progetti, e allora le ore si dividono in parti uguali
     (la progettazione CAM 2021-22, metà a ciascun corso CAM) */
  const [{ data: progetti }, { data: collegati }] = await Promise.all([
    sb.from('s_progetti_formativi').select('id, titolo, desc_breve, stato, anno_sanzioni').order('id', { ascending: false }),
    e ? sb.from('s_presenze_extra_progetti').select('progetto_id').eq('extra_id', e.id) : Promise.resolve({ data: [] }),
  ]);
  const scelti = new Set((collegati || []).map((x) => x.progetto_id));
  const nomeProgetto = (x) => `${x.desc_breve || x.titolo}${x.anno_sanzioni ? ` · sanzioni ${x.anno_sanzioni}` : ''}${x.stato === 'chiuso' ? ' · chiuso' : ''}`;

  apriDrawer(e ? `Movimento del ${dataIt(e.data)}` : 'Registra movimento banca ore', '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Data *</label><input type="date" id="mv-data" value="${e ? e.data : (proposta?.data || oggiIso())}"></div>
      <div class="field"><label>Ore (hh:mm) *</label><input id="mv-ore" placeholder="01:30" value="${e ? mm2hm(e.ore_min).padStart(5, '0') : (proposta?.ore_min ? mm2hm(proposta.ore_min).padStart(5, '0') : '')}"></div>
    </div>
    <div class="field"><label>Causale *</label>
      <select id="mv-causale-sel">
        ${causali.map((c) => `<option value="${esc(c)}" ${c === corrente ? 'selected' : ''}>${esc(VOCE_CAUSALE[c] || c)}</option>`).join('')}
        <option value="__altra__" ${!inLista ? 'selected' : ''}>Altra causale…</option>
      </select></div>
    <div class="field ${inLista ? 'hidden' : ''}" id="mv-causale-libera-box"><label>Causale (testo libero)</label>
      <input id="mv-causale-libera" value="${inLista ? '' : esc(corrente)}" placeholder="es. Progettazione SPISAL (2027 …)"></div>
    <div class="field"><label>Note</label><input id="mv-note" value="${esc(e?.note || '')}"></div>
    <label id="mv-incontro-box" style="display:flex;gap:6px;align-items:center;margin-top:2px;cursor:pointer">
      <input type="checkbox" id="mv-incontro" ${e?.incontro_rsu ? 'checked' : ''} style="width:auto;margin:0">
      🤝 Incontro RSU con la Presidenza <span class="hint">— compare nella tabella a parte dei contatori</span></label>
    <!-- La SCELTA (concordata col Direttore: si recupera o si paga) e il FATTO (è stata
         recuperata) sono due cose diverse: prima erano tre spunte in fila, e «Recuperata»
         veniva letta come «si recupera» (movimento del 07/09/2026). -->
    <div id="mv-compensa-box" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px">
      <!-- la SCELTA DEL LAVORATORE, sempre una delle due (utente, 24/09/2026) -->
      <div class="field"><label>Scelta del lavoratore</label>
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:600">
          <input type="radio" name="mv-modo" value="recupero" ${e?.pagato ? '' : 'checked'} style="width:auto;margin:0"> Da recuperare <span class="hint" style="font-weight:400">— alimenta la banca ore</span></label>
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:600;margin-top:3px">
          <input type="radio" name="mv-modo" value="paga" ${e?.pagato ? 'checked' : ''} style="width:auto;margin:0"> Da pagare <span class="hint" style="font-weight:400">— in busta paga</span></label></div>
      <div class="field" id="mv-recu-box"><label style="display:flex;gap:6px;align-items:center;cursor:pointer">
          <input type="checkbox" id="mv-recu" ${e?.recuperato ? 'checked' : ''} style="width:auto;margin:0"> Già recuperata il</label>
        <input type="date" id="mv-recdata" value="${e?.recuperato_il || ''}"></div>
    </div>
    <div id="mv-dett-box" class="hint" style="display:none;margin-top:6px;padding:8px 10px;border-left:3px solid var(--arancio, #e7500f);background:rgba(231,80,15,.06)">
      📊 <strong>Dettaglio attività</strong>: dice come sono state spese ore <strong>già comprese</strong> in quelle lavorate
      (riunione, formazione, progetto…). Non si somma, non tocca la banca ore e non va chiusa: serve ai contatori.
      Metti <strong>tutte</strong> le ore spese sull'attività, anche quelle oltre l'orario; quelle in più registrale
      <strong>anche</strong> come «Ore supplementari», che dicono come vengono compensate.
      <div style="margin-top:8px"><strong>Progetto</strong> (facoltativo, per la rendicontazione) — se ne scegli più d'uno le ore si dividono in parti uguali:
        <div id="mv-prog" style="max-height:150px;overflow:auto;margin-top:4px;padding:4px 6px;background:#fff;border:1px solid #e3e3e3;border-radius:4px">
          ${(progetti || []).map((x) => `<label style="display:flex;gap:6px;align-items:flex-start;cursor:pointer;margin:2px 0;color:#333">
            <input type="checkbox" class="mv-prog-c" value="${x.id}" ${scelti.has(x.id) ? 'checked' : ''} style="width:auto;margin:2px 0 0">
            <span>${esc(nomeProgetto(x))}</span></label>`).join('') || '<span class="hint">Nessun progetto in archivio.</span>'}
        </div><span id="mv-prog-quota" class="hint"></span></div></div>
    <label id="mv-chiuso-box" style="display:flex;gap:6px;align-items:center;margin-top:6px;cursor:pointer">
      <input type="checkbox" id="mv-chiuso" ${e?.chiuso ? 'checked' : ''} style="width:auto;margin:0"> Chiusa (partita saldata)</label>
    <p class="hint" style="margin-top:6px"><strong>Da recuperare</strong> = va in banca ore finché non la recuperi;
      <strong>da pagare</strong> = circuito ordinario (busta paga), fuori dalla banca ore. «Già recuperata» si spunta
      solo quando il recupero è avvenuto, con la sua data. Il <strong>Recupero</strong> preleva dalla banca ore e non
      scala i permessi del contratto.</p>
    <div style="display:flex;gap:8px;justify-content:space-between;margin-top:12px">
      <div>${e ? '<button class="btn btn-ghost" id="mv-elimina">🗑 Elimina</button>' : ''}</div>
      <button class="btn btn-primary" id="mv-salva">Salva</button>
    </div>`);

  /* «come si compensa» vale per le ore supplementari; «già recuperata» solo se si recuperano */
  const causaleScelta = () => ($('#mv-causale-sel').value === '__altra__' ? $('#mv-causale-libera').value : $('#mv-causale-sel').value);
  const modoScelto = () => document.querySelector('input[name="mv-modo"]:checked')?.value || 'recupero';
  const aggiornaCompensa = () => {
    const suppl = /suppl|straord/i.test(causaleScelta() || '');
    const dett = !!String(causaleScelta() || '').trim() && famigliaCausale(causaleScelta()) === 'dettaglio';
    $('#mv-dett-box').style.display = dett ? 'block' : 'none';
    /* «Chiusa» vale solo per la banca ore: assenze e dettaglio non hanno partite aperte */
    const fam = String(causaleScelta() || '').trim() ? famigliaCausale(causaleScelta()) : 'banca';
    $('#mv-chiuso-box').style.display = fam === 'banca' ? 'flex' : 'none';
    $('#mv-incontro-box').style.display = CAUSALI_INCONTRO_RSU.includes(String(causaleScelta() || '').trim()) ? 'flex' : 'none';
    $('#mv-compensa-box').style.display = suppl ? 'grid' : 'none';
    $('#mv-recu-box').style.visibility = suppl && modoScelto() === 'recupero' ? 'visible' : 'hidden';
  };
  document.querySelectorAll('input[name="mv-modo"]').forEach((r) => r.addEventListener('change', aggiornaCompensa));
  /* su una riga NUOVA la spunta si propone dalla nota, finché non la tocca nessuno */
  let incontroToccato = !!e;
  $('#mv-incontro').addEventListener('change', () => { incontroToccato = true; });
  $('#mv-note').addEventListener('input', () => { if (!incontroToccato) $('#mv-incontro').checked = notaIncontroRsu($('#mv-note').value); });
  const progScelti = () => [...document.querySelectorAll('.mv-prog-c:checked')].map((c) => Number(c.value));
  const aggiornaQuota = () => {
    const n = progScelti().length;
    $('#mv-prog-quota').textContent = n > 1 ? `Le ore si dividono in ${n} parti uguali, una per progetto.` : '';
  };
  document.querySelectorAll('.mv-prog-c').forEach((c) => c.addEventListener('change', aggiornaQuota));
  aggiornaQuota();
  /* riga nuova: si propongono i progetti dell'ultima riga con la stessa causale */
  const proponiProgetti = async () => {
    if (e) return;
    const c = String(causaleScelta() || '').trim();
    if (!c || famigliaCausale(c) !== 'dettaglio') return;
    const { data: ultima } = await sb.from('s_presenze_extra').select('id').eq('causale', c).order('data', { ascending: false }).limit(1);
    if (!ultima?.length) return;
    const { data: lk } = await sb.from('s_presenze_extra_progetti').select('progetto_id').eq('extra_id', ultima[0].id);
    const ids = new Set((lk || []).map((x) => x.progetto_id));
    document.querySelectorAll('.mv-prog-c').forEach((cb) => { cb.checked = ids.has(Number(cb.value)); });
    aggiornaQuota();
  };
  proponiProgetti();
  $('#mv-causale-libera').addEventListener('input', aggiornaCompensa);
  $('#mv-recdata').addEventListener('change', () => { if ($('#mv-recdata').value) $('#mv-recu').checked = true; });
  aggiornaCompensa();

  $('#mv-causale-sel').addEventListener('change', () => {
    $('#mv-causale-libera-box').classList.toggle('hidden', $('#mv-causale-sel').value !== '__altra__');
    aggiornaCompensa();
    proponiProgetti();
  });
  $('#mv-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const oreMin = hm2min($('#mv-ore').value.trim());
    const sel = $('#mv-causale-sel').value;
    const causale = (sel === '__altra__' ? $('#mv-causale-libera').value : sel).trim();
    if (!$('#mv-data').value || oreMin == null || !causale) return toast('Servono data, ore (hh:mm) e causale.', 'err');
    const suppl = /suppl|straord/i.test(causale);
    const pagato = suppl ? modoScelto() === 'paga' : !!e?.pagato;
    const recuperato = suppl && !pagato ? $('#mv-recu').checked : !!e?.recuperato && !suppl;
    const recuperatoIl = recuperato ? ($('#mv-recdata').value || null) : (suppl ? null : e?.recuperato_il || null);
    /* «recuperata» è un fatto: senza la data del recupero non si registra */
    if (suppl && recuperato && !recuperatoIl) return toast('Per segnarla «già recuperata» serve la data del recupero. Se è ancora da recuperare, togli la spunta.', 'err');
    const incontroRsu = CAUSALI_INCONTRO_RSU.includes(causale) && $('#mv-incontro').checked;
    if (causale === 'Riunione sindacale' && (incontroRsu || sembraIncontroRsu($('#mv-note').value)) && !confirm(AVVISO_ASSEMBLEA_RSU)) return;
    const festaMv = CAUSALI_NON_SU_FESTIVO.includes(causale) ? festivoDi($('#mv-data').value) : null;
    if (festaMv && !confirm(`Il ${dataIt($('#mv-data').value)} è festivo (${festaMv}): in busta paga è una festività goduta, non «${causale}». Registro lo stesso?`)) return;
    attendi(btn, true);
    const dati = {
      /* la riga resta della persona di cui è: dai contatori con «tutti i
         dipendenti» si apre anche quella di un altro (02/10/2026) */
      dipendente: e?.dipendente || dipendente, data: $('#mv-data').value, causale, ore_min: oreMin,
      note: $('#mv-note').value.trim() || null,
      incontro_rsu: incontroRsu,
      /* il dettaglio non ha partite aperte: si salva sempre chiuso, così non
         compare mai fra i «conteggi aperti» della banca ore */
      pagato, recuperato, chiuso: famigliaCausale(causale) !== 'banca' ? true : $('#mv-chiuso').checked,
      recuperato_il: recuperatoIl,
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    };
    const { data: salvata, error } = e
      ? await sb.from('s_presenze_extra').update(dati).eq('id', e.id).select('id').single()
      : await sb.from('s_presenze_extra').insert(dati).select('id').single();
    if (error) { attendi(btn, false); return toast('Salvataggio non riuscito: ' + error.message, 'err'); }
    /* collegamenti ai progetti: si riscrivono interi; fuori dal dettaglio non ce ne sono */
    const ids = famigliaCausale(causale) === 'dettaglio' ? progScelti() : [];
    const { error: errDel } = await sb.from('s_presenze_extra_progetti').delete().eq('extra_id', salvata.id);
    let errLink = errDel;
    if (!errDel && ids.length) {
      const quota = Math.floor(10000 / ids.length) / 10000;
      ({ error: errLink } = await sb.from('s_presenze_extra_progetti')
        .insert(ids.map((progetto_id) => ({ extra_id: salvata.id, progetto_id, quota, creato_da: state.email }))));
    }
    attendi(btn, false);
    if (errLink) return toast('Movimento salvato, ma il collegamento ai progetti non è riuscito: riaprilo e risalva. ' + errLink.message, 'err');
    toast('Movimento registrato.', 'ok');
    chiudiDrawer();
    (tab === 'contatori' ? renderContatori : tab === 'mese' ? renderMese : renderBanca)();
  });
  $('#mv-elimina')?.addEventListener('click', async () => {
    if (!confirm('Elimino questo movimento?')) return;
    const { error } = await sb.from('s_presenze_extra').delete().eq('id', e.id);
    if (error) return toast(error.message, 'err');
    toast('Movimento eliminato.', 'ok');
    chiudiDrawer();
    (tab === 'contatori' ? renderContatori : tab === 'mese' ? renderMese : renderBanca)();
  });
}

/* ══════════ scheda FERIE E PERMESSI ══════════ */

let richieste = [];

async function renderFerie(hostArg) {
  /* IL DIRETTORE NON HA LE SCHEDE (22/10/2026): per lui la lista sta direttamente in #presenze-host,
     e ogni ridisegno senza argomento (dopo Approva, Respingi, il filtro) cercava #pz-corpo, non lo
     trovava e si fermava con «host is null». Il visto era già salvato, il Direttore vedeva l'errore
     coi pulsanti ancora attivi e premeva di nuovo: tre moduli col visto per la richiesta n° 17. */
  const host = hostArg || $('#pz-corpo') || (state.soloDirettore ? $('#presenze-host') : null);
  if (!host) return;
  host.innerHTML = '<p class="empty">Un istante…</p>';
  const { data, error: errFer } = await sb.from('s_ferie_richieste').select('*').order('id', { ascending: false });
  if (errFer) { host.innerHTML = '<p class="empty">⚠ Non sono riuscito a leggere le richieste di ferie e permessi. Riprova.</p>'; return; }
  richieste = data || [];
  const lista = (filtroFerie === 'aperte')
    ? richieste.filter((r) => ['da_richiedere', 'richiesta'].includes(r.aut_stato))
    : richieste;

  /* Ore sindacali consumate nell'anno in corso dal dipendente selezionato, sui
     DUE monti separati: permessi RSU e permessi sindacali. Si contano dalle
     righe VERE di banca ore, non dalle richieste: una richiesta approvata ma
     non ancora generata non ha scalato niente. ⚠️ Non c'è un tetto annuo perché
     i monti contrattuali non sono agli atti: si mostra il consumato, non il
     residuo (vedi scadenze_ufficio). */
  const annoOra = new Date().getFullYear();
  /* i monti sindacali si contano sull'ANNO FORMATIVO (art. 17 A c.3: «8 ore mensili in media per anno
     formativo»; 17 B: 12 ore annue, anno formativo per scelta dell'utente), le visite mediche sull'anno
     solare: si legge l'intervallo che copre tutti e due e si filtra qui (27/11/2026) */
  const af = annoFormativo(oggiIso(), conf.presenze_assemblea_inizio_anno || '09-01');
  const tutteSindacali = MONTI_SINDACALI.flatMap(causaliDelMonte);
  const leggiDa = af.da < `${annoOra}-01-01` ? af.da : `${annoOra}-01-01`;
  const leggiA = af.a > `${annoOra}-12-31` ? af.a : `${annoOra}-12-31`;
  const { data: righeSind, error: errSind } = await sb.from('s_presenze_extra')
    .select('data, causale, ore_min')
    .eq('dipendente', dipendente)
    .in('causale', [...tutteSindacali, CAUSALE_VISITA])
    .gte('data', leggiDa).lte('data', leggiA);
  if (errSind) toast("Non sono riuscito a leggere le ore sindacali usate nell'anno: il riepilogo non compare.", 'err');
  const righeVisite = (righeSind || []).filter((x) => x.data >= `${annoOra}-01-01` && x.data <= `${annoOra}-12-31`);
  const perMonte = MONTI_SINDACALI.map((m) => {
    const cs = causaliDelMonte(m);
    const righe = (righeSind || []).filter((x) => cs.includes(x.causale) && x.data >= af.da && x.data <= af.a);
    const dettaglio = {};
    for (const x of righe) dettaglio[x.causale] = (dettaglio[x.causale] || 0) + (x.ore_min || 0);
    return { monte: m, tot: righe.reduce((s, x) => s + (x.ore_min || 0), 0), dettaglio };
  }).filter((x) => x.tot > 0);
  /* le visite mediche: un contatore suo di 18 ore l'anno, in proporzione al part-time (art. 45 c.4, 22/10/2026) */
  let visite = null;
  if (!errSind && !state.soloDirettore) {
    const { data: orari, error: errO } = await sb.from('s_presenze_orari').select('*').eq('dipendente', dipendente);
    if (!errO) visite = contatoreVisite(righeVisite, annoOra, null, tettoVisite(orarioValido(orari || [], oggiIso())));
  }

  /* l'assemblea sindacale: 12 ore per anno formativo, dal database (02/11/2026) */
  const assemblea = state.soloDirettore ? null : await leggiAssemblea(dipendente, oggiIso());
  if (!state.soloDirettore && !assemblea) toast("Non sono riuscito a leggere le ore di assemblea sindacale: il contatore non compare.", 'err');

  /* i SALDI (02/10/2026): solo per la segreteria — il Direttore qui vede le
     richieste da autorizzare, e le tabelle delle presenze non le legge */
  const saldi = state.soloDirettore ? '' : await riquadroSaldi(saldiAl ? Number(saldiAl.slice(0, 4)) : annoOra, saldiAl);

  host.innerHTML = `
    ${saldi}
    ${perMonte.length ? `<div class="dt-quadro" style="margin-bottom:10px">
      ${perMonte.map((x) => `<div class="dt-quadro-riga">
        <span class="dt-quadro-req">${esc(etichettaMonte(x.monte))} usati nell’anno formativo ${esc(af.etichetta)}</span>
        <span class="dt-cella"><strong>${mm2hm(x.tot)}</strong></span></div>
        ${Object.keys(x.dettaglio).length > 1 ? `<p class="hint" style="margin:2px 0 6px">${
          Object.entries(x.dettaglio).map(([c, m]) => `${esc(c)}: ${mm2hm(m)}`).join(' · ')}</p>` : ''}`).join('')}
      <p class="hint" style="margin:4px 0 0">Ore di ${esc(dipendente)} dal ${dataIt(af.da)} al ${dataIt(af.a)}, contate dalle righe di banca ore.
        I <strong>permessi RSU</strong> (mandato della RSU, art. 17 A: riunioni della RSU e incontri con la Presidenza
        <em>chiesti dalla RSU</em>) e l’<strong>assemblea dei lavoratori</strong> (art. 17 B, causale «Riunione sindacale»)
        sono due monti distinti, e nessuno dei due scala i permessi retribuiti del contratto. Un incontro con la RSU
        <em>convocato dall’ente</em> è orario di lavoro: causale «Riunione», non sta su nessuno dei due.</p>
      ${conf.presenze_rsu_ore_mensili_indicative ? `<p class="hint" style="margin:4px 0 0">
        <strong>Riferimento indicativo</strong>: ${esc(conf.presenze_rsu_ore_mensili_indicative)} ore al mese in media
        per anno formativo per ogni componente (art. 17 A c.3) — ${af.mesi} mes${af.mesi === 1 ? 'e' : 'i'} dell’anno formativo
        farebbero <strong>~${mm2hm(Number(conf.presenze_rsu_ore_mensili_indicative) * 60 * af.mesi)}</strong>.
        ⚠️ <strong>Non è un tetto</strong>: le ore possono essere aumentate e si possono usare quelle non
        utilizzate dagli altri RSU — il monte è del gruppo, non della persona. Per questo qui non compare
        nessun «residuo»: sarebbe un numero falso.</p>` : ''}
    </div>` : ''}
    ${visite ? `<div class="dt-quadro" style="margin-bottom:10px"><div class="dt-quadro-riga">
        <span class="dt-quadro-req">Visite mediche nel ${annoOra} (art. 45 c.4)</span>
        <span class="dt-cella ${visite.residuoMin ? '' : 'dt-scaduto'}"><strong>${mm2hm(visite.usateMin)}</strong> usate su ${mm2hm(visite.tettoMin)} · ne restano <strong>${mm2hm(visite.residuoMin)}</strong></span></div>
      <p class="hint" style="margin:2px 0 0">Ore di ${esc(dipendente)} con la causale «${CAUSALE_VISITA}» in banca ore. Contatore a parte:
        non scala ferie, permessi né banca ore. Tetto dell'anno: ${esc(testoTetto(visite))}. Oltre il tetto la richiesta passa lo stesso,
        e le ore in più vanno a recupero.</p></div>` : ''}
    ${assemblea ? `<div class="dt-quadro" style="margin-bottom:10px"><div class="dt-quadro-riga">
        <span class="dt-quadro-req">Assemblea sindacale, anno formativo ${esc(assemblea.anno)} (art. 17 B)</span>
        <span class="dt-cella ${assemblea.residuo_min ? '' : 'dt-scaduto'}"><strong>${mm2hm(assemblea.usate_min + assemblea.comunicate_min)}</strong> su ${mm2hm(assemblea.tetto_min)} · ne restano <strong>${mm2hm(assemblea.residuo_min)}</strong></span></div>
      <p class="hint" style="margin:2px 0 0">Ore di ${esc(dipendente)} con la causale «Riunione sindacale» dal ${dataIt(assemblea.anno_da)} al ${dataIt(assemblea.anno_a)}${assemblea.comunicate_min
        ? `, di cui ${mm2hm(assemblea.comunicate_min)} comunicate e non ancora in banca ore` : ''}. Retribuite fino a 12 ore l'anno formativo;
        l'assemblea è già autorizzata, il lavoratore comunica solo se partecipa. Contatore nel database (s_assemblea_ore).</p></div>` : ''}
    <div class="dt-barra">
      <div class="seg" id="fe-f">
        ${[['aperte', 'In attesa'], ['tutte', 'Tutte']].map(([v, l]) =>
          `<button class="seg-btn ${filtroFerie === v ? 'is-active' : ''}" data-val="${v}">${l}</button>`).join('')}
      </div>
      ${state.soloDirettore ? '' : '<span style="display:flex;gap:8px"><button class="btn btn-ghost btn-sm" id="fe-piano">🗓 Piano ferie</button><button class="btn btn-primary btn-sm" id="fe-nuova">+ Nuova richiesta</button></span>'}
    </div>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>N°</th><th>Dipendente</th><th>Tipo</th><th>Periodo</th><th>Ore</th><th>Nulla osta</th></tr></thead>
        <tbody>${lista.map((r) => {
          const [cA, lA] = statoAut(r);
          return `<tr data-id="${r.id}">
            <td>${r.id}</td>
            <td>${esc(r.dipendente)}</td>
            <td>${esc(etichettaTipo(r.tipo))}${eSuppl(r) && r.compenso ? `<span class="cell-sub">${r.compenso === 'paga' ? '💶 da pagare' : '⏳ da recuperare'}</span>` : ''}</td>
            <td>${dataIt(r.data_inizio)}${r.data_fine && r.data_fine !== r.data_inizio ? ' → ' + dataIt(r.data_fine) : ''}</td>
            <td>${r.ore ?? '—'}</td>
            <td><span class="dt-cella ${cA}" style="padding:2px 8px">${esc(lA)}</span>${r.aut_modalita === 'cartacea' ? ' ✍️' : ''}</td>
          </tr>`;
        }).join('') || '<tr><td colspan="6" class="empty">Nessuna richiesta.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="hint" style="margin-top:8px">Per ogni richiesta si sceglie la strada: nulla osta
      <strong>dall'app</strong> (mail al Direttore con «Autorizza dall'app», visto registrato e modulo
      depositato in richieste_ferie_permessi/) oppure <strong>giro cartaceo</strong> con la sola
      registrazione dell'esito. A richiesta approvata si possono generare in automatico le righe
      di presenza e banca ore dei giorni.</p>`;

  $('#fe-f').addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (b) { filtroFerie = b.dataset.val; renderFerie(); }
  });
  $('#fe-nuova')?.addEventListener('click', formRichiesta);
  $('#fe-piano')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; attendi(b, true);
    try {
      const { apriPianoFerie } = await import('./piano-ferie.js');
      await apriPianoFerie({ dipendente, leggiTutte, firmaDipendente, dopo: renderFerie });
    } catch (x) { toast(x.message, 'err'); } finally { attendi(b, false); }
  });
  $('#fe-spettanze')?.addEventListener('click', () => formSpettanze(annoOra));
  $('#fe-busta')?.addEventListener('click', formBusta);
  /* la data si applica dopo una pausa: scrivendola a mano ogni cifra è già un «change» */
  let attesaData = null;
  $('#fe-al')?.addEventListener('change', (e) => {
    clearTimeout(attesaData);
    const v = e.target.value;
    attesaData = setTimeout(() => {
      if (!$('#fe-al') || (v && !(soloData(v, '') >= '2009-01-01'))) return;
      saldiAl = v; renderFerie();
    }, 800);
  });
  $('#fe-al-mese')?.addEventListener('click', () => {
    const [a, m] = oggiIso().split('-').map(Number);
    saldiAl = new Date(Date.UTC(a, m - 1, 0)).toISOString().slice(0, 10); renderFerie();
  });
  $('#fe-al-oggi')?.addEventListener('click', () => { saldiAl = ''; renderFerie(); });
  host.querySelectorAll('tbody tr[data-id]').forEach((tr) =>
    tr.addEventListener('click', () => apriRichiesta(Number(tr.dataset.id))));
}

/* ══════════ SALDI di banca ore, ferie e permessi ══════════
   Chiesto dall'utente il 02/10/2026: «avere un'idea del saldo banca ore,
   quello di ferie permessi». La banca ore si calcola come nella sua scheda;
   per ferie e permessi le ore spettanti si scrivono dalla busta paga
   (s_presenze_spettanze), il goduto si conta dalle righe vere. */
async function riquadroSaldi(anno, al = '') {
  const barra = `<div class="sal-data"><label for="fe-al">Saldi al</label>
      <input type="date" id="fe-al" value="${esc(al || oggiIso())}" min="2009-01-01">
      <button class="btn btn-ghost btn-sm" id="fe-al-mese">Fine mese scorso</button>
      ${al ? '<button class="btn btn-ghost btn-sm" id="fe-al-oggi">Torna a oggi</button>' : ''}
      ${al ? `<span class="hint">Situazione al <strong>${dataIt(al)}</strong>: quello che è registrato dopo non è tolto.</span>` : ''}</div>`;
  const quando = al ? `al ${dataIt(al)}` : 'a oggi';
  let spettanze; let righe; let bancaTutte; let aperte; let inArrivo; let orari; let busta;
  try {
    const [r1, r3, r4, r5, r6] = await Promise.all([
      sb.from('s_presenze_spettanze').select('*').eq('dipendente', dipendente),
      sb.from('s_presenze_extra').select('causale, ore_min, pagato').eq('dipendente', dipendente).eq('chiuso', false),
      sb.from('s_ferie_richieste').select('tipo, monte, ore, data_inizio, righe_generate, aut_stato, non_usata_il')
        .eq('dipendente', dipendente).eq('aut_stato', 'approvata').gte('data_inizio', `${anno}-01-01`).lte('data_inizio', `${anno}-12-31`),
      sb.from('s_presenze_orari').select('*').eq('dipendente', dipendente),
      sb.from('s_presenze_busta').select('*').eq('dipendente', dipendente),
    ]);
    for (const r of [r1, r3, r4, r5, r6]) if (r.error) throw r.error;
    busta = r6.data || [];
    spettanze = r1.data || [];
    aperte = r3.data || [];
    inArrivo = (r4.data || []).filter((r) => !r.righe_generate && !r.non_usata_il);
    orari = r5.data || [];
    righe = await leggiTutte(() => sb.from('s_presenze_extra').select('data, causale, ore_min')
      .eq('dipendente', dipendente).in('causale', CAUSALI_SALDO).order('id'));
    if (al) {
      bancaTutte = await leggiTutte(() => sb.from('s_presenze_extra').select('data, causale, ore_min, pagato, chiuso, recuperato_il')
        .eq('dipendente', dipendente).or('causale.ilike.%suppl%,causale.ilike.%straord%,causale.ilike.%recupero%').lte('data', al).order('id'));
      inArrivo = inArrivo.filter((r) => r.data_inizio <= al);
    }
  } catch {
    return barra + '<p class="empty" style="margin-bottom:10px">⚠ Non sono riuscito a leggere i saldi: nessun numero calcolato. Riprova.</p>';
  }
  /* VARIANTE B «Tessere in giorni», scelta dall'utente il 02/10/2026 fra quattro
     (proposte_grafiche/2026_10_02_saldi-presenze): una tessera per monte, il
     numero grande IN GIORNI a oggi, le ore sotto in centesimi come in busta,
     una barra goduto/disponibile, il dettaglio dei conti e la fine anno in
     fondo. Totale scuro, banca ore a parte. Il «come si calcola» si apre a richiesta. */
  const banca = al ? bancaAData(bancaTutte, al) : calcolaBanca(aperte);
  const orario = orarioValido(orari, al || oggiIso());
  const misura = misuraOrario(orario);
  /* maturato a MESI CONCLUSI, come la busta: a ottobre ne sono maturati nove */
  const oggi = new Date();
  const mesiConclusi = al ? mesiConclusiAl(al) : anno < oggi.getFullYear() ? 12 : anno > oggi.getFullYear() ? 0 : oggi.getMonth();
  /* richieste approvate e non ancora registrate: il «permesso» va sulle ex festività, come in busta */
  const monteRichiesta = { ferie: 'ferie', permessi: 'ex_festivita' };
  const cent = (min) => oreCentesimi(min);
  const pct = (x, tot) => (tot > 0 ? Math.max(0, Math.min(100, (x / tot) * 100)) : 0);
  /* numero grande: giorni se c'è l'orario, altrimenti ore in centesimi */
  const grande = (min, classe = '') => {
    const g = giorniNumero(min, orario);
    return g ? `<div class="sal-big ${classe}">${g}<small>${g === '1' ? 'giorno' : 'giorni'}</small></div>`
      : `<div class="sal-big ${classe}">${cent(min)}<small>ore</small></div>`;
  };
  const brevi = (min) => { const g = giorniNumero(min, orario); return g ? `${g} g · ${cent(min)} h` : `${cent(min)} h`; };

  const monti = MONTI_SALDO.map((x) => {
    const sp = spettanze.filter((y) => y.monte === x.monte);
    const s = al ? saldoAData(sp, righe, x.monte, al) : saldoMonte(anno, sp, godutoPerAnno(righe, x.monte));
    const maturate = s.spettanza == null ? 0 : maturatoMesi(s.spettanza, mesiConclusi);   /* come la busta: 13,33 h al mese */
    const aOggi = s.spettanza == null ? null : (s.residuoIniziale ?? 0) + maturate - s.goduto;
    const attesa = inArrivo.filter((r) => monteRichiesta[r.monte] === x.monte).reduce((t, r) => t + Math.round(Number(r.ore || 0) * 60), 0);
    return { ...x, s, maturate, aOggi, attesa };
  }).filter((x) => x.s.spettanza != null || x.s.goduto || x.monte !== 'rol');   /* ROL/PAR vuoto: niente tessera */

  const tessera = (x) => {
    const { s } = x;
    if (s.spettanza == null) {
      return `<div class="sal-tes"><h4>${esc(x.nome)}</h4>
        <div class="sal-big sal-vuoto">—</div>
        <div class="sal-ore">saldo non calcolabile: manca la spettanza ${anno}</div>
        <div class="sal-dett"><span>godute nel ${anno}</span><span class="num">${cent(s.goduto)}</span></div>
        <div class="sal-fine">scrivila con «✏ Spettanze»</div></div>`;
    }
    const totBarra = s.goduto + Math.max(0, x.aOggi);
    return `<div class="sal-tes"><h4>${esc(x.nome)} · ${quando}</h4>
      ${grande(x.aOggi, x.aOggi < 0 ? 'sal-neg' : '')}
      <div class="sal-ore">${cent(x.aOggi)} h</div>
      <div class="sal-barra" title="godute ${cent(s.goduto)} h, disponibili ${quando} ${cent(x.aOggi)} h">
        <i class="sal-god" style="width:${pct(s.goduto, totBarra)}%"></i><i class="sal-disp" style="width:${pct(Math.max(0, x.aOggi), totBarra)}%"></i></div>
      <div class="sal-dett">
        <span>residuo 1° gennaio${s.residuoDa === 'anno-prima' ? ' (dal saldo ' + (anno - 1) + ')' : ''}</span><span class="num">${s.residuoIniziale == null ? '—' : cent(s.residuoIniziale)}</span>
        <span>maturate (${mesiConclusi} mes${mesiConclusi === 1 ? 'e' : 'i'})</span><span class="num">${cent(x.maturate)}</span>
        <span>godute <span class="sal-cau">${x.causali.map((c) => `«${esc(c)}»`).join(' + ')}</span></span><span class="num">−${cent(s.goduto)}</span>
        ${x.attesa ? `<span>approvate, da registrare</span><span class="num">−${cent(x.attesa)}</span>` : ''}
      </div>
      <div class="sal-fine">${al ? (s.dopo ? `registrate dopo, nel ${anno}: <b>${cent(s.dopo)} h</b>` : `niente di registrato dopo, nel ${anno}`) : `a fine anno <b>${brevi(s.saldo)}</b>`}</div>
      ${x.monte === 'ferie' && !al ? (() => {
        /* scadenze (d.lgs. 66/2003): se resta solo l'anno in corso basta la data */
        const sc = scadenzeFerie(s, anno);
        if (sc.length === 1 && sc[0].origine === anno) return `<div class="sal-scad">da godere entro il ${dataIt(sc[0].scadenza)}</div>`;
        return sc.map((z) => `<div class="sal-scad">${brevi(z.ore_min)} del ${z.origine}: entro il ${dataIt(z.scadenza)}</div>`).join('');
      })() : ''}</div>`;
  };

  const conSaldo = monti.filter((x) => x.s.spettanza != null);
  const totale = totaleSaldi(monti.map((x) => ({ nome: x.nome, saldo: x.s })), mesiConclusi);
  const colori = { ferie: 'sal-c-ferie', ex_festivita: 'sal-c-ex', rol: 'sal-c-rol' };
  const totOggi = conSaldo.reduce((t, x) => t + x.aOggi, 0);   /* anche a gennaio, con zero mesi maturati */
  const tessTot = totale && totale.nomi.length >= 2 ? `<div class="sal-tes sal-tot"><h4>Totale · ${quando}</h4>
      ${grande(totOggi)}
      <div class="sal-ore">${cent(totOggi)} h${settimaneGiorni(totOggi, orario) ? ` · ${settimaneGiorni(totOggi, orario)}` : ''}</div>
      <div class="sal-barra" title="${esc(conSaldo.map((x) => `${x.nome} ${cent(x.aOggi)} h`).join(', '))}">
        ${conSaldo.map((x) => `<i class="${colori[x.monte]}" style="width:${pct(Math.max(0, x.aOggi), conSaldo.reduce((t, y) => t + Math.max(0, y.aOggi), 0))}%"></i>`).join('')}</div>
      <div class="sal-dett">${conSaldo.map((x) => `<span><i class="sal-pall ${colori[x.monte]}"></i>${esc(x.nome)}</span><span class="num">${giorniNumero(x.aOggi, orario) ? giorniNumero(x.aOggi, orario) + ' g' : cent(x.aOggi) + ' h'}</span>`).join('')}
        ${totale.senza.length ? `<span>esclus${totale.senza.length === 1 ? 'o' : 'i'}: ${esc(totale.senza.join(', '))}</span><span class="num">manca spettanza</span>` : ''}</div>
      <div class="sal-fine">${al ? 'somma delle tessere accanto' : `a fine anno <b>${brevi(totale.saldo)}</b>`}</div></div>` : '';

  const tessBanca = `<div class="sal-tes"><h4>Banca ore${al ? ` · ${quando}` : ''}</h4>
      <div class="sal-big ${banca.saldo > 0 ? 'sal-ambra' : ''}">${mm2hm(banca.saldo)}<small>ore</small></div>
      <div class="sal-ore">${giorniNumero(banca.saldo, orario) && Math.round(banca.saldo) ? `≈ ${giorniNumero(banca.saldo, orario)} giorni` : '&nbsp;'}</div>
      <div class="sal-dett">
        <span>supplementari da recuperare</span><span class="num">${mm2hm(banca.supplementari)}</span>
        <span>recuperi</span><span class="num">−${mm2hm(banca.recuperi)}</span>
        ${banca.pagate ? `<span>supplementari ${al ? 'ancora ' : ''}da pagare</span><span class="num">${mm2hm(banca.pagate)}</span>` : ''}
      </div>
      <div class="sal-fine sal-tenue">fuori dal totale: sono ore da recuperare</div></div>`;

  const fonti = [...new Set(conSaldo.map((x) => x.s.fonte).filter(Boolean))];
  return `${barra}<div class="sal-tessere">${monti.map(tessera).join('')}${tessTot}${tessBanca}</div>
    <div class="sal-piede">
      <details class="sal-come"><summary>Come si calcola</summary>
        <p>Saldi di ${esc(dipendente)} nel ${anno}, con i monti del riquadro «Riposi» della busta paga.
          <strong>A oggi</strong> = residuo al 1° gennaio + maturato a dodicesimi dei mesi conclusi − godute;
          <strong>a fine anno</strong> = residuo + spettanza intera − godute.
          Senza una data scelta si tolgono anche le assenze già registrate fino al 31 dicembre; con «Saldi al» si contano solo quelle fino a quel giorno,
          e i mesi maturati sono quelli finiti (un fine mese si confronta con la busta di quel mese).
          Le ore sono in <strong>centesimi</strong>, come sul cedolino.
          ${misura ? `I giorni si contano sul suo orario (${GIORNI_ORARIO.filter((g) => Number(orario[`${g}_min`]) > 0).map((g) => `${g} ${mm2hm(Number(orario[`${g}_min`]))}`).join(', ')}): un giorno vale in media ${mm2hm(misura.media)} h.` : ''}
          Le spettanze si scrivono dalla busta paga: l'app non le ricava dal contratto. Il goduto si conta dalle righe registrate qui, che possono
          differire dalla busta di qualche ora (un permesso di fine mese passa sul cedolino dopo). La banca ore resta fuori dal totale.
          ${fonti.length ? `Fonte: ${esc(fonti.join(' · '))}.` : ''}</p>
      </details>
      ${misura ? '' : '<span class="sal-avviso">Per vedere i saldi in giorni scrivi l\'orario della settimana in «✏ Spettanze».</span>'}
      <button class="btn btn-ghost btn-sm" id="fe-spettanze">✏ Spettanze</button>
    </div>
    ${riquadroBusta(riscontroBusta(busta, spettanze, righe), anno)}`;
}

/* RISCONTRO CON LA BUSTA (02/10/2026): per ogni mese scritto dal cedolino, il
   «RESIDUO TOT.» e il «GODUTO A.C.» della busta accanto a quelli dell'app. */
function riquadroBusta(righeR, anno) {
  const anni = [...new Set(righeR.map((x) => x.anno))].sort((a, b) => b - a);
  const mostra = righeR.filter((x) => x.anno === anno || x.anno === anno - 1);
  const mesi = [...new Set(mostra.map((x) => `${x.anno}-${String(x.mese).padStart(2, '0')}`))].sort().reverse();
  const nomi = Object.fromEntries(MONTI_SALDO.map((m) => [m.monte, m.nome]));
  const monti = MONTI_SALDO.map((m) => m.monte).filter((m) => mostra.some((x) => x.monte === m));
  const diff = mostra.filter((x) => !x.ok);
  const cella = (x) => {
    if (!x) return '<td class="hint">—</td>';
    const testo = x.residuoBusta != null
      ? `${oreCentesimi(x.residuoBusta)}${x.residuoApp != null && Math.abs(x.diffResiduo) >= 0.6 ? ` <span class="pz-bu-diff">app ${oreCentesimi(x.residuoApp)}</span>` : ''}`
      : `godute ${oreCentesimi(x.godutoBusta)}`;
    const god = Math.abs(x.diffGoduto) >= 0.6 ? ` <span class="pz-bu-diff">godute: busta ${oreCentesimi(x.godutoBusta)}, app ${oreCentesimi(x.godutoApp)}</span>` : '';
    return `<td class="${x.ok ? 'pz-bu-ok' : 'pz-bu-no'}">${x.ok ? '✓ ' : '⚠ '}${testo}${god}</td>`;
  };
  return `<details class="pz-busta" ${diff.length ? 'open' : ''}>
    <summary><strong>Riscontro con la busta paga</strong>
      <span class="hint">${mostra.length ? (diff.length ? `⚠ ${diff.length} differenz${diff.length === 1 ? 'a' : 'e'} da guardare` : `✓ ${mesi.length} mes${mesi.length === 1 ? 'e' : 'i'} in pari`) : 'nessuna busta scritta'}${anni.length ? ` · anni ${anni.join(', ')}` : ''}</span></summary>
    ${mesi.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Mese</th>${monti.map((m) => `<th>${esc(nomi[m])} · residuo tot.</th>`).join('')}</tr></thead>
      <tbody>${mesi.map((k) => {
        const [a, m] = k.split('-').map(Number);
        return `<tr><td>${MESI[m - 1]} ${a}</td>${monti.map((mo) => cella(mostra.find((x) => x.anno === a && x.mese === m && x.monte === mo))).join('')}</tr>`;
      }).join('')}</tbody></table></div>` : ''}
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px">
      <span class="hint">Ogni mese si copiano dal riquadro «Riposi» del cedolino il <strong>GODUTO A.C.</strong> e il <strong>RESIDUO TOT.</strong>
        di ferie ed ex festività: l'app li confronta con le sue righe fino a fine mese. Una differenza vuol dire una riga sbagliata o mancante in quel mese.</span>
      <button class="btn btn-ghost btn-sm" id="fe-busta">+ Scrivi la busta del mese</button>
    </div>
  </details>`;
}

async function formBusta() {
  const oggi = new Date();
  const precedente = new Date(oggi.getFullYear(), oggi.getMonth() - 1, 1);
  const { data: gia } = await sb.from('s_presenze_busta').select('*').eq('dipendente', dipendente);
  const campi = (a, m) => MONTI_SALDO.map(({ monte, nome }) => {
    const r = (gia || []).find((x) => x.anno === a && x.mese === m && x.monte === monte);
    return `<fieldset style="border:1px solid #e3e3e3;border-radius:6px;padding:8px 10px;margin:8px 0"><legend><strong>${esc(nome)}</strong></legend>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field"><label>GODUTO A.C.</label><input id="bu-${monte}-god" placeholder="es. 130,00" value="${r ? oreCentesimi(r.goduto_ac_min) : ''}"></div>
        <div class="field"><label>RESIDUO TOT.</label><input id="bu-${monte}-res" placeholder="es. 70,64" value="${r?.residuo_tot_min != null ? oreCentesimi(r.residuo_tot_min) : ''}"></div>
      </div></fieldset>`;
  }).join('');
  apriDrawer(`Busta paga — ${dipendente}`, '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Anno *</label><input type="number" id="bu-anno" value="${precedente.getFullYear()}"></div>
      <div class="field"><label>Mese della busta *</label><select id="bu-mese">${MESI.map((n, k) => `<option value="${k + 1}" ${k === precedente.getMonth() ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    </div>
    <div id="bu-campi">${campi(precedente.getFullYear(), precedente.getMonth() + 1)}</div>
    <p class="hint">Dal riquadro «Riposi» del cedolino, in centesimi come sono scritti («130,00», «70,64»). Basta il goduto;
      con il residuo il controllo è completo. Il mese è quello del <strong>periodo di liquidazione</strong> della busta.</p>
    <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn btn-primary" id="bu-salva">Salva e confronta</button></div>`);
  const ridisegna = () => { $('#bu-campi').innerHTML = campi(Number($('#bu-anno').value), Number($('#bu-mese').value)); };
  $('#bu-anno').addEventListener('change', ridisegna);
  $('#bu-mese').addEventListener('change', ridisegna);
  $('#bu-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const anno = Number($('#bu-anno').value);
    const mese = Number($('#bu-mese').value);
    if (!anno || !mese) return toast('Servono anno e mese.', 'err');
    const righe = [];
    for (const { monte } of MONTI_SALDO) {
      const god = oreInMinuti($(`#bu-${monte}-god`).value, { centesimi: true });
      const res = oreInMinuti($(`#bu-${monte}-res`).value, { centesimi: true });
      if (Number.isNaN(god) || Number.isNaN(res)) return toast('Ore non valide: scrivile come sulla busta, per esempio 130,00.', 'err');
      if (god == null) { if (res != null) return toast('Col residuo serve anche il goduto dello stesso monte.', 'err'); continue; }
      righe.push({ dipendente, anno, mese, monte, goduto_ac_min: god, residuo_tot_min: res,
        fonte: `busta paga ${mese}/${anno}`, aggiornato_da: state.email, updated_at: new Date().toISOString() });
    }
    if (!righe.length) return toast('Scrivi almeno il goduto di un monte.', 'err');
    attendi(btn, true);
    const { error } = await sb.from('s_presenze_busta').upsert(righe, { onConflict: 'dipendente,anno,mese,monte' });
    attendi(btn, false);
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 'err');
    toast('Busta salvata: guarda il riscontro sotto le tessere.', 'ok');
    chiudiDrawer();
    renderFerie();
  });
}

/* il saldo del monte di una richiesta, a oggi e dopo la richiesta (02/10/2026) */
/* il saldo del monte di ferie o ex festività per la richiesta (20/10/2026: un oggetto, non più un
   testo: serve alla card del modulo). null se non si calcola (monte senza saldo, spettanza non
   scritta, tabelle non leggibili: il Direttore non le legge). */
async function saldoRichiestaDati(r) {
  const monte = { ferie: 'ferie', permessi: 'ex_festivita' }[r.monte || (r.tipo === 'ferie' ? 'ferie' : '')];
  if (!monte) return null;
  try {
    const [{ data: sp, error: e1 }, { data: orari, error: e2 }] = await Promise.all([
      sb.from('s_presenze_spettanze').select('*').eq('dipendente', r.dipendente).eq('monte', monte),
      sb.from('s_presenze_orari').select('*').eq('dipendente', r.dipendente),
    ]);
    if (e1 || e2) return null;
    const righe = await leggiTutte(() => sb.from('s_presenze_extra').select('data, causale, ore_min')
      .eq('dipendente', r.dipendente).in('causale', MONTI_SALDO.find((m) => m.monte === monte).causali).order('id'));
    const anno = Number(String(r.data_inizio).slice(0, 4));
    const s = saldoMonte(anno, sp || [], godutoPerAnno(righe, monte));
    if (s.spettanza == null) return null;
    const oggi = new Date();
    const mesi = anno < oggi.getFullYear() ? 12 : anno > oggi.getFullYear() ? 0 : oggi.getMonth();
    const aOggi = (s.residuoIniziale ?? 0) + maturatoMesi(s.spettanza, mesi) - s.goduto;
    const orario = orarioValido(orari || [], r.data_inizio);
    const chiesta = r.righe_generate ? 0 : (r.ore ? Math.round(Number(r.ore) * 60)
      : giorniDaGenerare(r.data_inizio, r.data_fine || r.data_inizio, orario).filter((g) => !g.salta).reduce((t, g) => t + g.ore_min, 0));
    const g = (min) => giorniNumero(min, orario);
    const adesso = new Date();
    return { monte, nome: MONTI_SALDO.find((m) => m.monte === monte).nome, oggiMin: Math.round(aOggi), chiestaMin: chiesta,
      dopoMin: Math.round(aOggi - chiesta), oggiG: g(aOggi), chiestaG: chiesta ? g(chiesta) : '', dopoG: g(aOggi - chiesta),
      registrata: !!r.righe_generate,
      al: `${dataIt(adesso.toISOString().slice(0, 10))} ${String(adesso.getHours()).padStart(2, '0')}:${String(adesso.getMinutes()).padStart(2, '0')}` };
  } catch { return null; }
}
async function saldoRichiesta(r) { return testoSaldoRichiesta(await saldoRichiestaDati(r)); }
/* per il PDF: la fotografia sulla richiesta se c'è (è ciò che il Direttore ha visto), altrimenti il saldo di adesso */
async function saldoPerPdf(r) { return r.saldo_foto || await saldoRichiestaDati(r); }
/* IL RIQUADRO VERDE PER OGNI RICHIESTA DECISA (22/10/2026, «tieni per tutte il quadrato verde se approvata
   dal Direttore»): prima usciva solo nel modulo che il Direttore genera approvando dall'app; scaricando una
   richiesta decisa in un altro modo (giro di carta, o segnata dalla segreteria come la n° 3) usciva il modulo
   da firmare. Il visto si costruisce dai dati della richiesta, e la riga piccola dice da dove viene. La firma
   del Direttore si mette solo se ha deciso dall'app. */
function vistoDaRichiesta(r) {
  if (!['approvata', 'respinta'].includes(r.aut_stato)) return null;
  const chi = String(r.autorizzata_da || conf.direttore_nome || 'Il Direttore');
  const utente = (chi.match(/\(([^)]+@[^)]+)\)/) || [])[1] || '';
  return {
    esito: r.aut_stato,
    nome: chi.replace(/\s*\([^)]*\)\s*$/, ''),
    data_ora: r.data_autorizzazione ? dataIt(r.data_autorizzazione) : '',
    utente,
    riga: r.aut_modalita === 'app' ? `Visto registrato nell’app Segreteria${utente ? ` da ${utente}` : ''}`
      : r.aut_modalita === 'cartacea' ? 'Nulla osta firmato su carta, registrato dalla segreteria: l’originale lo tiene l’Amministrazione.'
      : r.aut_modalita === 'assemblea' ? 'Assemblea sindacale indetta: non serve il nulla osta, il lavoratore comunica la partecipazione (art. 17 B CCNL).'
        : 'Approvazione registrata dalla segreteria: il visto del Direttore non è nell’app.',
    note: r.aut_modalita === 'app' ? (r.aut_note || null) : null,
  };
}
async function firmaDirettoreSe(r) {
  if (r.aut_modalita !== 'app' || !conf.direttore_firma_id) return null;
  try { return await leggiByte(conf.direttore_firma_id); } catch { return null; }
}
/* LA FIRMA DEL DIPENDENTE SUL MODULO (22/10/2026, chiesto dall'utente): la firma scansionata che c'è
   è quella della segreteria (s_config.segreteria_firma_id, su Drive in _SISTEMA/firme/, la stessa del
   mandato), e va SOLO sulle richieste di chi la possiede (segreteria_firma_nome). Per gli altri
   dipendenti resta la riga da firmare a mano. Se la lettura non riesce, idem: il modulo esce lo stesso. */
let firmaDipCache = null;
async function firmaDipendente(r) {
  if (!conf.segreteria_firma_id || !conf.segreteria_firma_nome) return null;
  if (String(r.dipendente || '').trim().toLowerCase() !== String(conf.segreteria_firma_nome).trim().toLowerCase()) return null;
  if (!firmaDipCache) {
    try { firmaDipCache = await leggiByte(conf.segreteria_firma_id); } catch { return null; }
  }
  return firmaDipCache;
}
const etichettePdf = (r) => ({ tipo: etichettaTipo(r.tipo), monte: r.monte ? etichettaMonte(r.monte) : '' });

/* i saldi a fine mese per il foglio presenze e la mail a Patrizia (02/10/2026) */
async function saldiAFineMese(anno, mese, orario) {
  try {
    const { data: sp, error } = await sb.from('s_presenze_spettanze').select('*').eq('dipendente', dipendente);
    if (error || !(sp || []).length) return [];
    const righe = await leggiTutte(() => sb.from('s_presenze_extra').select('data, causale, ore_min')
      .eq('dipendente', dipendente).in('causale', CAUSALI_SALDO).order('id'));
    return MONTI_SALDO.map((m) => {
      const x = saldoAlMese(sp.filter((y) => y.monte === m.monte), righe, m.monte, anno, mese);
      return x ? { nome: m.nome, residuo_min: x.residuo, giorni: giorniNumero(x.residuo, orario) } : null;
    }).filter(Boolean);
  } catch { return []; }
}

async function formSpettanze(annoIniz) {
  const [{ data: tutte, error }, { data: orari, error: errO }] = await Promise.all([
    sb.from('s_presenze_spettanze').select('*').eq('dipendente', dipendente).order('anno', { ascending: false }),
    sb.from('s_presenze_orari').select('*').eq('dipendente', dipendente).order('dal', { ascending: false }),
  ]);
  if (error || errO) return toast('Non sono riuscito a leggere spettanze e orario già scritti. Riprova.', 'err');
  const orarioOra = orarioValido(orari, oggiIso());
  const orarioVal = (g) => (orarioOra && Number(orarioOra[`${g}_min`]) ? mm2hm(Number(orarioOra[`${g}_min`])) : '');
  const di = (anno, monte) => (tutte || []).find((x) => x.anno === anno && x.monte === monte);
  const cent = (m) => (m == null ? '' : oreCentesimi(m));
  const nomeMonte = (m) => MONTI_SALDO.find((x) => x.monte === m)?.nome || m;
  const campi = (anno) => MONTI_SALDO.map(({ monte, nome }) => {
    const r = di(anno, monte);
    return `<fieldset style="border:1px solid #e3e3e3;border-radius:6px;padding:8px 10px;margin:8px 0">
      <legend><strong>${nome}</strong></legend>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field"><label>Ore spettanti nell'anno</label><input id="sp-${monte}-sp" placeholder="es. 159,96" value="${cent(r?.spettanza_min)}"></div>
        <div class="field"><label>Residuo al 1° gennaio (RESIDUO A.P.)</label><input id="sp-${monte}-res" placeholder="vuoto = saldo dell'anno prima" value="${cent(r?.residuo_iniziale_min)}"></div>
      </div></fieldset>`;
  }).join('');
  apriDrawer(`Spettanze — ${dipendente}`, '', `
    <div class="field"><label>Anno *</label><input type="number" id="sp-anno" min="2009" max="2100" value="${annoIniz}" style="max-width:120px"></div>
    <div id="sp-campi">${campi(annoIniz)}</div>
    <div class="field"><label>Fonte</label><input id="sp-fonte" placeholder="es. busta paga di agosto ${annoIniz}" value="${esc(MONTI_SALDO.map((m) => di(annoIniz, m.monte)?.fonte).find(Boolean) || '')}"></div>
    <p class="hint">Si copiano dal riquadro <strong>«Riposi»</strong> della busta paga, in <strong>ore e centesimi</strong> come
      sono scritte lì: «152,58» (o «152.58») sono 152 ore e 58 centesimi. Per ore e minuti usa i due punti («8:30»).
      <strong>Residuo al 1° gennaio</strong> = «RESIDUO A.P.». <strong>Ore spettanti nell'anno</strong>: la busta mostra il
      «MATURATO A.C.» fino a quel mese — per l'anno intero si divide per i mesi e si moltiplica per 12 (agosto: × 12 ÷ 8).
      Il residuo lascialo vuoto se vuoi che l'app riporti il saldo dell'anno prima. Si salvano solo i monti compilati.</p>
    <fieldset style="border:1px solid #e3e3e3;border-radius:6px;padding:8px 10px;margin:8px 0">
      <legend><strong>Orario della settimana</strong> — serve a dire le ore anche in giorni</legend>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">
        ${GIORNI_ORARIO.map((g) => `<div class="field"><label>${g}</label><input id="sp-or-${g}" placeholder="0" value="${orarioVal(g)}"></div>`).join('')}
      </div>
      <div class="field" style="max-width:200px"><label>Vale dal</label><input type="date" id="sp-or-dal" value="${orarioOra?.dal || oggiIso()}"></div>
      <p class="hint" style="margin:4px 0 0">Ore di ogni giorno, per esempio 8 o 7:30; vuoto = giorno di riposo. Se l'orario cambia,
        cambia la data «vale dal»: l'orario di prima resta per il passato.</p>
    </fieldset>
    <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn btn-primary" id="sp-salva">Salva</button></div>
    ${(tutte || []).length ? `<h4 style="margin:14px 0 4px">Già scritte</h4><table class="tbl"><tbody>${(tutte || []).map((x) => `<tr>
      <td>${x.anno}</td><td>${esc(nomeMonte(x.monte))}</td><td>${oreCentesimi(x.spettanza_min)}</td>
      <td class="hint">${x.residuo_iniziale_min == null ? 'residuo riportato' : 'residuo ' + oreCentesimi(x.residuo_iniziale_min)}${x.fonte ? ' · ' + esc(x.fonte) : ''}</td></tr>`).join('')}</tbody></table>` : ''}`);
  $('#sp-anno').addEventListener('change', (e) => { const a = Number(e.target.value); if (a) $('#sp-campi').innerHTML = campi(a); });
  $('#sp-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const anno = Number($('#sp-anno').value);
    if (!anno || anno < 2009 || anno > 2100) return toast("Serve l'anno.", 'err');
    const righe = [];
    for (const { monte } of MONTI_SALDO) {
      const sp = oreInMinuti($(`#sp-${monte}-sp`).value, { centesimi: true });
      const res = oreInMinuti($(`#sp-${monte}-res`).value, { centesimi: true });
      if (Number.isNaN(sp) || Number.isNaN(res)) return toast('Ore non valide: scrivile come sulla busta paga, per esempio 152,58.', 'err');
      if (sp == null) { if (res != null) return toast("Il residuo da solo non basta: serve anche la spettanza dell'anno.", 'err'); continue; }
      righe.push({ dipendente, anno, monte, spettanza_min: sp, residuo_iniziale_min: res,
        fonte: $('#sp-fonte').value.trim() || null, aggiornato_da: state.email, updated_at: new Date().toISOString() });
    }
    /* orario: si salva se è stato scritto almeno un giorno */
    const orarioNuovo = { dipendente, dal: $('#sp-or-dal').value || oggiIso(), aggiornato_da: state.email, updated_at: new Date().toISOString() };
    let unGiorno = false;
    for (const g of GIORNI_ORARIO) {
      const v = oreInMinuti($(`#sp-or-${g}`).value);
      if (Number.isNaN(v) || (v != null && (v < 0 || v > 1440))) return toast(`Orario di ${g} non valido: scrivi per esempio 8 o 7:30.`, 'err');
      orarioNuovo[`${g}_min`] = v || 0;
      if (v) unGiorno = true;
    }
    if (!righe.length && !unGiorno) return toast("Non c'è niente da salvare: compila le ore spettanti di un monte o l'orario.", 'err');
    attendi(btn, true);
    const { error: errS } = righe.length
      ? await sb.from('s_presenze_spettanze').upsert(righe, { onConflict: 'dipendente,anno,monte' }) : { error: null };
    const { error: errOr } = !errS && unGiorno
      ? await sb.from('s_presenze_orari').upsert(orarioNuovo, { onConflict: 'dipendente,dal' }) : { error: null };
    attendi(btn, false);
    if (errS || errOr) return toast('Salvataggio non riuscito: ' + (errS || errOr).message, 'err');
    toast('Spettanze salvate.', 'ok');
    chiudiDrawer();
    renderFerie();
  });
}

/* ══════════ RECUPERO: le ore da cui si scala (19/10/2026) ══════════
   Rilievo del Direttore sulla richiesta n° 3: «manca il riferimento a quando
   sono maturate le ore da scalare, oppure l'ammontare della banca ore». Le
   righe si scelgono qui e la richiesta ne porta la fotografia (presenze-doc.js,
   sezione 6), che leggono anche Direttore e Amministrazione. */
async function leggiAperte(dip) {
  const { data, error } = await sb.from('s_presenze_extra')
    .select('id, data, causale, ore_min, pagato, chiuso, note').eq('dipendente', dip).eq('chiuso', false).order('data');
  if (error) throw new Error(`non sono riuscito a leggere la banca ore (${error.message})`);
  return data || [];
}

const idsScelti = (host) => [...host.querySelectorAll('input[data-riga]:checked')].map((i) => Number(i.dataset.riga));

/* il riquadro con le ore supplementari ancora da recuperare, da spuntare.
   richiesta() = la richiesta com'è adesso (nel modulo nuovo cambia mentre si
   scrive); preferite = id già scelti, null = si propongono le più vecchie. */
async function montaScelta(host, richiesta, preferite = null) {
  host.dataset.ok = '';
  host._aggiorna = null;
  host.innerHTML = '<p class="hint">Leggo la banca ore…</p>';
  const r = richiesta();
  let aperte;
  try { aperte = await leggiAperte(r.dipendente); } catch (e) {
    host.innerHTML = `<p class="hint" style="color:#a01f00">⚠ ${esc(e.message)}: senza, la richiesta non dice da quali ore si recupera. Riprova.</p>`;
    return;
  }
  const righe = righeDaRecuperare(aperte);
  const scelti = preferite ?? proponiRighe(righe, minutiRichiesta(r));
  host._banca = { righe, aperte };
  host.innerHTML = `
    <p class="hint" style="margin:0 0 4px">Ore supplementari di ${esc(r.dipendente)} ancora da recuperare. Si propone di scalare prima le più vecchie: si possono cambiare le spunte.</p>
    ${righe.length ? righe.map((e) => `<label style="display:flex;gap:6px;align-items:flex-start;cursor:pointer;margin:2px 0">
      <input type="checkbox" data-riga="${e.id}" ${scelti.includes(e.id) ? 'checked' : ''} style="width:auto;margin:3px 0 0">
      <span><strong>${dataIt(e.data)}</strong> · ${mm2hm(e.ore_min)} <span class="hint">(riga ${e.id})${e.note ? ` — ${esc(e.note)}` : ''}</span></span></label>`).join('')
      : '<p class="hint" style="margin:0">Nessuna ora supplementare da recuperare: sarebbe un recupero anticipato, di ore ancora da fare.</p>'}
    <div class="dt-doc-riga" data-riepilogo style="margin-top:6px"></div>`;
  host.dataset.ok = '1';
  host.dataset.toccato = '';
  host._aggiorna = () => {
    const ora = richiesta();
    /* finché le spunte non si toccano a mano, la proposta segue le ore scritte */
    if (preferite == null && host.dataset.toccato !== '1') {
      const proposta = proponiRighe(righe, minutiRichiesta(ora));
      host.querySelectorAll('input[data-riga]').forEach((i) => { i.checked = proposta.includes(Number(i.dataset.riga)); });
    }
    const testo = righeTestoBanca(bancaRichiesta({ ...ora, ...fotoDa(host, ora) }));
    host.querySelector('[data-riepilogo]').innerHTML = testo.map(esc).join('<br>');
  };
  host.querySelectorAll('input[data-riga]').forEach((i) => i.addEventListener('change', () => { host.dataset.toccato = '1'; host._aggiorna(); }));
  host._aggiorna();
}

/* la fotografia da salvare sulla richiesta; null se la banca ore non si è letta */
function fotoDa(host, r) {
  if (host?.dataset.ok !== '1') return null;
  return fotografiaBanca(host._banca.righe, idsScelti(host), saldoPrimaDellaRichiesta(host._banca.aperte, r));
}

/* nessuna riga spuntata, ma ce n'erano: lo si chiede, perché è un recupero anticipato */
function confermaSenzaRighe(host) {
  if (host?.dataset.ok !== '1' || idsScelti(host).length || !host._banca.righe.length) return true;
  return confirm('Non hai spuntato nessuna riga di ore supplementari.\nÈ un recupero anticipato, di ore ancora da fare? (OK = sì, Annulla = torno a scegliere)');
}

/* dalla richiesta già creata: scegliere o cambiare le ore da scalare */
function sceltaRigheRichiesta(r) {
  apriDrawer(`Ore da scalare — richiesta n° ${r.id}`, '', `
    <div id="sr-banca"></div>
    ${r.aut_stato === 'richiesta' ? `<p class="hint" style="margin-top:8px">La mail al Direttore è già partita: il PDF allegato non ha queste righe,
      ma lui le vede aprendo la richiesta nell'app. Se preferisci, rimandagli il modulo.</p>` : ''}
    <button class="btn btn-primary" id="sr-salva" style="margin-top:10px">Salva le ore da scalare</button>`);
  const host = $('#sr-banca');
  montaScelta(host, () => r, r.banca_righe ? r.banca_righe.map((e) => e.id) : null);
  $('#sr-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const foto = fotoDa(host, r);
    if (!foto) return toast('La banca ore non si è letta: niente da salvare. Riprova.', 'err');
    if (!confermaSenzaRighe(host)) return;
    attendi(btn, true);
    const { error } = await sb.from('s_ferie_richieste').update({ ...foto, aggiornato_da: state.email, updated_at: new Date().toISOString() }).eq('id', r.id);
    attendi(btn, false);
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 'err');
    toast('Ore da scalare salvate sulla richiesta.', 'ok');
    await renderFerie();
    apriRichiesta(r.id);
  });
}

function formRichiesta() {
  apriDrawer('Nuova richiesta ferie / permesso / recupero / ore supplementari', '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Dipendente</label>
        <select id="fr-dip">${dipendenti.map((d) => `<option ${d === dipendente ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></div>
      <div class="field"><label>Tipo *</label>
        <select id="fr-tipo">${TIPI_RICHIESTA.map((t) => `<option value="${t.tipo}">${esc(t.etichetta)}</option>`).join('')}</select></div>
      <div class="field"><label>Data inizio *</label><input type="date" id="fr-da" value="${oggiIso()}"></div>
      <div class="field"><label>Data fine</label><input type="date" id="fr-a"></div>
      <div class="field"><label>Dalle ore</label><input type="time" id="fr-dalle"></div>
      <div class="field"><label>Alle ore</label><input type="time" id="fr-alle"></div>
      <div class="field"><label>Totale ore</label><input type="number" step="0.5" id="fr-ore" placeholder="es. 8"></div>
      <div class="field" id="fr-monte-box"><label>Monte ore</label>
        <select id="fr-monte">${MONTI.map((m) => `<option value="${m.monte}">${esc(m.etichetta)}</option>`).join('')}</select></div>
    </div>
    <div class="field hidden" id="fr-compenso-box" style="margin-top:8px"><label>Scelta del lavoratore *</label>
      <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:600">
        <input type="radio" name="fr-compenso" value="recupero" style="width:auto;margin:0"> Da recuperare <span class="hint" style="font-weight:400">— alimenta la banca ore</span></label>
      <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:600;margin-top:3px">
        <input type="radio" name="fr-compenso" value="paga" style="width:auto;margin:0"> Da pagare <span class="hint" style="font-weight:400">— in busta paga</span></label></div>
    <div class="field hidden" id="fr-banca-box" style="margin-top:8px"><label>Ore da cui si recupera</label><div id="fr-banca"></div></div>
    <div class="field hidden" id="fr-visita-box" style="margin-top:8px"><label>Visita medica — dichiarazione del dipendente (art. 45 c.4 CCNL) *</label>
      ${[['fr-vm-perse', 'la visita è <strong>per me</strong> (per i figli valgono altre regole)'],
        ['fr-vm-ssn', 'è una visita specialistica o un esame <strong>prescritto dal SSN</strong> o in struttura convenzionata'],
        ['fr-vm-orario', 'per comprovati motivi <strong>non si può fare fuori dall’orario</strong> di lavoro'],
        ['fr-vm-urgente', 'la prescrizione ha <strong>carattere di urgenza</strong> <span class="hint">(facoltativo)</span>']].map(([id, t]) =>
        `<label for="${id}" id="${id}-et" style="display:flex;gap:6px;align-items:flex-start;cursor:pointer;font-weight:400;margin-top:3px">
          <input type="checkbox" id="${id}" style="width:auto;margin:3px 0 0"> <span>${t}</span></label>`).join('')}
      <div id="fr-vm-conta" class="hint" style="margin-top:6px"></div>
      <p class="hint" style="margin-top:4px">Le ore comprendono il viaggio di andata e ritorno dalla sede. Si conserva l’attestazione di presenza
        del medico o della struttura. <strong>Preavviso, modulo e consegna dell’attestazione</strong>: la regola interna non è scritta,
        va chiesta all’ufficio personale.</p></div>
    <div class="field hidden" id="fr-assemblea-box" style="margin-top:8px"><label>Assemblea sindacale — partecipazione</label>
      <p class="hint" style="margin:0">L'assemblea indetta è già autorizzata: il lavoratore comunica solo se partecipa, e la
        richiesta nasce <strong>approvata</strong>, senza nulla osta del Direttore. Ore retribuite: 12 per anno formativo
        (dal 1° settembre), art. 17 lett. B del CCNL Formazione Professionale. Nelle note: chi l'ha indetta e la data della convocazione.</p>
      <div id="fr-as-conta" class="hint" style="margin-top:6px"></div></div>
    <div class="field" style="margin-top:8px"><label>Note (facoltative)</label><input id="fr-motivo"></div>
    <button class="btn btn-primary" id="fr-crea" style="margin-top:10px">Crea la richiesta</button>`);

  /* recupero: le ore supplementari da cui si scala (19/10/2026) */
  const bozza = () => ({ id: null, tipo: $('#fr-tipo').value, dipendente: $('#fr-dip').value,
    data_inizio: $('#fr-da').value, data_fine: $('#fr-a').value || null, ore: $('#fr-ore').value || null });
  const eRecupero = () => $('#fr-tipo').value === 'recupero';
  const rimontaBanca = () => {
    $('#fr-banca-box').classList.toggle('hidden', !eRecupero());
    if (eRecupero()) montaScelta($('#fr-banca'), bozza);
  };
  ['#fr-tipo', '#fr-dip', '#fr-da', '#fr-a'].forEach((q) => $(q).addEventListener('change', rimontaBanca));
  /* visita medica: il contatore delle ore dell'anno si rilegge a ogni cambio (22/10/2026) */
  const minutiBozza = () => ($('#fr-ore').value ? Math.round(Number($('#fr-ore').value) * 60) : null);
  const contaVisita = async () => {
    const box = $('#fr-visita-box');
    if (!box) return;
    box.classList.toggle('hidden', $('#fr-tipo').value !== 'visita_medica');
    if ($('#fr-tipo').value !== 'visita_medica') return;
    const v = await leggiVisite($('#fr-dip').value, $('#fr-da').value, minutiBozza());
    $('#fr-vm-conta').innerHTML = v
      ? `Nel ${v.anno} ${esc($('#fr-dip').value)} ha usato <strong>${mm2hm(v.usateMin)}</strong> su ${esc(testoTetto(v))}, ne restano <strong>${mm2hm(v.residuoMin)}</strong>.${v.oltreMin > 0
        ? ` <span style="color:#a01f00">⚠ ${mm2hm(v.oltreMin)} ore di questa richiesta vanno oltre le ${mm2hm(v.tettoMin)} dell'anno: la richiesta passa lo stesso, e quelle ore si recuperano come i permessi brevi (art. 45 c.3), in banca ore come «Recupero».</span>` : ''}`
      : '⚠ Non sono riuscito a leggere le ore di visita già usate: il contatore non c’è.';
  };
  ['#fr-tipo', '#fr-dip', '#fr-da'].forEach((q) => $(q).addEventListener('change', contaVisita));
  /* assemblea sindacale: il contatore dell'anno formativo, dal database (02/11/2026) */
  const contaAssemblea = async () => {
    const box = $('#fr-assemblea-box');
    if (!box) return;
    const si = $('#fr-tipo').value === 'riunione_sindacale';
    box.classList.toggle('hidden', !si);
    $('#fr-crea').textContent = si ? 'Registra la partecipazione' : 'Crea la richiesta';
    if (!si) return;
    const a = await leggiAssemblea($('#fr-dip').value, $('#fr-da').value);
    $('#fr-as-conta').innerHTML = a ? `${esc($('#fr-dip').value)} — ${testoAssemblea(a, minutiBozza() || 0)}`
      : '⚠ Non sono riuscito a leggere le ore di assemblea già usate: il contatore non c’è.';
  };
  ['#fr-tipo', '#fr-dip', '#fr-da'].forEach((q) => $(q).addEventListener('change', contaAssemblea));
  const aggiornaBanca = () => { $('#fr-banca')._aggiorna?.(); contaVisita(); contaAssemblea(); };

  $('#fr-tipo').addEventListener('change', () => {
    /* ogni tipo ha il suo monte: il recupero attinge alla BANCA ORE e le due voci
       sindacali al monte RSU, mai ai permessi retribuiti del contratto. Resta
       modificabile a mano per i casi che non rientrano. */
    const suppl = $('#fr-tipo').value === 'supplementari';
    if (!suppl) $('#fr-monte').value = tipoRic($('#fr-tipo').value).monte;
    $('#fr-monte-box').classList.toggle('hidden', suppl);
    $('#fr-compenso-box').classList.toggle('hidden', !suppl);
  });
  /* dalle/alle → totale ore, se il totale non è stato scritto a mano */
  const calcolaOre = () => {
    const a = hm2min($('#fr-dalle').value); const b = hm2min($('#fr-alle').value);
    if (a != null && b != null && b > a && !$('#fr-ore').dataset.mano) $('#fr-ore').value = String(Math.round((b - a) / 30) / 2);
    aggiornaBanca();
  };
  $('#fr-dalle').addEventListener('change', calcolaOre);
  $('#fr-alle').addEventListener('change', calcolaOre);
  $('#fr-ore').addEventListener('input', () => { $('#fr-ore').dataset.mano = '1'; aggiornaBanca(); });
  $('#fr-crea').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!$('#fr-da').value) return toast('Serve la data di inizio.', 'err');
    const suppl = $('#fr-tipo').value === 'supplementari';
    const compenso = document.querySelector('input[name="fr-compenso"]:checked')?.value || null;
    if (suppl && !compenso) return toast('Scegli se le ore saranno da recuperare o da pagare: è la scelta che va al Direttore.', 'err');
    if (suppl && !$('#fr-ore').value) return toast('Scrivi quante ore (o dalle/alle).', 'err');
    const visita = $('#fr-tipo').value === 'visita_medica';
    let visitaFoto = null;
    if (visita) {
      if (!$('#fr-ore').value) return toast('Scrivi quante ore (o dalle/alle), viaggio compreso: servono al contatore delle ore di visita dell’anno.', 'err');
      if (!$('#fr-vm-perse').checked || !$('#fr-vm-ssn').checked || !$('#fr-vm-orario').checked)
        return toast('Per il permesso di visita medica servono le tre dichiarazioni: visita per sé, prescritta dal SSN, non fattibile fuori orario (art. 45 c.4). Altrimenti è un permesso normale.', 'err');
      const v = await leggiVisite($('#fr-dip').value, $('#fr-da').value, minutiBozza());
      if (!v && !confirm('Non sono riuscito a leggere le ore di visita già usate: creo la richiesta senza contatore? Si rilegge quando la mandi al Direttore.')) return;
      visitaFoto = { ...(v || {}), per_se: true, ssn: true, fuori_orario_no: true, urgente: $('#fr-vm-urgente').checked, al: new Date().toISOString() };
    }
    const assemblea = $('#fr-tipo').value === 'riunione_sindacale';
    let assembleaFoto = null;
    if (assemblea) {
      if (!$('#fr-ore').value) return toast('Scrivi quante ore (o dalle/alle): servono al contatore delle 12 ore di assemblea.', 'err');
      if (sembraIncontroRsu($('#fr-motivo').value) && !confirm(AVVISO_ASSEMBLEA_RSU)) return;
      const a = await leggiAssemblea($('#fr-dip').value, $('#fr-da').value);
      if (!a && !confirm('Non sono riuscito a leggere le ore di assemblea già usate: registro la partecipazione senza contatore?')) return;
      const chiesta = minutiBozza() || 0;
      assembleaFoto = a ? { ...a, chiesta_min: chiesta, oltre_min: Math.max(chiesta - a.residuo_min, 0), al: new Date().toISOString() } : null;
    }
    const hostBanca = $('#fr-banca');
    const foto = eRecupero() ? fotoDa(hostBanca, bozza()) : null;
    if (eRecupero()) {
      if (!$('#fr-ore').value) return toast('Scrivi quante ore si recuperano (o dalle/alle): servono per il saldo della banca ore.', 'err');
      if (!foto && !confirm('La banca ore non si è letta: creo la richiesta senza dire da quali ore si recupera? Le potrai scegliere dopo.')) return;
      if (foto && !confermaSenzaRighe(hostBanca)) return;
    }
    attendi(btn, true);
    /* ferie e permessi: il saldo del monte fotografato sulla richiesta (20/10/2026) */
    const saldoFoto = suppl || eRecupero() || visita || assemblea ? null : await saldoRichiestaDati({ ...bozza(), monte: $('#fr-monte').value, righe_generate: false });
    const { data: nuova, error } = await sb.from('s_ferie_richieste').insert({
      dipendente: $('#fr-dip').value,
      tipo: $('#fr-tipo').value,
      data_inizio: $('#fr-da').value,
      data_fine: $('#fr-a').value || null,
      ora_dalle: $('#fr-dalle').value || null,
      ora_alle: $('#fr-alle').value || null,
      ore: $('#fr-ore').value ? Number($('#fr-ore').value) : null,
      monte: suppl ? (compenso === 'recupero' ? 'banca_ore' : null) : $('#fr-monte').value,
      compenso: suppl ? compenso : null,
      motivo: $('#fr-motivo').value.trim() || null,
      ...(foto || {}),
      ...(saldoFoto ? { saldo_foto: saldoFoto } : {}),
      ...(visitaFoto ? { visita_foto: visitaFoto } : {}),
      /* l'assemblea nasce approvata: il nulla osta non serve (decisione dell'utente, 02/11/2026) */
      ...(assemblea ? { aut_stato: 'approvata', aut_modalita: 'assemblea', data_autorizzazione: oggiIso(),
        autorizzata_da: 'Assemblea sindacale indetta: nessun nulla osta', ...(assembleaFoto ? { assemblea_foto: assembleaFoto } : {}) } : {}),
      aggiornato_da: state.email,
    }).select('*').single();
    attendi(btn, false);
    if (error) return toast('Creazione non riuscita: ' + error.message, 'err');
    toast(assemblea ? 'Partecipazione all’assemblea registrata.' : 'Richiesta creata.', 'ok');
    await renderFerie();
    apriRichiesta(nuova.id);
  });
}

export async function apriRichiesta(id) {
  if (!richieste.length) {
    const { data } = await sb.from('s_ferie_richieste').select('*').order('id', { ascending: false });
    richieste = data || [];
  }
  const r = richieste.find((x) => x.id === id);
  if (!r) return toast('Richiesta non trovata.', 'err');
  const [cA, lA] = statoAut(r);
  const sonoDirettore = state.email && conf.direttore_email &&
    state.email.toLowerCase() === conf.direttore_email.toLowerCase();
  const decisa = ['approvata', 'respinta'].includes(r.aut_stato);
  const saldoTxt = state.soloDirettore ? testoSaldoRichiesta(r.saldo_foto) : await saldoRichiesta(r);
  /* recupero: da quali ore si scala, dalla fotografia sulla richiesta — la
     vede anche il Direttore, che le tabelle delle presenze non le legge */
  const banca = bancaRichiesta(r);
  const oraIt = (ts) => (ts ? new Date(ts).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

  apriDrawer(`Richiesta n° ${r.id} — ${etichettaTipo(r.tipo)} — ${r.dipendente}`, '', `
    <div class="dt-quadro-riga">
      <span class="dt-dot ${cA}"></span>
      <span class="dt-quadro-req">Nulla osta Direttore</span>
      <span class="dt-quadro-stato">${r.aut_modalita === 'assemblea' ? 'non serve — assemblea sindacale indetta, il lavoratore comunica la partecipazione' : `${esc(lA)}${r.autorizzata_da ? ` — ${esc(r.autorizzata_da)}${r.data_autorizzazione ? ` il ${dataIt(r.data_autorizzazione)}` : ''}` : ''}
        ${r.aut_drive_url ? ` · <a href="${esc(r.aut_drive_url)}" target="_blank" rel="noopener">modulo</a>` : ''}`}</span>
    </div>
    <div class="dt-doc-riga"><strong>Periodo:</strong> ${dataIt(r.data_inizio)}${r.data_fine && r.data_fine !== r.data_inizio ? ' → ' + dataIt(r.data_fine) : ''}
      ${r.ora_dalle ? ` — dalle ${hm(r.ora_dalle)} alle ${hm(r.ora_alle)}` : ''}</div>
    <div class="dt-doc-riga"><strong>Ore richieste:</strong> ${r.ore ?? '—'} — ${eSuppl(r)
      ? `scelta del lavoratore: <strong>${esc(COMPENSO[r.compenso] || 'non indicata')}</strong>`
      : `scalate da: <strong>${esc(etichettaMonte(r.monte))}</strong>`}</div>
    ${r.motivo ? `<div class="dt-doc-riga"><strong>Note:</strong> ${esc(r.motivo)}</div>` : ''}
    ${saldoTxt ? `<div class="dt-doc-riga"><strong>Saldo disponibile:</strong> ${esc(saldoTxt)}</div>` : ''}
    ${eVisita(r) ? `<div class="dt-doc-riga"${r.visita_foto?.oltreMin > 0 ? ' style="color:#a01f00"' : ''}><strong>Visita medica:</strong><br>${
      (r.visita_foto ? righeTestoVisita(r.visita_foto) : ['⚠ La richiesta non porta la dichiarazione della visita medica.']).map(esc).join('<br>')}
      <br><span class="hint">Preavviso, modulo e consegna dell’attestazione di presenza: da chiedere all’ufficio personale.</span></div>` : ''}
    ${eAssemblea(r) ? `<div class="dt-doc-riga"${r.assemblea_foto?.oltre_min > 0 ? ' style="color:#a01f00"' : ''}><strong>Assemblea sindacale:</strong> ${r.assemblea_foto
      ? `${testoAssemblea(r.assemblea_foto)} <span class="hint">(alla comunicazione, prima di queste ${mm2hm(r.assemblea_foto.chiesta_min)})</span>${r.assemblea_foto.oltre_min > 0
        ? `<br>⚠ ${mm2hm(r.assemblea_foto.oltre_min)} oltre le ore retribuite dell'anno.` : ''}`
      : '<span class="hint">la richiesta non porta il contatore delle 12 ore</span>'}</div>` : ''}
    ${banca ? `<div class="dt-doc-riga"${banca.scelte ? '' : ' style="color:#a01f00"'}><strong>Banca ore:</strong><br>${righeTestoBanca(banca).map(esc).join('<br>')}
      ${banca.scelte && r.banca_fotografia_il ? `<br><span class="hint">Situazione della banca ore al ${esc(oraIt(r.banca_fotografia_il))}.</span>` : ''}
      ${!decisa && !state.soloDirettore ? `<div style="margin-top:6px"><button class="btn btn-ghost btn-sm" id="fe-banca">⏱ ${banca.scelte ? 'Cambia' : 'Scegli'} le ore da scalare</button></div>` : ''}</div>` : ''}
    ${r.aut_note ? `<div class="dt-doc-riga"><strong>Note del Direttore:</strong> ${esc(r.aut_note)}</div>` : ''}
    ${r.aut_stato === 'approvata' && !state.soloDirettore ? `<div class="dt-doc-riga"><strong>Riscontro Amministrazione:</strong> ${r.amm_visto_il
      ? `<span class="dt-cella dt-ok" style="padding:1px 7px">presa visione</span> ${esc(r.amm_visto_nome || r.amm_visto_da || '')}, ${esc(oraIt(r.amm_visto_il))}`
      : '<span class="dt-cella dt-senzadata" style="padding:1px 7px">da vedere</span> <span class="hint">la richiesta è nella pagina Amministrazione</span>'}
      <div style="margin-top:6px"><button class="btn btn-ghost btn-sm" id="fe-amm">📧 Bozza per l'Amministrazione</button></div></div>` : ''}

    ${eNonUsata(r) ? `<div class="dt-doc-riga" style="color:#a01f00"><strong>Non usata:</strong> registrato il ${esc(oraIt(r.non_usata_il))}${r.non_usata_da ? ` da ${esc(r.non_usata_da)}` : ''}${r.non_usata_motivo ? ` — ${esc(r.non_usata_motivo)}` : ''}.
      <br><span class="hint">Il nulla osta resta com’era; la richiesta non scala nessun monte e non entra nei contatori.</span></div>` : ''}

    <hr style="margin:14px 0;border:0;border-top:1px solid var(--bordo)">
    ${decisa ? `
      ${r.aut_stato === 'approvata' && !r.righe_generate && !eNonUsata(r) && !state.soloDirettore ? `
      ${eSuppl(r) ? `<p class="hint" style="margin:0 0 8px">Richiesta approvata: registro il movimento di ore
        supplementari in banca ore, ${esc(COMPENSO[r.compenso] || '')}. Le ore fatte davvero si segnano come sempre
        nel foglio del mese, con gli orari.</p>
      <button class="btn btn-primary" id="fe-genera">⏱ Registra in banca ore</button>` : `<p class="hint" style="margin:0 0 8px">Richiesta approvata: posso creare le righe dei giorni
        (presenze con la nota e movimenti in banca ore), da correggere poi se serve.</p>
      <button class="btn btn-primary" id="fe-genera">📅 Genera le righe dei giorni</button>`}` :
      r.righe_generate ? `<p class="hint">${eSuppl(r) ? 'Movimento già registrato in banca ore.' : 'Righe di presenza e banca ore già generate.'}</p>` : ''}
      <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" id="fe-pdf">📄 Scarica il modulo con l’esito (PDF)</button>
        ${r.aut_stato === 'approvata' && !eNonUsata(r) && !state.soloDirettore ? '<button class="btn btn-ghost btn-sm" id="fe-non-usata">🚫 Non usata</button>' : ''}</div>` : `
      <h4 style="margin:0 0 6px">Nulla osta</h4>
      <p class="hint" style="margin:0 0 10px">Scegli la strada: dall'app (mail al Direttore col link) o giro cartaceo.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${state.soloDirettore ? '' : `
        <button class="btn btn-ghost" id="fe-pdf">📄 Scarica il modulo (PDF)</button>
        <button class="btn btn-primary" id="fe-manda">📧 Modulo + mail al Direttore (app)</button>
        <button class="btn btn-ghost" id="fe-cartacea">✍️ Registra l'esito del giro cartaceo</button>`}
        ${sonoDirettore ? `
        <button class="btn btn-primary" id="fe-approva">✅ Approva (Direttore)</button>
        <button class="btn btn-ghost" id="fe-respingi">⛔ Respingi</button>` : ''}
      </div>`}
    ${!decisa && !state.soloDirettore ? `<div style="margin-top:12px"><button class="btn btn-ghost btn-sm" id="fe-elimina">🗑 Elimina la richiesta</button></div>` : ''}`);

  $('#fe-pdf')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    try {
      const { pdfRichiestaFerie } = await import('./presenze-doc.js');
      const byte = await pdfRichiestaFerie(r, vistoDaRichiesta(r), await firmaDirettoreSe(r), await saldoPerPdf(r), etichettePdf(r), await firmaDipendente(r));
      const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url; a.download = nomeRichiesta(r, false); a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
  });
  $('#fe-manda')?.addEventListener('click', (ev) => mandaAlDirettore(r, ev.currentTarget));
  $('#fe-cartacea')?.addEventListener('click', () => esitoCartaceo(r));
  $('#fe-approva')?.addEventListener('click', (ev) => decidiRichiesta(r, 'approvata', ev.currentTarget));
  $('#fe-respingi')?.addEventListener('click', (ev) => decidiRichiesta(r, 'respinta', ev.currentTarget));
  $('#fe-genera')?.addEventListener('click', (ev) => generaRighe(r, ev.currentTarget));
  $('#fe-non-usata')?.addEventListener('click', (ev) => segnaNonUsata(r, ev.currentTarget));
  $('#fe-banca')?.addEventListener('click', () => sceltaRigheRichiesta(r));
  $('#fe-amm')?.addEventListener('click', (ev) => bozzaAmministrazione(r, ev.currentTarget));
  $('#fe-elimina')?.addEventListener('click', async () => {
    if (!confirm('Elimino la richiesta?')) return;
    await scrivi(sb.from('s_ferie_richieste').delete().eq('id', r.id), 's_ferie_richieste: riga non eliminata');
    chiudiDrawer();
    renderFerie();
  });
}

/* APPROVATA MA NON USATA (27/11/2026, chiesto dall'utente: permesso per visita medica
   del 26/11 approvato, poi il dipendente è arrivato in orario). Il visto del Direttore
   resta com'è — è un fatto vero — e accanto si scrive che la richiesta non è stata
   usata: esce dalle ore in arrivo, dai contatori e dall'elenco da generare, e la pagina
   dell'Amministrazione la mostra «non usata». Se le righe erano già state generate si
   tolgono, dopo averle mostrate: si riconoscono dalla nota «Richiesta n° N» in banca
   ore e dalla nota della causale in maiuscolo nella griglia, nei giorni della richiesta.
   Recupero e ore supplementari no: toccano altre partite, si correggono dalla Banca ore. */
async function segnaNonUsata(r, btn) {
  if (r.righe_generate && (eSuppl(r) || r.tipo === 'recupero')) {
    return toast(eSuppl(r)
      ? 'Il movimento di ore supplementari è già in banca ore: correggilo o eliminalo dalla Banca ore.'
      : 'Il recupero è già in banca ore e può aver chiuso le ore supplementari collegate: correggilo a mano dalla Banca ore.', 'err');
  }
  const da = r.data_inizio;
  const a = r.data_fine || r.data_inizio;
  let extra = []; let pres = [];
  if (r.righe_generate) {
    const causale = tipoRic(r.tipo).causale;
    const [{ data: ex, error: e1 }, { data: pr, error: e2 }] = await Promise.all([
      sb.from('s_presenze_extra').select('id, data, causale, ore_min, note').eq('dipendente', r.dipendente).gte('data', da).lte('data', a),
      sb.from('s_presenze').select('id, data, tot_min, note').eq('dipendente', r.dipendente).gte('data', da).lte('data', a),
    ]);
    if (e1 || e2) return toast('Non sono riuscito a leggere le righe generate dalla richiesta: niente cambiato. Riprova.', 'err');
    extra = righeDellaRichiesta(ex, r.id);
    pres = (pr || []).filter((p) => String(p.note || '').trim() === causale.toUpperCase());
  }
  const elenco = [
    ...extra.map((e) => `banca ore ${dataIt(e.data)} ${e.causale} ${mm2hm(e.ore_min)}`),
    ...pres.map((p) => `griglia ${dataIt(p.data)} «${p.note}»`),
  ];
  if (r.righe_generate && !elenco.length && !confirm(`Non trovo le righe generate dalla richiesta n° ${r.id} (forse corrette a mano).`
    + '\nLa segno non usata senza toccare presenze e banca ore?')) return;
  const motivo = prompt(`Richiesta n° ${r.id}, ${etichettaTipo(r.tipo).toLowerCase()} del ${dataIt(da)}: perché non è stata usata? (facoltativo)`, '');
  if (motivo === null) return;
  if (!confirm(`Segno la richiesta n° ${r.id} come NON USATA?\nIl nulla osta del Direttore resta com'è; la richiesta esce da contatori e ore in arrivo.`
    + (elenco.length ? `\n\nTolgo queste righe:\n${elenco.join('\n')}` : ''))) return;
  attendi(btn, true, 'Registro…');
  try {
    if (extra.length) await scrivi(sb.from('s_presenze_extra').delete().in('id', extra.map((e) => e.id)), 's_presenze_extra: righe non tolte');
    if (pres.length) await scrivi(sb.from('s_presenze').delete().in('id', pres.map((p) => p.id)), 's_presenze: righe non tolte');
    await scrivi(sb.from('s_ferie_richieste').update({
      righe_generate: false, non_usata_il: new Date().toISOString(), non_usata_da: state.email,
      non_usata_motivo: String(motivo).trim() || null, aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id), 's_ferie_richieste: richiesta non aggiornata');
    toast(`Richiesta n° ${r.id} segnata non usata${elenco.length ? `, tolte ${elenco.length} righe` : ''}.`, 'ok');
    chiudiDrawer();
    await renderFerie();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

const nomeRichiesta = (r, conVisto) =>
  `${(r.created_at || oggiIso()).slice(0, 10).replace(/-/g, '_')}_RICH_${dipFile(r.dipendente)}_richiesta-${r.tipo}${conVisto ? '_visto' : ''}.pdf`;

async function mandaAlDirettore(r, btn) {
  const banca = bancaRichiesta(r);
  if (banca && !banca.scelte && !confirm('La richiesta non dice da quali ore supplementari si recupera: il Direttore lo ha chiesto.\nPrepari lo stesso la mail? (Annulla = scegli prima le ore con «Scegli le ore da scalare»)')) return;
  attendi(btn, true, 'Preparo…');
  try {
    /* la fotografia del saldo si rinnova all'invio: è quella che il Direttore vedrà (20/10/2026) */
    const saldoOra = await saldoRichiestaDati(r);
    if (saldoOra) {
      const { error: eS } = await sb.from('s_ferie_richieste').update({ saldo_foto: saldoOra }).eq('id', r.id);
      if (!eS) r.saldo_foto = saldoOra;
    }
    /* visita medica: anche il contatore delle ore dell'anno si rinnova all'invio, le dichiarazioni restano */
    if (eVisita(r)) {
      const v = await leggiVisite(r.dipendente, r.data_inizio, minutiRichiesta(r), r.id);
      if (v) {
        const foto = { ...(r.visita_foto || {}), ...v, al: new Date().toISOString() };
        const { error: eV } = await sb.from('s_ferie_richieste').update({ visita_foto: foto }).eq('id', r.id);
        if (!eV) r.visita_foto = foto;
      }
    }
    const { pdfRichiestaFerie } = await import('./presenze-doc.js');
    const byte = await pdfRichiestaFerie(r, null, null, await saldoPerPdf(r), etichettePdf(r), await firmaDipendente(r));
    scaricaEml({
      to: conf.direttore_email || 'direzione@formedilpadova.it',
      oggetto: `Formedil Padova - Richiesta ${etichettaTipo(r.tipo).toLowerCase()} - ${r.dipendente} - n. ${r.id}`,
      corpo: `Egr. Direttore,

in allegato la richiesta di ${etichettaTipo(r.tipo).toLowerCase()} n. ${r.id} di ${r.dipendente}:
${eSuppl(r) ? 'il giorno' : 'periodo'} ${dataIt(r.data_inizio)}${r.data_fine ? ` → ${dataIt(r.data_fine)}` : ''}${r.ora_dalle ? ` dalle ${hm(r.ora_dalle)} alle ${hm(r.ora_alle)}` : ''}${r.ore != null ? `, ${r.ore} ore` : ''}.${eSuppl(r) ? `
Scelta del lavoratore: ${COMPENSO[r.compenso] || 'non indicata'}.` : ''}${banca ? `

${righeTestoBanca(banca).join('\n')}` : ''}${eVisita(r) && r.visita_foto ? `

${righeTestoVisita(r.visita_foto).join('\n')}` : ''}

>>>> ✅ Apri la richiesta e autorizza (richiesta da autorizzare: si apre direttamente nell'app):
${APP_URL}#ferie-${r.id}

In alternativa resta il giro cartaceo: firmare il modulo allegato e restituirlo alla Segreteria.

Distinti saluti.

${FIRMA_SEGRETERIA}`,
      allegati: [{ nome: nomeRichiesta(r, false), byte }],
      nomeFile: `richiesta-${r.tipo}-${r.id}.eml`,
    });
    await scrivi(sb.from('s_ferie_richieste').update({
      aut_stato: 'richiesta', aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id), 's_ferie_richieste: riga non aggiornata');
    toast('Bozza per il Direttore scaricata: aprila da Outlook e premi Invia.', 'ok');
    await renderFerie();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

async function decidiRichiesta(r, esito, btn) {
  const bancaTxt = righeTestoBanca(bancaRichiesta(r));
  if (!confirm(`${esito === 'approvata' ? 'APPROVI' : 'RESPINGI'} la richiesta di ${etichettaTipo(r.tipo).toLowerCase()} n° ${r.id} di ${r.dipendente}? Il visto col tuo nome finisce nel modulo.${bancaTxt.length ? `\n\n${bancaTxt.join('\n')}` : ''}`)) return;
  const note = esito === 'respinta' ? (prompt('Motivo (facoltativo):') || null) : null;
  attendi(btn, true, 'Registro il visto…');
  try {
    /* GIÀ DECISA? (22/10/2026) La richiesta n° 17 è stata approvata tre volte dal telefono in due
       minuti, e ogni volta un modulo col visto in più è finito su Drive. Prima di depositare si
       rilegge lo stato: se è già decisa ci si ferma e si mostra com'è. */
    const { data: ora, error: errOra } = await sb.from('s_ferie_richieste').select('aut_stato').eq('id', r.id).maybeSingle();
    if (errOra) throw new Error('Non sono riuscito a rileggere la richiesta: visto non registrato. Riprova.');
    if (ora && ['approvata', 'respinta'].includes(ora.aut_stato)) {
      toast(`La richiesta n° ${r.id} è già ${ora.aut_stato}: non registro un secondo visto.`, 'ok');
      await renderFerie();
      apriRichiesta(r.id);
      return;
    }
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
    const { pdfRichiestaFerie } = await import('./presenze-doc.js');
    const byte = await pdfRichiestaFerie(r, visto, firmaByte, await saldoPerPdf(r), etichettePdf(r), await firmaDipendente(r));

    const cart = await risolviCartella(CARTELLA_RICHIESTE);
    if (!cart.id) throw new Error('Cartella richieste_ferie_permessi non trovata su Drive');
    const { data: su, error: errUp } = await sb.functions.invoke('allegati-protocollo', {
      body: { action: 'upload', filename: nomeRichiesta(r, true), mime_type: 'application/pdf',
        base64: btoa(Array.from(byte, (b) => String.fromCharCode(b)).join('')), parent_id: cart.id },
    });
    if (errUp || su?.error) throw new Error('Deposito su Drive non riuscito: ' + (su?.error || errUp.message));

    const { error } = await sb.from('s_ferie_richieste').update({
      aut_stato: esito, aut_modalita: 'app',
      autorizzata_da: `${visto.nome} (${state.email})`,
      data_autorizzazione: oggiIso(),
      aut_note: note,
      aut_drive_id: su.drive_file_id, aut_drive_url: su.drive_url,
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id);
    if (error) throw new Error(error.message);
    toast(`Richiesta ${esito}: il modulo col visto è su Drive.`, 'ok');
    await renderFerie();
    apriRichiesta(r.id);
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

function esitoCartaceo(r) {
  apriDrawer(`Esito cartaceo — richiesta n° ${r.id}`, '', `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>Esito *</label>
        <select id="ec-esito"><option value="approvata">Approvata</option><option value="respinta">Respinta</option></select></div>
      <div class="field"><label>Data della firma *</label><input type="date" id="ec-data" value="${oggiIso()}"></div>
    </div>
    <div class="field"><label>Firmata da</label><input id="ec-chi" value="${esc(conf.direttore_nome || '')}"></div>
    <button class="btn btn-primary" id="ec-salva" style="margin-top:10px">Registra</button>`);
  $('#ec-salva').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    attendi(btn, true);
    const { error } = await sb.from('s_ferie_richieste').update({
      aut_stato: $('#ec-esito').value, aut_modalita: 'cartacea',
      autorizzata_da: $('#ec-chi').value.trim() || conf.direttore_nome || 'Il Direttore',
      data_autorizzazione: $('#ec-data').value || oggiIso(),
      aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id);
    attendi(btn, false);
    if (error) return toast(error.message, 'err');
    toast('Esito registrato.', 'ok');
    await renderFerie();
    apriRichiesta(r.id);
  });
}

/* a richiesta approvata: righe di presenza (nota) + banca ore per i giorni feriali */
async function generaRighe(r, btn) {
  if (eSuppl(r)) return registraSupplementari(r, btn);
  /* SULL'ORARIO VERO E SUL CALENDARIO (02/10/2026): prima ogni giorno da lunedì a
     venerdì valeva 8 ore, anche per chi il lunedì ne fa 6 e il venerdì riposa, e
     i festivi finivano fra le ferie. Ora le ore sono quelle dell'orario, i festivi
     e i giorni di riposo si saltano e lo si dice. */
  const { data: orari, error: errO } = await sb.from('s_presenze_orari').select('*').eq('dipendente', r.dipendente);
  if (errO) return toast("Non sono riuscito a leggere l'orario: righe non create. Riprova.", 'err');
  const orario = orarioValido(orari || [], r.data_inizio);
  const tutti = giorniDaGenerare(r.data_inizio, r.data_fine || r.data_inizio, orario);
  const giorni = tutti.filter((g) => !g.salta);
  if (!giorni.length) return toast('Nel periodo non ci sono giorni di lavoro: niente da creare.', 'err');
  /* la causale scritta in banca ore è quella del tipo, identica ai valori che
     l'ufficio usa da sempre: è il testo su cui si contano i monti (RSU compreso) */
  const causale = tipoRic(r.tipo).causale;
  /* RECUPERO GIÀ SCRITTO A MANO (19/10/2026): il recupero n° 3 era stato messo in
     banca ore a mano prima del nulla osta. Generarlo di nuovo lo conterebbe due
     volte: si collega quello che c'è. */
  if (causale === 'Recupero') {
    const { data: gia, error: errG } = await sb.from('s_presenze_extra').select('id, data, ore_min, note')
      .eq('dipendente', r.dipendente).ilike('causale', 'recupero')
      .gte('data', r.data_inizio).lte('data', r.data_fine || r.data_inizio);
    if (errG) return toast('Non sono riuscito a controllare se il recupero è già in banca ore: righe non create. Riprova.', 'err');
    const aMano = (gia || []).filter((e) => !/Richiesta n° \d+/.test(e.note || ''));
    if (aMano.length) {
      if (!confirm(`In banca ore c'è già un recupero scritto a mano: ${aMano.map((e) => `${dataIt(e.data)} ${mm2hm(e.ore_min)} (riga ${e.id})`).join(', ')}.`
        + '\nLo collego a questa richiesta invece di crearne un altro?'
        + '\n(Annulla = non creo niente: se quella riga è un altro recupero, correggila prima nella Banca ore.)')) return;
      return collegaRecuperoEsistente(r, aMano, btn);
    }
  }
  /* un giorno solo con le ore scritte nella richiesta (un permesso di 2 ore): valgono quelle */
  const aOre = giorni.length === 1 && !!r.ore;
  if (aOre) giorni[0].ore_min = Math.round(Number(r.ore) * 60);
  const totale = giorni.reduce((t, g) => t + g.ore_min, 0);
  const festivi = tutti.filter((g) => /festivo/.test(g.salta || ''));
  /* VISITA MEDICA (22/10/2026): le ore che stanno nel tetto dell'anno con la causale «Visita medica»,
     le altre «Recupero» aperto in banca ore (art. 45 c.4 → c.3). Il contatore si rilegge adesso. */
  let righeExtra = giorni.map((g) => ({ data: g.data, causale, ore_min: g.ore_min }));
  let avvisoVisita = '';
  if (eVisita(r)) {
    const v = await leggiVisite(r.dipendente, r.data_inizio, totale, r.id);
    if (!v) return toast('Non sono riuscito a leggere le ore di visita già usate: righe non create. Riprova.', 'err');
    righeExtra = ripartisciVisita(giorni, v.dentroMin);
    if (v.oltreMin > 0) avvisoVisita = `\nVisite mediche: ${mm2hm(v.usateMin)} già usate nel ${v.anno}. ${mm2hm(v.dentroMin)} ore vanno nelle ${mm2hm(v.tettoMin)} annue, ${mm2hm(v.oltreMin)} oltre: quelle le scrivo in banca ore come «Recupero» (art. 45 c.3).`;
  }
  const avvisoOre = r.ore && giorni.length > 1 && Math.round(Number(r.ore) * 60) !== totale
    ? `\nLa richiesta dice ${r.ore} ore, l'orario ne fa ${mm2hm(totale)}: uso l'orario.` : '';
  if (!confirm(`Creo ${giorni.length} giorni di ${causale} in presenze e banca ore, ${mm2hm(totale)} in tutto`
    + `${orario ? ' sull’orario del dipendente' : ' (senza orario: 8 ore dal lunedì al venerdì)'}?`
    + `${festivi.length ? `\nSalto ${festivi.map((g) => `${dataIt(g.data)} ${g.salta}`).join(', ')}.` : ''}${avvisoOre}${avvisoVisita}`)) return;
  attendi(btn, true, 'Creo le righe…');
  try {
    const nota = causale.toUpperCase();
    const { error: e1 } = await sb.from('s_presenze').insert(giorni.map((g) => ({
      dipendente: r.dipendente, data: g.data, datore: 'CPT', tot_min: totaleRigaGenerata(causale, g.ore_min, aOre), note: nota, aggiornato_da: state.email,
    })));
    if (e1) throw new Error(e1.message);
    /* le assenze nascono chiuse: non sono partite da saldare (prima nascevano aperte) */
    const { data: nuove, error: e2 } = await sb.from('s_presenze_extra').insert(righeExtra.map((g) => ({
      dipendente: r.dipendente, data: g.data, causale: g.causale, ore_min: g.ore_min,
      chiuso: famigliaCausale(g.causale) !== 'banca',
      incontro_rsu: r.tipo === 'permesso_rsu' && g.causale === 'Permesso sindacale RSU' && sembraConPresidenza(r.motivo),
      note: g.causale === 'Recupero' ? (eVisita(r) ? `Richiesta n° ${r.id} — visita medica oltre il tetto di ore annue (art. 45 c.3-4)` : notaRecupero(r)) : `Richiesta n° ${r.id}`,
      aggiornato_da: state.email,
    }))).select('id');
    if (e2) throw new Error(e2.message);
    await scrivi(sb.from('s_ferie_richieste').update({
      righe_generate: true, aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id), 's_ferie_richieste: riga non aggiornata');
    const partite = causale === 'Recupero' ? ' ' + await chiudiPartite(r, totale, (nuove || []).map((x) => x.id)) : '';
    toast(`${giorni.length} giorni creati in presenze e banca ore.${partite}`, 'ok');
    chiudiDrawer();
    await renderFerie();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

/* Il recupero era già in banca ore, scritto a mano: gli si aggiunge in nota il
   riferimento alla richiesta e alle righe scalate (la nota non si riscrive, si
   allunga) e si chiudono le partite. Nessuna riga nuova in presenze: il giorno
   ha già la sua. */
async function collegaRecuperoEsistente(r, righe, btn) {
  attendi(btn, true, 'Collego…');
  try {
    for (const e of righe) {
      const { error } = await sb.from('s_presenze_extra').update({
        note: [e.note, notaRecupero(r)].filter(Boolean).join(' — '), aggiornato_da: state.email, updated_at: new Date().toISOString(),
      }).eq('id', e.id);
      if (error) throw new Error(error.message);
    }
    const { error: eR } = await sb.from('s_ferie_richieste').update({
      righe_generate: true, aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id);
    if (eR) throw new Error(eR.message);
    const tot = righe.reduce((t, e) => t + (e.ore_min || 0), 0);
    toast(`Recupero collegato alla richiesta. ${await chiudiPartite(r, tot, righe.map((e) => e.id))}`, 'ok');
    chiudiDrawer();
    await renderFerie();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

/* Chiude le partite come si faceva in Access («ID 1248+1246»): le ore
   supplementari scalate diventano «recuperate» con la data del recupero, e il
   recupero si chiude. Solo se le righe collegate sono ancora aperte e valgono
   esattamente il recupero; altrimenti resta tutto aperto e si dice perché (il
   saldo è giusto lo stesso: si calcola sulle righe aperte). */
async function chiudiPartite(r, minutiRecupero, idsRecupero) {
  const ids = (r.banca_righe || []).map((e) => e.id);
  if (!ids.length) return 'Nessuna ora supplementare collegata: il recupero resta aperto in banca ore.';
  const { data: ora, error } = await sb.from('s_presenze_extra').select('id, ore_min, pagato, chiuso').in('id', ids);
  if (error) return `Non sono riuscito a rileggere le ore collegate: partite lasciate aperte (${error.message}).`;
  if ((ora || []).length !== ids.length) return 'Una delle righe collegate non c’è più: partite lasciate aperte, da chiudere a mano.';
  const esito = chiusuraRecupero(minutiRecupero, ora);
  if (!esito.chiudi) return `Partite lasciate aperte: ${esito.motivo}. Si chiudono a mano dalla Banca ore.`;
  const il = r.data_fine || r.data_inizio;
  const adesso = new Date().toISOString();
  const { error: e1 } = await sb.from('s_presenze_extra').update({ recuperato: true, recuperato_il: il, chiuso: true, aggiornato_da: state.email, updated_at: adesso }).in('id', ids);
  if (e1) return `Partite lasciate aperte: ${e1.message}.`;
  const { error: e2 } = await sb.from('s_presenze_extra').update({ chiuso: true, aggiornato_da: state.email, updated_at: adesso }).in('id', idsRecupero);
  if (e2) return `Ore supplementari chiuse, ma il recupero è rimasto aperto: ${e2.message}. Chiudilo a mano dalla Banca ore.`;
  return `Partite chiuse: righe ${ids.join('+')} recuperate il ${dataIt(il)}.`;
}

/* IL RISCONTRO PER L'AMMINISTRAZIONE (19/10/2026, rilievo del Direttore: «Patrizia
   non ha alcuna documentazione di riscontro»). La richiesta approvata è nella sua
   pagina; questa è la bozza che glielo dice, col modulo col visto allegato e il
   link che apre la richiesta. La manda una persona. */
async function bozzaAmministrazione(r, btn) {
  attendi(btn, true, 'Preparo…');
  try {
    const allegati = [];
    if (r.aut_drive_id) allegati.push({ nome: nomeRichiesta(r, true), byte: await leggiByte(r.aut_drive_id) });
    const banca = bancaRichiesta(r);
    const nulla = r.aut_modalita === 'cartacea'
      ? `Il nulla osta del Direttore è stato dato su carta${r.data_autorizzazione ? ` il ${dataIt(r.data_autorizzazione)}` : ''}: l'originale firmato ve lo consegno.`
      : `Nulla osta del Direttore dall'app${r.data_autorizzazione ? ` il ${dataIt(r.data_autorizzazione)}` : ''}: il modulo col visto è in allegato.`;
    scaricaEml({
      to: conf.amministrazione_email || 'amministrazione@formedilpadova.it',
      oggetto: `Richiesta ${etichettaTipo(r.tipo).toLowerCase()} n. ${r.id} approvata - ${r.dipendente} - alla c.a. ${conf.amministrazione_nome || "dell'Amministrazione"}`,
      corpo: `Buongiorno,

per il registro presenze: la richiesta di ${etichettaTipo(r.tipo).toLowerCase()} n. ${r.id} di ${r.dipendente} è approvata.
${eSuppl(r) ? 'Il giorno' : 'Periodo'} ${dataIt(r.data_inizio)}${r.data_fine && r.data_fine !== r.data_inizio ? ` → ${dataIt(r.data_fine)}` : ''}${r.ora_dalle ? ` dalle ${hm(r.ora_dalle)} alle ${hm(r.ora_alle)}` : ''}${r.ore != null ? `, ${r.ore} ore` : ''}.
${eSuppl(r) ? `Scelta del lavoratore: ${COMPENSO[r.compenso] || 'non indicata'}.` : `Scalate da: ${etichettaMonte(r.monte)}.`}${r.saldo_foto ? `
Saldo: ${testoSaldoRichiesta(r.saldo_foto)}.` : ''}${banca ? `

${righeTestoBanca(banca).join('\n')}` : ''}

${nulla}

>>>> ✍️ Apri la richiesta e prendi visione (si apre nell'app Segreteria, nella vostra pagina):
${APP_URL}#ferie-${r.id}

Cordiali saluti.

${FIRMA_SEGRETERIA}`,
      allegati,
      nomeFile: `richiesta-${r.tipo}-${r.id}-amministrazione.eml`,
    });
    toast("Bozza per l'Amministrazione scaricata: aprila da Outlook e premi Invia.", 'ok');
  } catch (e) { toast('Bozza non preparata: ' + e.message, 'err'); } finally { attendi(btn, false); }
}

/* ore supplementari approvate: UN movimento in banca ore, con la scelta del lavoratore.
   Nessuna riga nel foglio presenze: le ore fatte si segnano con gli orari veri. */
async function registraSupplementari(r, btn) {
  const oreMin = r.ore != null ? Math.round(Number(r.ore) * 60) : null;
  if (!oreMin) return toast('La richiesta non ha il totale ore: correggila prima di registrare.', 'err');
  if (!r.compenso) return toast('La richiesta non dice se le ore sono da recuperare o da pagare.', 'err');
  if (!confirm(`Registro ${mm2hm(oreMin)} di ore supplementari del ${dataIt(r.data_inizio)}, ${COMPENSO[r.compenso]}?`)) return;
  attendi(btn, true, 'Registro…');
  try {
    const { error } = await sb.from('s_presenze_extra').insert({
      dipendente: r.dipendente, data: r.data_inizio, causale: 'Ore supplementari', ore_min: oreMin,
      pagato: r.compenso === 'paga', recuperato: false, chiuso: false,
      note: `Richiesta n° ${r.id}, nulla osta ${r.aut_modalita === 'cartacea' ? 'cartaceo' : 'dall\'app'}${r.motivo ? ' — ' + r.motivo : ''}`,
      aggiornato_da: state.email,
    });
    if (error) throw new Error(error.message);
    await scrivi(sb.from('s_ferie_richieste').update({
      righe_generate: true, aggiornato_da: state.email, updated_at: new Date().toISOString(),
    }).eq('id', r.id), 's_ferie_richieste: riga non aggiornata');
    toast(`Ore supplementari registrate in banca ore (${r.compenso === 'paga' ? 'da pagare' : 'da recuperare'}).`, 'ok');
    chiudiDrawer();
    await renderFerie();
  } catch (e) { toast(e.message, 'err'); } finally { attendi(btn, false); }
}

/* dal cruscotto / dal link profondo #ferie-<id> */
export const apriPratica = apriRichiesta;
