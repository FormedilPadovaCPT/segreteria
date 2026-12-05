-- ============================================================================
-- CHI PUÒ FARE CHE COSA (05/12/2026, controllo di coerenza, sezione C gruppo 3, approvato dall'utente)
--
-- 1. Segnalazione agli organi competenti: la decide SOLO il Presidente (regola del 05/10 e del 16/11).
--    Prima la segreteria poteva protocollarla senza la sua decisione, dopo due conferme, e il database non
--    poneva nessun vincolo. Ora:
--      · la segnalazione (evento «segnalazione_organi», esito «segnalata_organi») passa solo se l'ultima
--        decisione del Presidente in cronologia è «segnalare»;
--      · la decisione del Presidente la scrive lui dall'app (s_critico_decide_presidenza); chi la registra
--        al posto suo, perché è arrivata su carta o per mail, deve indicare il protocollo del documento.
-- 2. Approvazione «dall'app» dei servizi e delle ferie (aut_modalita = 'app'): la scrive solo il Direttore.
--    La segreteria registra l'esito del giro cartaceo (aut_modalita = 'cartacea'), col documento.
-- 3. Il Direttore non cancella più consulenze, segnalazioni, richieste di visita, conferenze, attestazioni
--    e ferie: la cancellazione resta alla segreteria (nell'app al Direttore il pulsante non c'era già).
-- 4. Chi è in sola consultazione (Presidenza e consiglieri) non propone chiusure di cantieri, non scrive
--    appunti di cantiere né segnalazioni di cantiere: l'interfaccia lo nascondeva, il database no.
-- 5. riapertura_richiusa la chiama chiudi_verbale (con i permessi di chi chiude): ora agisce solo per il
--    tecnico del verbale, la segreteria e il Coordinatore. efficacia_genera la lancia solo pg_cron.
-- Lo storico non si tocca: i 3 casi «segnalata_organi» dell'import del 17/09 restano come sono.
-- ============================================================================

-- ── 1. cantieri critici ─────────────────────────────────────────────────────

-- l'ultima parola del Presidente sul caso: true solo se l'ultima sua decisione è «segnalare»
create or replace function public.s_critico_deciso_segnalare(p_id bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select e.dati ->> 'cosa' = 'segnalare'
      from public.s_cantieri_critici_eventi e
     where e.critico_id = p_id and e.tipo = 'decisione_organo' and e.dati ->> 'chi' = 'Presidente'
     order by e.created_at desc, e.id desc
     limit 1), false)
$$;
revoke execute on function public.s_critico_deciso_segnalare(bigint) from public, anon;
grant execute on function public.s_critico_deciso_segnalare(bigint) to authenticated;

create or replace function public.tg_critici_eventi_decisione()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.tipo = 'decisione_organo' and new.dati ->> 'chi' = 'Presidente' then
    -- dall'app la scrive il Presidente (s_critico_decide_presidenza, con i suoi permessi);
    -- chi la registra per lui deve dire in quale documento sta
    if not coalesce(public.is_presidenza(), false) and new.protocollo_id is null then
      raise exception 'La decisione del Presidente si registra solo col protocollo del documento in cui l''ha presa (mail o foglio firmato): protocollalo prima in entrata e indicane il numero.';
    end if;
  end if;
  if new.tipo = 'segnalazione_organi' and not public.s_critico_deciso_segnalare(new.critico_id) then
    raise exception 'Nella cronologia del caso non risulta la decisione del Presidente di segnalare: la segnalazione agli organi la decide solo lui.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_critici_eventi_decisione() from public, anon, authenticated;

drop trigger if exists trg_critici_eventi_decisione on public.s_cantieri_critici_eventi;
create trigger trg_critici_eventi_decisione before insert on public.s_cantieri_critici_eventi
  for each row execute function public.tg_critici_eventi_decisione();

create or replace function public.tg_critici_esito_segnalata()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.esito = 'segnalata_organi' and (tg_op = 'INSERT' or old.esito is distinct from new.esito)
     and not public.s_critico_deciso_segnalare(new.id) then
    raise exception 'Il caso non si chiude come «segnalata agli organi» senza la decisione del Presidente di segnalare.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_critici_esito_segnalata() from public, anon, authenticated;

drop trigger if exists trg_critici_esito_segnalata on public.s_cantieri_critici;
create trigger trg_critici_esito_segnalata before insert or update of esito on public.s_cantieri_critici
  for each row execute function public.tg_critici_esito_segnalata();

-- ── 2. l'approvazione «dall'app» la scrive solo il Direttore ────────────────

