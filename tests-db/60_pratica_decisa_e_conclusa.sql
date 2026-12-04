-- Test: pratica «decisa» e pratica «conclusa» (04/12/2026, controllo di coerenza, punto B23;
-- migrazione webapp-asseverazione/supabase/migrations/0062_pratica_decisa_e_conclusa.sql).
--   · decisa = delibera_cptc | asseverata | diniego | archiviata; conclusa = senza delibera_cptc;
--   · su una pratica in «Delibera» non si rifà la fotografia, non si copia la data del parere,
--     non si importano risposte della check-list;
--   · una pratica asseverata non torna a «Delibera» risalvando la delibera; ci torna solo se si toglie
--     la data di pubblicazione FORMEDIL Italia.
-- Le pratiche si scelgono nel database e si portano dove serve dentro la transazione annullata.
begin;

do $$
begin
  assert public.a_stato_deciso('delibera_cptc') and not public.a_stato_concluso('delibera_cptc'), 'Delibera: decisa, non conclusa';
  assert public.a_stato_deciso('asseverata') and public.a_stato_concluso('asseverata'), 'asseverata: decisa e conclusa';
  assert public.a_stato_concluso('diniego') and public.a_stato_concluso('archiviata');
  assert not public.a_stato_deciso('parere_emesso') and not public.a_stato_deciso(null), 'parere emesso: ancora aperta';
end $$;

-- 1. Una storica asseverata, senza pubblicazione: risalvare la delibera non la retrocede
do $$
declare v uuid; s text;
begin
  select id into v from public.a_pratica where stato = 'asseverata' and data_pubblicazione_cncpt is null limit 1;
  assert v is not null, 'serve una pratica asseverata senza pubblicazione';
  update public.a_pratica set stato = 'delibera_cptc', data_delibera = data_delibera where id = v returning stato into s;
  assert s = 'asseverata', 'una asseverata non torna a «Delibera» risalvando la delibera (è tornata ' || s || ')';

  -- togliendo la pubblicazione registrata per errore, invece, torna indietro
  update public.a_pratica set data_pubblicazione_cncpt = '2026-01-15' where id = v;
  update public.a_pratica set stato = 'delibera_cptc', data_pubblicazione_cncpt = null where id = v returning stato into s;
  assert s = 'delibera_cptc', 'senza la pubblicazione la pratica torna a «Delibera»';
end $$;

-- 2. Una pratica in «Delibera»: fotografia, data del parere, import della check-list fermi
do $$
declare v uuid; altra uuid; prima date; dopo date; ok boolean := false;
begin
  select p.id into v from public.a_pratica p join public.a_parere_motivato m on m.pratica_id = p.id
   where p.data_rdv is not null and m.data_parere is not null limit 1;
  assert v is not null, 'serve una pratica col parere motivato';
  update public.a_pratica set stato = 'delibera_cptc' where id = v;

  begin perform public.a_pratica_cristallizza(v);
  exception when others then ok := sqlerrm like '%già decisa dalla Commissione%'; end;
  assert ok, 'su una pratica in «Delibera» la fotografia dell''anagrafica non si rifà';

  select data_parere into prima from public.a_pratica where id = v;
  update public.a_parere_motivato set data_parere = data_parere - 1 where pratica_id = v;
  select data_parere into dopo from public.a_pratica where id = v;
  assert prima is not distinct from dopo, 'la data del parere non si copia su una pratica in «Delibera»';
end $$;

select set_config('request.jwt.claims', json_build_object('email', 'cptpd@did.formedilpadova.it')::text, true);
set local role authenticated;
do $$
declare v uuid; altra uuid; ok boolean := false;
begin
  select p.id, q.id into v, altra from public.a_pratica p join public.a_pratica q on q.impresa_id = p.impresa_id and q.id <> p.id
   where p.stato = 'delibera_cptc' limit 1;
  assert v is not null, 'serve una pratica in «Delibera» con un''altra pratica della stessa impresa';
  begin perform public.a_checklist_importa(v, (select tipo from public.a_checklist limit 1), altra);
  exception when others then ok := sqlerrm like '%già decisa dalla Commissione%'; end;
  assert ok, 'su una pratica in «Delibera» non si importano risposte della check-list';
end $$;
reset role;

-- 3. Le funzioni della Cassa non guardano più il vecchio elenco
do $$
begin
  assert pg_get_functiondef('public.a_ceiv_pratica_del_giro(uuid)'::regprocedure) not like '%''asseverata'', ''diniego'', ''archiviata''%',
    'a_ceiv_pratica_del_giro usa a_stato_deciso';
  assert pg_get_functiondef('public.a_ceiv_propaga_su_pratica(uuid)'::regprocedure) like '%a_stato_deciso%',
    'a_ceiv_propaga_su_pratica usa a_stato_deciso';
end $$;

select 'ok — pratica decisa e conclusa' as esito;
rollback;
