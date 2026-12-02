-- Test delle pendenze dei verbali lette alla chiusura del mese (02/12/2026: supabase/sql/2026_12_02_pendenze_verbali_alla_chiusura_del_mese.sql).
--   · visite_pendenze_aperte vede la visita fuori procedura da decidere;
--   · fattura_questioni_aperte, che ora poggia su di lei, blocca ancora approvazione e mandato;
--   · anon non chiama nessuna delle due.
-- Il permesso del solo personale non si prova da qui: le funzioni lasciano passare session_user = 'postgres' (vedi 45).
-- Tutto dentro una transazione annullata.
begin;

do $$
declare fid bigint; vid text; n int; ok boolean := false; msg text;
begin
  select p.fattura_id, p.visita_id into fid, vid
    from public.s_prestazioni p join public.visite v on v.visita_id = p.visita_id
   where p.fattura_id is not null and v.elimina = 0 and v.fp_tipo is null
   order by p.fattura_id desc limit 1;
  assert fid is not null, 'serve una fattura con un verbale';
  update public.s_fatture_tecnici set stato = 'verificata' where id = fid;
  select count(*) into n from public.visite_pendenze_aperte(array[vid]);
  assert n = 0, 'prima niente di aperto, trovate ' || n;

  update public.visite set fp_tipo = 'archiviato', fp_esito = null where visita_id = vid;
  select count(*) into n from public.visite_pendenze_aperte(array[vid]) x where x.motivo like '%fuori procedura%';
  assert n = 1, 'la visita fuori procedura da decidere risulta, trovate ' || n;
  select count(*) into n from public.fattura_questioni_aperte(array[fid]);
  assert n >= 1, 'e ferma la fattura, trovate ' || n;
  begin update public.s_fatture_tecnici set stato = 'approvata' where id = fid;
  exception when others then msg := sqlerrm; ok := msg like '%non può andare in pagamento%fuori procedura%'; end;
  assert ok, 'l''approvazione è rifiutata: ' || coalesce(msg, '(nessun errore)');

  assert not has_function_privilege('anon', 'public.visite_pendenze_aperte(text[])', 'EXECUTE'), 'anon non legge le pendenze';
  assert not has_function_privilege('anon', 'public.fattura_questioni_aperte(bigint[])', 'EXECUTE'), 'anon non legge i blocchi';
end $$;

select 'ok — pendenze dei verbali alla chiusura del mese' as esito;
rollback;
