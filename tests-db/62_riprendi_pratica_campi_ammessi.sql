-- Test: «↻ Riprendi pratica» (04/12/2026, controllo di coerenza, punto B25;
-- migrazione webapp-asseverazione/supabase/migrations/0064_riprendi_pratica_campi_ammessi.sql).
--   · solo il ruolo «ufficio»;
--   · con un'altra pratica in corso per l'impresa chiede conferma (una richiesta, una pratica);
--   · la pratica nuova prende i dati dell'impresa e non quelli del giro di partenza: niente «storico», niente
--     protocolli (territoriale, .Ass storico, trasmissione), niente Commissione, gruppo di verifica o fattura.
-- Le pratiche si scelgono nel database e tutto avviene nella transazione annullata.
begin;

create temp table t_scelta on commit drop as
select p.id, p.impresa_id,
       (select lower(email) from public.a_ruolo_asseveratore where attivo and ruolo <> 'ufficio' limit 1) as altro
  from public.a_pratica p
 where not public.a_stato_concluso(p.stato::text) and not p.storico
 order by p.created_at desc limit 1;
grant select on t_scelta to authenticated;

-- 1. chi non è ufficio non riprende
select set_config('request.jwt.claims', json_build_object('email', (select altro from t_scelta))::text, true);
set local role authenticated;
do $$
declare ok boolean := false;
begin
  assert (select altro from t_scelta) is not null, 'serve un utente dell''app che non sia ufficio';
  begin perform public.a_riprendi_pratica((select id from t_scelta), null, true);
  exception when others then ok := sqlerrm like '%Solo la segreteria%'; end;
  assert ok, 'chi non è ufficio non riprende una pratica';
end $$;
reset role;

-- 2. ufficio: senza conferma si ferma sulla pratica in corso; con la conferma nasce, coi soli dati dell'impresa
select set_config('request.jwt.claims', json_build_object('email', 'cptpd@did.formedilpadova.it')::text, true);
set local role authenticated;
do $$
declare o uuid := (select id from t_scelta); n uuid; ok boolean := false; r record;
begin
  assert o is not null, 'serve una pratica in corso';
  begin perform public.a_riprendi_pratica(o, null);
  exception when others then ok := sqlerrm like '%già in corso la pratica%'; end;
  assert ok, 'con una pratica in corso per l''impresa si chiede conferma';

  n := public.a_riprendi_pratica(o, null, true);
  select * into r from public.a_pratica where id = n;
  assert r.impresa_id = (select impresa_id from t_scelta), 'stessa impresa';
  assert r.stato = 'richiesta' and r.pratica_padre_id = o, 'nasce come richiesta, figlia della pratica di partenza';
  assert not r.storico, 'la pratica nuova non è storica';
  assert r.protocollo_territoriale is null and r.protocollo_cpt_storico is null and r.protocollo_invio_cncpt is null
     and r.invio_protocollo_id is null and r.incarico_protocollo is null, 'nessun protocollo della pratica di partenza';
  assert r.cptc_presidente is null and r.cptc_esperto_mog is null and r.responsabile_gdv is null
     and r.tecnico_principale is null and r.prossimo_asseveratore is null, 'niente Commissione né gruppo di verifica';
  assert r.fattura_impresa_num is null and r.incarico_compenso is null and r.importo_preventivo is null, 'niente fattura, incarico o preventivo';
end $$;
reset role;

-- 3. su una pratica storica (le 99 asseverate): la nuova non eredita «storico» né il .Ass
select set_config('request.jwt.claims', json_build_object('email', 'cptpd@did.formedilpadova.it')::text, true);
set local role authenticated;
do $$
declare o uuid; n uuid; r record;
begin
  -- (05/12/2026, tests-db/65) l'impresa dev'essere C.E.I.V. attiva, se no «Riprendi» si ferma prima
  select p.id into o from public.a_pratica p join public.imprese i on i.impresa_id = p.impresa_id
   where p.storico and p.protocollo_territoriale is not null and i.stato_cassa = 'Attiva' limit 1;
  assert o is not null, 'serve una pratica storica col protocollo .Ass';
  n := public.a_riprendi_pratica(o, null, true);
  select * into r from public.a_pratica where id = n;
  assert not r.storico and r.protocollo_territoriale is null and r.protocollo_cpt_storico is null,
    'dalla storica la nuova non prende «storico» né il .Ass (prima: storico=true, 04/2025.Ass)';
end $$;
reset role;

select 'ok — riprendi pratica coi campi ammessi' as esito;
rollback;
