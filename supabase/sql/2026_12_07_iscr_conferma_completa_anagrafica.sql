-- 2026_12_07 — La conferma di un'iscrizione completa l'anagrafica della persona già esistente
-- (deciso dall'utente il 07/12/2026: «quando ci sono dati che non abbiamo nell'anagrafica e che
-- hanno compilato nel modulo, venga aggiornata l'anagrafica, in maniera che completiamo
-- l'anagrafica mano a mano»).
--
-- Regola: SOLO LE COLONNE VUOTE. Un dato già scritto non si cambia mai (regola «aprire e salvare
-- non cambia niente»). Vale solo per la persona che la segreteria ha scelto nell'istruttoria
-- («In anagrafica»): l'identità la decide una persona, non il modulo.
--   - titolo, telefono, sesso, data e comune di nascita, cittadinanza, qualifica (dalla mansione):
--     solo se vuoti;
--   - email e telefono diversi da quelli già scritti: nel primo posto libero (email2, email3,
--     telefono2), mai al posto di quelli che ci sono;
--   - codice fiscale: solo se vuoto E se nessun'altra persona lo ha già (indice unico
--     uq_persone_cf); se in anagrafica c'è un codice fiscale diverso, non si tocca e si avvisa.
-- Quello che è stato aggiunto si scrive in una riga delle note della persona (provenienza) e
-- torna alla pagina, che lo dice nel messaggio della conferma.

