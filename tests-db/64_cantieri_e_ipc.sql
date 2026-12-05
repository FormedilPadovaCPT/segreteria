-- Test di «cantieri e IPC» (05/12/2026, controllo di coerenza, sezione C gruppo 4:
-- gestionale-visite/supabase/sql/2026_12_05_cantieri_e_ipc.sql).
--   · «cantiere già finito» su un incarico col cantiere apre la proposta di chiusura, e ritirando
--     l'esito la proposta cade;
--   · fp_regola_giorni legge l'IPC in minuscolo o con spazi come ciclo_regola;
--   · su cantieri restano solo i controlli della codifica nazionale per durata e tipo di opera.
-- Tutto dentro una transazione annullata.
begin;

do $$
declare
  inc bigint; cant text; seg text; r jsonb; n int;
begin
  select lower(email) into seg from public.app_ruoli where ruolo = 'segreteria' and stato = 'attivo' limit 1;
  assert seg is not null, 'serve un utente della segreteria';
  select i.id, i.cantiere_id into inc, cant
    from public.incarichi i join public.cantieri c on c.cantiere_id = i.cantiere_id
   where i.stato = 'aperto' and coalesce(c.elimina, 0) = 0 and c.cantiere_chiuso is not true
     and not exists (select 1 from public.cantieri_proposte_chiusura p where p.cantiere_id = i.cantiere_id and p.esito is null)
   order by i.id desc limit 1;
  assert inc is not null, 'serve un incarico aperto con un cantiere aperto e senza proposte di chiusura';
  perform set_config('request.jwt.claims', json_build_object('email', seg, 'role', 'authenticated')::text, true);

  /* ── 1. cantiere già finito → proposta di chiusura ── */
  r := public.incarico_esito_senza_visita(inc, 'cantiere_finito', current_date, 'Lavori finiti, recinzione smontata (prova)');
  assert r ->> 'proposta_chiusura' = 'nuova', 'l''esito apre la proposta: ' || r::text;
  select count(*) into n from public.cantieri_proposte_chiusura
   where incarico_id = inc and cantiere_id = cant and esito is null and fine_constatata_il = current_date
     and motivo like 'Esito dell''incarico n° ' || inc || ': cantiere già finito%';
  assert n = 1, 'una proposta aperta, con la data della constatazione e il motivo';

  perform public.incarico_esito_annulla(inc);
  assert exists (select 1 from public.cantieri_proposte_chiusura where incarico_id = inc and esito = 'respinta'
                   and esito_note like 'Il tecnico ha ritirato%'), 'ritirato l''esito, la proposta cade';
  assert not exists (select 1 from public.cantieri_proposte_chiusura where incarico_id = inc and esito is null), 'nessuna proposta resta aperta';

  r := public.incarico_esito_senza_visita(inc, 'cantiere_non_trovato', current_date, 'All''indirizzo non c''è nessun cantiere (prova)');
  assert r ->> 'proposta_chiusura' is null, 'gli altri esiti non propongono la chiusura';

  /* ── 2. l'IPC si legge come in ciclo_regola ── */
  assert public.fp_regola_giorni(1, ' alto ') = 3, 'IPC alto con spazi e minuscolo';
  assert public.fp_regola_giorni(2, 'medio') = 22, 'IPC medio minuscolo alla 2ª';
  assert public.fp_regola_giorni(1, 'Basso ') = 22, 'IPC basso alla 1ª';
  assert public.fp_regola_giorni(3, 'MEDIO') is null, 'IPC medio dalla 3ª: nessun ritorno';

  /* ── 3. controlli sui cantieri ── */
  assert not exists (select 1 from pg_constraint where conrelid = 'public.cantieri'::regclass
                       and conname in ('cantieri_cantiere_durata_check', 'cantieri_cantiere_tip_ope_check')), 'i controlli larghi sono tolti';
  assert (select count(*) from pg_constraint where conrelid = 'public.cantieri'::regclass
            and conname in ('cantieri_durata_nazionale', 'cantieri_tip_ope_nazionale')) = 2, 'restano quelli nazionali';

  raise notice 'ok — cantieri e IPC';
end $$;

rollback;
