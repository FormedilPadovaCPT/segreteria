-- 72 — Chiudere il fascicolo chiude anche il corso (23/12/2026). Dati INVENTATI, transazione annullata.
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","email":"cptpd@did.formedilpadova.it","sub":"00000000-0000-0000-0000-000000000003"}', true);

do $$
declare v_corso bigint; v_g bigint; v_stato text; s text; d date := (now() at time zone 'Europe/Rome')::date;
begin
  foreach s in array array['aperto', 'svolto', 'annullato'] loop
    insert into public.s_corsi (titolo, tipo, stato, data_inizio, durata_ore, perc_freq_min, sede, modalita)
    values ('Convegno di prova chiusura', 'convegno', s, d, 2.5, 90, 'Padova', 'aula') returning id into v_corso;
    insert into public.s_corsi_giornate (corso_id, data, dalle, alle) values (v_corso, d, '09:30', '12:00') returning id into v_g;
    insert into public.s_corsi_iscritti (corso_id, nominativo, impresa_txt, mansione, esito) values (v_corso, 'ROSSI MARIO', 'Impresa Uno', 'operaio', 'presente');
    perform public.corso_fascicolo_deposita(v_corso, jsonb_build_object('cartella_id', 'cartella-finta', 'cartella_url', 'https://drive.google.com/drive/folders/cartella-finta'));
    perform public.corso_fascicolo_deposita(v_corso, jsonb_build_object('pezzo', 'registro_cartaceo', 'rif', 'giornata:' || v_g,
      'nome', 'registro-firmato.pdf', 'drive_id', 'file-finto', 'drive_url', 'https://drive.google.com/file/d/file-finto', 'sha256', 'abc'));
    perform public.corso_fascicolo_chiudi(v_corso);
    select stato into v_stato from public.s_corsi where id = v_corso;
    assert v_stato = case when s = 'annullato' then 'annullato' else 'chiuso' end, 'da ' || s || ' il corso è rimasto ' || v_stato;
  end loop;
  raise notice 'prova 72: tutti gli assert passano';
end $$;
rollback;
