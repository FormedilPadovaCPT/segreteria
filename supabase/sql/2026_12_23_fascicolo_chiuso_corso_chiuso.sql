-- 23/12/2026 — Chiudere il fascicolo chiude anche il corso.
-- Segnalato dall'utente sul convegno 332: fascicolo chiuso, corso rimasto «Aperto». La funzione passava a
-- «chiuso» solo i corsi già «svolto», mentre la conferma dell'app dice «il corso passa a «chiuso»».
-- Un fascicolo completo ha tutti i registri firmati: il corso è finito. Bozza e annullato non si toccano.
create or replace function public.corso_fascicolo_chiudi(p_corso bigint, p_riapri boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare f jsonb; v_me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.is_segreteria() then raise exception 'non autorizzato'; end if;
  if p_riapri then
    update public.s_corsi set fascicolo_chiuso_il = null, fascicolo_chiuso_da = null where id = p_corso;
    return jsonb_build_object('chiuso', false);
  end if;
  f := public.corso_fascicolo(p_corso);
  if not (f ->> 'completo')::boolean then
    raise exception 'Il fascicolo non è completo: manca %', array_to_string(array(select jsonb_array_elements_text(f -> 'mancanti')), ', ');
  end if;
  if (f -> 'cartella' ->> 'drive_id') is null then raise exception 'Il fascicolo non è ancora su Drive: prima «Deposita».'; end if;
  update public.s_corsi set fascicolo_chiuso_il = now(), fascicolo_chiuso_da = v_me, stato = case when stato in ('aperto', 'svolto') then 'chiuso' else stato end where id = p_corso;
  return jsonb_build_object('chiuso', true, 'chiuso_il', now());
end $function$;
