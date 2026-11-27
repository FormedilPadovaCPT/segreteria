-- RICHIESTA APPROVATA MA NON USATA (27/11/2026, chiesto dall'utente).
-- Caso: permesso per visita medica del 26/11 dalle 9 alle 10 (richiesta n° 45), approvato dal Direttore
-- il 18/11; il dipendente è poi arrivato in orario. Non c'era modo di chiudere la richiesta: restava
-- «approvata, da generare» e i contatori la tenevano fra le ore in arrivo.
--
-- Il visto del Direttore resta com'è (è un fatto vero, regola d'oro 7): accanto si registra che la
-- richiesta NON è stata usata, quando, da chi e perché. Una richiesta non usata esce da tutti i
-- conteggi (ore in arrivo, contatori di visite mediche e assemblea, «da generare») e la pagina
-- dell'Amministrazione la mostra con l'etichetta «non usata».

alter table public.s_ferie_richieste
  add column if not exists non_usata_il timestamptz,
  add column if not exists non_usata_da text,
  add column if not exists non_usata_motivo text;

comment on column public.s_ferie_richieste.non_usata_il is
  'Approvata ma non usata: quando la segreteria l''ha registrato. La richiesta esce da tutti i conteggi; il visto resta.';

alter table public.s_ferie_richieste drop constraint if exists s_ferie_richieste_non_usata_check;
alter table public.s_ferie_richieste add constraint s_ferie_richieste_non_usata_check
  check (non_usata_il is null or (aut_stato = 'approvata' and not coalesce(righe_generate, false)));

-- il contatore dell'assemblea: una partecipazione comunicata e poi non usata non si conta
create or replace function public.s_assemblea_ore(p_dipendente text, p_data date default current_date, p_escludi_richiesta bigint default null::bigint)
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public'
as $function$
declare
  v_inizio text := coalesce((select valore from public.s_config where chiave = 'presenze_assemblea_inizio_anno'), '09-01');
  v_tetto int := round(coalesce((select valore from public.s_config where chiave = 'presenze_assemblea_ore_annue')::numeric, 12) * 60);
  v_mm int; v_gg int; v_da date; v_a date;
  v_usate int; v_comunicate int;
begin
  /* chi non legge le presenze avrebbe uno zero muto, che sembra «nessuna ora usata»: meglio un errore */
  if not public.is_segreteria() then
    raise exception 'Il contatore dell''assemblea sindacale lo legge la segreteria';
  end if;
  if p_dipendente is null or p_data is null then
    raise exception 'Servono dipendente e data';
  end if;
  v_mm := split_part(v_inizio, '-', 1)::int;
  v_gg := split_part(v_inizio, '-', 2)::int;
  v_da := make_date(extract(year from p_data)::int, v_mm, v_gg);
  if p_data < v_da then v_da := (v_da - interval '1 year')::date; end if;
  v_a := (v_da + interval '1 year' - interval '1 day')::date;

  select coalesce(sum(e.ore_min), 0) into v_usate
    from public.s_presenze_extra e
   where e.dipendente = p_dipendente
     and lower(btrim(e.causale)) = 'riunione sindacale'
     and e.data between v_da and v_a
     and (p_escludi_richiesta is null or coalesce(e.note, '') !~ ('Richiesta n° ' || p_escludi_richiesta || '([^0-9]|$)'));

  select coalesce(sum(round(r.ore * 60)), 0) into v_comunicate
    from public.s_ferie_richieste r
   where r.dipendente = p_dipendente
     and r.tipo = 'riunione_sindacale'
     and r.aut_stato = 'approvata'
     and not coalesce(r.righe_generate, false)
     and r.non_usata_il is null
     and r.data_inizio between v_da and v_a
     and (p_escludi_richiesta is null or r.id <> p_escludi_richiesta);

  return jsonb_build_object(
    'anno_da', v_da,
    'anno_a', v_a,
    'anno', extract(year from v_da)::int || '-' || lpad(((extract(year from v_da)::int + 1) % 100)::text, 2, '0'),
    'tetto_min', v_tetto,
    'usate_min', v_usate,
    'comunicate_min', v_comunicate,
    'residuo_min', greatest(v_tetto - v_usate - v_comunicate, 0));
end;
$function$;
