-- 2026_12_09 — SECONDA PARTE: nomi e cognomi con l'iniziale maiuscola, d'ora in poi e sull'esistente
-- (vedi 2026_12_09_nome_proprio.sql per la regola e le scelte dell'utente). Da applicare solo dopo l'ok
-- all'anteprima 9_APPLICATIVI/Gestionale_Visite_APP/manutenzione/2026_12_09_ELEN_gestionale_anteprima-nomi-con-iniziale-maiuscola.xlsx
--
-- 1. Trigger: ogni nome e cognome che entra o si salva in `persone`, e ogni nominativo di `s_corsi_iscritti`,
--    passa da nome_proprio(), da qualunque app o modulo arrivi. Il nome del trigger delle persone
--    («0n») lo fa girare dopo la pulizia del codice fiscale e PRIMA del controllo delle inversioni, che
--    così vede già il nome sistemato. Le imprese non si toccano.
-- 2. Copia di sicurezza dei valori di prima (bk_2026_12_09_nomi_*), per tornare indietro riga per riga.
-- 3. La conversione dell'esistente si fa a lotti, fuori da questo file (vedi in fondo).

create or replace function public.tg_persone_nome_proprio()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  new.nome := public.nome_proprio(new.nome);
  new.cognome := public.nome_proprio(new.cognome);
  return new;
end $function$;

drop trigger if exists trg_persone_0n_nome_proprio on public.persone;
create trigger trg_persone_0n_nome_proprio
  before insert or update of nome, cognome on public.persone
  for each row execute function public.tg_persone_nome_proprio();

create or replace function public.tg_iscritti_nome_proprio()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  new.nominativo := public.nome_proprio(new.nominativo);
  return new;
end $function$;

drop trigger if exists trg_s_corsi_iscritti_nome_proprio on public.s_corsi_iscritti;
create trigger trg_s_corsi_iscritti_nome_proprio
  before insert or update of nominativo on public.s_corsi_iscritti
  for each row execute function public.tg_iscritti_nome_proprio();

create table if not exists public.bk_2026_12_09_nomi_persone as
  select persona_id, nome, cognome, now() copiato_il from public.persone
   where nome is distinct from public.nome_proprio(nome) or cognome is distinct from public.nome_proprio(cognome);
create table if not exists public.bk_2026_12_09_nomi_iscritti as
  select id, nominativo, now() copiato_il from public.s_corsi_iscritti
   where nominativo is distinct from public.nome_proprio(nominativo);
alter table public.bk_2026_12_09_nomi_persone enable row level security;
alter table public.bk_2026_12_09_nomi_iscritti enable row level security;
revoke all on public.bk_2026_12_09_nomi_persone, public.bk_2026_12_09_nomi_iscritti from anon, authenticated;

-- Conversione, a lotti (uno per esecuzione, N da 0 a 8), con jwt della segreteria impostato:
--   update public.persone set nome = nome, cognome = cognome
--    where abs(hashtext(persona_id::text)) % 9 = N
--      and (nome is distinct from public.nome_proprio(nome) or cognome is distinct from public.nome_proprio(cognome));
--   update public.s_corsi_iscritti set nominativo = nominativo
--    where nominativo is distinct from public.nome_proprio(nominativo);
-- Poi pres_ripubblica() sui corsi con le firme aperte, perché il portale mostri i nomi nuovi.
