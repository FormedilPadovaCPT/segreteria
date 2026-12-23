/* ============================================================
   PIANO FERIE INDIVIDUALE: la maschera (23/12/2026).
   Si apre da «Ferie e permessi». Prepara il modulo da consegnare alla
   Direzione, dice se le ore bastano e registra le CHIUSURE dell'ente, che
   sono già decise. Le ferie chieste oltre le chiusure non si registrano da
   qui: passano dalla richiesta e dal nulla osta, come tutte le altre.
   ============================================================ */
import { sb, state, $, esc, dataIt, oggiIso, toast, attendi, apriDrawer } from './core.js';
import { orarioValido, saldoAData, bancaAData, oreCentesimi, giorniNumero, giorniDaGenerare, misuraOrario, CAUSALI_SALDO } from './presenze-doc.js';
import { MONTI_PIANO, monteChiusura, controllaPiano, proiezione, righeDaRegistrare, pdfPianoFerie } from './piano-ferie-doc.js';

const STATI = [['bozza', 'Bozza'], ['consegnato', 'Consegnato alla Direzione'], ['approvato', 'Approvato'], ['da_rivedere', 'Da rivedere']];
const opz = (voci, v) => voci.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
const monti = (v) => opz(MONTI_PIANO.map((m) => [m.monte, m.nome]), v);

