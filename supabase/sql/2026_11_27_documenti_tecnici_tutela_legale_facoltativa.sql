-- Documenti dei tecnici: la polizza di tutela legale/penale, facoltativa (27/11/2026, chiesto dall'utente:
-- «tieni traccia anche della tutela penale visto che l'ha inviata», dopo il Prot_26-27_0179 di Barellas).
--
-- Il contratto (art. 5) chiede tre polizze: RC professionale, RC verso terzi, infortuni. La tutela legale
-- non la chiede, ma tre tecnici l'hanno consegnata (Simonetto 0154, Balladore 0161, Barellas 0179) e
-- serve sapere fino a quando vale. Nuova colonna s_doc_requisito.facoltativo: un requisito facoltativo
-- senza documenti non è «mancante» (la casella resta «—», non entra negli avvisi né nel cruscotto, e nel
-- gestionale il tecnico non la vede); se il documento c'è, se ne segue la scadenza come per le altre.
-- crediti_formativi() restituisce il requisito con to_jsonb(r): la colonna arriva da sola al gestionale.

alter table public.s_doc_requisito add column if not exists facoltativo boolean not null default false;
comment on column public.s_doc_requisito.facoltativo is
  'true = non lo chiede il contratto: si registra se il tecnico lo consegna; senza documenti non è «mancante» (27/11/2026)';

-- la tutela legale va accanto alle altre polizze, prima dei titoli
update public.s_doc_requisito set ordine = ordine + 1 where ordine >= 5;

insert into public.s_doc_requisito
  (codice, descrizione, breve, fonte, note, per_chi, rinnovo, durata_mesi, preavviso_giorni, ordine, attivo, facoltativo)
values
  ('polizza_tutela_legale', 'Polizza tutela legale (anche penale)', 'Tutela legale',
   'Non prevista dal contratto: si registra quando il tecnico la consegna (deciso dall''utente il 27/11/2026)',
   'Facoltativa. Paga avvocato e spese di un procedimento che riguarda il tecnico per il suo lavoro (penale, e secondo la polizza anche civile o amministrativo). Non sostituisce nessuna delle tre polizze dell''art. 5.',
   'tecnici', 'scadenza', 12, 60, 5, true, true)
on conflict (codice) do nothing;
