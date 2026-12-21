-- 21/12/2026 — Il registro firmato su carta entra nel fascicolo del corso.
-- Chiesto dall'utente sul convegno 332 («L'attività ispettiva nei cantieri edili», 15/12/2026): il registro
-- firmato in originale è l'unico documento che ha tutti i partecipanti, quindi è indispensabile nel fascicolo.
-- Prima il fascicolo prendeva solo i registri firmati nell'app; una giornata con le sole presenze segnate
-- bastava per chiudere, e la scansione restava fuori dal pacchetto.
-- Da oggi:
--   · la scansione del registro di carta si deposita per giornata (pezzo 'registro_cartaceo', rif 'giornata:<id>');
--   · ogni giornata, per chiudere, vuole il registro firmato nell'app OPPURE la scansione di quello di carta;
--   · corso_fascicolo dice per ogni giornata se la scansione c'è (campo 'scansione').

alter table public.s_corsi_fascicolo_file drop constraint s_corsi_fascicolo_file_pezzo_check;
alter table public.s_corsi_fascicolo_file add constraint s_corsi_fascicolo_file_pezzo_check
  check (pezzo = any (array['scheda', 'progetto', 'registro_giornata', 'registro_cartaceo', 'verbale', 'accettazione',
                            'indice', 'elenco_docenti', 'traccia_presenze', 'pacchetto', 'altro']));

create or replace function public.corso_fascicolo(p_corso bigint)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare c public.s_corsi; t public.s_corsi_tipologie; s record; v public.s_corsi_verbali_verifica; v_accordo boolean;
        v_giornate jsonb; v_isc record; v_test record; v_quest int; v_inc jsonb; v_dep jsonb; v_manc text[] := '{}'; v_completo boolean;
        v_scheda jsonb; v_prog jsonb; v_verb jsonb; g jsonb;
