-- ANON NON SCRIVE IN NESSUNA TABELLA DEL GESTIONALE (04/12/2026, controllo di coerenza, punto B22,
-- deciso dall'utente: «su tutto»).
--
-- Il 13/09/2026 (2026_09_13_portale_sicurezza.sql) si era tolta ad anon la scrittura sulle 9 tabelle
-- del portale di allora: «la RLS le proteggeva già, ma una policy sbagliata domani non basterà ad
-- aprirle». Le tabelle nate dopo erano tornate a riceverla da sole, perché l'impostazione di partenza
-- di Supabase (pg_default_acl del ruolo postgres sullo schema public) dà ad anon tutti i permessi su
-- ogni tabella nuova. Al 04/12 anon poteva aggiungere, modificare e cancellare su circa 140 tabelle,
-- visite, imprese, protocollo e pratiche comprese; la RLS lo fermava (le 39 policy aperte a «public»
-- chiedono tutte un utente col suo accesso), quindi oggi nessuna esposizione.
--
-- Qui: (1) via la scrittura ad anon su tutte le tabelle e le viste di public; la LETTURA resta, la
-- ferma la RLS e qualche pagina può leggere prima dell'accesso; (2) via ad anon le sequenze; (3) le
-- tabelle nuove nascono già senza scrittura per anon. Le app lavorano con l'utente collegato
-- (authenticated) o con la chiave di servizio (service_role): nessuno dei due è toccato.
-- Lo controlla ogni lunedì giro_salute.py regole («Tabelle scrivibili dal ruolo anonimo»).

revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from anon;

revoke usage, update on all sequences in schema public from anon;

alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon;
alter default privileges for role postgres in schema public
  revoke usage, update on sequences from anon;
