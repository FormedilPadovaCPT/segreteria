-- 2026_12_03 — Le fatture dei tecnici cambiano stato solo nell'ordine dei pulsanti dell'app.
-- (controllo di coerenza del 03/12/2026, punto B2, seconda parte; approvato dall'utente)
-- Il database accettava qualunque passaggio: da «ricevuta» a «pagata» o a «mandato» senza approvazione, una
-- fattura pagata di nuovo in stand-by, una fattura nata già approvata. L'app non lo faceva, una scrittura diretta sì.
-- Casi reali al 03/12: nessuno (le 11 fatture dell'app in mandato o pagate hanno tutte l'approvazione).
--   · si nasce «ricevuta» o «attesa»;
--   · verificata  ← ricevuta, attesa
--   · approvata   ← ricevuta, attesa, verificata, standby
--   · standby     ← ricevuta, attesa, verificata, approvata
--   · mandato     ← approvata
--   · pagata      ← mandato
--   · annullata   ← ricevuta, attesa, verificata, standby (le prestazioni non si staccano da una fattura approvata:
--                   s_tg_prestazione_fattura_aperta)
--   · ricevuta    ← attesa
-- Restano fuori lo storico di Access (importato_da_access) e le scritture senza utente nel JWT (SQL
-- dell'amministratore, import), come per le prestazioni.
-- In più, il passaggio a «mandato» rifà il controllo di freschezza dei verbali che si faceva solo all'approvazione:
-- un verbale cambiato dopo l'approvazione ferma il mandato finché la fattura non viene ricontrollata.

create or replace function public.s_tg_fattura_passaggi()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_da text[];
begin
  if auth.uid() is null or coalesce(new.importato_da_access, false) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.stato is not null and new.stato not in ('ricevuta', 'attesa') then
      raise exception 'Una fattura nuova nasce «ricevuta» (o «in attesa»), non «%»: approvazione, mandato e pagamento vengono dopo.', new.stato
        using errcode = '42501';
    end if;
    return new;
  end if;
  if new.stato is not distinct from old.stato then
    return new;
  end if;
  v_da := case new.stato
    when 'ricevuta'   then array['attesa']
    when 'verificata' then array['ricevuta', 'attesa']
    when 'approvata'  then array['ricevuta', 'attesa', 'verificata', 'standby']
    when 'standby'    then array['ricevuta', 'attesa', 'verificata', 'approvata']
    when 'mandato'    then array['approvata']
    when 'pagata'     then array['mandato']
    when 'annullata'  then array['ricevuta', 'attesa', 'verificata', 'standby']
    else array[]::text[]
  end;
  if old.stato is null or not (old.stato = any (v_da)) then
    raise exception 'La fattura % è «%» e non può passare a «%»: %.',
      coalesce(new.numero, new.id::text), coalesce(old.stato, 'senza stato'), coalesce(new.stato, 'senza stato'),
      case when cardinality(v_da) = 0 then 'stato non previsto'
           else 'ci si arriva solo da «' || array_to_string(v_da, '», «') || '»' end
      using errcode = '42501';
  end if;
  return new;
end
$function$;

revoke execute on function public.s_tg_fattura_passaggi() from public, anon, authenticated;

drop trigger if exists s_tg_fattura_passaggi on public.s_fatture_tecnici;
create trigger s_tg_fattura_passaggi
  before insert or update of stato on public.s_fatture_tecnici
  for each row execute function public.s_tg_fattura_passaggi();

-- Freschezza del controllo anche al mandato: si cambia solo la condizione e il messaggio di fatture_blocco_questioni,
-- partendo dalla definizione nel database; se il testo non c'è una volta sola ci si ferma.
do $$
declare
  def text := pg_get_functiondef('public.fatture_blocco_questioni()'::regprocedure);
  vecchio1 text := $x$  if new.stato = 'approvata' and new.stato is distinct from old.stato then
    select string_agg(coalesce(x.nr_verbale, x.visita_id), ', ' order by x.nr_verbale) into elenco$x$;
  nuovo1 text := $x$  if new.stato in ('approvata', 'mandato') and new.stato is distinct from old.stato then
    select string_agg(coalesce(x.nr_verbale, x.visita_id), ', ' order by x.nr_verbale) into elenco$x$;
  vecchio2 text := $x$    if elenco is not null then
      raise exception 'La fattura % non si può ancora approvare: il controllo dei verbali % non è registrato o è precedente alla loro ultima modifica. Riapri la fattura nell''app segreteria, che lo rifà, e riprova.',
        coalesce(new.numero, new.id::text), elenco;
    end if;$x$;
  nuovo2 text := $x$    if elenco is not null and new.stato = 'mandato' then
      raise exception 'La fattura % non può andare nel mandato: i verbali % sono cambiati dopo l''approvazione e il controllo non è stato rifatto. Metti la fattura in stand-by e riapprovala: aprendola, l''app segreteria rifà il controllo.',
        coalesce(new.numero, new.id::text), elenco;
    end if;
    if elenco is not null then
      raise exception 'La fattura % non si può ancora approvare: il controllo dei verbali % non è registrato o è precedente alla loro ultima modifica. Riapri la fattura nell''app segreteria, che lo rifà, e riprova.',
        coalesce(new.numero, new.id::text), elenco;
    end if;$x$;
begin
  if (length(def) - length(replace(def, vecchio1, ''))) / length(vecchio1) <> 1 then
    raise exception 'fatture_blocco_questioni: la condizione dell''approvazione non c''è una volta sola';
  end if;
  if (length(def) - length(replace(def, vecchio2, ''))) / length(vecchio2) <> 1 then
    raise exception 'fatture_blocco_questioni: il messaggio dell''approvazione non c''è una volta sola';
  end if;
  execute replace(replace(def, vecchio1, nuovo1), vecchio2, nuovo2);
end $$;
