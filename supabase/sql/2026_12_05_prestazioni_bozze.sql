-- Niente prestazioni nuove su un verbale in bozza (05/12/2026, deciso dall'utente: nella chiusura del mese le
-- visite col verbale non chiuso stanno «senza spunta»; controllo di coerenza, rapporto 4 punto B3).
-- La chiusura del mese le mostra con la casella spenta (js/fatture-tecnici.js, inBozza); qui il database rifiuta lo
-- stesso inserimento, da qualunque strada arrivi (chiusura del mese o prestazione aggiunta a mano). Solo l'INSERT di
-- una prestazione che per quella visita non c'era: una già congelata e poi riaperta si aggiorna come prima, perché a
-- fermarla sul pagamento c'è già la riapertura (fattura_questioni_aperte). Al 05/12 le 1.548 prestazioni su visite
-- sono tutte su verbali definitivi. Applicata come migrazione `prestazioni_bozze`; prova tests-db/68.
create or replace function public.s_tg_prestazione_verbale_chiuso()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_stato text; v_nr text;
begin
  if new.visita_id is null then return new; end if;
  if exists (select 1 from public.s_prestazioni p where p.visita_id = new.visita_id) then return new; end if;
  select v.stato, v.nr_verbale into v_stato, v_nr from public.visite v where v.visita_id = new.visita_id;
  if v_stato is distinct from 'definitivo' then
    raise exception 'Il verbale % è ancora in bozza: il tecnico non l''ha chiuso, quindi la visita non si può ancora pagare. Si registra quando il tecnico lo chiude.',
      coalesce(v_nr, new.visita_id);
  end if;
  return new;
end $function$;

revoke execute on function public.s_tg_prestazione_verbale_chiuso() from public, anon, authenticated;

drop trigger if exists s_tg_prestazione_verbale_chiuso on public.s_prestazioni;
create trigger s_tg_prestazione_verbale_chiuso
  before insert on public.s_prestazioni
  for each row execute function public.s_tg_prestazione_verbale_chiuso();
