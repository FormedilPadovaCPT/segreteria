-- 2026-11-23 — Consulenti delle imprese (dal blocco «Dati Consulente» dell'Osservatorio della Cassa Edile)
--
-- Due tabelle, volute dall'utente il 23/11/2026:
--   consulenti          un record per studio o professionista (anagrafica unica, una sola volta)
--   imprese_consulenti  il ponte impresa ↔ consulente, con il periodo («visto dal / fino al»)
--
-- Le date sono quelle in cui la Cassa lo ha MOSTRATO, non quelle della nomina vera, che non conosciamo
-- (stessa logica di imprese_cassa_storico). Un'impresa può cambiare consulente: la riga vecchia si chiude
-- (attuale = false, visto_fino), ne nasce una nuova. P.IVA e CF del consulente non si ricavano dalla Cassa:
-- restano vuoti, mai inventati.
--
-- fondi_imprese() sposta da sola tutte le tabelle con una colonna impresa_id: l'unione di due imprese
-- porta con sé anche i consulenti. Niente indice unico su «una sola riga attuale per impresa», che
-- farebbe fallire l'unione: lo garantisce il trigger qui sotto (vince la riga vista più di recente).

begin;

create table if not exists public.consulenti (
  id               bigint generated always as identity primary key,
  ragione_sociale  text not null check (btrim(ragione_sociale) <> ''),
  tipo             text check (tipo in ('studio', 'professionista')),   -- vuoto se non si capisce dal nome
  email            text,
  telefono         text,
  fax              text,
  cellulare        text,
  piva             text,
  cf               text,
  note             text,
  fonte            text not null default 'cassa' check (fonte in ('cassa', 'manuale')),
  elimina          smallint not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       text
);

comment on table public.consulenti is
  'Studi e professionisti che seguono le imprese (consulenti del lavoro, commercialisti, CED). Dato letto dall''Osservatorio Cassa Edile.';

-- stessa chiave = stesso studio: nome senza punteggiatura/maiuscole + e-mail in minuscolo.
-- Nomi uguali con mail diverse restano record distinti finché non li decide una persona.
create unique index if not exists consulenti_chiave_uq
  on public.consulenti ((lower(regexp_replace(ragione_sociale, '[^[:alnum:]]', '', 'g'))), (lower(coalesce(email, ''))))
  where elimina = 0;

create table if not exists public.imprese_consulenti (
  id                bigint generated always as identity primary key,
  impresa_id        text   not null references public.imprese(impresa_id) on update cascade on delete cascade,
  consulente_id     bigint not null references public.consulenti(id) on delete restrict,
  attuale           boolean not null default true,
  visto_dal         date not null default current_date,  -- primo giorno in cui la Cassa lo ha mostrato per questa impresa
  visto_ultima      date,                                -- ultima volta che la Cassa lo ha mostrato ancora lo stesso
  visto_fino        date,                                -- giorno in cui non c'era più (cambio o tolto)
  fonte             text not null default 'cassa' check (fonte in ('cassa', 'manuale')),
  nota              text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        text
);

create index if not exists imprese_consulenti_impresa_idx on public.imprese_consulenti (impresa_id);
create index if not exists imprese_consulenti_consulente_idx on public.imprese_consulenti (consulente_id);

comment on table public.imprese_consulenti is
  'Consulente di ogni impresa nel tempo. visto_dal/visto_fino = quando la Cassa lo ha mostrato, non la data della nomina.';

-- aggiorna updated_at / updated_by come le altre tabelle dell'impresa
create or replace function public.consulenti_touch() returns trigger
  language plpgsql set search_path to 'public' as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end $$;

-- una sola riga «attuale» per impresa: se ne arriva una nuova chiude le altre; se ce n'è già una più recente,
-- quella in arrivo nasce chiusa (succede nell'unione di due imprese)
create or replace function public.imprese_consulenti_una_attuale() returns trigger
  language plpgsql set search_path to 'public' as $$
begin
  if new.attuale then
    if exists (select 1 from imprese_consulenti o
               where o.impresa_id = new.impresa_id and o.attuale and o.id is distinct from new.id
                 and o.visto_dal > new.visto_dal) then
      new.attuale := false;
      new.visto_fino := coalesce(new.visto_fino, current_date);
    else
      update imprese_consulenti o
         set attuale = false, visto_fino = coalesce(o.visto_fino, new.visto_dal)
       where o.impresa_id = new.impresa_id and o.attuale and o.id is distinct from new.id;
    end if;
  end if;
  return new;
end $$;

revoke execute on function public.consulenti_touch() from anon, public;
revoke execute on function public.imprese_consulenti_una_attuale() from anon, public;

drop trigger if exists trg_consulenti_touch on public.consulenti;
create trigger trg_consulenti_touch before update on public.consulenti
  for each row execute function public.consulenti_touch();
drop trigger if exists trg_imprese_consulenti_touch on public.imprese_consulenti;
create trigger trg_imprese_consulenti_touch before update on public.imprese_consulenti
  for each row execute function public.consulenti_touch();
drop trigger if exists trg_imprese_consulenti_una_attuale on public.imprese_consulenti;
create trigger trg_imprese_consulenti_una_attuale before insert or update of attuale, impresa_id on public.imprese_consulenti
  for each row execute function public.imprese_consulenti_una_attuale();

-- gli account di prova non scrivono (come sulle altre tabelle)
drop trigger if exists aa_account_prova on public.consulenti;
create trigger aa_account_prova before insert or delete or update on public.consulenti
  for each statement execute function public.tg_account_prova_non_scrive();
drop trigger if exists aa_account_prova on public.imprese_consulenti;
create trigger aa_account_prova before insert or delete or update on public.imprese_consulenti
  for each statement execute function public.tg_account_prova_non_scrive();

-- permessi: stessi di imprese_certificazioni (personale legge e scrive; consultazione e viewer sola lettura)
alter table public.consulenti enable row level security;
alter table public.imprese_consulenti enable row level security;

drop policy if exists consulenti_personale on public.consulenti;
create policy consulenti_personale on public.consulenti for all to authenticated
  using ((select public.is_personale())) with check ((select public.is_personale()));
drop policy if exists consulenti_sola_consultazione on public.consulenti;
create policy consulenti_sola_consultazione on public.consulenti as restrictive for all to authenticated
  using (not (select public.sola_consultazione())) with check (not (select public.sola_consultazione()));
drop policy if exists ro_no_insert on public.consulenti;
create policy ro_no_insert on public.consulenti as restrictive for insert to authenticated with check (not public.is_viewer());
drop policy if exists ro_no_update on public.consulenti;
create policy ro_no_update on public.consulenti as restrictive for update to authenticated using (not public.is_viewer());
drop policy if exists ro_no_delete on public.consulenti;
create policy ro_no_delete on public.consulenti as restrictive for delete to authenticated using (not public.is_viewer());

drop policy if exists imprese_consulenti_personale on public.imprese_consulenti;
create policy imprese_consulenti_personale on public.imprese_consulenti for all to authenticated
  using ((select public.is_personale())) with check ((select public.is_personale()));
drop policy if exists imprese_consulenti_sola_consultazione on public.imprese_consulenti;
create policy imprese_consulenti_sola_consultazione on public.imprese_consulenti as restrictive for all to authenticated
  using (not (select public.sola_consultazione())) with check (not (select public.sola_consultazione()));
drop policy if exists ro_no_insert on public.imprese_consulenti;
create policy ro_no_insert on public.imprese_consulenti as restrictive for insert to authenticated with check (not public.is_viewer());
drop policy if exists ro_no_update on public.imprese_consulenti;
create policy ro_no_update on public.imprese_consulenti as restrictive for update to authenticated using (not public.is_viewer());
drop policy if exists ro_no_delete on public.imprese_consulenti;
create policy ro_no_delete on public.imprese_consulenti as restrictive for delete to authenticated using (not public.is_viewer());

revoke all on public.consulenti, public.imprese_consulenti from anon, public;

commit;
