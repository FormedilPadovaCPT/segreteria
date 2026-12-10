-- ============================================================
-- Cantieri critici: il PARERE dei componenti della Commissione Sicurezza dall'app
-- (10/12/2026, chiesto dall'utente: «i componenti della commissione hanno accesso
-- al gestionale … potrebbero esprimere un parere come fa il vicepresidente, ma
-- rimane il presidente l'unico titolato a decidere»).
--
-- · is_commissione(): un account di sola lettura con carica «consigliere». Gli
--   account dei consiglieri li crea solo la pagina «Commissione Sicurezza» della
--   segreteria dalle nomine attive (verificato il 10/12/2026: 6 consiglieri, tutti
--   fra gli 8 nominati; gli altri due sono Presidente e Vicepresidente, che hanno
--   la loro strada).
-- · Il componente vede SOLO i casi passati alla Commissione (evento «demandata»
--   con dati.chi = 'commissione', scritto dalla segreteria con «Porta al Presidente
--   o alla Commissione»), con la loro cronologia: non tutto il registro.
-- · s_critico_parere_commissione scrive un evento «decisione» marcato parere
--   (come la proposta della Commissione registrata a mano dalla segreteria): non è
--   mai una decisione, non sblocca la segnalazione (che vuole decisione_organo del
--   Presidente, vedi tg_critici_eventi_decisione). Ognuno scrive il suo, col nome.
-- ============================================================

create or replace function public.is_commissione()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.app_ruoli
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and ruolo = 'viewer' and stato = 'attivo' and carica = 'consigliere'
  );
$$;
revoke execute on function public.is_commissione() from public, anon;
grant execute on function public.is_commissione() to authenticated;

-- il caso è stato passato alla Commissione? (security definer: le policy dei casi
-- e degli eventi si leggono a vicenda, così non si richiamano in cerchio)
create or replace function public.s_critico_chiesto_commissione(p_id bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.s_cantieri_critici_eventi
    where critico_id = p_id and tipo = 'demandata' and dati ->> 'chi' = 'commissione'
  );
$$;
revoke execute on function public.s_critico_chiesto_commissione(bigint) from public, anon;
grant execute on function public.s_critico_chiesto_commissione(bigint) to authenticated;

drop policy if exists s_cantieri_critici_sel on public.s_cantieri_critici;
create policy s_cantieri_critici_sel on public.s_cantieri_critici for select to authenticated using (
  (segnalato_da = lower(coalesce((select auth.jwt()) ->> 'email', '')))
  or (select is_segreteria()) or (select is_coordinatore()) or (select is_direttore()) or (select is_presidenza())
  or ((select is_commissione()) and public.s_critico_chiesto_commissione(id))
);

drop policy if exists s_cantieri_critici_eventi_sel on public.s_cantieri_critici_eventi;
create policy s_cantieri_critici_eventi_sel on public.s_cantieri_critici_eventi for select to authenticated using (
  (select is_segreteria()) or (select is_coordinatore()) or (select is_direttore()) or (select is_presidenza())
  or ((select is_commissione()) and public.s_critico_chiesto_commissione(critico_id))
  or (visibile_tecnico and exists (
        select 1 from public.s_cantieri_critici c
        where c.id = s_cantieri_critici_eventi.critico_id
          and c.segnalato_da = lower(coalesce((select auth.jwt()) ->> 'email', ''))))
);

create or replace function public.s_critico_parere_commissione(p_id bigint, p_cosa text, p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_stato text; v_email text := lower(coalesce(auth.jwt() ->> 'email', '')); v_nome text; v_ev bigint;
begin
  if not coalesce(is_commissione(), false) then
    raise exception 'Il parere della Commissione lo scrive un suo componente; la decisione spetta al Presidente';
  end if;
  if p_cosa not in ('segnalare', 'non_segnalare') then
    raise exception 'Scelta non valida: %', p_cosa;
  end if;
  select stato into v_stato from s_cantieri_critici where id = p_id;
  if v_stato is null then raise exception 'Caso % non trovato', p_id; end if;
  if not s_critico_chiesto_commissione(p_id) then
    raise exception 'Il caso % non è stato passato alla Commissione Sicurezza', p_id;
  end if;
  if v_stato in ('chiuso', 'annullato') then raise exception 'Il caso % è già %', p_id, v_stato; end if;
  select coalesce(nullif(trim(nome), ''), email) into v_nome from app_ruoli
   where lower(email) = v_email and stato = 'attivo' limit 1;
  insert into s_cantieri_critici_eventi (critico_id, tipo, testo, visibile_tecnico, dati)
  values (p_id, 'decisione',
          v_nome || ' (Commissione Sicurezza), dall''app il ' || to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY "alle" HH24:MI') || ': '
            || case p_cosa when 'segnalare' then 'è del parere di segnalare agli organi di vigilanza' else 'è del parere di non segnalare' end
            || ' (parere: la decisione spetta al Presidente)'
            || case when nullif(trim(coalesce(p_nota, '')), '') is not null then '. ' || trim(p_nota) else '.' end,
          true, jsonb_build_object('chi', 'Commissione', 'nome', v_nome, 'cosa', p_cosa, 'via', 'app', 'utente', v_email, 'valore', 'parere'))
  returning id into v_ev;
  return jsonb_build_object('evento_id', v_ev, 'cosa', p_cosa, 'valore', 'parere');
end $$;
revoke execute on function public.s_critico_parere_commissione(bigint, text, text) from public, anon;
grant execute on function public.s_critico_parere_commissione(bigint, text, text) to authenticated;
