/* ============================================================
   Consulente di un'impresa (23/11/2026).

   I dati stanno in due tabelle: `consulenti` (uno studio o un professionista,
   una volta sola) e `imprese_consulenti` (il ponte con l'impresa, una riga
   per PERIODO). Li scrive soprattutto la lettura dell'Osservatorio della
   Cassa Edile («Dati Consulente» nel Dettaglio impresa); a mano si può
   aggiungere, correggere i recapiti o togliere una riga.

   ⚠️ `visto_dal`, `visto_ultima` e `visto_fino` sono i giorni in cui la
   CASSA lo ha mostrato, non le date della nomina, che non conosciamo.
   Per questo qui si scrive «letto dalla Cassa il…», mai «dal…».

   Modulo puro (niente DOM, niente Supabase): si prova con node --test.
   ============================================================ */
import { esc, dataIt } from './comune.js';

/* nome + e-mail senza punteggiatura né maiuscole: stessa regola dell'indice
   unico della tabella (consulenti_chiave_uq), così la scheda riconosce lo
   studio che c'è già invece di crearne un secondo */
function normalizza(t) {
  return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}
export function chiaveConsulente(nome, email) {
  return normalizza(nome) + '|' + String(email || '').trim().toLowerCase();
}

/* l'attuale in testa, poi dal più recente */
export function ordinaConsulenti(righe) {
  return [...(righe || [])].sort((a, b) => {
    if (!!b.attuale !== !!a.attuale) return b.attuale ? 1 : -1;
    const da = a.visto_dal || '', db = b.visto_dal || '';
    if (da !== db) return da < db ? 1 : -1;
    return (b.id || 0) - (a.id || 0);
  });
}

/* «letto dalla Cassa il 23/11/2026 · ancora così il 21/12/2026» ·
   «letto dalla Cassa il … · ultima conferma il … · non più alla lettura del …» */
export function periodoConsulenteTesto(r) {
  const dal = r.visto_dal ? dataIt(r.visto_dal) : null;
  const ultima = r.visto_ultima ? dataIt(r.visto_ultima) : null;
  const fino = r.visto_fino ? dataIt(r.visto_fino) : null;
  if (r.fonte === 'manuale') {
    let t = dal ? `scritto a mano il ${dal}` : 'scritto a mano';
    if (fino) t += ` · sostituito il ${fino}`;
    return t;
  }
  let t = dal ? `letto dalla Cassa il ${dal}` : 'letto dalla Cassa (data non nota)';
  if (r.attuale) {
    if (ultima && ultima !== dal) t += ` · ancora così il ${ultima}`;
  } else {
    if (ultima && ultima !== dal) t += ` · ultima conferma il ${ultima}`;
    if (fino) t += ` · non più alla lettura del ${fino}`;
  }
  return t;
}

/* Solo i campi che l'utente ha davvero cambiato rispetto a come si è aperta la
   scheda: aprire e salvare senza toccare non deve cambiare niente. Il vuoto
   vale null; il testo si confronta senza spazi ai lati. */
export function campiCambiati(originale, nuovi) {
  const norm = (v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };
  const out = {};
  for (const k of Object.keys(nuovi)) {
    if (norm(nuovi[k]) !== norm(originale?.[k])) out[k] = norm(nuovi[k]);
  }
  return out;
}

const TIPI = [['', '— non indicato —'], ['studio', 'Studio'], ['professionista', 'Professionista']];

/* La carta del consulente attuale: i recapiti sono campi modificabili (il doppio
   clic sulla mail apre la bozza, come nell'anagrafica). `c` è la riga di
   `consulenti`, `r` quella di `imprese_consulenti`. */
