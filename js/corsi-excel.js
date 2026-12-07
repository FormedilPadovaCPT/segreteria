/* ============================================================
   EXCEL DEGLI ISCRITTI DI UN CORSO                      (07/12/2026)

   Chiesto dall'utente sul convegno ITL (corso 332): «quando confermo gli
   iscritti … poter scaricare un file Excel con tutti i dati dell'impresa
   e della persona, per vedere se abbiamo davvero tutti i dati che poi ci
   servono per gli attestati».

   Tre fogli:
     · Iscritti — una riga per iscritto confermato: persona (anagrafica),
       iscrizione (ruolo, mansione, frequenza, attestato) e impresa;
       l'ultima colonna dice che cosa manca per l'attestato, con la
       STESSA regola della scheda del corso (datiMancantiAttestato), e la
       cella del dato mancante porta «MANCA»;
     · Richieste in coda — quelle arrivate dal portale e non ancora
       confermate, coi dati come li ha scritti chi si è iscritto;
     · Leggimi — da dove vengono i dati e che cosa vuol dire «MANCA».

   ⚠️ SheetJS (edizione libera) non scrive i colori delle celle: il dato
   mancante si segna con la parola, che si filtra in Excel.
   Codice fiscale e data di nascita NON sono dati riservati (detto
   dall'utente): il file non porta `_accesso-riservato`.

   Le funzioni pure (righeIscritti, righeCoda, nomeFileExcel) stanno in
   alto e si provano in Node; lo scaricamento è in fondo.
   ============================================================ */

import { datiMancantiAttestato } from './corsi-anagrafica.js';

export const MANCA = 'MANCA';

const vuoto = (v) => v == null || String(v).trim() === '';
const txt = (v) => (v == null ? '' : String(v).trim());

/* «1964-11-01» → «01/11/1964»; quello che non ha la forma resta com'è */
export function dataIt(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(v));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : txt(v);
}

/* le stesse etichette di ESITI_ISCR in corsi.js (non si importa da lì:
   corsi.js tira dentro il browser, questo file si prova in Node) */
const ESITI = {
  in_attesa: 'In attesa', presente: 'Presente', presente_online: 'Presente on-line',
  assente: 'Assente', non_presentato: 'Non presentato', annullato: 'Annullato',
  freq_insufficiente: 'Freq. insufficiente', sostituito: 'Sostituito',
};

export const COLONNE_ISCRITTI = [
  'N°', 'Cognome', 'Nome', 'Titolo', 'Codice fiscale', 'Sesso', 'Data di nascita', 'Luogo di nascita', 'Cittadinanza',
  'E-mail dell\'iscrizione', 'E-mail in anagrafica', 'Telefono',
  'In qualità di', 'Mansione',
  'Impresa (al corso)', 'Impresa in anagrafica', 'Partita IVA', 'Codice fiscale impresa', 'Indirizzo', 'CAP', 'Comune', 'Prov.',
  'E-mail impresa', 'PEC impresa', 'Telefono impresa', 'Stato in Cassa Edile', 'Codice C.E.I.V.',
  'Data iscrizione', 'Esito', 'Ore frequentate', '% frequenza', 'Attestato n°',
  'Mancano per l\'attestato', 'Utili, non bloccanti',
];

/* ── una riga per iscritto ──
   `personeDi` e `impreseDi`: righe di `persone` e `imprese` per id.
   Il nominativo si prende dall'anagrafica se c'è, altrimenti dalla
   riga del corso (un iscritto scritto a mano non ha persona). */
