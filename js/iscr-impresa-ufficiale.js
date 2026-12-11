/* ============================================================================
   L'IMPRESA DEL MODULO D'ISCRIZIONE, DAI DATI UFFICIALI          (11/12/2026)

   Chiesto dall'utente: le iscrizioni dal portale sono un momento in cui sono
   gli altri a contattare l'ufficio, e servono ad arricchire l'anagrafica.
   Quando la P.IVA scritta nel modulo non è fra le imprese, la finestra di
   conferma chiede i dati ufficiali (la stessa funzione del pulsante «Dati
   ufficiali» della scheda impresa: InfoCamere + VIES) e propone di creare
   l'impresa; quando c'è, alla conferma se ne completano i soli campi vuoti.

   Regole (CLAUDE.md, «ogni mail lavorata aggiorna l'anagrafica»):
   - un'organizzazione nuova si crea SOLO con la P.IVA verificata: senza una
     risposta buona di InfoCamere o VIES non si propone niente. Lo ricontrolla
     anche il database (iscr_impresa_da_ufficiali legge il registro della
     funzione), quindi la pagina da sola non basta a far nascere un'impresa;
   - il nome è quello ufficiale così com'è, la forma giuridica nel suo campo;
   - un'impresa cessata o in liquidazione non si crea in automatico.

   Modulo senza import: si prova in Node (test/iscr-impresa-ufficiale.test.mjs).
   ============================================================================ */

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CF16 = /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/;

/* Il codice dell'impresa scritto nel modulo, ripulito: «IT 057…», spazi e
   punti via. 11 cifre = partita IVA, 16 caratteri = codice fiscale (ditte
   individuali che scrivono quello). Altrimenti null: non c'è niente da chiedere. */
export function codiceDaModulo(s) {
  let x = String(s == null ? '' : s).toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (/^IT\d{11}$/.test(x)) x = x.slice(2);
  if (/^\d{11}$/.test(x)) return { piva: x, cf: '', chiave: x };
  if (CF16.test(x)) return { piva: '', cf: x, chiave: x };
  return null;
}

const CHIUSA = /cessat|inattiv|liquidaz|fallim|scioglim|cancellat/i;

/* Dalla risposta di dati-impresa-ufficiali a: { verificata, dati, motivo, stato }.
   dati = ciò che si manda al database (iscr_impresa_da_ufficiali). */
export function esitoUfficiale(resp, codice) {
  const ic = resp && resp.infocamere && resp.infocamere.esito === 'ok' ? resp.infocamere.dati || {} : null;
  const vi = resp && resp.vies && resp.vies.esito === 'ok' ? resp.vies.dati || {} : null;
  if (!ic && !vi) {
    const perche = [];
    const v = resp && resp.vies, i = resp && resp.infocamere;
    if (v && v.esito && v.esito !== 'non_interrogato') perche.push('VIES: ' + (v.messaggio || v.esito));
    if (i && i.esito && i.esito !== 'non_interrogato') perche.push('InfoCamere: ' + (i.messaggio || i.esito));
    return { verificata: false, motivo: perche.join('; ') || 'nessuna delle due fonti ha risposto' };
  }
  if (ic && CHIUSA.test(ic.stato || '')) {
    return { verificata: false, stato: ic.stato, motivo: `nel Registro Imprese risulta «${ic.stato}»: non la creo in automatico` };
  }
  const ragione = String((ic && ic.ragione_sociale) || (vi && vi.ragione_sociale) || '').replace(/\s+/g, ' ').trim();
  if (!ragione) return { verificata: false, motivo: 'i dati ufficiali non hanno la ragione sociale' };

  const c = codice || {};
  const piva = vi ? (resp.vies.chiave || c.piva || '') : (c.piva && ic && ic.cf === c.piva ? c.piva : '');
  const cf = (ic && ic.cf) || c.cf || '';
  const sede = ic && ic.indirizzo ? ic : (vi && vi.indirizzo ? vi : {});
  const fonte = ic && vi ? 'InfoCamere e VIES' : (ic ? 'InfoCamere' : 'VIES');
  return {
    verificata: true,
    stato: ic ? ic.stato || '' : '',
    dati: {
      piva, cf, ragione_sociale: ragione,
      indirizzo: sede.indirizzo || '', comune: sede.comune || '', cap: sede.cap || '', prov: sede.prov || '',
      tipo_impresa: (ic && ic.forma_app) || '', fonte,
    },
  };
}

/* La riga di sede da mostrare: «VIA ROMA 3, 35127 PADOVA (PD)» */
export function sedeTesto(d) {
  if (!d) return '';
  const luogo = [d.cap, d.comune].filter(Boolean).join(' ') + (d.prov ? ` (${d.prov})` : '');
  return [d.indirizzo, luogo.trim()].filter(Boolean).join(', ');
}

