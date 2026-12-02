-- Test delle giornate di asseverazione nella chiusura del mese (02/12/2026, segreteria
-- 2026_12_02_prestazioni_asseverazione_giornate_come_app.sql): si contano come nell'app
-- asseverazione (giornate.ts). Caso: CARDIN P 2026/04, Balladore proposto a 3,5 giornate su 4,5.
-- In una transazione annullata, su una pratica con delibera e un verificatore nel gruppo:
--   · una giornata di «tutto il gruppo» 9-18 vale 1 giornata al verificatore (pausa pranzo tolta);
--   · la stessa giornata registrata anche a suo nome non conta due volte;
--   · 2 ore in una fase valgono un quarto di giornata;
--   · a chi non è nel gruppo la giornata di «tutto il gruppo» non arriva.
begin;

create or replace function pg_temp.come(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('email', p_email, 'role', 'authenticated',
    'sub', (select id::text from auth.users where lower(email) = lower(p_email)))::text, true);
$$;

create or replace function pg_temp.gu(p_pratica uuid, p_tecnico text, p_anno int, p_mese int) returns numeric language sql as $$
  select coalesce((e->>'giornate_registrate')::numeric, 0)
    from jsonb_array_elements(public.s_prestazioni_calcola(p_tecnico, p_anno, p_mese)) e
   where e->>'sorgente' = 'asseverazione' and (e->>'a_pratica_id')::uuid = p_pratica;
$$;

do $$
declare pid uuid; tid text; altro text; anno int; mese int; base numeric; ora numeric;
begin
  select a.id, q.tecnico_id, extract(year from a.data_delibera)::int, extract(month from a.data_delibera)::int
    into pid, tid, anno, mese
    from public.a_pratica a join public.a_pratica_gdv q on q.pratica_id = a.id and q.ruolo = 'verificatore'
   where a.data_delibera is not null
   order by a.data_delibera desc limit 1;
  assert pid is not null, 'serve una pratica con delibera e un verificatore nel gruppo';
  select t.tecnico_id into altro from public.tecnici t
   where t.attivo and t.tecnico_id <> tid
     and not exists (select 1 from public.a_pratica_gdv q where q.pratica_id = pid and q.tecnico_id = t.tecnico_id)
   limit 1;

  perform pg_temp.come('cptpd@did.formedilpadova.it');
  base := coalesce(pg_temp.gu(pid, tid, anno, mese), 0);

  insert into public.a_pratica_giornata (pratica_id, fase, modulo, data, ora_dalle, ora_alle, tecnico_id)
  values (pid, 'tec', 'cantiere', date '2030-01-07', time '09:00', time '18:00', null);
  ora := pg_temp.gu(pid, tid, anno, mese);
  assert ora = base + 1, format('«tutto il gruppo» 9-18 deve valere 1 giornata al verificatore: %s → %s', base, ora);

  insert into public.a_pratica_giornata (pratica_id, fase, modulo, data, ora_dalle, ora_alle, tecnico_id)
  values (pid, 'tec', 'cantiere', date '2030-01-07', time '09:00', time '18:00', tid);
  assert pg_temp.gu(pid, tid, anno, mese) = base + 1, 'la stessa giornata anche a suo nome non conta due volte';

  insert into public.a_pratica_giornata (pratica_id, fase, modulo, data, ora_dalle, ora_alle, tecnico_id)
  values (pid, 'pre', 'preverifica', date '2030-01-08', time '14:00', time '16:00', tid);
  assert pg_temp.gu(pid, tid, anno, mese) = base + 1.25, '2 ore valgono un quarto di giornata';

  if altro is not null then
    assert not exists (select 1 from jsonb_array_elements(public.s_prestazioni_calcola(altro, anno, mese)) e
                        where e->>'sorgente' = 'asseverazione' and (e->>'a_pratica_id')::uuid = pid),
      'a chi non è nel gruppo la pratica non arriva';
  end if;

  raise notice 'OK 57_asseverazione_giornate_come_app';
end $$;

rollback;
