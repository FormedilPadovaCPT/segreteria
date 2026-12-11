-- 71 — La conferma dell'iscrizione crea l'impresa che manca coi dati ufficiali e ci collega la persona (11/12/2026).
-- A: P.IVA nuova scritta con «IT» davanti, verificata → impresa creata coi soli dati ufficiali (nome senza forma
--    accodata, forma nel suo campo), persona nuova collegata in persone_imprese, iscritto agganciato.
-- B: stessa P.IVA in un'altra riga → nessun doppione, anche lei collegata.
-- C: P.IVA mai verificata (nessuna lettura riuscita nel registro della funzione) → impresa NON creata,
--    avviso nel risultato, iscrizione confermata lo stesso col solo nome.
-- D: impresa già in anagrafica, scelta nella tendina → solo i campi vuoti; la ragione sociale non cambia.
-- E: dopo, l'istruttoria trova l'impresa anche con la P.IVA scritta «IT…».
-- Da eseguire dopo supabase/sql/2026_12_11_iscr_conferma_crea_impresa.sql, con request.jwt.claims di un
-- utente di segreteria, in transazione annullata.
begin;
select set_config('request.jwt.claims', json_build_object('email','cptpd@did.formedilpadova.it','role','authenticated',
  'sub',(select id::text from auth.users where email='cptpd@did.formedilpadova.it'))::text, true);
do $$
declare v_c bigint; v_i bigint; v_i2 bigint; res jsonb; ist jsonb; im public.imprese; d public.imprese;
        pa uuid; pb uuid; n int;
        v_nuova constant text := '00000000019';   -- P.IVA di prova (verificata)
        v_falsa constant text := '00000000027';   -- P.IVA di prova (mai verificata)
        v_esist constant text := '00000000035';   -- impresa di prova già in anagrafica
