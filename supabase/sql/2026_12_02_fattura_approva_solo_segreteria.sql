-- 2026-12-02 — La fattura del tecnico la approva la SEGRETERIA, non il Coordinatore.
--
-- Deciso dall'utente il 02/12/2026, dopo la mail di Nicola De Marco sulla
-- fattura n° 60 di Caon («nell'APP non mi compare in alcun punto la
-- possibilità di approvare la fattura»): il Coordinatore non approva la
-- fattura, elimina quello che la ferma — i verbali con una questione aperta,
-- riaperti o fuori procedura ancora da decidere, che risolve nella Zona
-- Coordinatore del gestionale («Verbali da sistemare», «Visite fuori
-- procedura»). Quando non c'è più niente che la ferma, la approva la
-- segreteria e la mette in mandato.
--
-- Il blocco non cambia: trg_fatture_blocco_questioni rifiuta «approvata» e
-- «mandato» finché fattura_questioni_aperte restituisce righe.
-- Qui si toglie al solo Coordinatore la decisione sulla fattura (approva e
-- stand-by): il gestionale non disegna più quei pulsanti, e un pulsante che il
-- server accetterebbe da chi non deve usarlo non resta aperto nel database.

create or replace function public.s_fattura_decisione(p_id bigint, p_esito text, p_motivo text default null)
returns public.s_fatture_tecnici language plpgsql security definer set search_path = public as $$
declare v public.s_fatture_tecnici; v_chi text := coalesce(auth.jwt() ->> 'email', 'sistema');
begin
  if not public.is_segreteria() then
    raise exception 'La fattura la approva (o la mette in stand-by) la segreteria. Il Coordinatore chiude i verbali che la fermano nella Zona Coordinatore del gestionale.';
  end if;
  if p_esito = 'approvata' then
    update public.s_fatture_tecnici set stato = 'approvata', approvata_da = v_chi, approvata_il = current_date,
      standby_motivo = null, updated_at = now(), aggiornato_da = v_chi where id = p_id returning * into v;
  elsif p_esito = 'standby' then
    update public.s_fatture_tecnici set stato = 'standby', standby_motivo = p_motivo, standby_il = now(), standby_da = v_chi,
      updated_at = now(), aggiornato_da = v_chi where id = p_id returning * into v;
  else
    raise exception 'Esito non valido: %', p_esito;
  end if;
  return v;
end $$;
