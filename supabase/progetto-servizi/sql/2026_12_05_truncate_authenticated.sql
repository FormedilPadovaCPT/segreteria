-- Progetto Servizi: via TRUNCATE ad authenticated (05/12/2026, controllo di coerenza, sezione C gruppo 7,
-- approvato dall'utente; gemella della parte 3 di supabase/sql/2026_12_05_permessi_pulizia.sql del Gestionale).
-- anon l'aveva già perso il 04/12 (2026_12_04_anon_senza_scrittura.sql). Applicata come migrazione
-- `truncate_authenticated`.
do $$
declare t record;
begin
  for t in
    select distinct n.nspname, c.relname, pg_get_userbyid(a.grantee) as chi
    from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
    where a.privilege_type = 'TRUNCATE' and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
  loop
    execute format('revoke truncate on table %I.%I from %I', t.nspname, t.relname, t.chi);
  end loop;
end $$;
alter default privileges for role postgres in schema public revoke truncate on tables from anon, authenticated;
