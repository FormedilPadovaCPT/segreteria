-- Controllo di coerenza, sezione C gruppo 6 (05/12/2026, approvato dall'utente).
--
-- 1. L'ORARIO D'UFFICIO NEL DATABASE. s_ufficio_aperto(istante) dice se in quel momento, a Roma,
--    l'ufficio è aperto: lunedì 9-13 e 14-16, da martedì a giovedì 9-13 e 14-18 (gli orari della
--    firma, js/firma.js FIRMA_DATI.orari), mai il venerdì né nel fine settimana, mai nella chiusura
--    natalizia dal 24/12 al 07/01 (ogni anno). Prima non c'era: ogni giro decideva da sé.
--
-- 2. L'INOLTRO DELLE RISPOSTE AI VERBALI (eccezione 8, «ogni ora in orario d'ufficio») girava dal
--    lunedì al venerdì dalle 7:30 alle 18:30 (rapporto 5, BASSA-4). Ora lunedì-giovedì, e il giro
--    esce subito se l'ufficio è chiuso. La funzione guarda indietro 21 giorni (era 4), così dopo la
--    chiusura natalizia le risposte arrivate nel frattempo partono alla riapertura.
--
-- 3. LA RIPUBBLICAZIONE DEI QUESTIONARI. questionari-pubblica diceva di avere «un giro pianificato»
--    che non esisteva (rapporto 7, 1.8): la pubblicazione partiva solo dall'app, e una non riuscita
--    restava «non pubblicato» finché qualcuno non ripremeva. Il giro questionari-pubblica-giro, ogni
--    ora dalle 6:35 alle 17:35 UTC (7:35-18:35 d'inverno a Roma), tutti i giorni, ritenta SOLO le pubblicazioni con esito «non pubblicato…» di
--    eventi non ancora passati (da ieri in avanti); se non ce ne sono non chiama niente.

create or replace function public.s_ufficio_aperto(p_ts timestamptz default now())
returns boolean
language sql
stable
set search_path = ''
as $$
  with t as (select (p_ts at time zone 'Europe/Rome') as l)
  select extract(isodow from l) between 1 and 4
     and not ((extract(month from l) = 12 and extract(day from l) >= 24)
           or (extract(month from l) = 1 and extract(day from l) <= 7))
     and ((l::time >= time '09:00' and l::time < time '13:00')
       or (l::time >= time '14:00'
           and l::time < case when extract(isodow from l) = 1 then time '16:00' else time '18:00' end))
  from t
$$;
comment on function public.s_ufficio_aperto(timestamptz) is
  'Ufficio aperto a Roma: lun 9-13/14-16, mar-gio 9-13/14-18, chiuso 24/12-07/01 (05/12/2026, controllo di coerenza C6)';
revoke execute on function public.s_ufficio_aperto(timestamptz) from public, anon, authenticated;

-- il giro delle risposte ai verbali: lunedì-giovedì, e solo a ufficio aperto
do $$
declare c text;
begin
  select command into c from cron.job where jobname = 'risposte-verbali-giro';
  if c is null then raise exception 'manca il job risposte-verbali-giro'; end if;
  if position('s_ufficio_aperto' in c) = 0 then
    c := replace(c, E'begin\n  select valore into tok',
                    E'begin\n  -- (05/12/2026) eccezione 8: solo in orario d''ufficio\n  if not public.s_ufficio_aperto() then return; end if;\n  select valore into tok');
    if position('s_ufficio_aperto' in c) = 0 then raise exception 'guardia non inserita nel comando'; end if;
  end if;
  perform cron.alter_job((select jobid from cron.job where jobname = 'risposte-verbali-giro'),
                         schedule := '30 6-17 * * 1-4', command := c);
end $$;

-- che cosa va ripubblicato: esito «non pubblicato…» e evento non ancora passato
create or replace function public.s_questionari_da_ripubblicare()
returns table (cosa text, ids bigint[])
language sql
stable
set search_path = ''
as $$
  with oggi as (select ((now() at time zone 'Europe/Rome')::date - 1) as da),
  c as (select s.* from public.s_corsi s, oggi where coalesce(s.data_fine, s.data_inizio) >= oggi.da)
  select 'quest', (array_agg(id::bigint order by id))[1:50] from c where quest_pubblica_esito like 'non pubblicato%' having count(*) > 0
  union all
  select 'test', (array_agg(id::bigint order by id))[1:50] from c where test_pubblica_esito like 'non pubblicato%' having count(*) > 0
  union all
  select 'iscrizione', (array_agg(id::bigint order by id))[1:50] from c where iscr_pubblica_esito like 'non pubblicato%' having count(*) > 0
  union all
  select 'presenza', (array_agg(id::bigint order by id))[1:50] from c where pres_pubblica_esito like 'non pubblicato%' having count(*) > 0
  union all
  select 'test_parte', (array_agg(p.id::bigint order by p.id))[1:50]
    from public.s_test_parti p join c on c.id = p.corso_id
   where p.pubblica_esito like 'non pubblicato%' having count(*) > 0
$$;
comment on function public.s_questionari_da_ripubblicare() is
  'Pubblicazioni sul portale non riuscite di eventi non passati, per il giro questionari-pubblica-giro (05/12/2026)';
revoke execute on function public.s_questionari_da_ripubblicare() from public, anon, authenticated;

do $$
declare comando text := $cmd$
do $body$
declare r record; tok text; g record; errori text := '';
begin
  -- (05/12/2026, controllo di coerenza C6) ritenta solo le pubblicazioni non riuscite
  if not exists (select 1 from public.s_questionari_da_ripubblicare()) then return; end if;
  select valore into tok from public.s_config where chiave = 'questionari_token';
  if coalesce(tok, '') = '' then
    raise exception 'questionari-pubblica-giro: manca s_config.questionari_token';
  end if;
  -- a meta' minuto: nei primi secondi del minuto PostgREST risponde 504 (13/09/2026)
  commit;
  perform pg_sleep(20);
  perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '120000');
  for g in select * from public.s_questionari_da_ripubblicare() loop
    select * into r from http((
      'POST',
      'https://utdantrfugnmqsuujxbe.supabase.co/functions/v1/questionari-pubblica',
      array[http_header('X-Questionari-Token', tok)],
      'application/json', json_build_object('cosa', g.cosa, 'corsi', g.ids)::text)::http_request);
    if r.status <> 200 then
      errori := errori || format('%s %s: HTTP %s %s; ', g.cosa, g.ids, r.status, left(r.content, 200));
    end if;
  end loop;
  if errori <> '' then
    raise exception 'questionari-pubblica-giro: %', errori;
  end if;
end
$body$;
$cmd$;
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'questionari-pubblica-giro';
  perform cron.schedule('questionari-pubblica-giro', '35 6-17 * * *', comando);
end $$;
