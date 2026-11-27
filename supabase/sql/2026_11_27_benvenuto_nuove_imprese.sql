-- ============================================================
-- Benvenuto alle imprese nuove iscritte alla Cassa Edile (27/11/2026)
--
-- Chiesto dall'utente: a ogni lista della Cassa caricata, sapere quali
-- imprese prima non c'erano e proporre la mail di benvenuto approvata dal
-- Direttore il 24/11/2026 (Prot_26-27_0176 il primo invio).
--
-- Perché un registro dei codici e non lo storico degli stati: ceiv_lista si
-- sostituisce in blocco a ogni caricamento, e imprese_cassa_storico è per
-- impresa dell'anagrafica. Al 20/11 lo storico dava 84 attive «viste per la
-- prima volta» contro le 58 vere (codici assenti dalla lista del 19/09): le
-- imprese create o unite dopo sembrano nuove anche se in Cassa c'erano.
-- Il registro ricorda ogni codice della Cassa e la prima lista che l'ha
-- portato. I codici nuovi sono progressivi della Cassa (10101xxx, 20005xxx,
-- 718xx): è anche il modo per controllare a occhio il registro.
--
-- Chi è «nuova»: codice comparso in quella lista, stato Attiva nella lista
-- in vigore. Le sospese restano fuori (scelta dell'utente del 25/11).
-- ============================================================

-- 1. registro dei codici visti -------------------------------------------
create table if not exists public.ceiv_codici_visti (
  codice       text primary key,
  prima_lista  date not null,
  ultima_lista date not null,
  primo_stato  text,
  nota         text
);
comment on table public.ceiv_codici_visti is
  'Ogni codice impresa della Cassa Edile (C.E.I.V.) visto in una lista caricata, con la prima e l''ultima lista che lo riportano. Lo aggiorna ceiv_codici_aggiorna, chiamata da import-ceiv dopo ceiv_applica. Serve a riconoscere le imprese nuove iscritte (benvenuto).';
alter table public.ceiv_codici_visti enable row level security;
drop policy if exists ceiv_codici_visti_sel on public.ceiv_codici_visti;
create policy ceiv_codici_visti_sel on public.ceiv_codici_visti
  for select to authenticated using ((select public.is_personale()));
-- nessuna policy di scrittura: si scrive solo dalle funzioni qui sotto

-- 2. aggiornamento a ogni caricamento -----------------------------------
create or replace function public.ceiv_codici_aggiorna(p_data date)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_lista int;
  v_nuovi int;
begin
  /* la chiama solo import-ceiv (service_role), come ceiv_applica: lo decidono i permessi */
  if p_data is null then raise exception 'Data della lista mancante'; end if;

  select count(*) into v_lista from public.ceiv_lista where codice is not null;

  /* una lista più vecchia di quelle già viste può solo anticipare la prima
     comparsa, mai spostarla in avanti; una lista monca aggiunge soltanto */
  insert into public.ceiv_codici_visti (codice, prima_lista, ultima_lista, primo_stato)
  select l.codice, p_data, p_data, l.stato
    from public.ceiv_lista l
   where l.codice is not null
  on conflict (codice) do update set
    primo_stato  = case when excluded.prima_lista < public.ceiv_codici_visti.prima_lista
                        then excluded.primo_stato else public.ceiv_codici_visti.primo_stato end,
    prima_lista  = least(public.ceiv_codici_visti.prima_lista, excluded.prima_lista),
    ultima_lista = greatest(public.ceiv_codici_visti.ultima_lista, excluded.ultima_lista);

  select count(*) into v_nuovi from public.ceiv_codici_visti where prima_lista = p_data;
  return jsonb_build_object('codici_in_lista', v_lista, 'codici_nuovi', v_nuovi);
end $$;
revoke all on function public.ceiv_codici_aggiorna(date) from public, anon, authenticated;
grant execute on function public.ceiv_codici_aggiorna(date) to service_role;

-- 3. registro del benvenuto ---------------------------------------------
create table if not exists public.s_benvenuto_invii (
  id             bigint generated always as identity primary key,
  codice         text not null unique,
  impresa_id     text,
  ragione_sociale text,
  lista_al       date not null,
  email          text,
  esito          text not null check (esito in ('preparata', 'inviata', 'esclusa')),
  motivo         text,
  protocollo_id  bigint references public.s_protocollo(id) on delete set null,
  lotto          smallint,
  inviata_il     date,
  creato_il      timestamptz not null default now(),
  creato_da      text default coalesce(auth.jwt() ->> 'email', 'sistema'),
  aggiornato_il  timestamptz
);
comment on table public.s_benvenuto_invii is
  'Imprese nuove iscritte C.E.I.V. già trattate dalla pagina «Benvenuto nuove imprese»: mail preparata (protocollata, bozza in Outlook), inviata, o esclusa con un motivo. Una riga per codice Cassa: nessuna impresa riceve il benvenuto due volte.';
create index if not exists s_benvenuto_invii_protocollo on public.s_benvenuto_invii (protocollo_id);
alter table public.s_benvenuto_invii enable row level security;
drop policy if exists s_benvenuto_invii_all on public.s_benvenuto_invii;
create policy s_benvenuto_invii_all on public.s_benvenuto_invii
  for all to authenticated using (public.is_segreteria()) with check (public.is_segreteria());

-- 4. le candidate --------------------------------------------------------
create or replace function public.s_benvenuto_candidate()
returns table (
  codice text, prima_lista date, ragione_sociale text, piva text, cf text,
  stato text, comune text, prov text, telefono text,
  email_lista text, impresa_id text, email_anagrafica text[], pec_anagrafica text,
  esito text, motivo text, email_usata text, protocollo_id bigint, protocollo_codice text,
  lotto smallint, inviata_il date
)
language sql
stable
security definer
set search_path to 'public'
as $$
  /* la prima lista del registro è il punto di partenza: chi c'era già
     allora non è «nuova», per definizione */
  with base as (select min(prima_lista) as d from public.ceiv_codici_visti)
  select v.codice, v.prima_lista, l.ragione_sociale, l.piva, l.cf,
         l.stato, l.comune, l.prov, l.telefono,
         nullif(trim(l.email), ''), a.impresa_id, a.email_anagrafica, a.pec,
         b.esito, b.motivo, b.email, b.protocollo_id, p.codice, b.lotto, b.inviata_il
    from public.ceiv_codici_visti v
    join public.ceiv_lista l on l.codice = v.codice
    cross join base
    left join lateral (
      select i.impresa_id,
             array_remove(array[nullif(trim(i.impresa_email_ref), ''), nullif(trim(i.impresa_email2), ''), nullif(trim(i.impresa_email3), '')], null) as email_anagrafica,
             nullif(trim(i.pec), '') as pec
        from public.imprese i
       where i.cod_ceiv = l.codice
          or (coalesce(l.piva, '') <> '' and i.impresa_id = l.piva)
          or (coalesce(l.cf, '') <> '' and i.impresa_id = l.cf)
       order by (i.cod_ceiv = l.codice) desc, i.impresa_id
       limit 1
    ) a on true
    left join public.s_benvenuto_invii b on b.codice = v.codice
    left join public.s_protocollo p on p.id = b.protocollo_id
   where public.is_segreteria()
     and v.prima_lista > base.d
     and l.stato = 'Attiva'
   order by v.prima_lista desc, l.ragione_sociale;
$$;
revoke all on function public.s_benvenuto_candidate() from public, anon;
grant execute on function public.s_benvenuto_candidate() to authenticated;

-- 5. seme del 27/11/2026 (eseguito a mano, non da rieseguire) ------------
-- Registro: tutti i codici di ceiv_lista con prima_lista 30/08/2026 (la prima
-- lista con lo storico), poi i 13 codici comparsi il 19/09 (dallo storico) e
-- i 73 comparsi il 20/11 (confronto degli export del 19/09 e del 20/11).
-- Invii: le 52 imprese del Prot_26-27_0176 (inviata il 25/11), e le 4 nuove
-- del 19/09 con indirizzo, che sono nella mail Prot_26-27_0177 (lotto 9
-- inviato il 25/11; lotti 8 e 11 ancora in bozza: «preparata»).
