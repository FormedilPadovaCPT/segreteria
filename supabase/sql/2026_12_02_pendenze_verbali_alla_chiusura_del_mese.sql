-- (02/12/2026, chiesto dall'utente) La chiusura del mese dice SUBITO quali verbali fermeranno la fattura.
-- Caso: novembre di Caon chiuso e riepilogo mandato con la 0111 fuori procedura ancora da decidere: il blocco c'era
-- (trg_fatture_blocco_questioni rifiuta «approvata» e «mandato»), ma la segreteria lo avrebbe scoperto solo all'arrivo
-- della fattura. Chiusura e riepilogo NON si fermano: la visita è fatta, la decisione del Coordinatore riguarda il
-- pagamento.
-- La regola delle pendenze sta in un posto solo: visite_pendenze_aperte (per verbale) la usa sia la chiusura del mese
-- sia fattura_questioni_aperte (per fattura), che il trigger e i mandati continuano a chiamare come prima.

create or replace function public.visite_pendenze_aperte(p_visite text[])
 returns table(visita_id text, nr_verbale text, motivo text, dal timestamp with time zone)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select q.visita_id, q.nr_verbale,
         case q.esito when 'segnalata' then 'segnalato al tecnico, in attesa della risposta'
                      else 'il tecnico ha risposto, manca la decisione del Coordinatore' end,
         q.aperta_il
    from public.visite_questioni q
   where q.visita_id = any (p_visite) and q.esito in ('segnalata', 'risposta')
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  union all
  select r.visita_id, r.nr_verbale, 'verbale riaperto e non ancora richiuso dal tecnico', r.riaperto_il
    from public.visite_riaperture r
   where r.visita_id = any (p_visite) and r.richiuso_il is null
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  union all
  select v.visita_id, v.nr_verbale, 'visita fuori procedura da approvare o no dal Coordinatore', v.data_visita::timestamptz
    from public.visite v
   where v.visita_id = any (p_visite) and v.fp_tipo is not null and v.fp_esito is null and v.elimina = 0
     and (public.is_coordinatore() or public.is_segreteria() or public.is_amministrazione() or session_user = 'postgres')
  order by 2
$function$;

revoke all on function public.visite_pendenze_aperte(text[]) from public, anon;
grant execute on function public.visite_pendenze_aperte(text[]) to authenticated, service_role;

create or replace function public.fattura_questioni_aperte(p_fatture bigint[])
 returns table(fattura_id bigint, visita_id text, nr_verbale text, motivo text, dal timestamp with time zone)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select p.fattura_id, x.visita_id, x.nr_verbale, x.motivo, x.dal
    from public.s_prestazioni p
    join public.visite_pendenze_aperte(array(
           select distinct p2.visita_id from public.s_prestazioni p2
            where p2.fattura_id = any (p_fatture) and p2.visita_id is not null)) x on x.visita_id = p.visita_id
   where p.fattura_id = any (p_fatture)
  order by 1, 3
$function$;