/* Il campo «La sua impresa» di una riga dell'istruttoria.
   imp = p.impresa dell'istruttoria; esito = undefined (nessun codice), 'attesa', o esitoUfficiale(...). */
export function campoImpresaHtml(i, imp, esito) {
  imp = imp || {};
  const cand = imp.candidati || [];
  const opzioni = cand.map((k) => `<option value="${esc(k.impresa_id)}" selected
      >${esc(k.ragione_sociale)}${k.comune ? ' · ' + esc(k.comune) : ''}${
        k.stato_cassa ? ' · ' + esc(k.stato_cassa) : ''}</option>`).join('');
  const ok = esito && esito !== 'attesa' && esito.verificata;
  const nuova = !cand.length && ok;
  let nota = '';
  if (cand.length) {
    if (ok) nota = `🔎 Dati ufficiali (${esc(esito.dati.fonte)}): alla conferma si completano i soli campi vuoti della scheda dell'impresa.`;
  } else if (!imp.piva) {
    nota = 'Non trovata in anagrafica. Se è nuova, creala dalla pagina <strong>Imprese</strong> e poi torna qui.';
  } else if (esito === 'attesa') {
    nota = `⏳ Non è in anagrafica: chiedo a InfoCamere e VIES i dati della P.IVA ${esc(imp.piva)}…`;
  } else if (nuova) {
    const d = esito.dati;
    nota = `Non è in anagrafica. Dati ufficiali (${esc(d.fonte)}): <strong>${esc(d.ragione_sociale)}</strong>${
      sedeTesto(d) ? ' · ' + esc(sedeTesto(d)) : ''}${d.piva ? ' · P.IVA ' + esc(d.piva) : ''}${
      d.tipo_impresa ? ' · forma giuridica ' + esc(d.tipo_impresa) : ''}.<br>Confermando nasce la scheda dell'impresa
      con questi dati e la persona le viene collegata.`;
  } else {
    nota = `<span style="color:var(--rosso)">Non è in anagrafica e la P.IVA ${esc(imp.piva)} non risulta verificata${
      esito && esito.motivo ? ` (${esc(esito.motivo)})` : ''}: l'impresa non si crea.</span>
      Se il numero è giusto, creala dalla pagina <strong>Imprese</strong> e poi torna qui.`;
  }
  return `
      <div class="field" style="margin:0" data-iz-impbox="${i}"><label>La sua impresa
        <span class="hint">${imp.ereditata ? '(non indicata: vale quella di chi ha compilato)' : ''}</span></label>
        <div class="hint" style="margin:0 0 4px">Sul modulo: <strong>${esc(imp.ragione_sociale || '—')}</strong>${
          imp.piva ? ' · ' + esc(imp.piva) : ''}</div>
        <select data-iz-imp="${i}">
          ${opzioni}
          ${nuova ? '<option value="__nuova" selected>➕ crea l\'impresa coi dati ufficiali</option>' : ''}
          <option value="">— nessun aggancio: resta il solo nome scritto</option>
        </select>
        ${nota ? `<p class="hint" style="margin:4px 0 0">${nota}</p>` : ''}
      </div>`;
}

/* Che cosa aggiungere alla scelta della riga, secondo la tendina. */
export function sceltaImpresa(valore, imp, esito) {
  const cand = ((imp && imp.candidati) || []).map((k) => k.impresa_id);
  const ok = esito && esito !== 'attesa' && esito.verificata;
  if (valore === '__nuova') {
    return ok ? { impresa_id: null, impresa_ufficiale: esito.dati, impresa_ufficiale_per: '__nuova' } : { impresa_id: null };
  }
  if (valore && ok && cand.includes(valore)) {
    return { impresa_id: valore, impresa_ufficiale: esito.dati, impresa_ufficiale_per: valore };
  }
  return { impresa_id: valore || null };
}

/* I messaggi dopo la conferma: imprese nuove, completate, avvisi. */
export function messaggiImprese(data) {
  const out = [];
  const nuove = (data && data.imprese_nuove) || [];
  const compl = (data && data.imprese_completate) || [];
  const avvisi = (data && data.imprese_avvisi) || [];
  if (nuove.length) out.push({ tipo: 'ok', testo: `Impres${nuove.length === 1 ? 'a nuova' : 'e nuove'} in anagrafica coi dati ufficiali — ${
    nuove.map((x) => x.ragione_sociale).join(' · ')}.` });
  if (compl.length) out.push({ tipo: 'ok', testo: `Impres${compl.length === 1 ? 'a completata' : 'e completate'} coi dati ufficiali — ${
    compl.map((x) => `${x.ragione_sociale}: ${(x.campi || []).join(', ')}`).join(' · ')}.` });
  if (avvisi.length) out.push({ tipo: 'err', testo: `Impresa non creata — ${avvisi.join(' · ')}.` });
  return out;
}
