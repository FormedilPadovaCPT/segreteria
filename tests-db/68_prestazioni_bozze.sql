-- Test: niente prestazioni nuove su un verbale in bozza (05/12/2026, deciso dall'utente; controllo di coerenza,
-- rapporto 4 punto B3; supabase/sql/2026_12_05_prestazioni_bozze.sql).
--   · una prestazione nuova su una visita col verbale in bozza è rifiutata, col numero del verbale nel messaggio;
--   · su un verbale definitivo passa;
--   · una prestazione già congelata su una visita poi tornata in bozza si aggiorna come prima.
-- Tutto nella transazione annullata.
begin;

do $$
declare vid text; tec text; ok boolean := false; msg text; pid bigint;
begin
  -- una visita definitiva senza prestazione: la si porta in bozza per la prova
  select v.visita_id, v.tecnico_id into vid, tec from public.visite v
   where v.stato = 'definitivo' and coalesce(v.elimina, 0) = 0 and v.tecnico_id is not null
     and not exists (select 1 from public.s_prestazioni p where p.visita_id = v.visita_id)
   order by v.data_visita desc limit 1;
  assert vid is not null, 'serve una visita definitiva senza prestazione';
  update public.visite set stato = 'bozza' where visita_id = vid;

  begin
    insert into public.s_prestazioni (tecnico_id, data, anno, mese, tipo, descrizione, quantita, unita, importo, visita_id, origine)
    values (tec, current_date, extract(year from current_date)::int, extract(month from current_date)::int, 'visita_prima', 'prova 68', 1, 'visita', 1, vid, 'prova');
  exception when others then msg := sqlerrm; ok := msg like '%è ancora in bozza%'; end;
  assert ok, 'su un verbale in bozza non nasce la prestazione: ' || coalesce(msg, '(nessun errore)');

  -- chiuso il verbale, passa
  update public.visite set stato = 'definitivo' where visita_id = vid;
  insert into public.s_prestazioni (tecnico_id, data, anno, mese, tipo, descrizione, quantita, unita, importo, visita_id, origine)
  values (tec, current_date, extract(year from current_date)::int, extract(month from current_date)::int, 'visita_prima', 'prova 68', 1, 'visita', 1, vid, 'prova') returning id into pid;
  assert pid is not null, 'sul verbale definitivo la prestazione nasce';

  -- già congelata, poi il verbale torna in bozza: l'aggiornamento passa come prima
  update public.visite set stato = 'bozza' where visita_id = vid;
  update public.s_prestazioni set descrizione = 'prova 68 aggiornata' where id = pid;
  assert (select descrizione from public.s_prestazioni where id = pid) = 'prova 68 aggiornata', 'la congelata si aggiorna';
end $$;

rollback;
select 'ok — niente prestazioni nuove su un verbale in bozza' as esito;
