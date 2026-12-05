-- Pulizia dei permessi (05/12/2026, controllo di coerenza, sezione C gruppo 7, approvato dall'utente;
-- rapporto 2 punti I, K, L; rapporto 7, puntatori a pratiche eliminate). Prova: tests-db/67_permessi_pulizia.sql.
-- Applicata come migrazione `permessi_pulizia`.

-- 1. Funzioni trigger SECURITY DEFINER: nessuno le chiama da fuori, quindi nessuno le deve poter eseguire
--    (CRONACA - regole tecniche comuni). Erano 15: le 12 del rapporto più a_tg_colonne_ufficio,
--    a_tg_pratica_delibera_firmata e s_tg_prestazione_fattura_aperta, nate dopo. Il trigger continua a
--    scattare: EXECUTE serve a chi chiama la funzione, non alla tabella che la usa.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
  end loop;
end $$;

-- 2. is_coordinatore(): vale solo se il Coordinatore della configurazione è ancora attivo, come
--    is_direttore() e is_presidente(). Il Coordinatore è fra i tecnici (attivo, non eliminato) e non ha
--    una riga in app_ruoli: vale l'una o l'altra.
create or replace function public.is_coordinatore()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.s_config c
    where c.chiave = 'coordinatore_email'
      and lower(c.valore) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (
        exists (select 1 from public.tecnici t
                where lower(t.email) = lower(c.valore) and coalesce(t.attivo, false) and coalesce(t.elimina, 0) = 0)
        or exists (select 1 from public.app_ruoli r
                   where lower(r.email) = lower(c.valore) and r.stato = 'attivo')
      )
  );
$function$;

-- 3. TRUNCATE ad anon e authenticated: PostgREST non lo espone, ma non serve a nessuno. Via da tutte le
--    tabelle e viste, e dalle grant predefinite delle tabelle che postgres creerà in public.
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

-- 4. Policy che rileggevano auth.jwt() (e le funzioni di ruolo) a ogni riga: stesse condizioni, lette una
--    volta per richiesta. Chi vede che cosa non cambia. La forma ((select auth.jwt()) ->> 'email') è
--    quella che l'avviso auth_rls_initplan riconosce.
alter policy incarichi_foto_ins on public.incarichi_foto
  with check (
    (select public.is_gestione_incarichi())
    or exists (select 1 from public.incarichi i
               where i.id = incarichi_foto.incarico_id
                 and lower(coalesce(i.tecnico_email, '')) = lower(coalesce((select auth.jwt()) ->> 'email', '-')))
  );

alter policy s_mail_risposte_verbali_sel on public.s_mail_risposte_verbali
  using (
    (select public.is_segreteria()) or (select public.is_coordinatore())
    or position(lower(coalesce((select auth.jwt()) ->> 'email', '-')) in lower(coalesce(tecnico_email, ''))) > 0
  );

alter policy app_ruoli_sel_propria on public.app_ruoli
  using (lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', '')));

alter policy s_firme_lettura on public.s_firme
  using ((select public.is_segreteria()) or lower(firmatario_email) = lower(coalesce((select auth.jwt()) ->> 'email', '')));

alter policy s_corsi_schede_sel on public.s_corsi_schede_formative
  using ((select public.is_personale()) or lower(coalesce(delegata_a, '')) = lower(coalesce((select auth.jwt()) ->> 'email', '')));

alter policy s_decisioni_upd on public.s_decisioni
  using (
    ((select public.is_segreteria()) and not riservata)
    or ((select public.is_coordinatore()) and stato <> 'proposta')
    or ((select public.is_direttore()) and stato <> 'proposta'
        and lower(coalesce(aperta_da, '')) = lower(coalesce((select auth.jwt()) ->> 'email', '')))
  )
  with check (
    ((select public.is_segreteria()) and not riservata)
    or ((select public.is_coordinatore()) and stato <> 'proposta')
    or ((select public.is_direttore()) and stato <> 'proposta'
        and lower(coalesce(aperta_da, '')) = lower(coalesce((select auth.jwt()) ->> 'email', '')))
  );

-- 5. Ricezioni del portale delle prove del 18/11/2026 (corso di prova 336): le pratiche a cui puntano sono
--    state cancellate con le prove. Si annota, non si cancella niente.
update public.s_portale_ricezioni
set nota = concat_ws(E'\n', nullif(nota, ''),
  'Prova: pratica cancellata con le prove del 18/11/2026 (corso di prova 336); il numero in pratica_id non esiste più. Annotato il 05/12/2026, controllo di coerenza C7.')
where id in (127, 129, 130, 131, 132, 133, 134, 135, 136)
  and coalesce(nota, '') not like '%pratica cancellata con le prove del 18/11/2026%';
