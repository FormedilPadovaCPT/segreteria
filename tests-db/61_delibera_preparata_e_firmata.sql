-- Test: la delibera si prepara prima della Commissione e vale quando è firmata (04/12/2026, controllo di
-- coerenza B24; migrazione webapp-asseverazione/supabase/migrations/0063_delibera_preparata_e_firmata.sql).
--   · una delibera preparata può avere una data futura e non tocca la pratica;
--   · la pratica non prende la data della delibera finché la delibera non è firmata;
--   · una delibera firmata ha decisione e data non futura;
--   · il riferimento del verbale fatto di soli spazi vale vuoto;
--   · la coda della segreteria dice «Delibera preparata, da firmare in Commissione».
-- La pratica si sceglie nel database e la delibera si scrive dentro la transazione annullata.
begin;

do $$
declare v uuid; prot text; ok boolean; d_futura date := (now() at time zone 'Europe/Rome')::date + 10;
        d_ieri date := (now() at time zone 'Europe/Rome')::date - 1; vr text; det text;
begin
  select p.id, p.numero_protocollo into v, prot from public.a_pratica p
   where p.data_parere is not null and p.data_delibera is null and not public.a_stato_deciso(p.stato::text) limit 1;
  assert v is not null, 'serve una pratica col parere e senza delibera';
  delete from public.a_delibera_cptc where pratica_id = v;

  -- preparata con la data prevista della seduta, e un riferimento di soli spazi
  insert into public.a_delibera_cptc (pratica_id, esito, data_delibera, verbale_rif)
  values (v, 'rilascio', d_futura, '   ') returning verbale_rif into vr;
  assert vr is null, 'il riferimento del verbale di soli spazi vale vuoto';

  select dettaglio into det from public.a_segreteria_code(true) where pratica_id = v and coda = 'parere_da_commissione';
  assert det = 'Delibera preparata, da firmare in Commissione', 'la coda dice che la delibera è preparata (' || coalesce(det, 'nessuna riga') || ')';

  -- la pratica non la prende
  ok := false;
  begin update public.a_pratica set data_delibera = d_futura where id = v;
  exception when others then ok := sqlerrm like '%non è ancora firmata in Commissione%'; end;
  assert ok, 'la pratica non prende la data di una delibera preparata';

  -- firmata con la data futura: no
  ok := false;
  begin update public.a_delibera_cptc set firmata = true where pratica_id = v;
  exception when others then ok := sqlerrm like '%non può essere già firmata%'; end;
  assert ok, 'una delibera con data futura non si segna firmata';

  -- firmata senza decisione: no
  ok := false;
  begin update public.a_delibera_cptc set firmata = true, esito = null, data_delibera = d_ieri where pratica_id = v;
  exception when others then ok := sqlerrm like '%decisione e la data%'; end;
  assert ok, 'una delibera firmata ha la decisione';

  -- dopo la seduta: firmata, e la pratica la prende
  update public.a_delibera_cptc set firmata = true, data_delibera = d_ieri where pratica_id = v;
  assert (select firmata_registrata_il is not null from public.a_delibera_cptc where pratica_id = v), 'si sa quando è stata segnata firmata';
  update public.a_pratica set data_delibera = d_ieri where id = v;
  assert (select data_delibera = d_ieri from public.a_pratica where id = v), 'la pratica prende la data della delibera firmata';
  assert not exists (select 1 from public.a_segreteria_code(true) where pratica_id = v and coda = 'parere_da_commissione'),
    'firmata, non è più fra i pareri da portare in Commissione';
end $$;

select 'ok — delibera preparata e firmata' as esito;
rollback;