export async function apriPianoFerie({ dipendente, leggiTutte, firmaDipendente, dopo }) {
  const leggi = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };
  let configs, piani, spettanze, orari, righe, bancaRighe;
  try {
    [configs, piani, spettanze, orari, righe, bancaRighe] = await Promise.all([
      leggi(sb.from('s_config').select('chiave, valore').like('chiave', 'piano_ferie_%')),
      leggi(sb.from('s_piani_ferie').select('*').eq('dipendente', dipendente)),
      leggi(sb.from('s_presenze_spettanze').select('*').eq('dipendente', dipendente)),
      leggi(sb.from('s_presenze_orari').select('*').eq('dipendente', dipendente)),
      leggiTutte(() => sb.from('s_presenze_extra').select('data, causale, ore_min').eq('dipendente', dipendente).in('causale', CAUSALI_SALDO).order('id')),
      leggiTutte(() => sb.from('s_presenze_extra').select('data, causale, ore_min, pagato, chiuso, recuperato_il').eq('dipendente', dipendente)
        .or('causale.ilike.%suppl%,causale.ilike.%straord%,causale.ilike.%recupero%').order('id')),
    ]);
  } catch (e) { return toast(`Non sono riuscito a leggere i dati del piano ferie: ${e.message}`, 'err'); }
  const ultimo = configs.map((x) => ({ anno: Number(x.chiave.slice(-4)), valore: x.valore })).filter((x) => x.anno).sort((a, b) => b.anno - a.anno)[0];
  if (!ultimo) return toast('Il piano della Direzione non è ancora caricato: mancano le chiusure dell’anno.', 'err');
  let config;
  try { config = JSON.parse(ultimo.valore); } catch { return toast('Le chiusure dell’anno non si leggono: la configurazione è scritta male.', 'err'); }
  const anno = ultimo.anno;
  const orario = orarioValido(orari, `${anno}-01-01`);
  if (!misuraOrario(orario)) return toast('Manca l’orario del dipendente: scrivilo in «✏ Spettanze», poi riapri il piano.', 'err');

  const al = config.situazione_al;
  const sit = (min) => (min == null ? {} : { ore: Math.round(min / 60 * 100) / 100, giorni: Number(giorniNumero(min, orario).replace(',', '.')) });
  const nuovo = !piani.some((p) => p.anno === anno);
  const piano = piani.find((p) => p.anno === anno) || {
    dipendente, anno, area: '', stato: 'bozza', esigenze: '', richieste: [], rientro: {}, chiusure: [],
    situazione: { ferie: sit(saldoAData(spettanze.filter((s) => s.monte === 'ferie'), righe, 'ferie', al).saldo),
      ex_festivita: sit(saldoAData(spettanze.filter((s) => s.monte === 'ex_festivita'), righe, 'ex_festivita', al).saldo), banca: sit(bancaAData(bancaRighe, al).saldo) },
  };
  let richieste = (piano.richieste || []).map((r) => ({ ...r }));
  const R = piano.rientro || {};
  const ore = (p) => { const g = giorniDaGenerare(p.dal, p.al || p.dal, orario).filter((x) => !x.salta); return `${g.length} g · ${oreCentesimi(g.reduce((t, x) => t + x.ore_min, 0))} h`; };
  const campoSit = (k, nome) => `<tr><td>${nome}</td><td><input type="number" step="0.01" id="pf-${k}-ore" value="${esc(piano.situazione?.[k]?.ore ?? '')}"></td>
    <td><input type="number" step="0.01" id="pf-${k}-giorni" value="${esc(piano.situazione?.[k]?.giorni ?? '')}"></td></tr>`;
  const data = (id, v) => `<input type="date" id="${id}" value="${esc(v || '')}">`;
  const spunta = (id, si, testo) => `<label class="pf-spunta"><input type="checkbox" id="${id}" ${si ? 'checked' : ''}> <span>${testo}</span></label>`;

  apriDrawer(`Piano ferie ${anno} — ${dipendente}`, '', `<div class="pf">
    <p class="hint">Il modulo da consegnare alla Direzione entro il <strong>${dataIt(config.entro)}</strong>.</p>
    <div class="pf-due"><div class="field"><label>Area / ufficio</label><input type="text" id="pf-area" value="${esc(piano.area || '')}"></div>
      <div class="field"><label>Stato</label><select id="pf-stato">${opz(STATI, piano.stato)}</select></div></div>
    <h4>A. Situazione al ${dataIt(al)}</h4>
    <p class="hint">Si copia dal prospetto della Direzione. ${nuovo ? 'Proposta dai saldi dell’app: controllala.' : ''}</p>
    <table class="tbl"><thead><tr><th></th><th>Ore</th><th>Giorni</th></tr></thead><tbody>
      ${campoSit('ferie', 'Ferie')}${campoSit('ex_festivita', 'Ex festività')}${campoSit('banca', 'Banca ore')}</tbody></table>
    <h4>Chiusure dell’Ente</h4>
    <p class="hint">Già decise: si sceglie solo da dove scalarle.</p>
    <table class="tbl"><tbody>${(config.chiusure || []).map((x) => `<tr><td><strong>${esc(x.nome)}</strong><span class="cell-sub">${dataIt(x.dal)} → ${dataIt(x.al)} · ${ore(x)}</span></td>
      <td><select data-chiusura="${esc(x.dal)}" aria-label="Da dove si scala ${esc(x.nome)}">${monti(monteChiusura(piano, x.dal))}</select></td></tr>`).join('')}</tbody></table>
    <h4>B. Ferie oltre le chiusure</h4>
    <div id="pf-righe"></div>
    <button class="btn btn-ghost btn-sm" id="pf-aggiungi">+ Aggiungi un periodo</button>
    <h4>C. Rientro degli arretrati</h4>
    ${config.arretrati ? spunta('pf-c1', R.arretrati, `Uso la settimana dal ${dataIt(config.arretrati.dal)} al ${dataIt(config.arretrati.al)}`) : ''}
    ${spunta('pf-c2', R.finestra?.si, 'Uso la finestra della mia area')}
    <div class="pf-due">${data('pf-c2-dal', R.finestra?.dal)}${data('pf-c2-al', R.finestra?.al)}</div>
    <p class="hint">${(config.finestre || []).map((f) => `${esc(f.area)}: ${dataIt(f.dal)}-${dataIt(f.al)}`).join(' · ')}</p>
    ${spunta('pf-c3', R.settimanale?.si, 'Un giorno di ferie a settimana')}
    <div class="pf-tre"><input type="text" id="pf-c3-giorno" placeholder="es. lunedì" value="${esc(R.settimanale?.giorno || '')}">${data('pf-c3-dal', R.settimanale?.dal)}${data('pf-c3-al', R.settimanale?.al)}</div>
    <div class="field"><label>Altri periodi</label><input type="text" id="pf-c4" value="${esc(R.altri || '')}"></div>
    <p class="hint">Qui si dichiara il modo. Perché le ore entrino nel conto, scrivi le date anche in B.</p>
    <h4>D. Esigenze da segnalare</h4>
    <textarea id="pf-esigenze" rows="2">${esc(piano.esigenze || '')}</textarea>
    <div id="pf-esito" class="pf-esito" aria-live="polite"></div>
    ${spunta('pf-firma', false, 'Metti la firma scansionata e la data di oggi sul modulo')}
    <div class="pf-azioni"><button class="btn btn-primary" id="pf-salva">💾 Salva il piano</button>
      <button class="btn btn-ghost" id="pf-pdf">📄 Scarica il modulo (PDF)</button>
      <button class="btn btn-ghost" id="pf-registra">📅 Registra le chiusure</button></div></div>`);

  const raccogli = () => {
    const v = (id) => $(`#${id}`)?.value.trim() || null;
    const n = (id) => (v(id) == null ? null : Number(v(id)));
    return { dipendente, anno, area: v('pf-area'), stato: v('pf-stato'), esigenze: v('pf-esigenze'), richieste,
      situazione: Object.fromEntries(['ferie', 'ex_festivita', 'banca'].map((k) => [k, { ore: n(`pf-${k}-ore`), giorni: n(`pf-${k}-giorni`) }])),
      chiusure: [...document.querySelectorAll('[data-chiusura]')].map((s) => ({ dal: s.dataset.chiusura, monte: s.value })),
      rientro: { arretrati: !!$('#pf-c1')?.checked, finestra: { si: $('#pf-c2').checked, dal: v('pf-c2-dal'), al: v('pf-c2-al') },
        settimanale: { si: $('#pf-c3').checked, giorno: v('pf-c3-giorno'), dal: v('pf-c3-dal'), al: v('pf-c3-al') }, altri: v('pf-c4') } };
  };
  const conti = (p) => proiezione({ piano: p, config, orario, spettanze, righe });
  const nomeMonte = (m) => MONTI_PIANO.find((x) => x.monte === m).nome;
  const h = (min) => (min == null ? 'non calcolabile (manca la spettanza)' : `${oreCentesimi(min)} h`);
  function esito() {
    const p = raccogli(); const errori = controllaPiano(p, config, orario);
    if (errori.length) { $('#pf-esito').innerHTML = `<p class="pf-no">⚠ ${errori.map(esc).join('<br>⚠ ')}</p>`; return; }
    const c = conti(p);
    $('#pf-registra').disabled = !c.daRegistrare.length;
    $('#pf-esito').innerHTML = `<strong>Con questo piano restano</strong>
      <table class="tbl"><thead><tr><th>Al</th><th>Ex festività</th><th>Ferie</th></tr></thead><tbody>${c.saldi.map((s) => `<tr><td>${dataIt(s.al)}</td><td>${h(s.ex_festivita)}</td><td>${h(s.ferie)}</td></tr>`).join('')}</tbody></table>
      ${c.scoperti.map((s) => `<p class="pf-no">⚠ ${nomeMonte(s.monte)}: le ore maturate finiscono il ${dataIt(s.data)}, ne mancano ${oreCentesimi(-s.saldo)}.</p>`).join('')}
      ${c.diversi.length ? `<p class="pf-no">⚠ Già registrati con un’altra causale: ${c.diversi.map((d) => `${dataIt(d.data)} «${esc(d.causale)}»`).join(', ')}. Si correggono dalla Banca ore.</p>` : ''}
      <p class="hint">${c.daRegistrare.length ? `Chiusure ancora da registrare: ${c.daRegistrare.length} giorni.` : '✓ Le chiusure sono già tutte registrate.'}</p>`;
  }
  function disegnaRighe() {
    $('#pf-righe').innerHTML = richieste.map((r, i) => `<div class="pf-riga" data-i="${i}">
      <input type="date" data-k="dal" value="${esc(r.dal || '')}" aria-label="Dal"><input type="date" data-k="al" value="${esc(r.al || '')}" aria-label="Al">
      <select data-k="monte" aria-label="Da dove si scala">${monti(r.monte)}</select><input type="text" data-k="note" value="${esc(r.note || '')}" placeholder="Note" aria-label="Note">
      <button class="btn btn-ghost btn-sm" data-togli="${i}" aria-label="Togli il periodo">✕</button></div>`).join('') || '<p class="hint">Nessun periodo.</p>';
  }
  disegnaRighe(); esito();
  $('#pf-righe').addEventListener('change', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    richieste[Number(e.target.closest('[data-i]').dataset.i)][k] = e.target.value || null;
  });
  $('#pf-righe').addEventListener('click', (e) => {
    const b = e.target.closest('[data-togli]'); if (!b) return;
    richieste = richieste.filter((_, i) => i !== Number(b.dataset.togli)); disegnaRighe(); esito();
  });
  $('#pf-aggiungi').addEventListener('click', () => { richieste.push({ dal: null, al: null, monte: 'ferie', note: null }); disegnaRighe(); });
  $('.pf').addEventListener('change', esito);

  const salva = async () => {
    const p = raccogli(); const errori = controllaPiano(p, config, orario);
    if (errori.length) { toast(errori[0], 'err'); return null; }
    const { error } = await sb.from('s_piani_ferie').upsert({ ...p, aggiornato_da: state.email, updated_at: new Date().toISOString() }, { onConflict: 'dipendente,anno' });
    if (error) { toast('Salvataggio non riuscito: ' + error.message, 'err'); return null; }
    return p;
  };
  $('#pf-salva').addEventListener('click', async (e) => { const b = e.currentTarget; attendi(b, true); if (await salva()) toast('Piano ferie salvato.', 'ok'); attendi(b, false); });
  $('#pf-pdf').addEventListener('click', async (e) => {
    const b = e.currentTarget; attendi(b, true);
    try {
      const p = await salva(); if (!p) return;
      const conFirma = $('#pf-firma').checked;
      const firma = conFirma ? await firmaDipendente({ dipendente }) : null;
      if (conFirma && !firma) toast('La firma scansionata non c’è o non si legge: il modulo esce con la riga da firmare.', 'err');
      const byte = await pdfPianoFerie({ piano: p, config, orario, firma, data: conFirma ? oggiIso() : '' });
      const url = URL.createObjectURL(new Blob([byte], { type: 'application/pdf' }));
      const a = document.createElement('a'); a.href = url;
      a.download = `${oggiIso().replace(/-/g, '_')}_MOD_${dipendente.trim().split(/\s+/).reverse().join('-')}_piano-ferie-${anno}${p.stato === 'bozza' ? '_bozza' : ''}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (x) { toast(x.message, 'err'); } finally { attendi(b, false); }
  });
  $('#pf-registra').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    const p0 = raccogli(); if (controllaPiano(p0, config, orario).length) return toast('Prima sistema gli avvisi del piano.', 'err');
    const nuove = righeDaRegistrare(conti(p0).daRegistrare);
    if (!nuove.length) return;
    if (!confirm(`Registro ${nuove.length} giorni di chiusura, ${oreCentesimi(nuove.reduce((t, x) => t + x.ore_min, 0))} ore, in presenze e banca ore?`)) return;
    attendi(b, true);
    try {
      if (!await salva()) return;
      /* si rilegge adesso: un giorno già scritto altrove non si raddoppia */
      const giorni = nuove.map((x) => x.data);
      const [pres, extra] = await Promise.all([
        leggi(sb.from('s_presenze').select('data').eq('dipendente', dipendente).in('data', giorni)),
        leggi(sb.from('s_presenze_extra').select('data').eq('dipendente', dipendente).in('data', giorni).in('causale', CAUSALI_SALDO)),
      ]);
      const base = { dipendente, aggiornato_da: state.email };
      const movimenti = nuove.filter((x) => !extra.some((y) => y.data === x.data)).map((x) => ({ ...base, data: x.data, causale: x.causale, ore_min: x.ore_min, chiuso: true, note: `chiusura dell’Ente, piano ferie ${anno}` }));
      const griglia = nuove.filter((x) => !pres.some((y) => y.data === x.data)).map((x) => ({ ...base, data: x.data, datore: 'CPT', tot_min: 0, note: x.causale }));
      if (movimenti.length) { const { error } = await sb.from('s_presenze_extra').insert(movimenti); if (error) throw error; }
      if (griglia.length) { const { error } = await sb.from('s_presenze').insert(griglia); if (error) throw new Error(`banca ore scritta, griglia no: ${error.message}`); }
      righe = [...righe, ...movimenti]; esito();
      toast(`Chiusure registrate: ${movimenti.length} giorni.`, 'ok'); dopo?.();
    } catch (x) { toast('Registrazione non riuscita: ' + x.message, 'err'); } finally { attendi(b, false); esito(); }
  });
}
