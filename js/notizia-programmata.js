/* Pubblicazione differita della notizia nell'app servizi (07/12/2026, chiesta dall'utente:
   «così possiamo fare tutto e poi non rischiamo di dimenticarcene»).
   Il portale nasconde da sé una notizia con la data di pubblicazione nel futuro e la mostra
   quel giorno, con l'avviso sui telefoni dal giro delle 7 (06/11/2026). Qui solo le regole
   della pagina, pure, provate in test/notizia-programmata.test.mjs. Date in forma aaaa-mm-gg. */

/** La data proposta: quella «Da pubblicare il» del post, se non è già passata; altrimenti oggi. */
export function dataNotiziaProposta(dataProgrammata, oggi) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dataProgrammata || '')) ? dataProgrammata : '';
  return d && d > oggi ? d : oggi;
}

/** Com'è messa la notizia di questo post: 'nessuna' | 'programmata' | 'uscita'. */
export function statoNotizia(app, oggi) {
  if (!app || (!app.notizia_id && !app.manuale && !app.at)) return 'nessuna';
  if (app.programmata_per && app.programmata_per > oggi) return 'programmata';
  return 'uscita';
}

/** Il testo della domanda prima di premere: chiaro se esce adesso o quel giorno. */
export function domandaNotizia(data, oggi, dataIt) {
  return data > oggi
    ? `Programmo la notizia nell'app servizi: resta nascosta e compare da sola il ${dataIt(data)}, con l'avviso sui telefoni dalle 7. Va bene?`
    : 'Pubblico ADESSO la notizia nell\'app servizi?';
}