-- security invoker: current_user è chi scrive (authenticated dall'app, postgres dalle migrazioni e da pg_cron)
create or replace function public.tg_aut_app_solo_direttore()
returns trigger
language plpgsql security invoker set search_path = public
as $$
begin
  if new.aut_modalita = 'app'
     and (tg_op = 'INSERT'
          or old.aut_modalita is distinct from new.aut_modalita
          or old.aut_stato is distinct from new.aut_stato
          or old.autorizzata_da is distinct from new.autorizzata_da)
     and not coalesce(public.is_direttore(), false)
     and coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'L''approvazione dall''app la registra solo il Direttore: se ha deciso su carta, registra l''esito del giro cartaceo col documento firmato.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_aut_app_solo_direttore() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['s_consulenze','s_segnalazioni','s_visite_richieste','s_conferenze_cantiere','s_attestazioni_dm132','s_ferie_richieste'] loop
    execute format('drop trigger if exists trg_aut_app_solo_direttore on public.%I', t);
    execute format('create trigger trg_aut_app_solo_direttore before insert or update on public.%I for each row execute function public.tg_aut_app_solo_direttore()', t);
    -- ── 3. cancella solo la segreteria
    execute format('drop policy if exists cancella_solo_segreteria on public.%I', t);
    execute format('create policy cancella_solo_segreteria on public.%I as restrictive for delete to authenticated using ((select public.is_segreteria()))', t);
  end loop;
end $$;

-- ── 4. sola consultazione: sola lettura vera ────────────────────────────────

create or replace function public.proponi_chiusura_cantiere(p_cantiere_id text, p_motivo text, p_fine_il date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email',''));
  v_nome  text;
  v_id    bigint;
  v_prec  record;
  v_oggi  date := (now() at time zone 'Europe/Rome')::date;
  v_ultima date;
begin
  if not public.is_personale() then raise exception 'Operazione riservata al personale'; end if;
  -- (05/12/2026) chi è in sola consultazione non propone chiusure: l'interfaccia lo nascondeva, ora lo dice il database
  if public.sola_consultazione() then raise exception 'Con l''accesso in sola consultazione non si propongono chiusure di cantieri'; end if;
  if nullif(trim(coalesce(p_motivo,'')),'') is null then raise exception 'Scrivi perché il cantiere va chiuso'; end if;
  if not exists (select 1 from public.cantieri where cantiere_id = p_cantiere_id and coalesce(elimina,0) = 0) then
    raise exception 'Cantiere inesistente';
  end if;
  if exists (select 1 from public.cantieri where cantiere_id = p_cantiere_id and cantiere_chiuso is true) then
    raise exception 'Il cantiere è già chiuso';
  end if;
  if p_fine_il is not null then
    if p_fine_il > v_oggi then raise exception 'La data in cui hai visto il cantiere finito non può essere nel futuro'; end if;
    select max(data_visita) into v_ultima from public.visite where cantiere_id = p_cantiere_id and coalesce(elimina,0) = 0;
    if v_ultima is not null and p_fine_il < v_ultima then
      raise exception 'La data non può essere prima dell''ultima visita (%)', to_char(v_ultima, 'DD/MM/YYYY');
    end if;
  end if;
  select * into v_prec from public.cantieri_proposte_chiusura where cantiere_id = p_cantiere_id and esito is null;
  if found then
    return jsonb_build_object('ok', true, 'gia_proposta', true, 'id', v_prec.id,
      'proposta_da', v_prec.proposta_nome, 'proposta_il', v_prec.proposta_il);
  end if;
  select trim(coalesce(tecnico_nome,'')||' '||coalesce(tecnico_cognome,'')) into v_nome
    from public.tecnici where lower(email) = v_email limit 1;
  insert into public.cantieri_proposte_chiusura(cantiere_id, proposta_da, proposta_nome, motivo, fine_constatata_il)
  values (p_cantiere_id, v_email, nullif(v_nome,''), trim(p_motivo), p_fine_il)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'gia_proposta', false, 'id', v_id);
end $function$;

drop policy if exists ro_no_insert on public.appunti_cantiere;
create policy ro_no_insert on public.appunti_cantiere as restrictive for insert to authenticated with check (not (select public.sola_consultazione()));
drop policy if exists ro_no_update on public.appunti_cantiere;
create policy ro_no_update on public.appunti_cantiere as restrictive for update to authenticated using (not (select public.sola_consultazione()));
drop policy if exists ro_no_insert on public.segnalazioni_cantiere;
create policy ro_no_insert on public.segnalazioni_cantiere as restrictive for insert to authenticated with check (not (select public.sola_consultazione()));
drop policy if exists ro_no_update on public.segnalazioni_cantiere;
create policy ro_no_update on public.segnalazioni_cantiere as restrictive for update to authenticated using (not (select public.sola_consultazione()));

-- ── 5. le due funzioni senza controllo di chi le chiama ─────────────────────

create or replace function public.riapertura_richiusa(p_visita_id text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- (05/12/2026) la chiama chiudi_verbale coi permessi di chi chiude: agisce solo per il tecnico del verbale,
  -- la segreteria e il Coordinatore
  update public.visite_riaperture r set richiuso_il = now()
   where r.visita_id = p_visita_id and r.richiuso_il is null
     and exists (select 1 from public.visite v where v.visita_id = p_visita_id and v.stato = 'definitivo'
                   and (v.tecnico_id = public.mio_tecnico_id() or public.is_segreteria() or public.is_coordinatore()
                        or session_user = 'postgres'));
$function$;

-- efficacia_genera la lancia pg_cron ogni primo del mese, come postgres: nessun utente la chiama
revoke execute on function public.efficacia_genera() from public, anon, authenticated;
