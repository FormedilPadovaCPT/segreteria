-- Test: giri automatici in orario d'ufficio e ripubblicazione dei questionari (05/12/2026, controllo di
-- coerenza C6; supabase/sql/2026_12_05_giri_in_orario_e_ripubblica_questionari.sql).
--   · s_ufficio_aperto: lunedì 9-13/14-16, martedì-giovedì 9-13/14-18, ora di Roma (inverno ed estate),
--     mai venerdì e fine settimana, mai dal 24/12 al 07/01;
--   · il giro delle risposte ai verbali (eccezione 8) gira lunedì-giovedì ed esce a ufficio chiuso;
--   · il giro dei questionari esiste e ritenta solo le pubblicazioni non riuscite di eventi non passati.
-- Tutto nella transazione annullata.
begin;

do $$
begin
  -- inverno (UTC+1)
  assert public.s_ufficio_aperto('2026-12-07 09:00+01'), 'lunedì alle 9 apre';
  assert public.s_ufficio_aperto('2026-12-07 15:59+01'), 'lunedì alle 15:59 aperto';
  assert not public.s_ufficio_aperto('2026-12-07 16:30+01'), 'lunedì alle 16:30 chiuso';
  assert not public.s_ufficio_aperto('2026-12-07 08:59+01'), 'prima delle 9 chiuso';
  assert not public.s_ufficio_aperto('2026-12-01 13:30+01'), 'pausa 13-14 chiuso';
  assert public.s_ufficio_aperto('2026-12-01 17:30+01'), 'martedì alle 17:30 aperto';
  assert not public.s_ufficio_aperto('2026-12-01 18:00+01'), 'alle 18 chiuso';
  assert not public.s_ufficio_aperto('2026-12-04 10:00+01'), 'venerdì chiuso';
  assert not public.s_ufficio_aperto('2026-12-05 10:00+01'), 'sabato chiuso';
  -- l'ora è quella di Roma, non quella UTC: alle 8:30 UTC a Roma sono le 9:30
  assert public.s_ufficio_aperto('2026-12-02 08:30+00'), 'si legge a Roma';
  -- estate (UTC+2)
  assert public.s_ufficio_aperto('2026-07-01 17:30+02'), 'mercoledì d''estate alle 17:30 aperto';
  assert not public.s_ufficio_aperto('2026-07-01 16:30+00'), 'alle 16:30 UTC d''estate a Roma sono le 18:30';
  -- chiusura natalizia
  assert public.s_ufficio_aperto('2026-12-23 10:00+01'), 'mercoledì 23/12 aperto';
  assert not public.s_ufficio_aperto('2026-12-24 10:00+01'), 'giovedì 24/12 chiuso';
  assert not public.s_ufficio_aperto('2027-01-07 10:00+01'), 'giovedì 07/01 chiuso';
  assert public.s_ufficio_aperto('2027-01-11 10:00+01'), 'lunedì 11/01 riapre';
end $$;

do $$
declare j record;
begin
  select * into j from cron.job where jobname = 'risposte-verbali-giro';
  assert j.schedule = '30 6-17 * * 1-4', 'eccezione 8: lunedì-giovedì (era 1-5), trovato ' || coalesce(j.schedule, 'nessun job');
  assert position('if not public.s_ufficio_aperto() then return; end if;' in j.command) > 0, 'il giro esce a ufficio chiuso';
  assert position('X-Risposte-Verbali' in j.command) > 0, 'il resto del comando è rimasto';

  select * into j from cron.job where jobname = 'questionari-pubblica-giro';
  assert j.jobid is not null and j.active, 'il giro dei questionari esiste (prima il commento lo prometteva e basta)';
  assert position('s_questionari_da_ripubblicare' in j.command) > 0;
end $$;

-- ripubblicazione: solo «non pubblicato» di eventi non passati
do $$
declare futuro bigint; passato bigint; n int;
begin
  -- (16/12/2026) i due eventi li crea il test: a fine anno nel database può non esserci nessun corso futuro
  insert into public.s_corsi (titolo, tipo, stato, data_inizio) values ('Prova giro questionari (futuro)', 'corso', 'aperto', current_date + 30) returning id into futuro;
  insert into public.s_corsi (titolo, tipo, stato, data_inizio) values ('Prova giro questionari (passato)', 'corso', 'chiuso', current_date - 30) returning id into passato;
  update public.s_corsi set quest_pubblica_esito = 'pubblicato (prova)' where quest_pubblica_esito like 'non pubblicato%';
  update public.s_corsi set quest_pubblica_esito = 'non pubblicato: HTTP 502 prova' where id in (futuro, passato);
  update public.s_corsi set iscr_pubblica_esito = 'pubblicato (prova)' where id = futuro;

  select count(*) into n from public.s_questionari_da_ripubblicare() r where r.cosa = 'quest' and futuro = any(r.ids);
  assert n = 1, 'il questionario non pubblicato di un evento futuro si ritenta';
  select count(*) into n from public.s_questionari_da_ripubblicare() r where passato = any(r.ids);
  assert n = 0, 'un evento passato non si ripubblica';
  select count(*) into n from public.s_questionari_da_ripubblicare() r where r.cosa = 'iscrizione' and futuro = any(r.ids);
  assert n = 0, 'una pubblicazione riuscita non si ritenta';
end $$;

-- chi usa le app non chiama le due funzioni
do $$
begin
  assert not has_function_privilege('anon', 'public.s_ufficio_aperto(timestamptz)', 'execute');
  assert not has_function_privilege('authenticated', 'public.s_questionari_da_ripubblicare()', 'execute');
end $$;

select 'ok — giri in orario d''ufficio e ripubblicazione dei questionari' as esito;
rollback;
