-- Test: asseverazione, sezione C gruppo 5 del controllo di coerenza (05/12/2026, approvato dall'utente;
-- migrazione webapp-asseverazione/supabase/migrations/0065_impresa_attiva_e_asseverata_dopo_lo_stato.sql).
--   1. una pratica nasce solo per un'impresa C.E.I.V. ATTIVA, da «Nuova pratica» come da «Riprendi»
--      (una sospesa è iscritta ma non attiva: regola del 03/12);
--   2. «asseverata» si decide DOPO lo stato calcolato: delibera e pubblicazione FORMEDIL Italia nello stesso
--      salvataggio, o la delibera quando la pubblicazione c'era già, danno «asseverata» e non «Delibera».
-- Tutto avviene nella transazione annullata.
begin;

create temp table t_scelta on commit drop as
select (select impresa_id from public.imprese where stato_cassa = 'Attiva' and coalesce(elimina, 0) = 0 limit 1) as attiva,
       (select impresa_id from public.imprese where stato_cassa = 'Sospesa' and coalesce(elimina, 0) = 0 limit 1) as sospesa,
       (select id from public.a_pratica p where not public.a_stato_concluso(p.stato::text) and not p.storico
         order by created_at desc limit 1) as origine;
grant select on t_scelta to authenticated;

-- 1. l'impresa attiva apre, la sospesa no; «Riprendi» su un'impresa diventata sospesa si ferma
select set_config('request.jwt.claims', json_build_object('email', 'cptpd@did.formedilpadova.it', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare s record; ok boolean := false;
begin
  select * into s from t_scelta;
  assert s.attiva is not null and s.sospesa is not null and s.origine is not null, 'servono un''impresa attiva, una sospesa e una pratica';
  begin
    insert into public.a_pratica (impresa_id, tipo, data_richiesta) values (s.sospesa, 'asseverazione', current_date);
  exception when others then ok := sqlerrm like '%non è C.E.I.V. attiva%'; end;
  assert ok, 'un''impresa sospesa non apre una pratica (prima nasceva)';
  insert into public.a_pratica (impresa_id, tipo, data_richiesta) values (s.attiva, 'asseverazione', current_date);
end $$;
reset role;

update public.imprese set stato_cassa = 'Sospesa'
 where impresa_id = (select impresa_id from public.a_pratica where id = (select origine from t_scelta));
select set_config('request.jwt.claims', json_build_object('email', 'cptpd@did.formedilpadova.it', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin perform public.a_riprendi_pratica((select origine from t_scelta), null, true);
  exception when others then ok := sqlerrm like '%non è C.E.I.V. attiva%'; end;
  assert ok, '«Riprendi» non apre una pratica per un''impresa sospesa';
end $$;
reset role;

-- 2. «asseverata» dopo lo stato calcolato (dal database: niente utente, la firma della delibera non c'entra qui)
select set_config('request.jwt.claims', '', true);
alter table public.a_pratica disable trigger a_tg_pratica_delibera_firmata;
do $$
declare a uuid; b uuid; st text;
begin
  select id into a from public.a_pratica where stato = 'parere_emesso' and data_delibera is null order by created_at limit 1;
  select id into b from public.a_pratica where stato = 'parere_emesso' and data_delibera is null and id <> a order by created_at limit 1;
  assert a is not null and b is not null, 'servono due pratiche col parere emesso';

  update public.a_pratica set data_delibera = current_date, data_pubblicazione_cncpt = current_date where id = a;
  select stato into st from public.a_pratica where id = a;
  assert st = 'asseverata', format('delibera e pubblicazione insieme: asseverata, non %s', st);

  update public.a_pratica set data_pubblicazione_cncpt = current_date where id = b;
  update public.a_pratica set data_delibera = current_date where id = b;
  select stato into st from public.a_pratica where id = b;
  assert st = 'asseverata', format('la delibera quando la pubblicazione c''era già: asseverata, non %s', st);

  -- e un'asseverata non torna a «Delibera» (B23, invariato)
  update public.a_pratica set stato = 'delibera_cptc' where id = a;
  select stato into st from public.a_pratica where id = a;
  assert st = 'asseverata', 'un''asseverata non torna a Delibera';
end $$;

select 'ok — pratiche solo per imprese attive, asseverata dopo lo stato calcolato' as esito;
rollback;
