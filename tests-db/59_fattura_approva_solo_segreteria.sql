-- Test: la fattura del tecnico la approva la segreteria, non il Coordinatore
-- (02/12/2026: supabase/sql/2026_12_02_fattura_approva_solo_segreteria.sql).
--   · col JWT del Coordinatore s_fattura_decisione rifiuta approva e stand-by;
--   · col JWT della segreteria passa (su un id inesistente: non scrive niente).
-- Il ruolo si cambia con set local role authenticated, perché le funzioni
-- guardano il JWT; tutto dentro una transazione annullata.
begin;

select set_config('request.jwt.claims',
  json_build_object('email', (select valore from public.s_config where chiave = 'coordinatore_email'))::text, true);
set local role authenticated;
do $$
declare ok boolean; msg text;
begin
  foreach msg in array array['approvata', 'standby'] loop
    ok := false;
    begin perform public.s_fattura_decisione(-1, msg, 'prova');
    exception when others then ok := sqlerrm like 'La fattura la approva%la segreteria%'; end;
    assert ok, 'il Coordinatore non decide sulla fattura (' || msg || ')';
  end loop;
end $$;
reset role;

select set_config('request.jwt.claims', json_build_object('email', 'cptpd@did.formedilpadova.it')::text, true);
set local role authenticated;
do $$
begin
  assert (public.s_fattura_decisione(-1, 'approvata', null)).id is null, 'la segreteria decide (id inesistente: nessuna riga)';
end $$;
reset role;

select 'ok — la fattura la approva la segreteria' as esito;
rollback;