create or replace function public.iscr_completa_persona(p_pid uuid, p jsonb, p_iscr bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  o public.persone; n public.persone;
  v_cf text; v_mail text; v_tel text; v_nato date; v_campi text[] := '{}'; v_avvisi text[] := '{}';
begin
  if not public.is_segreteria() then raise exception 'non autorizzato'; end if;
  if p_pid is null or p is null then return jsonb_build_object('campi', '[]'::jsonb, 'avvisi', '[]'::jsonb); end if;

  select * into o from public.persone where persona_id = p_pid for update;
  if not found then return jsonb_build_object('campi', '[]'::jsonb, 'avvisi', '[]'::jsonb); end if;

  v_cf   := nullif(upper(regexp_replace(coalesce(p ->> 'cf', ''), '\s', '', 'g')), '');
  v_mail := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_tel  := nullif(btrim(coalesce(p ->> 'telefono', '')), '');
  begin v_nato := nullif(p ->> 'nato_il', '')::date; exception when others then v_nato := null; end;

  -- codice fiscale: solo nel vuoto e solo se non appartiene già a un'altra persona
  if v_cf is not null then
    if coalesce(o.cf, '') = '' then
      if exists (select 1 from public.persone x where upper(x.cf) = v_cf and x.persona_id <> p_pid
                   and coalesce(x.elimina, 0) = 0) then
        v_avvisi := v_avvisi || ('il codice fiscale ' || v_cf || ' è già di un''altra persona in anagrafica: non scritto');
        v_cf := null;
      end if;
    elsif upper(o.cf) <> v_cf then
      v_avvisi := v_avvisi || ('in anagrafica il codice fiscale è ' || o.cf || ', nel modulo ' || v_cf || ': non toccato');
      v_cf := null;
    else
      v_cf := null;
    end if;
  end if;

  update public.persone set
    cf             = case when v_cf is not null then v_cf else cf end,
    titolo         = coalesce(nullif(titolo, ''), nullif(btrim(p ->> 'titolo'), '')),
    sesso          = coalesce(nullif(sesso, ''), nullif(upper(btrim(coalesce(p ->> 'sesso', ''))), '')),
    data_nascita   = coalesce(data_nascita, v_nato),
    comune_nascita = coalesce(nullif(comune_nascita, ''), nullif(btrim(p ->> 'comune_nascita'), '')),
    cittadinanza   = coalesce(nullif(cittadinanza, ''), nullif(btrim(p ->> 'cittadinanza'), '')),
    qualifica      = coalesce(nullif(qualifica, ''), nullif(btrim(p ->> 'mansione'), '')),
    email  = case when v_mail is not null and coalesce(email, '') = '' then v_mail else email end,
    email2 = case when v_mail is not null and coalesce(email, '') <> '' and coalesce(email2, '') = ''
                       and v_mail not in (lower(email), lower(coalesce(email3, ''))) then v_mail else email2 end,
    email3 = case when v_mail is not null and coalesce(email, '') <> '' and coalesce(email2, '') <> '' and coalesce(email3, '') = ''
                       and v_mail not in (lower(email), lower(email2)) then v_mail else email3 end,
    telefono  = case when v_tel is not null and coalesce(telefono, '') = '' then v_tel else telefono end,
    telefono2 = case when v_tel is not null and coalesce(telefono, '') <> '' and coalesce(telefono2, '') = ''
                          and regexp_replace(v_tel, '\D', '', 'g') <> regexp_replace(telefono, '\D', '', 'g')
                     then v_tel else telefono2 end
  where persona_id = p_pid
  returning * into n;

  if n.cf             is distinct from o.cf             then v_campi := v_campi || 'codice fiscale'::text; end if;
  if n.titolo         is distinct from o.titolo         then v_campi := v_campi || 'titolo'::text; end if;
  if n.sesso          is distinct from o.sesso          then v_campi := v_campi || 'sesso'::text; end if;
  if n.data_nascita   is distinct from o.data_nascita   then v_campi := v_campi || 'data di nascita'::text; end if;
  if n.comune_nascita is distinct from o.comune_nascita then v_campi := v_campi || 'comune di nascita'::text; end if;
  if n.cittadinanza   is distinct from o.cittadinanza   then v_campi := v_campi || 'cittadinanza'::text; end if;
  if n.qualifica      is distinct from o.qualifica      then v_campi := v_campi || 'qualifica'::text; end if;
  if n.email is distinct from o.email or n.email2 is distinct from o.email2 or n.email3 is distinct from o.email3
                                                        then v_campi := v_campi || 'email'::text; end if;
  if n.telefono is distinct from o.telefono or n.telefono2 is distinct from o.telefono2
                                                        then v_campi := v_campi || 'telefono'::text; end if;

  if cardinality(v_campi) > 0 then
    update public.persone set
      note = concat_ws(E'\n', nullif(note, ''),
               'Completata dall''iscrizione n° ' || p_iscr || ' del ' || to_char(current_date, 'DD/MM/YYYY')
               || ': ' || array_to_string(v_campi, ', ') || '.'),
      updated_by = coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', 'sistema')
    where persona_id = p_pid;
  end if;

  return jsonb_build_object('campi', to_jsonb(v_campi), 'avvisi', to_jsonb(v_avvisi));
end $function$;

revoke execute on function public.iscr_completa_persona(uuid, jsonb, bigint) from public, anon;
grant execute on function public.iscr_completa_persona(uuid, jsonb, bigint) to authenticated, service_role;


-- iscr_conferma: com'era al 07/12/2026, più la chiamata a iscr_completa_persona per la persona
-- scelta nell'istruttoria (non per quella appena creata, che ha già tutti i dati del modulo) e
-- due voci nuove nel risultato: anagrafiche_completate e completamenti (chi, quali campi, avvisi).
create or replace function public.iscr_conferma(p_id bigint, p_scelte jsonb default '[]'::jsonb,
                                               p_impresa_id text default null::text, p_note text default null::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare r record; p jsonb; s jsonb; i int; v_creati int := 0; v_saltati int := 0;
        v_pid uuid; v_cf text; v_nomin text; v_imp text; v_nuove int := 0;
        v_utente text; v_imp_riga text; v_imp_txt text; v_rapp jsonb; v_rapporti int := 0;
        v_nom jsonb; v_nomine int := 0; v_data date; v_nuovo bigint; v_ids bigint[] := '{}';
        v_compl jsonb; v_completate int := 0; v_completamenti jsonb := '[]'::jsonb;
begin
  if not public.is_segreteria() then raise exception 'non autorizzato'; end if;
  select * into r from public.s_iscrizioni where id = p_id for update;
  if not found then raise exception 'iscrizione % inesistente', p_id; end if;
  if r.stato = 'confermata' then raise exception 'iscrizione % già confermata', p_id; end if;
  if r.corso_id is null then raise exception 'l''iscrizione % non è agganciata a nessun evento', p_id; end if;

  v_utente := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', 'sistema');
  v_imp := coalesce(p_impresa_id, r.impresa_id);
  v_data := coalesce(r.timestamp_modulo::date, r.creato_il::date);

  for i in 0 .. greatest(jsonb_array_length(r.persone) - 1, 0) loop
    exit when jsonb_array_length(r.persone) = 0;
    p := r.persone -> i;
    select e into s from jsonb_array_elements(p_scelte) e where (e ->> 'i')::int = i limit 1;

    if coalesce(s ->> 'azione', 'iscrivi') = 'salta' then
      v_saltati := v_saltati + 1; continue;
    end if;

    v_cf := nullif(upper(regexp_replace(coalesce(p ->> 'cf', ''), '\s', '', 'g')), '');
    v_nomin := btrim(coalesce(p ->> 'cognome', '') || ' ' || coalesce(p ->> 'nome', ''));
    if v_nomin = '' then continue; end if;

    v_pid := nullif(s ->> 'persona_id', '')::uuid;
    v_imp_riga := coalesce(nullif(s ->> 'impresa_id', ''), v_imp);
    v_imp_txt  := coalesce(nullif(btrim(coalesce(p -> 'impresa' ->> 'ragione_sociale', '')), ''), r.ragione_sociale);

    if v_pid is not null then
      -- persona già in anagrafica, scelta dalla segreteria: si riempiono i soli campi vuoti
      v_compl := public.iscr_completa_persona(v_pid, p, p_id);
      if jsonb_array_length(v_compl -> 'campi') > 0 then v_completate := v_completate + 1; end if;
      if jsonb_array_length(v_compl -> 'campi') > 0 or jsonb_array_length(v_compl -> 'avvisi') > 0 then
        v_completamenti := v_completamenti || jsonb_build_object('nominativo', v_nomin,
                             'campi', v_compl -> 'campi', 'avvisi', v_compl -> 'avvisi');
      end if;
    elsif coalesce((s ->> 'crea_anagrafica')::boolean, false) then
      insert into public.persone (titolo, nome, cognome, cf, email, telefono, sesso,
                                  data_nascita, comune_nascita, cittadinanza, qualifica, note, updated_by)
      values (nullif(p ->> 'titolo',''), nullif(p ->> 'nome',''), nullif(p ->> 'cognome',''),
              v_cf, nullif(p ->> 'email',''), nullif(p ->> 'telefono',''),
              nullif(upper(coalesce(p ->> 'sesso','')), ''),
              nullif(p ->> 'nato_il','')::date, nullif(p ->> 'comune_nascita',''),
              nullif(p ->> 'cittadinanza',''), nullif(p ->> 'mansione',''),
              'Anagrafica nata dall''iscrizione n° ' || p_id || ' del ' || to_char(r.creato_il, 'DD/MM/YYYY'),
              v_utente)
      returning persona_id into v_pid;
      v_nuove := v_nuove + 1;
    end if;

    v_rapp := public.iscr_registra_rapporto(
      v_pid, v_imp_riga,
      coalesce(s ->> 'rapporto', case when (s ->> 'crea_anagrafica')::boolean then 'crea' else 'niente' end),
      nullif(p ->> 'mansione',''), p_id, v_data);
    if (v_rapp ->> 'fatto')::boolean then v_rapporti := v_rapporti + 1; end if;

    begin
      v_nom := public.iscr_nomina_da_ruolo(v_pid, v_imp_riga, p ->> 'ruolo',
                                           v_nomin, v_imp_txt, p_id, v_data);
      if (v_nom ->> 'fatto')::boolean then v_nomine := v_nomine + 1; end if;
    exception when others then
      raise warning 'nomina non registrata per %: %', v_nomin, sqlerrm;
    end;

    insert into public.s_corsi_iscritti
      (corso_id, persona_id, nominativo, cf, impresa_id, impresa_txt, ruolo, mansione,
       email_iscrizione, data_iscrizione, note, iscrizione_id)
    values (r.corso_id, v_pid, v_nomin, v_cf, v_imp_riga, v_imp_txt,
            nullif(p ->> 'ruolo',''), nullif(p ->> 'mansione',''),
            coalesce(nullif(p ->> 'email',''), r.email), v_data,
            'Iscrizione n° ' || p_id || ' dal portale', p_id)
    returning id into v_nuovo;
    v_ids := v_ids || v_nuovo;
    v_creati := v_creati + 1;
  end loop;

  update public.s_iscrizioni set
    stato = 'confermata', confermata_il = now(), confermata_da = v_utente,
    iscritti_creati = v_creati, impresa_id = coalesce(p_impresa_id, impresa_id),
    note_ufficio = coalesce(p_note, note_ufficio)
  where id = p_id;

  return jsonb_build_object('iscritti', v_creati, 'saltati', v_saltati,
                            'anagrafiche_nuove', v_nuove, 'rapporti_registrati', v_rapporti,
                            'nomine_registrate', v_nomine, 'iscritti_id', to_jsonb(v_ids),
                            'in_sala', r.in_sala is not null,
                            'anagrafiche_completate', v_completate,
                            'completamenti', v_completamenti);
end $function$;

revoke execute on function public.iscr_conferma(bigint, jsonb, text, text) from public, anon;
grant execute on function public.iscr_conferma(bigint, jsonb, text, text) to authenticated, service_role;
