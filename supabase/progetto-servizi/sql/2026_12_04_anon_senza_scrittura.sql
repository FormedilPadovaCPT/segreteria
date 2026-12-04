-- PROGETTO SERVIZI: ANON NON SCRIVE IN NESSUNA TABELLA (04/12/2026, controllo di coerenza, punto B22).
--
-- Le tabelle del portale avevano già la scrittura revocata ad anon, tranne due nate o rimaste fuori:
-- iscrizioni_pubbliche (tutti i permessi, RLS attiva con zero policy) e notizie (scrittura concessa,
-- ferma per la policy «Solo admin Formedil»). Il portale scrive solo dalle funzioni con la chiave di
-- servizio; anon legge le notizie in vetrina, e quella lettura resta.
-- Qui: via la scrittura ad anon su tutte le tabelle, e le tabelle nuove nascono già senza.

revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from anon;

revoke usage, update on all sequences in schema public from anon;

alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon;
alter default privileges for role postgres in schema public
  revoke usage, update on sequences from anon;