export function righeIscritti({ corso = null, iscritti = [], personeDi = {}, impreseDi = {} } = {}) {
  return (iscritti || []).map((i, n) => {
    const p = personeDi[i.persona_id] || null;
    const im = impreseDi[i.impresa_id] || null;
    const esito = datiMancantiAttestato(i, p, corso);
    const manca = new Set(esito.mancanti.map((c) => c.campo));
    const segna = (campo, valore) => (manca.has(campo) && vuoto(valore) ? MANCA : valore);
    const nom = txt(i.nominativo);
    return [
      n + 1,
      txt(p?.cognome) || nom,
      txt(p?.nome),
      txt(p?.titolo),
      segna('cf', txt(i.cf) || txt(p?.cf)),
      txt(p?.sesso),
      segna('data_nascita', dataIt(p?.data_nascita)),
      segna('comune_nascita', txt(p?.comune_nascita)),
      txt(p?.cittadinanza),
      txt(i.email_iscrizione),
      [p?.email, p?.email2, p?.email3].map(txt).filter(Boolean).join('; '),
      [p?.telefono, p?.telefono2].map(txt).filter(Boolean).join('; '),
      segna('ruolo', txt(i.ruolo)),
      segna('mansione', txt(i.mansione)),
      segna('impresa_txt', txt(i.impresa_txt)),
      txt(im?.impresa_nome),
      txt(im?.piva),
      txt(im?.impresa_cf),
      txt(im?.indirizzo),
      txt(im?.cap),
      txt(im?.comune),
      txt(im?.prov),
      [im?.impresa_email_ref, im?.impresa_email2].map(txt).filter(Boolean).join('; '),
      txt(im?.pec),
      txt(im?.impresa_telefono),
      txt(im?.stato_cassa),
      txt(im?.cod_ceiv),
      dataIt(i.data_iscrizione),
      ESITI[i.esito] || txt(i.esito),
      i.ore_frequentate ?? '',
      i.perc_frequenza != null ? Math.round(i.perc_frequenza) : '',
      txt(i.attestato_numero),
      esito.mancanti.map((c) => c.etichetta).join(', '),
      esito.daCompletare.map((c) => c.etichetta).join(', '),
    ];
  });
}

export const COLONNE_CODA = [
  'Richiesta n°', 'Arrivata il', 'Stato', 'Per conto di', 'Cognome', 'Nome', 'Titolo', 'Codice fiscale', 'Sesso',
  'Data di nascita', 'Cittadinanza', 'E-mail', 'In qualità di', 'Mansione', 'Impresa', 'Partita IVA', 'Referente', 'E-mail del referente',
];

/* ── le richieste dal portale non ancora confermate ──
   Una riga per PERSONA: una richiesta può iscriverne più d'una. */
export function righeCoda(richieste = []) {
  const out = [];
  for (const r of richieste || []) {
    const persone = Array.isArray(r.persone) && r.persone.length ? r.persone : [{}];
    for (const p of persone) {
      out.push([
        r.progressivo ?? r.id,
        dataIt(r.creato_il),
        txt(r.stato),
        txt(r.per_conto),
        txt(p.cognome), txt(p.nome), txt(p.titolo), txt(p.cf), txt(p.sesso),
        dataIt(p.nato_il), txt(p.cittadinanza), txt(p.email), txt(p.ruolo), txt(p.mansione),
        txt(p.impresa?.ragione_sociale), txt(p.impresa?.piva),
        txt(r.referente), txt(r.email),
      ]);
    }
  }
  return out;
}

/* nome a convenzione: aaaa_mm_gg_ELEN_Formedil-Padova_iscritti-corso-<id>-<titolo>.xlsx */
export function nomeFileExcel(corso = {}, oggi = new Date().toISOString().slice(0, 10)) {
  const slug = txt(corso.titolo).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  return `${oggi.replace(/-/g, '_')}_ELEN_Formedil-Padova_iscritti-corso-${corso.id}${slug ? `-${slug}` : ''}.xlsx`;
}

/* ── scaricamento (solo nel browser) ── */
const sheetJs = async () => {
  const { caricaModulo } = await import('./cdn.js');
  return caricaModulo('xlsx', [
    'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm',
    'https://esm.sh/xlsx@0.18.5',
  ], (m) => typeof (m.read || m.default?.read) === 'function');
};

