-- Test della RICHIESTA APPROVATA MA NON USATA (27/11/2026, migrazione 2026_11_27_ferie_non_usata.sql).
-- In una transazione annullata:
--   · una partecipazione all'assemblea segnata «non usata» esce dal contatore delle 12 ore;
--   · «non usata» si può segnare solo su una richiesta approvata e senza righe generate.
begin;

do $$
declare j jsonb; r1 bigint; r2 bigint; ok boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', 'cptpd@did.formedilpadova.it')::text, true);
  perform set_config('role', 'authenticated', true);

  insert into public.s_ferie_richieste(dipendente, tipo, data_inizio, ore, monte, aut_stato, aut_modalita, righe_generate)
    values ('Prova Test', 'riunione_sindacale', '2026-11-10', 3, 'permessi_sindacali', 'approvata', 'assemblea', false)
    returning id into r1;
  j := public.s_assemblea_ore('Prova Test', '2026-11-10');
  assert (j->>'comunicate_min')::int = 180, 'prima conta: ' || (j->>'comunicate_min');

  update public.s_ferie_richieste set non_usata_il = now(), non_usata_da = 'prova', non_usata_motivo = 'non ha partecipato' where id = r1;
  j := public.s_assemblea_ore('Prova Test', '2026-11-10');
  assert (j->>'comunicate_min')::int = 0, 'non usata: non conta più, invece ' || (j->>'comunicate_min');
  assert (j->>'residuo_min')::int = 720, 'restano tutte le 12 ore';

  -- non si segna «non usata» su una richiesta ancora da decidere
  insert into public.s_ferie_richieste(dipendente, tipo, data_inizio, ore, monte, aut_stato)
    values ('Prova Test', 'visita_medica', '2026-11-26', 1, 'visite_mediche', 'richiesta') returning id into r2;
  ok := false;
  begin update public.s_ferie_richieste set non_usata_il = now() where id = r2;
  exception when check_violation then ok := true; end;
  assert ok, 'su una richiesta non approvata deve rifiutare';

  -- né su una richiesta con le righe già generate (prima si tolgono le righe)
  update public.s_ferie_richieste set aut_stato = 'approvata', righe_generate = true where id = r2;
  ok := false;
  begin update public.s_ferie_richieste set non_usata_il = now() where id = r2;
  exception when check_violation then ok := true; end;
  assert ok, 'con le righe generate deve rifiutare';

  raise notice 'OK: richiesta non usata';
end $$;

rollback;
