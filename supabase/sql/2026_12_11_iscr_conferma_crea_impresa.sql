-- 2026_12_11 — La conferma di un'iscrizione crea l'impresa che manca, coi dati ufficiali, e ci collega la persona
-- (chiesto dall'utente l'11/12/2026: usare i momenti in cui sono gli altri a contattare l'ufficio, come le
-- iscrizioni dal portale, per arricchire l'anagrafica delle imprese).
--
-- Prima: se la P.IVA scritta nel modulo non era in `imprese`, la finestra di conferma diceva «creala dalla
-- pagina Imprese e poi torna qui»; confermando, l'iscritto restava col solo nome dell'impresa e la persona
-- non veniva collegata (`persone_imprese`). Tre casi al convegno ITL (corso 332).
--
-- Adesso:
--   - la pagina chiede i dati ufficiali (funzione dati-impresa-ufficiali: InfoCamere + VIES) per la P.IVA del
--     modulo e li passa nella scelta della riga (`impresa_ufficiale`);
--   - se l'impresa non c'è, iscr_impresa_da_ufficiali la CREA coi soli dati ufficiali; se c'è, ne riempie
--     i SOLI CAMPI VUOTI (la ragione sociale già scritta non si tocca mai);
--   - una P.IVA si considera verificata solo se il registro della funzione (imprese_dati_ufficiali_log) ha,
--     nelle ultime due ore e per lo stesso utente, una lettura riuscita (VIES valida o InfoCamere trovata) di
--     quel codice: la pagina non può far creare un'impresa con dati scritti a mano. Senza verifica non si
--     crea niente, e la conferma lo dice (l'iscrizione va avanti col solo nome scritto);
--   - la forma giuridica va nel suo campo (tipo_impresa), mai accodata al nome;
--   - con l'impresa trovata o creata, il rapporto persona-impresa si registra come già faceva
--     iscr_registra_rapporto (persona nuova: sempre; persona già in anagrafica: secondo la tendina).
-- Più: la ricerca dell'impresa nell'istruttoria toglie il prefisso «IT» dalla P.IVA (Impredil, iscrizione 72)
-- e guarda anche il codice fiscale dell'impresa.

-- ── P.IVA o codice fiscale del modulo, ripuliti ─────────────────────────────────────────────────────
create or replace function public.iscr_norm_codice(p text)
returns text
language sql
immutable
as $$
  select nullif(regexp_replace(regexp_replace(upper(coalesce(p, '')), '[^0-9A-Z]', '', 'g'),
                               '^IT(\d{11})$', '\1'), '')
$$;

grant execute on function public.iscr_norm_codice(text) to authenticated, service_role;


-- ── Crea o completa l'impresa coi dati ufficiali ────────────────────────────────────────────────────
-- p_dati: { piva, cf, ragione_sociale, indirizzo, comune, cap, prov, tipo_impresa, fonte }
-- Risultato: { impresa_id, creata, campi[], ragione_sociale }
create or replace function public.iscr_impresa_da_ufficiali(p_dati jsonb, p_iscr bigint default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_utente text; v_piva text; v_cf text; v_rs text; v_fonte text; v_id text;
  o public.imprese; n public.imprese; v_campi text[] := '{}';
begin
  if not public.is_segreteria() then raise exception 'non autorizzato'; end if;
  v_utente := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', 'sistema');

  v_piva := public.iscr_norm_codice(p_dati ->> 'piva');
  v_cf   := public.iscr_norm_codice(p_dati ->> 'cf');
  if v_piva is not null and v_piva !~ '^\d{11}$' then v_piva := null; end if;
  if v_cf is not null and v_cf !~ '^(\d{11}|[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z])$' then v_cf := null; end if;
  v_rs    := nullif(regexp_replace(btrim(coalesce(p_dati ->> 'ragione_sociale', '')), '\s+', ' ', 'g'), '');
  v_fonte := coalesce(nullif(btrim(p_dati ->> 'fonte'), ''), 'dati ufficiali');

  if v_piva is null and v_cf is null then
    raise exception 'manca una partita IVA o un codice fiscale valido dell''impresa';
  end if;

  /* la verifica la dice il registro della funzione dati-impresa-ufficiali, non la pagina */
  if not exists (
    select 1 from public.imprese_dati_ufficiali_log l
     where l.creato_il > now() - interval '2 hours'
       and lower(coalesce(l.utente_email, '')) = lower(v_utente)
       and (l.esito_vies = 'ok' or l.esito_infocamere = 'ok')
       and (l.piva in (v_piva, v_cf) or l.cf in (v_piva, v_cf))
  ) then
    raise exception 'la partita IVA % non risulta verificata da InfoCamere o VIES nelle ultime due ore: impresa non creata',
      coalesce(v_piva, v_cf);
  end if;

  select * into o from public.imprese i
   where coalesce(i.elimina, 0) = 0
     and (i.impresa_id in (v_piva, v_cf) or i.piva in (v_piva, v_cf) or i.impresa_cf in (v_piva, v_cf))
   order by (i.impresa_id = coalesce(v_cf, v_piva)) desc, i.impresa_id
   limit 1
   for update;

  if not found then
    if v_rs is null then raise exception 'i dati ufficiali non hanno la ragione sociale: impresa non creata'; end if;
    v_id := coalesce(v_cf, v_piva);
    insert into public.imprese (impresa_id, impresa_nome, piva, impresa_cf, indirizzo, comune, cap, prov, tipo_impresa, note_access)
    values (v_id, v_rs, v_piva, v_cf,
            nullif(btrim(p_dati ->> 'indirizzo'), ''), nullif(btrim(p_dati ->> 'comune'), ''),
            nullif(btrim(p_dati ->> 'cap'), ''), nullif(upper(btrim(p_dati ->> 'prov')), ''),
            nullif(btrim(p_dati ->> 'tipo_impresa'), ''),
            'Creata dalla conferma dell''iscrizione' || coalesce(' n° ' || p_iscr, '') || ' del '
              || to_char(current_date, 'DD/MM/YYYY') || ' coi dati ufficiali (' || v_fonte || '), da ' || v_utente)
    returning * into n;
    return jsonb_build_object('impresa_id', n.impresa_id, 'creata', true, 'ragione_sociale', n.impresa_nome,
                              'campi', '[]'::jsonb);
  end if;

  /* c'è già: solo i campi vuoti, la ragione sociale mai */
  update public.imprese set
    piva         = coalesce(nullif(piva, ''), v_piva),
    impresa_cf   = coalesce(nullif(impresa_cf, ''), v_cf),
    indirizzo    = coalesce(nullif(indirizzo, ''), nullif(btrim(p_dati ->> 'indirizzo'), '')),
    comune       = coalesce(nullif(comune, ''), nullif(btrim(p_dati ->> 'comune'), '')),
    cap          = coalesce(nullif(cap, ''), nullif(btrim(p_dati ->> 'cap'), '')),
    prov         = coalesce(nullif(prov, ''), nullif(upper(btrim(p_dati ->> 'prov')), '')),
    tipo_impresa = coalesce(nullif(tipo_impresa, ''), nullif(btrim(p_dati ->> 'tipo_impresa'), ''))
  where impresa_id = o.impresa_id
  returning * into n;

  if n.piva         is distinct from o.piva         then v_campi := v_campi || 'partita IVA'::text; end if;
  if n.impresa_cf   is distinct from o.impresa_cf   then v_campi := v_campi || 'codice fiscale'::text; end if;
  if n.indirizzo    is distinct from o.indirizzo    then v_campi := v_campi || 'indirizzo'::text; end if;
  if n.comune       is distinct from o.comune       then v_campi := v_campi || 'comune'::text; end if;
  if n.cap          is distinct from o.cap          then v_campi := v_campi || 'CAP'::text; end if;
  if n.prov         is distinct from o.prov         then v_campi := v_campi || 'provincia'::text; end if;
  if n.tipo_impresa is distinct from o.tipo_impresa then v_campi := v_campi || 'forma giuridica'::text; end if;

  if cardinality(v_campi) > 0 then
    update public.imprese set
      note_access = concat_ws(E'\n', nullif(note_access, ''),
        'Completata dalla conferma dell''iscrizione' || coalesce(' n° ' || p_iscr, '') || ' del '
          || to_char(current_date, 'DD/MM/YYYY') || ' coi dati ufficiali (' || v_fonte || '): '
          || array_to_string(v_campi, ', ') || '.')
    where impresa_id = o.impresa_id;
  end if;

  return jsonb_build_object('impresa_id', n.impresa_id, 'creata', false, 'ragione_sociale', n.impresa_nome,
                            'campi', to_jsonb(v_campi));
end $function$;

revoke execute on function public.iscr_impresa_da_ufficiali(jsonb, bigint) from public, anon;
grant execute on function public.iscr_impresa_da_ufficiali(jsonb, bigint) to authenticated, service_role;


-- ── iscr_conferma: com'era al 07/12/2026, più l'impresa dai dati ufficiali ──────────────────────────
-- Nella scelta di ogni riga può esserci `impresa_ufficiale` (i dati letti dalla pagina). Se la riga non ha
-- un'impresa scelta, l'impresa si cerca o si crea; se ce l'ha, se ne completano i campi vuoti. Un errore
-- (P.IVA non verificata) non ferma la conferma: si scrive fra gli avvisi e la riga resta col solo nome.
-- Voci nuove nel risultato: imprese_nuove, imprese_completate, imprese_avvisi.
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
        v_uff jsonb; v_imprese_nuove jsonb := '[]'::jsonb; v_imprese_compl jsonb := '[]'::jsonb;
        v_imprese_avvisi jsonb := '[]'::jsonb;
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

    /* l'impresa coi dati ufficiali (11/12/2026): creata se manca, completata nei vuoti se c'è */
    if jsonb_typeof(s -> 'impresa_ufficiale') = 'object' then
      begin
        /* `impresa_ufficiale_per` dice a che cosa valgono i dati: '__nuova' (nessuna impresa in
           anagrafica, si cerca o si crea) oppure l'impresa scelta nella tendina, trovata con la stessa
           P.IVA. Con un'altra scelta i dati ufficiali non si usano. */
        if s ->> 'impresa_ufficiale_per' = '__nuova'
           or s ->> 'impresa_ufficiale_per' = nullif(s ->> 'impresa_id', '') then
          v_uff := public.iscr_impresa_da_ufficiali(s -> 'impresa_ufficiale', p_id);
          v_imp_riga := v_uff ->> 'impresa_id';
          if (v_uff ->> 'creata')::boolean then
            if not v_imprese_nuove @> jsonb_build_array(jsonb_build_object('impresa_id', v_uff ->> 'impresa_id')) then
              v_imprese_nuove := v_imprese_nuove || jsonb_build_object('impresa_id', v_uff ->> 'impresa_id',
                                   'ragione_sociale', v_uff ->> 'ragione_sociale');
            end if;
          elsif jsonb_array_length(v_uff -> 'campi') > 0 then
            v_imprese_compl := v_imprese_compl || jsonb_build_object('impresa_id', v_uff ->> 'impresa_id',
                                 'ragione_sociale', v_uff ->> 'ragione_sociale', 'campi', v_uff -> 'campi');
          end if;
        end if;
      exception when others then
        v_imprese_avvisi := v_imprese_avvisi || to_jsonb(v_nomin || ': ' || sqlerrm);
      end;
    end if;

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
                            'completamenti', v_completamenti,
                            'imprese_nuove', v_imprese_nuove,
                            'imprese_completate', v_imprese_compl,
                            'imprese_avvisi', v_imprese_avvisi);
end $function$;

revoke execute on function public.iscr_conferma(bigint, jsonb, text, text) from public, anon;
grant execute on function public.iscr_conferma(bigint, jsonb, text, text) to authenticated, service_role;


-- ── iscr_istruttoria: com'era, con la P.IVA ripulita da «IT» e la ricerca anche sul codice fiscale ──
create or replace function public.iscr_istruttoria(p_id bigint)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'extensions'
as $function$
declare r record; v_persone jsonb := '[]'::jsonb; p jsonb; i int;
        v_cf text; v_nome text; v_cogn text; v_nomin text;
        v_cand jsonb; v_gia jsonb; v_imp jsonb; v_piva text;
        v_imp_riga jsonb; v_piva_riga text; v_rs_riga text; v_propria boolean;
begin
  if not public.is_segreteria() then raise exception 'non autorizzato'; end if;
  select * into r from public.s_iscrizioni where id = p_id;
  if not found then return null; end if;

  v_piva := coalesce(public.iscr_norm_codice(r.partita_iva), '');
  select coalesce(jsonb_agg(jsonb_build_object(
           'impresa_id', i.impresa_id, 'ragione_sociale', i.impresa_nome,
           'piva', i.piva, 'comune', i.comune, 'stato_cassa', i.stato_cassa,
           'come', case when i.impresa_id = v_piva then 'chiave' else 'partita iva' end)), '[]'::jsonb)
    into v_imp
    from public.imprese i
   where coalesce(i.elimina, 0) = 0
     and v_piva <> '' and (i.impresa_id = v_piva or i.piva = v_piva or i.impresa_cf = v_piva
                           or i.impresa_id = coalesce(public.iscr_norm_codice(r.cf_impresa), '@'));

  for i in 0 .. greatest(jsonb_array_length(r.persone) - 1, 0) loop
    exit when jsonb_array_length(r.persone) = 0;
    p := r.persone -> i;
    v_cf   := upper(regexp_replace(coalesce(p ->> 'cf', ''), '\s', '', 'g'));
    v_cogn := btrim(coalesce(p ->> 'cognome', ''));
    v_nome := btrim(coalesce(p ->> 'nome', ''));
    v_nomin := btrim(v_cogn || ' ' || v_nome);

    /* la riga dichiara un'impresa propria? allora si usa SOLO quella */
    v_propria := coalesce(btrim(p -> 'impresa' ->> 'ragione_sociale'), '') <> ''
              or coalesce(btrim(p -> 'impresa' ->> 'piva'), '') <> '';
    if v_propria then
      v_rs_riga   := nullif(btrim(coalesce(p -> 'impresa' ->> 'ragione_sociale', '')), '');
      v_piva_riga := coalesce(public.iscr_norm_codice(p -> 'impresa' ->> 'piva'), '');
    else
      v_rs_riga   := r.ragione_sociale;
      v_piva_riga := v_piva;
    end if;

    select jsonb_build_object(
             'ragione_sociale', v_rs_riga,
             'piva', nullif(v_piva_riga, ''),
             'ereditata', not v_propria,
             'candidati', coalesce((
                select jsonb_agg(jsonb_build_object(
                         'impresa_id', im.impresa_id, 'ragione_sociale', im.impresa_nome,
                         'piva', im.piva, 'comune', im.comune, 'stato_cassa', im.stato_cassa,
                         'come', case when im.impresa_id = v_piva_riga then 'chiave' else 'partita iva' end))
                  from public.imprese im
                 where coalesce(im.elimina, 0) = 0 and v_piva_riga <> ''
                   and (im.impresa_id = v_piva_riga or im.piva = v_piva_riga or im.impresa_cf = v_piva_riga)), '[]'::jsonb))
      into v_imp_riga;

    select coalesce(jsonb_agg(c order by c.forza desc), '[]'::jsonb) into v_cand from (
      select jsonb_build_object(
               'persona_id', pe.persona_id,
               'nominativo', btrim(coalesce(pe.cognome,'') || ' ' || coalesce(pe.nome,'')),
               'cf', pe.cf, 'nato_il', pe.data_nascita, 'email', pe.email,
               'rapporti', public.iscr_rapporto_persona(pe.persona_id),
               'come', case when v_cf <> '' and upper(pe.cf) = v_cf then 'codice fiscale'
                            else 'nominativo' end) as c,
             case when v_cf <> '' and upper(pe.cf) = v_cf then 2 else 1 end as forza
        from public.persone pe
       where pe.elimina = 0
         and ( (v_cf <> '' and upper(pe.cf) = v_cf)
            or (v_cogn <> '' and v_nome <> ''
                and lower(btrim(coalesce(pe.cognome,'') || ' ' || coalesce(pe.nome,''))) = lower(v_nomin)) )
       limit 6
    ) c;

    select coalesce(jsonb_agg(jsonb_build_object('id', si.id, 'nominativo', si.nominativo, 'cf', si.cf)), '[]'::jsonb)
      into v_gia
      from public.s_corsi_iscritti si
     where si.corso_id = r.corso_id
       and ( (v_cf <> '' and upper(si.cf) = v_cf)
          or (v_nomin <> '' and lower(si.nominativo) = lower(v_nomin)) );

    v_persone := v_persone || jsonb_build_array(jsonb_build_object(
      'i', i, 'dati', coalesce((select jsonb_strip_nulls(jsonb_build_object('nato_il', x.data_nascita, 'sesso', x.sesso, 'comune_nascita', x.comune_nascita, 'dal_cf', true)) from public.cf_decode(v_cf) x), '{}'::jsonb) || p, 'nominativo', v_nomin, 'candidati', v_cand,
      'impresa', v_imp_riga,
      'semaforo', case when jsonb_array_length(v_gia) > 0 then 'rosso'
                       when jsonb_array_length(v_cand) > 0 then 'giallo'
                       else 'verde' end,
      'gia_iscritta', v_gia));
  end loop;

  return jsonb_build_object(
    'id', r.id, 'stato', r.stato, 'corso_id', r.corso_id, 'per_conto', r.per_conto,
    'richiedente', jsonb_build_object('ragione_sociale', r.ragione_sociale, 'piva', r.partita_iva,
                                      'referente', r.referente, 'email', r.email, 'telefono', r.telefono),
    'impresa_candidati', v_imp, 'impresa_id', r.impresa_id, 'persone', v_persone);
end $function$;