begin
  assert not exists (select 1 from public.imprese where impresa_id in (v_nuova, v_falsa, v_esist)
                       or piva in (v_nuova, v_falsa, v_esist)), 'le P.IVA di prova non devono esistere';

  insert into public.s_corsi (titolo, tipo, stato, data_inizio)
  values ('Prova impresa dai dati ufficiali', 'convegno', 'aperto', current_date) returning id into v_c;

  -- le letture riuscite della funzione dati-impresa-ufficiali (per la nuova e per l'esistente)
  insert into public.imprese_dati_ufficiali_log (utente_email, piva, cf, esito_vies, esito_infocamere)
  values ('cptpd@did.formedilpadova.it', v_nuova, v_nuova, 'ok', 'ok'),
         ('cptpd@did.formedilpadova.it', v_esist, v_esist, 'ok', 'non_trovata'),
         -- una lettura FALLITA della P.IVA falsa non vale come verifica
         ('cptpd@did.formedilpadova.it', v_falsa, v_falsa, 'non_valida', 'non_trovata');

  insert into public.imprese (impresa_id, impresa_nome, piva, comune)
  values (v_esist, 'Prova Esistente scritta a mano', v_esist, 'Padova');

  insert into public.s_iscrizioni (corso_id, fonte, stato, per_conto, referente, persone)
  values (v_c, 'portale', 'nuova', 'persona', 'Prova', jsonb_build_array(
    jsonb_build_object('cognome','Impresanuova','nome','Provaa','cf','MPRPRV80A01G224X',
      'impresa', jsonb_build_object('piva', 'IT' || v_nuova, 'ragione_sociale', 'Prova costruz. srl')),
    jsonb_build_object('cognome','Impresanuova','nome','Provab',
      'impresa', jsonb_build_object('piva', v_nuova, 'ragione_sociale', 'PROVA COSTRUZIONI')),
    jsonb_build_object('cognome','Nonverificata','nome','Provac',
      'impresa', jsonb_build_object('piva', v_falsa, 'ragione_sociale', 'Inventata srl')),
    jsonb_build_object('cognome','Esistente','nome','Provad',
      'impresa', jsonb_build_object('piva', v_esist, 'ragione_sociale', 'Esistente'))))
  returning id into v_i;

  res := public.iscr_conferma(v_i, jsonb_build_array(
    jsonb_build_object('i',0,'azione','iscrivi','crea_anagrafica',true,'rapporto','crea',
      'impresa_ufficiale_per','__nuova',
      'impresa_ufficiale', jsonb_build_object('piva', v_nuova, 'cf', v_nuova, 'ragione_sociale', 'PROVA COSTRUZIONI S.R.L.',
        'indirizzo', 'VIA DELLE PROVE, 1', 'comune', 'PADOVA', 'cap', '35127', 'prov', 'PD',
        'tipo_impresa', 'S.r.l.', 'fonte', 'InfoCamere')),
    jsonb_build_object('i',1,'azione','iscrivi','crea_anagrafica',true,'rapporto','crea',
      'impresa_ufficiale_per','__nuova',
      'impresa_ufficiale', jsonb_build_object('piva', v_nuova, 'cf', v_nuova, 'ragione_sociale', 'PROVA COSTRUZIONI S.R.L.',
        'fonte', 'InfoCamere')),
    jsonb_build_object('i',2,'azione','iscrivi','crea_anagrafica',true,'rapporto','crea',
      'impresa_ufficiale_per','__nuova',
      'impresa_ufficiale', jsonb_build_object('piva', v_falsa, 'ragione_sociale', 'INVENTATA SRL', 'fonte', 'VIES')),
    jsonb_build_object('i',3,'azione','iscrivi','crea_anagrafica',true,'rapporto','crea',
      'impresa_id', v_esist, 'impresa_ufficiale_per', v_esist,
      'impresa_ufficiale', jsonb_build_object('piva', v_esist, 'ragione_sociale', 'PROVA ESISTENTE UFFICIALE SRL',
        'indirizzo', 'VIA UFFICIALE 2', 'comune', 'VICENZA', 'cap', '35100', 'fonte', 'VIES'))));

  -- A e B
  select * into im from public.imprese where impresa_id = v_nuova;
  assert found, 'A: impresa creata';
  assert im.impresa_nome = 'PROVA COSTRUZIONI S.R.L.', 'A: il nome è quello ufficiale, così com''è: ' || im.impresa_nome;
  assert im.tipo_impresa = 'S.r.l.', 'A: forma giuridica nel suo campo';
  assert im.piva = v_nuova and im.indirizzo = 'VIA DELLE PROVE, 1' and im.prov = 'PD', 'A: dati ufficiali scritti';
  assert im.note_access like '%Creata dalla conferma dell''iscrizione n° ' || v_i || '%InfoCamere%', 'A: provenienza';
  select count(*) into n from public.imprese where impresa_id = v_nuova or piva = v_nuova;
  assert n = 1, 'B: nessun doppione, imprese con quella P.IVA: ' || n;
  select count(*) into n from public.persone_imprese pi join public.persone pe using (persona_id)
   where pi.impresa_id = v_nuova and pe.cognome = 'Impresanuova' and pi.data_cessazione is null;
  assert n = 2, 'A e B: persone collegate all''impresa nuova: ' || n;
  select count(*) into n from public.s_corsi_iscritti where iscrizione_id = v_i and impresa_id = v_nuova;
  assert n = 2, 'A e B: iscritti agganciati all''impresa: ' || n;
  assert jsonb_array_length(res -> 'imprese_nuove') = 1, 'una sola impresa nuova nel risultato: ' || (res -> 'imprese_nuove');

  -- C
  assert not exists (select 1 from public.imprese where impresa_id = v_falsa or piva = v_falsa), 'C: impresa NON creata';
  assert res::text like '%Nonverificata Provac%non risulta verificata%', 'C: avviso nel risultato: ' || (res -> 'imprese_avvisi');
  assert exists (select 1 from public.s_corsi_iscritti where iscrizione_id = v_i and nominativo = 'Nonverificata Provac'
                   and impresa_id is null and impresa_txt = 'Inventata srl'), 'C: iscritta lo stesso, col solo nome';

  -- D
  select * into d from public.imprese where impresa_id = v_esist;
  assert d.impresa_nome = 'Prova Esistente scritta a mano', 'D: la ragione sociale già scritta NON cambia';
  assert d.comune = 'Padova', 'D: il comune già scritto NON cambia';
  assert d.indirizzo = 'VIA UFFICIALE 2', 'D: indirizzo vuoto riempito';
  assert d.note_access like '%Completata dalla conferma%indirizzo%', 'D: provenienza del completamento';
  assert res::text like '%imprese_completate%indirizzo%', 'D: completamento nel risultato';
  assert exists (select 1 from public.persone_imprese pi join public.persone pe using (persona_id)
                  where pi.impresa_id = v_esist and pe.cognome = 'Esistente'), 'D: persona collegata';

  assert (res ->> 'iscritti')::int = 4, 'iscritti tutti e quattro: ' || (res ->> 'iscritti');
  assert (select stato from public.s_iscrizioni where id = v_i) = 'confermata', 'iscrizione confermata';

  -- E: una nuova iscrizione con la P.IVA scritta «IT…» trova l'impresa
  insert into public.s_iscrizioni (corso_id, fonte, stato, per_conto, referente, persone)
  values (v_c, 'portale', 'nuova', 'persona', 'Prova', jsonb_build_array(
    jsonb_build_object('cognome','Altro','nome','Provae',
      'impresa', jsonb_build_object('piva', 'it ' || v_nuova, 'ragione_sociale', 'Prova'))))
  returning id into v_i2;
  ist := public.iscr_istruttoria(v_i2);
  assert ist -> 'persone' -> 0 -> 'impresa' -> 'candidati' -> 0 ->> 'impresa_id' = v_nuova,
    'E: l''istruttoria trova l''impresa dalla P.IVA con «IT»: ' || (ist -> 'persone' -> 0 -> 'impresa');

  -- la funzione da sola, senza verifica, si rifiuta
  begin
    perform public.iscr_impresa_da_ufficiali(jsonb_build_object('piva', v_falsa, 'ragione_sociale', 'X'), null);
    assert false, 'senza verifica non deve creare';
  exception when assert_failure then raise;
            when others then null;
  end;

  raise notice 'OK conferma crea impresa: %', res - 'iscritti_id';
end $$;
rollback;
