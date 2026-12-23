-- Piano ferie individuale (23/12/2026): il modulo «Allegato 2» della lettera della Direzione,
-- compilato nell'app. Una riga per dipendente e anno; la legge e la scrive solo la segreteria.
-- Le chiusure dell'ente e le finestre di area stanno in s_config, chiave piano_ferie_AAAA.
create table if not exists public.s_piani_ferie (
  id bigint generated always as identity primary key,
  dipendente text not null,
  anno integer not null check (anno between 2026 and 2100),
  area text,
  situazione jsonb not null default '{}'::jsonb,   -- { ferie:{ore,giorni}, ex_festivita:{…}, banca:{…} } dal prospetto
  chiusure jsonb not null default '[]'::jsonb,     -- [{ dal, monte }]
  richieste jsonb not null default '[]'::jsonb,    -- [{ dal, al, monte, note }]
  rientro jsonb not null default '{}'::jsonb,
  esigenze text,
  stato text not null default 'bozza' check (stato in ('bozza', 'consegnato', 'approvato', 'da_rivedere')),
  aggiornato_da text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dipendente, anno)
);
alter table public.s_piani_ferie enable row level security;
revoke all on public.s_piani_ferie from anon, authenticated;
grant select, insert, update, delete on public.s_piani_ferie to authenticated;
drop policy if exists sgr_piani_ferie_all on public.s_piani_ferie;
create policy sgr_piani_ferie_all on public.s_piani_ferie for all to authenticated
  using ((select public.is_segreteria())) with check ((select public.is_segreteria()));

insert into public.s_config (chiave, valore, descrizione) values ('piano_ferie_2027',
 '{"situazione_al":"2026-11-30","entro":"2027-01-31","smaltire_entro":"2027-08-31","chiusure":[{"nome":"Inizio 2027","dal":"2027-01-04","al":"2027-01-05"},{"nome":"Carnevale","dal":"2027-02-08","al":"2027-02-10"},{"nome":"Pasqua","dal":"2027-03-25","al":"2027-03-30"},{"nome":"Agosto","dal":"2027-08-09","al":"2027-08-20"},{"nome":"Natale 2027","dal":"2027-12-24","al":"2027-12-31"}],"arretrati":{"dal":"2027-08-02","al":"2027-08-06"},"finestre":[{"area":"CPT","dal":"2027-08-23","al":"2027-09-10"},{"area":"Formazione iniziale (IeFP)","dal":"2027-06-28","al":"2027-07-09"},{"area":"Formazione iniziale (IeFP)","dal":"2027-07-19","al":"2027-07-30"},{"area":"Ufficio corsi","dal":"2027-07-05","al":"2027-07-09"},{"area":"Ufficio corsi","dal":"2027-07-26","al":"2027-07-30"},{"area":"Ufficio corsi","dal":"2027-12-06","al":"2027-12-10"}]}',
 'Piano ferie 2027 della Direzione (lettera del 21/12/2026): chiusure, settimana per gli arretrati, finestre di area')
on conflict (chiave) do nothing;
