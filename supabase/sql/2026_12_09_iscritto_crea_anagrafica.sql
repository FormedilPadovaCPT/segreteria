-- 2026_12_09 — Un iscritto al corso senza scheda in anagrafica: «➕ crea l'anagrafica» dalla scheda del corso
-- (chiesto dall'utente il 09/12/2026, dal convegno ITL: Bertelli Giacomo era stato confermato con la tendina
-- «In anagrafica» rimasta su «non è in anagrafica», e la riga del corso segnava «manca data e luogo di nascita»
-- anche se il codice fiscale c'era: data, sesso e luogo li ricava il trigger persone_cf_fill quando la scheda nasce).
--
-- Che cosa fa, per una riga di s_corsi_iscritti senza persona_id:
--   1. se in anagrafica c'è già una persona con lo stesso codice fiscale, aggancia quella e basta;
--   2. altrimenti, se la riga viene da un'iscrizione del portale, crea la scheda coi dati del modulo,
--      come fa iscr_conferma con «➕ crea l'anagrafica» (stesse colonne, stessa nota di provenienza),
--      registra il rapporto con l'impresa della riga e la nomina dal ruolo;
--   3. una riga scritta a mano non ha un modulo da cui prendere cognome e nome separati: si rifiuta,
--      e la scheda si crea dalla pagina Persone.
-- Non tocca nient'altro della riga del corso.

create or replace function public.corso_iscritto_crea_anagrafica(p_iscritto bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  i public.s_corsi_iscritti; r public.s_iscrizioni; p jsonb; v_pid uuid; v_cf text;
  v_utente text; v_rapp jsonb; v_nom jsonb; v_data date;
begin
  if not public.is_segreteria() then raise exception 'non autorizzato'; end if;
  select * into i from public.s_corsi_iscritti where id = p_iscritto for update;
  if not found then raise exception 'iscritto % inesistente', p_iscritto; end if;
  if i.persona_id is not null then
    return jsonb_build_object('esito', 'gia_agganciata', 'persona_id', i.persona_id);
  end if;

  v_utente := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', 'sistema');
  v_cf := nullif(upper(regexp_replace(coalesce(i.cf, ''), '\s', '', 'g')), '');

  /* 1. la persona c'è già: si aggancia, non si crea un doppione */
  if v_cf is not null then
    select persona_id into v_pid from public.persone where cf = v_cf limit 1;
    if v_pid is not null then
      update public.s_corsi_iscritti set persona_id = v_pid where id = i.id;
      return jsonb_build_object('esito', 'agganciata', 'persona_id', v_pid);
    end if;
  end if;

  /* 3. scritto a mano */
  if i.iscrizione_id is null then
    raise exception 'L''iscritto è stato scritto a mano, senza modulo: crea la scheda dalla pagina Persone e agganciala con «modifica».';
  end if;

  /* 2. dal modulo dell'iscrizione */
  select * into r from public.s_iscrizioni where id = i.iscrizione_id;
  select e into p from jsonb_array_elements(coalesce(r.persone, '[]'::jsonb)) e
   where (v_cf is not null and upper(regexp_replace(coalesce(e ->> 'cf', ''), '\s', '', 'g')) = v_cf)
      or upper(btrim(coalesce(e ->> 'cognome', '') || ' ' || coalesce(e ->> 'nome', ''))) = upper(btrim(i.nominativo))
   limit 1;
  if p is null then
    raise exception 'Nel modulo dell''iscrizione n° % non trovo %: crea la scheda dalla pagina Persone.', i.iscrizione_id, i.nominativo;
  end if;

  insert into public.persone (titolo, nome, cognome, cf, email, telefono, sesso,
                              data_nascita, comune_nascita, cittadinanza, qualifica, note, updated_by)
  values (nullif(p ->> 'titolo',''), nullif(p ->> 'nome',''), nullif(p ->> 'cognome',''),
          v_cf, nullif(p ->> 'email',''), nullif(p ->> 'telefono',''),
          nullif(upper(coalesce(p ->> 'sesso','')), ''),
          nullif(p ->> 'nato_il','')::date, nullif(p ->> 'comune_nascita',''),
          nullif(p ->> 'cittadinanza',''), nullif(p ->> 'mansione',''),
          'Anagrafica nata dall''iscrizione n° ' || r.id || ' del ' || to_char(r.creato_il, 'DD/MM/YYYY')
            || ' (creata dalla scheda del corso)',
          v_utente)
  returning persona_id into v_pid;

  update public.s_corsi_iscritti set persona_id = v_pid where id = i.id;

  v_data := coalesce(r.timestamp_modulo::date, r.creato_il::date);
  v_rapp := public.iscr_registra_rapporto(v_pid, i.impresa_id, 'crea', nullif(p ->> 'mansione',''), r.id, v_data);
  begin
    v_nom := public.iscr_nomina_da_ruolo(v_pid, i.impresa_id, p ->> 'ruolo', i.nominativo, i.impresa_txt, r.id, v_data);
  exception when others then
    raise warning 'nomina non registrata per %: %', i.nominativo, sqlerrm;
  end;

  return jsonb_build_object('esito', 'creata', 'persona_id', v_pid,
                            'rapporto', coalesce((v_rapp ->> 'fatto')::boolean, false));
end $function$;

revoke execute on function public.corso_iscritto_crea_anagrafica(bigint) from public, anon;
grant execute on function public.corso_iscritto_crea_anagrafica(bigint) to authenticated, service_role;
