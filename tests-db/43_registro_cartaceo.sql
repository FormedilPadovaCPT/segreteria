-- 43 — Il registro firmato su carta nel fascicolo (21/12/2026). Dati INVENTATI, transazione annullata.
-- Una giornata senza registro firmato nell'app impedisce la chiusura finché non c'è la scansione;
-- depositata la scansione, il fascicolo è completo e la giornata la mostra.
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","email":"cptpd@did.formedilpadova.it","sub":"00000000-0000-0000-0000-000000000003"}', true);

do $$
declare v_corso bigint; v_g bigint; f jsonb; d date := (now() at time zone 'Europe/Rome')::date;
begin
  insert into public.s_corsi (titolo, tipo, stato, data_inizio, durata_ore, perc_freq_min, sede, modalita)
  values ('Convegno di prova registro di carta', 'convegno', 'svolto', d, 2.5, 90, 'Padova', 'aula') returning id into v_corso;
  insert into public.s_corsi_giornate (corso_id, data, dalle, alle) values (v_corso, d, '09:30', '12:00') returning id into v_g;
  insert into public.s_corsi_iscritti (corso_id, nominativo, impresa_txt, mansione, esito) values (v_corso, 'ROSSI MARIO', 'Impresa Uno', 'operaio', 'presente');

  f := public.corso_fascicolo(v_corso);
  assert not (f ->> 'completo')::boolean, 'senza registro firmato il fascicolo non è completo';
  assert (f -> 'mancanti')::text ~ 'registro firmato del', 'manca il registro firmato della giornata';
  assert jsonb_typeof(f -> 'giornate' -> 0 -> 'scansione') = 'null', 'nessuna scansione';

  perform public.corso_fascicolo_deposita(v_corso, jsonb_build_object('cartella_id', 'cartella-finta', 'cartella_url', 'https://drive.google.com/drive/folders/cartella-finta'));
  perform public.corso_fascicolo_deposita(v_corso, jsonb_build_object('pezzo', 'registro_cartaceo', 'rif', 'giornata:' || v_g,
    'nome', 'registro-firmato.pdf', 'drive_id', 'file-finto', 'drive_url', 'https://drive.google.com/file/d/file-finto', 'sha256', 'abc'));

  f := public.corso_fascicolo(v_corso);
  assert (f ->> 'completo')::boolean, 'con la scansione il fascicolo è completo: ' || (f -> 'mancanti')::text;
  assert f -> 'giornate' -> 0 -> 'scansione' ->> 'drive_id' = 'file-finto', 'la giornata mostra la scansione';
  assert exists (select 1 from jsonb_array_elements(f -> 'depositati') x where x ->> 'pezzo' = 'registro_cartaceo'), 'la scansione è fra i depositati';
  raise notice 'prova 43: tutti gli assert passano';
end $$;
rollback;
