-- Test di «chi può fare che cosa» (05/12/2026, controllo di coerenza, sezione C gruppo 3: 2026_12_05_chi_puo_fare_che_cosa.sql).
--   · la segnalazione agli organi passa solo con la decisione del Presidente di segnalare, e la decisione
--     scritta per lui da altri vuole il protocollo del documento;
--   · l'approvazione «dall'app» la scrive solo il Direttore; il Direttore non cancella;
--   · chi è in sola consultazione non propone chiusure né scrive appunti di cantiere;
--   · efficacia_genera non la chiama nessun utente; riapertura_richiusa guarda chi chiama.
-- Tutto dentro una transazione annullata.
begin;

do $$
declare
  cid bigint; pid bigint; consid bigint; ok boolean; msg text; n int;
  seg text; dir text; viewer text; viewer_uid uuid; cant text;
begin
  select lower(email) into seg from public.app_ruoli where ruolo = 'segreteria' and stato = 'attivo' limit 1;
  select lower(valore) into dir from public.s_config where chiave = 'direttore_email';
  select lower(r.email) into viewer from public.app_ruoli r where r.ruolo = 'viewer' and r.stato = 'attivo' and lower(r.email) <> dir limit 1;
  select id into viewer_uid from auth.users where lower(email) = viewer;
  assert seg is not null and dir is not null and viewer is not null, 'servono segreteria, Direttore e un utente in sola consultazione';

  /* ── 1. cantieri critici ── */
  select id into cid from public.s_cantieri_critici where stato not in ('chiuso', 'annullato') order by id desc limit 1;
  if cid is null then select id into cid from public.s_cantieri_critici order by id desc limit 1; end if;
  assert cid is not null, 'serve un caso nel registro dei cantieri critici';
  delete from public.s_cantieri_critici_eventi where critico_id = cid and tipo = 'decisione_organo';
  select id into pid from public.s_protocollo order by id desc limit 1;
  perform set_config('request.jwt.claims', json_build_object('email', seg, 'role', 'authenticated')::text, true);

  ok := false; msg := null;
  begin insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, dati) values (cid, 'segnalazione_organi', 'prova', '{}');
  exception when others then msg := sqlerrm; ok := msg like '%non risulta la decisione del Presidente%'; end;
  assert ok, 'senza decisione del Presidente la segnalazione non passa: ' || coalesce(msg, '(nessun errore)');

  ok := false; msg := null;
  begin insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, dati) values (cid, 'decisione_organo', 'prova', '{"chi":"Presidente","cosa":"segnalare"}');
  exception when others then msg := sqlerrm; ok := msg like '%col protocollo del documento%'; end;
  assert ok, 'la decisione del Presidente scritta dalla segreteria vuole il protocollo: ' || coalesce(msg, '(nessun errore)');

  insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, dati) values (cid, 'decisione_organo', 'parere', '{"chi":"Vicepresidente","cosa":"segnalare","valore":"parere"}');
  ok := false; msg := null;
  begin insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, dati) values (cid, 'segnalazione_organi', 'prova', '{}');
  exception when others then msg := sqlerrm; ok := msg like '%non risulta la decisione del Presidente%'; end;
  assert ok, 'il parere del Vicepresidente non basta: ' || coalesce(msg, '(nessun errore)');

  insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, protocollo_id, dati) values (cid, 'decisione_organo', 'su carta', pid, '{"chi":"Presidente","cosa":"segnalare"}');
  insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, dati) values (cid, 'segnalazione_organi', 'prova', '{}');
  update public.s_cantieri_critici set esito = 'segnalata_organi' where id = cid;

  update public.s_cantieri_critici set esito = null where id = cid;
  insert into public.s_cantieri_critici_eventi (critico_id, tipo, testo, protocollo_id, dati) values (cid, 'decisione_organo', 'ci ripensa', pid, '{"chi":"Presidente","cosa":"non_segnalare"}');
  ok := false; msg := null;
  begin update public.s_cantieri_critici set esito = 'segnalata_organi' where id = cid;
  exception when others then msg := sqlerrm; ok := msg like '%senza la decisione del Presidente%'; end;
  assert ok, 'conta l''ultima decisione del Presidente: ' || coalesce(msg, '(nessun errore)');

  /* ── 2 e 3. approvazione dall'app e cancellazione ── */
  select id into consid from public.s_consulenze order by id desc limit 1;
  assert consid is not null, 'serve una consulenza';
  execute 'set local role authenticated';
  ok := false; msg := null;
  begin update public.s_consulenze set aut_modalita = 'app', aut_stato = 'approvata', autorizzata_da = 'Il Direttore (finto)' where id = consid;
  exception when others then msg := sqlerrm; ok := msg like '%solo il Direttore%'; end;
  assert ok, 'la segreteria non scrive l''approvazione dall''app: ' || coalesce(msg, '(nessun errore)');
  update public.s_consulenze set aut_modalita = 'cartacea', aut_stato = 'approvata', autorizzata_da = 'Il Direttore, su carta' where id = consid;

  perform set_config('request.jwt.claims', json_build_object('email', dir, 'role', 'authenticated')::text, true);
  update public.s_consulenze set aut_modalita = 'app', aut_stato = 'approvata', autorizzata_da = 'Il Direttore' where id = consid;
  delete from public.s_consulenze where id = consid;
  execute 'reset role';
  assert exists (select 1 from public.s_consulenze where id = consid), 'il Direttore non cancella';
  assert (select aut_modalita from public.s_consulenze where id = consid) = 'app', 'il Direttore approva dall''app';

  /* ── 4. sola consultazione ── */
  select cantiere_id into cant from public.cantieri where coalesce(elimina, 0) = 0 and cantiere_chiuso is not true order by cantiere_id limit 1;
  perform set_config('request.jwt.claims', json_build_object('email', viewer, 'sub', viewer_uid, 'role', 'authenticated')::text, true);
  ok := false; msg := null;
  begin perform public.proponi_chiusura_cantiere(cant, 'prova', null);
  exception when others then msg := sqlerrm; ok := msg like '%sola consultazione%'; end;
  assert ok, 'in sola consultazione non si propone la chiusura: ' || coalesce(msg, '(nessun errore)');
  if viewer_uid is not null then
    execute 'set local role authenticated';
    ok := false; msg := null;
    begin insert into public.appunti_cantiere (autore, testo) values (viewer_uid, 'prova');
    exception when others then msg := sqlerrm; ok := msg like '%row-level security%'; end;
    execute 'reset role';
    assert ok, 'in sola consultazione non si scrivono appunti: ' || coalesce(msg, '(nessun errore)');
  end if;

  /* ── 5. le due funzioni ── */
  assert not has_function_privilege('authenticated', 'public.efficacia_genera()', 'execute'), 'efficacia_genera la lancia solo pg_cron';
  assert (select prosrc from pg_proc where oid = 'public.riapertura_richiusa(text)'::regprocedure) like '%mio_tecnico_id()%', 'riapertura_richiusa guarda chi chiama';

  raise notice 'ok — chi può fare che cosa';
end $$;

rollback;
