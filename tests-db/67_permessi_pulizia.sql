-- Test: pulizia dei permessi (05/12/2026, controllo di coerenza C7, rapporto 2 punti I, K, L e rapporto 7;
-- supabase/sql/2026_12_05_permessi_pulizia.sql).
--   · nessuna funzione trigger SECURITY DEFINER è eseguibile da anon o authenticated (vale anche per
--     quelle che si scriveranno: la prova fallisce alla prima che nasce senza revoca);
--   · is_coordinatore() vale solo se il Coordinatore della configurazione è ancora attivo;
--   · nessun TRUNCATE ad anon e authenticated, e le tabelle nuove non lo ricevono più per default;
--   · nessuna policy di public chiama auth.jwt()/auth.uid() riga per riga (avviso auth_rls_initplan);
--   · le ricezioni del portale delle prove del 18/11 portano la nota della pratica cancellata.
-- Tutto nella transazione annullata.
begin;

do $$
declare elenco text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into elenco
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype = 'trigger'::regtype
    and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE'));
  assert elenco is null, 'funzioni trigger SECURITY DEFINER eseguibili dagli utenti: ' || elenco;
end $$;

do $$
declare coord text;
begin
  select lower(valore) into coord from public.s_config where chiave = 'coordinatore_email';
  assert coord is not null, 'coordinatore_email in s_config';
  perform set_config('request.jwt.claims', json_build_object('email', coord)::text, true);
  assert public.is_coordinatore(), 'il Coordinatore attivo è Coordinatore';
  update public.tecnici set attivo = false where lower(email) = coord;
  update public.app_ruoli set stato = 'revocato' where lower(email) = coord;
  assert not public.is_coordinatore(), 'un Coordinatore non più attivo non è Coordinatore';
  perform set_config('request.jwt.claims', json_build_object('email', 'nessuno@esempio.it')::text, true);
  assert not public.is_coordinatore(), 'un indirizzo qualsiasi non è Coordinatore';
end $$;

do $$
declare elenco text; dflt text;
begin
  select string_agg(n.nspname || '.' || c.relname || '→' || pg_get_userbyid(a.grantee), ', ') into elenco
  from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
  where a.privilege_type = 'TRUNCATE' and a.grantee in ('anon'::regrole, 'authenticated'::regrole);
  assert elenco is null, 'TRUNCATE ancora concesso: ' || left(elenco, 300);
  select string_agg(pg_get_userbyid(a.grantee), ', ') into dflt
  from pg_default_acl d, aclexplode(d.defaclacl) a
  where d.defaclrole = 'postgres'::regrole and d.defaclobjtype = 'r'
    and d.defaclnamespace = 'public'::regnamespace and a.privilege_type = 'TRUNCATE'
    and a.grantee in ('anon'::regrole, 'authenticated'::regrole);
  assert dflt is null, 'le tabelle nuove di public riceverebbero TRUNCATE: ' || dflt;
end $$;

do $$
declare elenco text;
begin
  select string_agg(tablename || '.' || policyname, ', ') into elenco
  from pg_policies
  where schemaname = 'public'
    and regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                       'SELECT auth\.(jwt|uid|role|email)\(\) AS', '', 'g') ~ 'auth\.(jwt|uid|role|email)\(\)';
  assert elenco is null, 'policy che rileggono auth.* a ogni riga: ' || elenco;
  -- le sei riscritte ci sono ancora, con lo stesso comando
  assert (select count(*) from pg_policies where schemaname = 'public' and (tablename, policyname, cmd) in (
    ('incarichi_foto', 'incarichi_foto_ins', 'INSERT'), ('s_mail_risposte_verbali', 's_mail_risposte_verbali_sel', 'SELECT'),
    ('app_ruoli', 'app_ruoli_sel_propria', 'SELECT'), ('s_firme', 's_firme_lettura', 'SELECT'),
    ('s_corsi_schede_formative', 's_corsi_schede_sel', 'SELECT'), ('s_decisioni', 's_decisioni_upd', 'UPDATE'))) = 6,
    'le sei policy riscritte esistono ancora';
end $$;

-- chi vede che cosa non è cambiato: un utente qualunque vede ancora la sua riga di app_ruoli
do $$
declare uno text; visti int; propri int;
begin
  select email into uno from public.app_ruoli where stato = 'attivo' order by email limit 1;
  perform set_config('request.jwt.claims', json_build_object('email', uno)::text, true);
  set local role authenticated;
  select count(*), count(*) filter (where lower(email) = lower(uno)) into visti, propri from public.app_ruoli;
  reset role;
  assert propri >= 1, 'la propria riga di app_ruoli resta visibile';
end $$;

do $$
declare senza text;
begin
  select string_agg(id::text, ', ') into senza from public.s_portale_ricezioni
  where id in (127, 129, 130, 131, 132, 133, 134, 135, 136)
    and coalesce(nota, '') not like '%pratica cancellata con le prove del 18/11/2026%';
  assert senza is null, 'ricezioni delle prove senza nota: ' || senza;
end $$;

rollback;
