/* ============================================================================
   IL RIEPILOGO DELLE RISPOSTE AL QUESTIONARIO DI GRADIMENTO   (15/12/2026)

   Chiesto dalla segreteria dopo il convegno ITL: la scheda del corso dava solo
   i conteggi (quante risposte, utilità media, voti bassi), e per sapere CHE
   COSA avevano risposto non c'era niente da stampare.

   Qui solo il conto, senza pagina e senza database, così si prova in Node:
   le risposte stanno in s_quest_risposte.risposte come { "<id domanda>": valore },
   con valore numero (scala 1-5), testo (scelta singola o testo libero) o
   elenco (più risposte).

   Le regole:
   · le risposte «oltre il tetto» (o fuori dalla finestra) si conservano ma
     restano fuori dalle medie, come nella scheda: qui si contano a parte;
   · una domanda saltata non abbassa la media: il «su quanti» è sempre quello
     di chi ha risposto a quella domanda, e si stampa;
   · le scelte si elencano nell'ordine delle opzioni della domanda; un valore
     che fra le opzioni non c'è più (opzione riscritta dopo le prime risposte)
     non si butta, si accoda col testo con cui è arrivato;
   · ⚠️ i commenti liberi si stampano in ORDINE ALFABETICO, non d'arrivo: il
     questionario è anonimo e l'ordine d'arrivo, accostato all'ordine delle
     firme d'uscita sul registro, è la strada più corta per risalire a chi ha
     scritto (stessa ragione per cui si conserva la data e non l'ora).
   ============================================================================ */

const vuoto = (v) => v === undefined || v === null
  || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);

const SCALA = [1, 2, 3, 4, 5];
export const ETICHETTE_SCALA = { 1: 'per niente', 2: 'poco', 3: 'così così', 4: 'utile', 5: 'molto' };

function contaScelte(d, valori) {
  const conti = new Map((d.opzioni || []).map((o) => [String(o), 0]));
  for (const v of valori) {
    for (const x of [].concat(v)) {
      const k = String(x).trim();
      if (!k) continue;
      conti.set(k, (conti.get(k) || 0) + 1);
    }
  }
  const opzioni = new Set((d.opzioni || []).map(String));
  return [...conti.entries()].map(([testo, n]) => ({ testo, n, fuoriElenco: !opzioni.has(testo) }));
}

export function riepilogoRisposte(domande, risposte) {
  const tutte = risposte || [];
  const valide = tutte.filter((r) => !r.oltre_tetto);
  const out = {
    totale: valide.length,
    online: valide.filter((r) => r.fonte !== 'carta').length,
    carta: valide.filter((r) => r.fonte === 'carta').length,
    fuori: tutte.length - valide.length,
    domande: [],
  };
  for (const d of domande || []) {
    const valori = valide.map((r) => (r.risposte || {})[String(d.id)]).filter((v) => !vuoto(v));
    const base = { id: d.id, testo: d.testo, tipo: d.tipo, risposero: valori.length };
    if (d.tipo === 'scala') {
      const voti = valori.map(Number).filter((n) => SCALA.includes(n));
      const conti = SCALA.map((v) => ({ voto: v, n: voti.filter((x) => x === v).length }));
      const media = voti.length ? Math.round((voti.reduce((s, x) => s + x, 0) / voti.length) * 10) / 10 : null;
      out.domande.push({ ...base, risposero: voti.length, conti, media });
    } else if (d.tipo === 'scelta' || d.tipo === 'multipla') {
      out.domande.push({ ...base, scelte: contaScelte(d, valori) });
    } else {
      const testi = valori.map((v) => String([].concat(v).join(' ')).replace(/\s+/g, ' ').trim()).filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' }));
      out.domande.push({ ...base, risposero: testi.length, testi });
    }
  }
  return out;
}

/* «4,7» — la virgola italiana, una cifra decimale */
export const mediaIt = (m) => (m == null ? '—' : String(m.toFixed(1)).replace('.', ','));
/* percentuale intera sul numero di chi ha risposto a quella domanda */
export const perc = (n, su) => (su ? Math.round((n / su) * 100) : 0);