function cartaHtml(r) {
  const c = r.consulente || {};
  const inp = (campo, etichetta, extra = '') => `
    <label class="fld"><span>${etichetta}</span>
      <input type="text" data-cons-campo="${campo}" value="${esc(c[campo] || '')}" ${extra}></label>`;
  return `
    <div class="sez" data-cons="${c.id}">
      <h3>${esc(c.ragione_sociale || '?')}
        <span class="tag">attuale</span></h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px">
        ${inp('ragione_sociale', 'Ragione sociale')}
        <label class="fld"><span>Tipo</span>
          <select data-cons-campo="tipo">
            ${TIPI.map(([v, t]) => `<option value="${v}" ${(c.tipo || '') === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select></label>
        ${inp('email', 'E-mail', `data-mail="1" data-mail-chi="${esc(c.ragione_sociale || '')}"`)}
        ${inp('telefono', 'Telefono')}
        ${inp('cellulare', 'Cellulare')}
        ${inp('fax', 'Fax')}
      </div>
      <p class="hint" style="margin:6px 0">${esc(periodoConsulenteTesto(r))}${r.nota ? ' · ' + esc(r.nota) : ''}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary btn-sm" data-cons-salva="${c.id}" title="Salva i recapiti cambiati. Valgono per tutte le imprese che questo consulente segue.">Salva i recapiti</button>
        <button class="btn btn-ghost btn-sm" data-cons-altre="${c.id}" title="Elenca le altre imprese che segue questo consulente">Altre imprese che segue</button>
        <button class="btn btn-ghost btn-sm" data-cons-del="${r.id}" title="Toglie questa riga dalla scheda (se è stata scritta per errore)">✕ Togli dalla scheda</button>
      </div>
      <div data-cons-altre-host="${c.id}"></div>
    </div>`;
}

export function tabConsulenteHtml(righe) {
  const ord = ordinaConsulenti(righe);
  const attuali = ord.filter((r) => r.attuale);
  const storico = ord.filter((r) => !r.attuale);
  const nuovo = `
    <div class="sez">
      <h3>${attuali.length ? 'Cambia consulente' : 'Aggiungi il consulente'}</h3>
      <p class="hint" style="margin-top:0">Se lo studio c'è già in anagrafica lo si riconosce da nome ed e-mail e non se ne crea un secondo. ${attuali.length ? 'Il consulente attuale passa nello storico.' : ''}</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px">
        <label class="fld"><span>Ragione sociale</span><input type="text" id="cons-n-nome" placeholder="es. STUDIO ROSSI"></label>
        <label class="fld"><span>Tipo</span><select id="cons-n-tipo">${TIPI.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <label class="fld"><span>E-mail</span><input type="text" id="cons-n-email" data-mail="1"></label>
        <label class="fld"><span>Telefono</span><input type="text" id="cons-n-telefono"></label>
        <label class="fld"><span>Cellulare</span><input type="text" id="cons-n-cellulare"></label>
        <label class="fld"><span>Fax</span><input type="text" id="cons-n-fax"></label>
      </div>
      <div style="margin-top:8px"><button class="btn btn-ghost btn-sm" id="cons-n-aggiungi">+ ${attuali.length ? 'Imposta come consulente attuale' : 'Aggiungi'}</button></div>
    </div>`;
  const tr = (r) => `
    <tr>
      <td><strong>${esc(r.consulente?.ragione_sociale || '?')}</strong></td>
      <td style="font-size:12px">${esc(r.consulente?.email || '')}</td>
      <td>${esc(periodoConsulenteTesto(r))}</td>
      <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-cons-del="${r.id}" title="Toglie questa riga dalla scheda">✕</button></td>
    </tr>`;
  return `
    ${attuali.length ? attuali.map(cartaHtml).join('')
      : `<p class="empty">Nessun consulente registrato per questa impresa. Lo registra la lettura dell'Osservatorio della Cassa Edile; si può anche aggiungere a mano qui sotto.</p>`}
    ${nuovo}
    ${storico.length ? `
    <div class="sez">
      <h3>Consulenti precedenti — ${storico.length}</h3>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Consulente</th><th style="width:240px">E-mail</th><th>Quando</th><th style="width:60px"></th></tr></thead>
          <tbody>${storico.map(tr).join('')}</tbody>
        </table>
      </div>
    </div>` : ''}
    <p class="hint" style="margin-top:6px">Il consulente lo indica l'impresa alla Cassa Edile per le comunicazioni della Cassa, non per le nostre. Le date sono quelle in cui la Cassa lo ha <b>mostrato</b>, non della nomina: ogni nuova lettura del sito della Cassa le aggiorna e, se il consulente è cambiato, mette il vecchio nello storico.</p>`;
}

/* l'elenco delle altre imprese dello stesso consulente (righe di imprese_consulenti
   con l'impresa agganciata) */
export function altreImpreseHtml(righe, impresaCorrente) {
  const altre = (righe || []).filter((r) => r.impresa_id !== impresaCorrente);
  if (!altre.length) return '<p class="hint" style="margin:6px 0">Nessun\'altra impresa registrata con questo consulente.</p>';
  return `<ul style="margin:6px 0 0;padding-left:18px">${altre.map((r) => `
    <li><a href="#" data-imp-apri="${esc(r.impresa_id)}">${esc(r.imprese?.impresa_nome || r.impresa_id)}</a>
      <span style="color:var(--testo-soft);font-size:12px">${r.attuale ? '' : ' · era sua, ora no'}</span></li>`).join('')}</ul>`;
}
