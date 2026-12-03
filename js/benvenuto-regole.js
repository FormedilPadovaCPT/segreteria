/* ============================================================
   Benvenuto alle imprese nuove iscritte C.E.I.V. — regole pure
   (27/11/2026, chiesto dall'utente: a ogni lista della Cassa caricata,
   l'elenco delle imprese che prima non c'erano e la mail di benvenuto).

   Niente database e niente pagina qui: solo le scelte, perché si possano
   provare con node --test (test/benvenuto-regole.test.mjs).

   Le regole sono quelle usate a mano per il primo invio (Prot_26-27_0176,
   25/11/2026), decise dall'utente:
   - l'indirizzo è quello della lista della Cassa; se manca, è scritto male
     o è una PEC, il primo indirizzo non PEC dell'anagrafica;
   - le PEC si escludono: rifiutano le mail normali;
   - una sola mail, A cpt@ e le imprese in copia nascosta, a lotti da 100;
   - protocollo in uscita col testo completo, ma la mail parte da Outlook:
     niente timbro (scelta dell'utente del 25/11).
   ============================================================ */

export const LOTTO_MAX = 100;
export const INDIRIZZO_UFFICIO = 'cpt@formedilpadova.it';

const VALIDO = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;
/* le caselle PEC: per dominio o per un'etichetta «pec»/«legalmail»/«cert» */
const PEC = /(^|[@.])(pec|legalmail|postacert|arubapec|pecimprese|cert|registerpec|sicurezzapostale|gigapec|mypec|lamiapec|legpec|geopec|pecsicura|pecaruba|peceasy|servicepec|artipec)[.@-]|@pec|\.pec\.|consulentidellavoropec/i;

export const pulito = (e) => String(e || '').trim().toLowerCase();
export const valido = (e) => VALIDO.test(pulito(e));
export const pec = (e) => PEC.test(pulito(e));

/* Sceglie l'indirizzo di una candidata.
   Restituisce { email, fonte, avviso }:
   - fonte: 'lista' | 'anagrafica' | null
   - avviso: null | 'nessuno' (nessun indirizzo) | 'solo-pec' | 'scritto-male' */
export function sceltaIndirizzo({ email_lista = null, email_anagrafica = [], pec_anagrafica = null } = {}) {
  const lista = pulito(email_lista);
  const anag = (email_anagrafica || []).map(pulito).filter(Boolean);
  if (lista && valido(lista) && !pec(lista)) return { email: lista, fonte: 'lista', avviso: null };
  const buona = anag.find((e) => valido(e) && !pec(e));
  if (buona) return { email: buona, fonte: 'anagrafica', avviso: null };
  const tutte = [lista, ...anag, pulito(pec_anagrafica)].filter(Boolean);
  if (!tutte.length) return { email: null, fonte: null, avviso: 'nessuno' };
  if (tutte.some((e) => valido(e) && pec(e)) && !tutte.some((e) => !valido(e))) return { email: null, fonte: null, avviso: 'solo-pec' };
  if (tutte.some((e) => !valido(e))) return { email: null, fonte: null, avviso: 'scritto-male', grezzo: tutte.find((e) => !valido(e)) };
  return { email: null, fonte: null, avviso: 'solo-pec' };
}

export const AVVISI = {
  nessuno: 'nessun indirizzo, né in lista né in anagrafica',
  'solo-pec': 'solo PEC: esclusa (rifiuta le mail normali)',
  'scritto-male': 'indirizzo scritto male: correggilo qui',
};

/* Stato di una candidata, per la pagina */
export function statoCandidata(c) {
  if (c.esito === 'inviata') return 'inviata';
  if (c.esito === 'preparata') return 'preparata';
  if (c.esito === 'esclusa') return 'esclusa';
  return 'da-fare';
}

/* Le liste presenti fra le candidate, dalla più recente */
export function listeDelleCandidate(cand) {
  return [...new Set((cand || []).map((c) => c.prima_lista).filter(Boolean))].sort().reverse();
}

/* Divide in lotti da LOTTO_MAX */
export function lotti(arr, n = LOTTO_MAX) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

/* Indirizzi doppi: due imprese con lo stesso indirizzo (spesso il consulente)
   ricevono una mail sola. Restituisce gli indirizzi unici, nell'ordine. */
export function senzaDoppi(indirizzi) {
  const visti = new Set(); const out = [];
  for (const e of indirizzi.map(pulito)) if (e && !visti.has(e)) { visti.add(e); out.push(e); }
  return out;
}

