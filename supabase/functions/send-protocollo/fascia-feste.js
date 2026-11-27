/* ============================================================
   LA FASCIA DELLE FESTE, PER LA EDGE FUNCTION (27/11/2026).
   Stessa strada del logo (vedi firma-logo.js): niente immagine
   incorporata come stringa, che al deploy si può troncare. La fascia
   si scarica dal SITO (img/natale-2026-ufficio.jpg, in git) e si
   controlla con lo SHA-256 scritto in FESTE_UFFICIO (firma.js). Se
   non arriva o non è lei, la mail parte senza fascia: meglio niente
   che un'immagine rotta.
   Modulo senza dipendenze: gira in Deno e in Node (le prove).
   ============================================================ */

const esadecimale = (buf) => [...new Uint8Array(buf)]
  .map((b) => b.toString(16).padStart(2, '0')).join('');

/* { ok: true, byte } oppure { ok: false, motivo }. Non lancia mai. */
export async function caricaFascia(fascia, scarica = fetch) {
  try {
    const r = await scarica(fascia.url);
    if (!r.ok) return { ok: false, motivo: `il sito ha risposto ${r.status}` };
    const byte = new Uint8Array(await r.arrayBuffer());
    const sha = esadecimale(await crypto.subtle.digest('SHA-256', byte));
    if (sha !== fascia.sha256) return { ok: false, motivo: `impronta diversa da quella attesa (${sha.slice(0, 12)}…)` };
    return { ok: true, byte };
  } catch (e) {
    return { ok: false, motivo: (e && e.message) || String(e) };
  }
}

/* il blocco in testa alla mail, sopra il timbro */
export function fasciaHtml(fascia) {
  return `<div style="margin:0 0 20px"><img src="cid:${fascia.cid}" width="${fascia.larghezza}" height="${fascia.altezza}" alt="${fascia.alt.replace(/"/g, '&quot;')}" style="display:block;width:${fascia.larghezza}px;height:${fascia.altezza}px;border:0;outline:none;text-decoration:none;"></div>`;
}
