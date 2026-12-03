-- 2026_12_03 — Le prestazioni si agganciano e si staccano solo su una fattura ancora aperta.
-- (controllo di coerenza del 03/12/2026, punto B2; approvato dall'utente)
-- «🔗 Aggancia prestazioni aperte» compariva anche su fatture approvate o nel mandato: una prestazione agganciata
-- a quel punto andava in pagamento senza passare dal controllo dei verbali, che sulla fattura era già stato fatto.
-- Il confine lo tengono le maschere della segreteria (FATTURA_APERTA) e, qui, il database, per ogni strada:
--   · non si aggancia una prestazione a una fattura approvata, nel mandato, pagata, annullata o non registrata;
--   · non si stacca una prestazione da una fattura approvata, nel mandato o pagata (resterebbe pagata senza traccia).
-- Aperte: ricevuta, attesa, verificata, standby. Senza utente nel JWT (SQL dell'amministratore, import) non si ferma
-- niente. Scatta solo quando fattura_id cambia: salvare una prestazione già pagata senza toccarla resta possibile.

create or replace function public.s_tg_prestazione_fattura_aperta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_nuova text;
  v_vecchia text;
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.fattura_id is not distinct from old.fattura_id then
    return new;
  end if;
  if new.fattura_id is not null then
    select stato into v_nuova from public.s_fatture_tecnici where id = new.fattura_id;
    if v_nuova is not null and v_nuova not in ('ricevuta', 'attesa', 'verificata', 'standby') then
      raise exception 'La fattura n° % è «%»: le prestazioni si agganciano solo a una fattura non ancora approvata.', new.fattura_id, v_nuova
        using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.fattura_id is not null then
    select stato into v_vecchia from public.s_fatture_tecnici where id = old.fattura_id;
    if v_vecchia in ('approvata', 'mandato', 'pagata') then
      raise exception 'La prestazione n° % è sulla fattura n° %, che è «%»: non si stacca da una fattura approvata o pagata.', new.id, old.fattura_id, v_vecchia
        using errcode = '42501';
    end if;
  end if;
  return new;
end
$function$;

revoke execute on function public.s_tg_prestazione_fattura_aperta() from public, anon;

drop trigger if exists s_tg_prestazione_fattura_aperta on public.s_prestazioni;
create trigger s_tg_prestazione_fattura_aperta
  before insert or update of fattura_id on public.s_prestazioni
  for each row execute function public.s_tg_prestazione_fattura_aperta();