/* Le immagini della pagina diventano parti della mail: src="img/x" -> cid:x.
   Restituisce { html, cid: [nomi dei file] }. */
export function htmlConCid(html) {
  const cid = [];
  const out = html.replace(/src="img\/([^"]+)"/g, (_, f) => { if (!cid.includes(f)) cid.push(f); return `src="cid:${f}"`; });
  return { html: out, cid };
}

/* Toglie quello che `re` trova finché non ne resta: una passata sola lascia un
   tag ricomposto dai pezzi intorno (es. «<sty<style></style>le>»). */
function togliFinoAFermo(s, re, sost = '') {
  let prima;
  do { prima = s; s = s.replace(re, sost); } while (s !== prima);
  return s;
}

/* Il testo semplice della mail, per chi non legge l'HTML e per il protocollo */
export function testoSemplice(html) {
  let t = togliFinoAFermo(html, /<style[\s\S]*?<\/style\s*>/gi);
  t = togliFinoAFermo(t, /<title>[\s\S]*?<\/title\s*>/gi);
  t = t.replace(/<a [^>]*href="(https?:[^"]+)"[^>]*>([^<]*)<\/a>/g, '$2 ($1)')
    .replace(/<(br|\/p|\/h2|\/tr|\/span|\/a)[^>]*>/g, '\n');
  return togliFinoAFermo(t, /<[^>]+>/g)
    .replace(/&middot;/g, '·').replace(/&rsaquo;/g, '›').replace(/&raquo;/g, '»').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .split('\n').map((r) => r.trim()).filter(Boolean)
    .map((r) => r.replace(/^›(\S)/, '› $1'))
    .join('\n\n');
}

/* Il corpo per il protocollo: la mail senza la firma in fondo (la regola del
   02/10: niente firma nel campo note). La firma comincia con «FORMEDIL PADOVA ·». */
export function corpoSenzaFirma(testo) {
  const i = testo.lastIndexOf('FORMEDIL PADOVA · Area Sicurezza e Salute');
  return (i > 0 ? testo.slice(0, i) : testo).trim();
}

/* Il campo note del protocollo: Da, A, Ccn per lotto, Oggetto, Allegati, testo */
export function notaProtocollo({ oggetto, lottiIndirizzi, testo }) {
  const tot = lottiIndirizzi.reduce((s, l) => s + l.length, 0);
  const ccn = lottiIndirizzi.length === 1
    ? [`Ccn: ${lottiIndirizzi[0].join(', ')}`]
    : [`Ccn: ${tot} imprese in ${lottiIndirizzi.length} mail uguali, una per lotto:`,
       ...lottiIndirizzi.map((l, i) => `Ccn lotto ${String(i + 1).padStart(2, '0')} (${l.length}): ${l.join(', ')}`)];
  return [
    'Da: Formedil Padova - Area Sicurezza e Salute <cpt@formedilpadova.it>',
    `A: ${INDIRIZZO_UFFICIO}`,
    ...ccn,
    `Oggetto: FORMEDIL Padova -AREA SICUREZZA E SALUTE- ${oggetto}`,
    'Allegati: nessuno (listino, calendario dei corsi e scheda di iscrizione si scaricano dai pulsanti della mail)',
    '',
    corpoSenzaFirma(testo),
  ].join('\n');
}

/* componiEml non conosce la copia nascosta: la riga Bcc va subito dopo «To:».
   Lo script delle bozze di Outlook (bozze_outlook.ps1) la passa a Outlook. */
export function conCcn(eml, indirizzi) {
  const aCapo = eml.includes('\r\n') ? '\r\n' : '\n';
  const righe = eml.split(aCapo);
  const i = righe.findIndex((r) => r.startsWith('To: '));
  if (i < 0) throw new Error('riga To: non trovata nella mail');
  if (righe.some((r) => r.startsWith('Bcc: '))) throw new Error('la mail ha già una riga Bcc');
  righe.splice(i + 1, 0, `Bcc: ${indirizzi.join(', ')}`);
  return righe.join(aCapo);
}

/* Nome della bozza: col numero di protocollo, così l'app la aggancia dal nome */
export function nomeFileBozza({ data, codiceProt, lotto = null, nLotti = 1 }) {
  const d = String(data).replace(/-/g, '_');
  const l = nLotti > 1 ? `_lotto-${String(lotto).padStart(2, '0')}` : '';
  return `${d}_POST_mail_benvenuto-nuove-imprese-CEIV${l}_${codiceProt}.eml`;
}
