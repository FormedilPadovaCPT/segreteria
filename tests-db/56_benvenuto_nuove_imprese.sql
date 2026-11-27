-- Test del BENVENUTO ALLE IMPRESE NUOVE ISCRITTE (27/11/2026, migrazione 2026_11_27_benvenuto_nuove_imprese.sql).
-- In una transazione annullata:
--   · ceiv_codici_aggiorna la chiama solo service_role (import-ceiv), non un utente;
--   · un codice comparso con una lista nuova diventa candidato, uno già visto no;
--   · una lista più vecchia non sposta in avanti la prima comparsa;
--   · un'impresa già accolta (s_benvenuto_invii) resta una sola volta, col suo esito;
--   · s_benvenuto_candidate non la legge chi non è segreteria.
begin;

do $$
declare ok boolean; n int; d date;
begin
  -- 1. un utente qualunque non aggiorna il registro
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', 'cptpd@did.formedilpadova.it')::text, true);
  perform set_config('role', 'authenticated', true);
  ok := false;
  begin perform public.ceiv_codici_aggiorna('2099-01-01');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'un utente non deve poter aggiornare il registro dei codici';

  -- 2. la lista nuova porta un codice mai visto
  perform set_config('role', 'service_role', true);
  insert into public.ceiv_lista (codice, ragione_sociale, piva, stato, email, aggiornata_il)
    values ('PROVA-BV-1', 'IMPRESA DI PROVA BENVENUTO', '99999999990', 'Attiva', 'prova.benvenuto@example.it', '2099-01-01');
  perform public.ceiv_codici_aggiorna('2099-01-01');
  select prima_lista into d from public.ceiv_codici_visti where codice = 'PROVA-BV-1';
  assert d = '2099-01-01', 'il codice nuovo prende la lista che lo porta, invece ' || coalesce(d::text, 'niente');

  -- 3. una lista più vecchia anticipa la comparsa, una più nuova no
  perform public.ceiv_codici_aggiorna('2098-06-01');
  select prima_lista into d from public.ceiv_codici_visti where codice = 'PROVA-BV-1';
  assert d = '2098-06-01', 'una lista più vecchia anticipa la prima comparsa';
  perform public.ceiv_codici_aggiorna('2099-02-01');
  select prima_lista into d from public.ceiv_codici_visti where codice = 'PROVA-BV-1';
  assert d = '2098-06-01', 'una lista più nuova non sposta la prima comparsa';

  -- 4. la segreteria la vede fra le candidate, una volta sola
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.s_benvenuto_candidate() where codice = 'PROVA-BV-1';
  assert n = 1, 'la candidata nuova deve comparire una volta, invece ' || n;
  insert into public.s_benvenuto_invii (codice, lista_al, email, esito, motivo)
    values ('PROVA-BV-1', '2098-06-01', 'prova.benvenuto@example.it', 'esclusa', 'prova');
  select count(*) into n from public.s_benvenuto_candidate() where codice = 'PROVA-BV-1' and esito = 'esclusa';
  assert n = 1, 'con l''esito scritto resta una riga sola';
  ok := false;
  begin insert into public.s_benvenuto_invii (codice, lista_al, esito) values ('PROVA-BV-1', '2098-06-01', 'preparata');
  exception when unique_violation then ok := true; end;
  assert ok, 'una seconda riga per lo stesso codice va rifiutata';

  -- 5. chi non è segreteria non legge niente
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', 'nessuno@example.it')::text, true);
  select count(*) into n from public.s_benvenuto_candidate();
  assert n = 0, 'chi non è segreteria non deve vedere le candidate';

  raise notice 'benvenuto nuove imprese: tutte le prove passate';
end $$;

rollback;