begin
  select * into c from public.s_corsi where id = p_corso;
  if not found then raise exception 'corso % non trovato', p_corso; end if;
  if not (public.is_segreteria() or public.is_rpf() or public.is_docente_del_corso(p_corso)) then raise exception 'non autorizzato'; end if;
  if c.tipologia_id is not null then select * into t from public.s_corsi_tipologie where id = c.tipologia_id; end if;
  v_accordo := coalesce(t.accordo_2025, false) and (c.tipo <> 'conferenza_cantiere' or coalesce(c.formativa, false));

  if c.scheda_formativa_id is not null then
    select id, versione, stato, firmata_il into s from public.s_corsi_schede_formative where id = c.scheda_formativa_id;
    v_scheda := jsonb_build_object('id', s.id, 'versione', s.versione, 'stato', s.stato, 'firmata_il', s.firmata_il,
                  'firmato', public.fascicolo_firmato('scheda_formativa', 'scheda:' || s.id::text));
  end if;
  v_prog := jsonb_build_object('stato', c.progetto_stato, 'firmato_il', c.progetto_firmato_il, 'firmato', public.fascicolo_firmato('progetto_formativo', 'progetto:' || c.id::text));
  select * into v from public.s_corsi_verbali_verifica where corso_id = c.id order by versione desc limit 1;
  if v.id is not null then
    v_verb := jsonb_build_object('id', v.id, 'versione', v.versione, 'stato', v.stato, 'firmato_il', v.firmato_il, 'firmato', public.fascicolo_firmato('verbale_verifica', 'verbale:' || v.id::text));
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'data', g.data,
           'registro', public.fascicolo_firmato('registro_giornata', 'giornata:' || g.id::text),
           'in_firma', exists (select 1 from public.s_firme f where f.tipo = 'registro_giornata' and f.rif = 'giornata:' || g.id::text and f.stato in ('in_attesa', 'in_coda')),
           'presenze', (select count(*) from public.s_corsi_presenze p where p.giornata_id = g.id),
           'firme_qr', (select count(*) from public.s_corsi_firme_presenza fp where fp.giornata_id = g.id and fp.stato = 'confermata'),
           'scansione', (select jsonb_build_object('nome', d.nome, 'drive_id', d.drive_id, 'drive_url', d.drive_url, 'sha256', d.sha256, 'depositato_il', d.depositato_il)
                           from public.s_corsi_fascicolo_file d where d.corso_id = c.id and d.pezzo = 'registro_cartaceo' and d.rif = 'giornata:' || g.id::text)) order by g.data), '[]'::jsonb)
    into v_giornate from public.s_corsi_giornate g where g.corso_id = c.id;
  select count(*) filter (where coalesce(esito, '') not in ('annullato', 'sostituito')) as n,
         count(*) filter (where coalesce(esito, '') not in ('annullato', 'sostituito') and nullif(btrim(coalesce(mansione, '')), '') is null) as senza_mansione,
         count(*) filter (where aggiunto_in_aula_il is not null and verificato_da_segreteria_il is null) as da_verificare,
         count(*) filter (where attestato_numero is not null and attestato_revocato_il is null) as attestati,
         count(*) filter (where esito in ('presente', 'presente_online')) as ammessi
    into v_isc from public.s_corsi_iscritti where corso_id = c.id;
  select count(*) as prove, count(*) filter (where convalidato_il is not null) as convalidate into v_test from public.s_test_prove where corso_id = c.id;
  select count(*) into v_quest from public.s_quest_risposte where corso_id = c.id;
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'nominativo', k.nominativo, 'qualita', k.qualita,
           'lettera', public.fascicolo_firmato('incarico_docenza', 'docenza:' || k.id::text), 'accettato_il', k.accettato_il,
           'accettazione', public.fascicolo_firmato('accettazione_incarico', 'incarico:' || k.id::text)) order by k.id), '[]'::jsonb)
    into v_inc from public.s_corsi_incarichi k where k.corso_id = c.id;
  select coalesce(jsonb_agg(jsonb_build_object('pezzo', d.pezzo, 'rif', d.rif, 'nome', d.nome, 'drive_url', d.drive_url, 'drive_id', d.drive_id, 'depositato_il', d.depositato_il, 'firma_id', d.firma_id) order by d.depositato_il), '[]'::jsonb)
    into v_dep from public.s_corsi_fascicolo_file d where d.corso_id = c.id;

  if v_isc.n = 0 then v_manc := array_append(v_manc, 'nessun iscritto'); end if;
  if v_accordo then
    if v_scheda is null or (v_scheda -> 'firmato') is null or jsonb_typeof(v_scheda -> 'firmato') = 'null' then v_manc := array_append(v_manc, 'scheda formativa firmata'); end if;
    if jsonb_typeof(v_prog -> 'firmato') = 'null' then v_manc := array_append(v_manc, 'progetto formativo firmato'); end if;
    if v_verb is null or jsonb_typeof(v_verb -> 'firmato') = 'null' then v_manc := array_append(v_manc, 'verbale di verifica firmato'); end if;
    if coalesce(c.rilascio_attestato, false) and v_isc.attestati = 0 then v_manc := array_append(v_manc, 'attestati emessi'); end if;
  end if;
  if jsonb_array_length(v_giornate) = 0 then v_manc := array_append(v_manc, 'almeno una giornata'); end if;
  /* 21/12/2026: ogni giornata vuole il registro firmato, nell'app o in scansione di quello di carta.
     Le sole presenze segnate non bastano più: il registro firmato è il documento del fascicolo. */
  for g in select * from jsonb_array_elements(v_giornate) loop
    if jsonb_typeof(g -> 'registro') = 'null' and jsonb_typeof(g -> 'scansione') = 'null' then
      v_manc := array_append(v_manc, 'registro firmato del ' || to_char((g ->> 'data')::date, 'DD/MM/YYYY') || ' (firmato nell''app, o la scansione di quello di carta)');
    end if;
  end loop;
  if v_isc.da_verificare > 0 then v_manc := array_append(v_manc, (v_isc.da_verificare || ' allievi aggiunti in aula da verificare')); end if;
  v_completo := cardinality(v_manc) = 0;

  return jsonb_build_object(
    'corso_id', c.id, 'accordo', v_accordo, 'tipologia', case when t.id is null then null else jsonb_build_object('id', t.id, 'titolo', t.titolo) end,
    'scheda', v_scheda, 'progetto', v_prog, 'verbale', v_verb, 'giornate', v_giornate,
    'iscritti', jsonb_build_object('n', v_isc.n, 'senza_mansione', v_isc.senza_mansione, 'da_verificare', v_isc.da_verificare, 'ammessi', v_isc.ammessi),
    'attestati', jsonb_build_object('emessi', v_isc.attestati, 'previsti', coalesce(c.rilascio_attestato, false)),
    'test', jsonb_build_object('codice', c.test_codice, 'prove', v_test.prove, 'convalidate', v_test.convalidate),
    'questionario', jsonb_build_object('codice', c.quest_codice, 'risposte', v_quest),
    'incarichi', v_inc, 'depositati', v_dep,
    'mancanti', to_jsonb(v_manc), 'completo', v_completo,
    'cartella', jsonb_build_object('drive_id', c.fascicolo_drive_id, 'drive_url', c.fascicolo_drive_url),
    'chiuso_il', c.fascicolo_chiuso_il, 'chiuso_da', c.fascicolo_chiuso_da, 'codice_socrate', c.codice_socrate,
    'pacchetto', jsonb_build_object('sha256', c.fascicolo_pacchetto_sha256, 'il', c.fascicolo_pacchetto_il),
    'firme_qr', (select count(*) from public.s_corsi_firme_presenza fp where fp.corso_id = c.id));
end $function$;