const leggiTutto = async (sb, tabella, colonne, campo, ids) => {
  const di = {};
  const lista = [...new Set(ids.filter(Boolean))];
  for (let k = 0; k < lista.length; k += 100) {
    const { data, error } = await sb.from(tabella).select(colonne).in(campo, lista.slice(k, k + 100));
    if (error) throw new Error(`Non sono riuscito a leggere ${tabella}: ${error.message}`);
    for (const x of data || []) di[x[campo]] = x;
  }
  return di;
};

export async function scaricaExcelIscritti(sb, corso, iscritti) {
  const personeDi = await leggiTutto(sb, 'persone',
    'persona_id, titolo, nome, cognome, cf, sesso, data_nascita, comune_nascita, cittadinanza, email, email2, email3, telefono, telefono2',
    'persona_id', (iscritti || []).map((i) => i.persona_id));
  const impreseDi = await leggiTutto(sb, 'imprese',
    'impresa_id, impresa_nome, piva, impresa_cf, indirizzo, cap, comune, prov, impresa_email_ref, impresa_email2, pec, impresa_telefono, stato_cassa, cod_ceiv',
    'impresa_id', (iscritti || []).map((i) => i.impresa_id));
  const { data: coda, error: eCoda } = await sb.from('s_iscrizioni')
    .select('id, progressivo, stato, per_conto, referente, email, persone, creato_il')
    .eq('corso_id', corso.id).in('stato', ['nuova', 'in_attesa']).order('id');
  if (eCoda) throw new Error('Non sono riuscito a leggere le richieste in coda: ' + eCoda.message);

  const mod = await sheetJs();
  const X = mod.utils ? mod : mod.default;
  const foglio = (intestazione, righe, larghezza = 16) => {
    const ws = X.utils.aoa_to_sheet([intestazione, ...righe]);
    ws['!cols'] = intestazione.map((h) => ({ wch: Math.max(larghezza, Math.min(40, String(h).length + 2)) }));
    ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: righe.length, c: intestazione.length - 1 } }) };
    return ws;
  };
  const righe = righeIscritti({ corso, iscritti, personeDi, impreseDi });
  const coda2 = righeCoda(coda || []);
  const conMancanze = righe.filter((r) => r[COLONNE_ISCRITTI.length - 2]).length;
  const leggimi = [
    [`Corso n° ${corso.id} — ${txt(corso.titolo)}`],
    [`Scaricato il ${dataIt(new Date().toISOString())} dall'app Segreteria.`],
    [''],
    [`Foglio «Iscritti»: ${righe.length} iscritti confermati. Dati della persona dall'anagrafica, dell'iscrizione dalla riga del corso, dell'impresa dall'anagrafica imprese.`],
    [`«${MANCA}» nella cella = dato che va stampato sull'attestato e non c'è (stessa regola della scheda del corso). Iscritti con almeno un dato mancante: ${conMancanze}.`],
    [corso.rilascio_attestato === false ? 'Il corso ha «Rilascia attestati» spento: il controllo dice che cosa mancherebbe se l\'attestato si rilasciasse.' : `Tipo di attestato: ${txt(corso.tipo_attestato) || 'frequenza'}.`],
    [`Foglio «Richieste in coda»: ${coda2.length} ${coda2.length === 1 ? 'persona' : 'persone'} in richieste dal portale non ancora confermate, coi dati come li ha scritti chi si è iscritto.`],
  ];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, foglio(COLONNE_ISCRITTI, righe), 'Iscritti');
  X.utils.book_append_sheet(wb, foglio(COLONNE_CODA, coda2), 'Richieste in coda');
  const wsL = X.utils.aoa_to_sheet(leggimi);
  wsL['!cols'] = [{ wch: 120 }];
  X.utils.book_append_sheet(wb, wsL, 'Leggimi');

  const byte = X.write(wb, { bookType: 'xlsx', type: 'array' });
  const url = URL.createObjectURL(new Blob([byte], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = nomeFileExcel(corso);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { iscritti: righe.length, conMancanze, coda: coda2.length };
}
