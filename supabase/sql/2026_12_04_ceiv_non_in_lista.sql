-- 04/12/2026, punto B9 del controllo di coerenza (deciso dall'utente: «supera la regola»).
-- SUPERA la regola del 30/08 e del 19/09 («chi sparisce dalla lista non viene toccato in anagrafica:
-- l'assenza non è una prova»), in linea con la regola del 01/10/2026 nel CLAUDE.md: chi non è nella
-- lista della Cassa non è C.E.I.V. Prima l'anagrafica restava «Attiva/Sospesa» e la foto del verbale
-- diceva «Non in lista»: la stessa impresa aveva due risposte a seconda della pagina.
--
-- Ora, a ogni lista caricata, un'impresa segnata «Attiva» o «Sospesa» con cassa C.E.I.V. (o non indicata)
-- che la lista non porta passa a «Non in lista», con la riga «Non più in lista» nello storico (regola d'oro 7).
-- Le reti restano:
--   · una lista monca o più vecchia dell'ultima (storico «saltato») non tocca nemmeno l'anagrafica;
--   · uno stato scritto a mano dalla segreteria DOPO la data della lista (per esempio un'impresa appena
--     iscritta, verificata con la Cassa) non si tocca.
-- Un'impresa che ricompare in una lista successiva riprende lo stato della lista, come sempre.

create or replace function public.ceiv_applica(p_data date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_nuove int; v_agg int; v_storico jsonb; v_fuori int := 0;
begin
  perform set_config('app.ceiv_applica', '1', true);

  with nuove as (
    insert into imprese (impresa_id, impresa_nome, indirizzo, cap, comune, prov,
                         cod_ceiv, cassa_edile, stato_cassa, impresa_telefono,
                         impresa_email_ref, data_agg_access, note_access)
    select distinct on (coalesce(l.cf, l.piva))
           coalesce(l.cf, l.piva), l.ragione_sociale, btrim(l.indirizzo), l.cap,
           l.comune, l.prov, l.codice, 'C.E.I.V.', coalesce(l.stato, 'Non iscritta'),
           l.telefono, l.email, p_data,
           'Creata dall''aggiornamento lista CEIV del ' || to_char(p_data, 'DD/MM/YYYY') || ' (non era in anagrafica).'
    from ceiv_lista l
    where not exists (select 1 from imprese i where i.impresa_id = l.cf)
      and not exists (select 1 from imprese i where i.impresa_id = l.piva)
      and not exists (select 1 from imprese i where i.piva = l.piva)
    order by coalesce(l.cf, l.piva),
      case l.stato when 'Attiva' then 0 when 'Sospesa' then 1 when 'Cessata' then 2 else 3 end
    on conflict (impresa_id) do nothing
    returning impresa_id
  ) select count(*) into v_nuove from nuove;

  with agg as (
    update imprese i
       set cod_ceiv = m.codice, stato_cassa = m.stato, cassa_edile = 'C.E.I.V.', data_agg_access = p_data
      from ceiv_aggancio() m where i.impresa_id = m.impresa_id
    returning i.impresa_id
  ) select count(*) into v_agg from agg;
  v_agg := v_agg - v_nuove;

  v_storico := ceiv_storico_aggiorna(p_data);

  -- 04/12/2026 (punto B9): chi la lista non porta più non è C.E.I.V., anche in anagrafica
  if coalesce((v_storico ->> 'saltato')::boolean, false) = false then
    create temp table _ceiv_fuori on commit drop as
      select i.impresa_id, i.stato_cassa as prima, i.cod_ceiv
        from imprese i
       where i.stato_cassa in ('Attiva', 'Sospesa')
         and coalesce(nullif(btrim(i.cassa_edile), ''), 'C.E.I.V.') = 'C.E.I.V.'
         and not exists (select 1 from ceiv_aggancio() m where m.impresa_id = i.impresa_id)
         and not exists (select 1 from imprese_cassa_storico s
                          where s.impresa_id = i.impresa_id and s.attuale and s.fonte = 'manuale' and s.visto_dal > p_data);
    -- lo storico: chi non ha già il periodo «Non più in lista» aperto lo prende adesso
    update imprese_cassa_storico s set attuale = false
      from _ceiv_fuori f
     where s.impresa_id = f.impresa_id and s.attuale and s.stato <> 'Non più in lista';
    insert into imprese_cassa_storico (impresa_id, stato, cod_ceiv, visto_dal, visto_fino, fonte, nota)
    select f.impresa_id, 'Non più in lista', f.cod_ceiv, p_data, p_data, 'lista',
           'prima, in anagrafica: ' || f.prima || '. Anagrafica portata a «Non in lista» (regola del 04/12/2026).'
      from _ceiv_fuori f
     where not exists (select 1 from imprese_cassa_storico s where s.impresa_id = f.impresa_id and s.attuale);
    update imprese i
       set stato_cassa = 'Non in lista', data_agg_access = p_data
      from _ceiv_fuori f where i.impresa_id = f.impresa_id;
    get diagnostics v_fuori = row_count;
    drop table if exists _ceiv_fuori;
  end if;

  return jsonb_build_object(
    'lista_totale', (select count(*) from ceiv_lista),
    'lista_attive', (select count(*) from ceiv_lista where stato = 'Attiva'),
    'aggiornate_in_anagrafica', v_agg,
    'create_in_anagrafica', v_nuove,
    'portate_non_in_lista', v_fuori,
    'storico', v_storico);
end $function$;

comment on function public.ceiv_applica(date) is
  'Applica la lista della Cassa all''anagrafica; dal 04/12/2026 porta a «Non in lista» chi la lista non porta più (punto B9).';
