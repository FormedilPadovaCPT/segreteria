-- 69 — La conferma dell'iscrizione completa l'anagrafica della persona scelta (07/12/2026).
-- Solo le colonne vuote; email e telefono diversi nel primo posto libero; il codice fiscale
-- solo se vuoto e non già di un'altra persona; quello che c'è non si cambia; la persona
-- appena creata non passa dal completamento; la riga di provenienza va nelle note.
-- Da eseguire dopo supabase/sql/2026_12_07_iscr_conferma_completa_anagrafica.sql, con
-- request.jwt.claims di un utente di segreteria, in transazione annullata.
begin;
select set_config('request.jwt.claims', json_build_object('email','cptpd@did.formedilpadova.it','role','authenticated',
  'sub',(select id::text from auth.users where email='cptpd@did.formedilpadova.it'))::text, true);
do $$
declare v_c bigint; v_i bigint; a uuid; b uuid; c uuid; res jsonb; pa public.persone; pc public.persone;
begin
  insert into public.s_corsi (titolo, tipo, stato, data_inizio)
  values ('Prova completamento', 'convegno', 'aperto', current_date) returning id into v_c;

  -- A: in anagrafica senza codice fiscale né nascita, con email e telefono
  insert into public.persone (nome, cognome, email, telefono, qualifica)
  values ('Provaa', 'Completamento', 'vecchia@esempio.it', '049 111111', 'Titolare') returning persona_id into a;
  -- B: ha già il codice fiscale che C dichiarerà nel modulo
  insert into public.persone (nome, cognome, cf)
  values ('Provab', 'Altra', 'RSSMRA80A01H501U') returning persona_id into b;
  -- C: senza codice fiscale
  insert into public.persone (nome, cognome) values ('Provac', 'Conflitto') returning persona_id into c;

  insert into public.s_iscrizioni (corso_id, fonte, stato, per_conto, referente, persone)
  values (v_c, 'portale', 'nuova', 'persona', 'Prova', jsonb_build_array(
    jsonb_build_object('cognome','Completamento','nome','Provaa','cf','CMPPRV86H09D325W',
      'titolo','Ing.','email','Nuova@Esempio.it','telefono','333 2222222','sesso','M',
      'nato_il','1986-06-09','cittadinanza','Italiana','mansione','Ingegnere'),
    jsonb_build_object('cognome','Conflitto','nome','Provac','cf','RSSMRA80A01H501U')))
  returning id into v_i;

  res := public.iscr_conferma(v_i, jsonb_build_array(
    jsonb_build_object('i',0,'azione','iscrivi','persona_id',a,'rapporto','niente'),
    jsonb_build_object('i',1,'azione','iscrivi','persona_id',c,'rapporto','niente')));

  select * into pa from public.persone where persona_id = a;
  select * into pc from public.persone where persona_id = c;

  assert pa.cf = 'CMPPRV86H09D325W', 'A: codice fiscale scritto nel vuoto, è ' || coalesce(pa.cf,'∅');
  assert pa.titolo = 'Ing.', 'A: titolo';
  assert pa.data_nascita = date '1986-06-09', 'A: data di nascita';
  assert pa.cittadinanza = 'Italiana', 'A: cittadinanza';
  assert pa.qualifica = 'Titolare', 'A: la qualifica già scritta NON cambia, è ' || pa.qualifica;
  assert pa.email = 'vecchia@esempio.it', 'A: l''email già scritta NON cambia';
  assert pa.email2 = 'nuova@esempio.it', 'A: l''email nuova nel primo posto libero, è ' || coalesce(pa.email2,'∅');
  assert pa.telefono = '049 111111', 'A: il telefono già scritto NON cambia';
  assert pa.telefono2 = '333 2222222', 'A: il telefono nuovo in telefono2';
  assert pa.note like '%Completata dall''iscrizione n° ' || v_i || '%', 'A: riga di provenienza nelle note';

  assert coalesce(pc.cf,'') = '', 'C: il codice fiscale di un''altra persona NON si scrive';
  assert (res ->> 'anagrafiche_completate')::int = 1, 'completate: ' || (res ->> 'anagrafiche_completate');
  assert res::text like '%già di un''altra persona%', 'C: avviso del codice fiscale già usato';
  assert (res ->> 'iscritti')::int = 2, 'iscritti tutti e due';

  raise notice 'OK conferma completa anagrafica: %', res -> 'completamenti';
end $$;
rollback;
