-- Parere della Commissione Sicurezza sui cantieri critici (10/12/2026):
-- un consigliere vede SOLO i casi passati alla Commissione e scrive il suo
-- parere con s_critico_parere_commissione; non vede gli altri casi, non scrive
-- su un caso non passato alla Commissione, e il parere non sblocca la
-- segnalazione (che vuole la decisione del Presidente).
-- Transazione annullata: non resta niente.
begin;

do $$
declare v_coord text; v_cons text; v_id bigint; v_id2 bigint; r jsonb; ok boolean; n int;
begin
  select lower(valore) into v_coord from public.s_config where chiave = 'coordinatore_email';
  select lower(email) into v_cons from public.app_ruoli where ruolo = 'viewer' and stato = 'attivo' and carica = 'consigliere' limit 1;
  assert v_cons is not null, 'serve almeno un consigliere attivo';
  assert not has_function_privilege('anon', 'public.s_critico_parere_commissione(bigint,text,text)', 'execute'), 'parere chiuso ad anon';

  -- il coordinatore apre due casi; solo il primo passa alla Commissione
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', v_coord)::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.s_cantieri_critici (origine, tecnico_id, data_evento, impresa_nome, cantiere_desc, note)
  values ('manuale', (select tecnico_id from public.tecnici where attivo limit 1), current_date, 'TEST', 'via Test', 'test') returning id into v_id;
  insert into public.s_cantieri_critici (origine, tecnico_id, data_evento, impresa_nome, cantiere_desc, note)
  values ('manuale', (select tecnico_id from public.tecnici where attivo limit 1), current_date, 'TEST2', 'via Test 2', 'test') returning id into v_id2;
  insert into public.s_cantieri_critici_eventi (critico_id, tipo, visibile_tecnico, testo, dati)
  values (v_id, 'demandata', true, 'Chiesta la proposta della Commissione Sicurezza.', jsonb_build_object('chi', 'commissione'));
  insert into public.s_cantieri_critici_eventi (critico_id, tipo, visibile_tecnico, testo, dati)
  values (v_id2, 'nota', false, 'nota interna', '{}'::jsonb);

  -- il consigliere
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', v_cons)::text, true);
  perform set_config('role', 'authenticated', true);
  assert public.is_commissione(), 'il consigliere è della Commissione';
  assert (select count(*) from public.s_cantieri_critici where id = v_id) = 1, 'vede il caso passato alla Commissione';
  assert (select count(*) from public.s_cantieri_critici where id = v_id2) = 0, 'non vede il caso non passato alla Commissione';
  assert (select count(*) from public.s_cantieri_critici_eventi where critico_id = v_id2) = 0, 'non vede la cronologia dell''altro caso';
  r := public.s_critico_parere_commissione(v_id, 'segnalare', 'nota del consigliere');
  select count(*) into n from public.s_cantieri_critici_eventi
   where id = (r ->> 'evento_id')::bigint and tipo = 'decisione' and dati ->> 'valore' = 'parere' and testo like '%(Commissione Sicurezza)%parere di segnalare%nota del consigliere%';
  assert n = 1, 'parere scritto e leggibile dal consigliere';
  ok := false;
  begin perform public.s_critico_parere_commissione(v_id2, 'segnalare', null); exception when others then ok := true; end;
  assert ok, 'niente parere su un caso non passato alla Commissione';
  ok := false;
  begin perform public.s_critico_decide_presidenza(v_id, 'segnalare', null); exception when others then ok := true; end;
  assert ok, 'il consigliere non decide';

  -- il parere non è la decisione del Presidente: la segnalazione resta bloccata
  perform set_config('role', 'postgres', true);
  assert not public.s_critico_deciso_segnalare(v_id), 'il parere non vale come decisione';

  -- il coordinatore non è della Commissione
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', v_coord)::text, true);
  perform set_config('role', 'authenticated', true);
  ok := false;
  begin perform public.s_critico_parere_commissione(v_id, 'segnalare', null); exception when others then ok := true; end;
  assert ok, 'chi non è della Commissione non scrive il parere';
  perform set_config('role', 'postgres', true);
  raise notice 'TUTTO OK';
end $$;

rollback;
