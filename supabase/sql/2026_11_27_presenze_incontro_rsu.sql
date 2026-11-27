-- INCONTRI RSU CON LA PRESIDENZA, VISTI A PARTE (27/11/2026, chiesto dall'utente:
-- «una visualizzazione delle riunioni che riguardano gli incontri tra RSU e presidenza
-- a parte, così almeno è chiaro quali sono»).
-- Un segno sulla riga di banca ore, non una causale nuova: la causale dice CHI ha
-- voluto l'incontro (art. 17 CCNL FP) — «Riunione» se l'ha convocato l'ente (orario di
-- lavoro), «Permesso sindacale RSU» se l'ha chiesto la RSU — e il segno dice CHE COSA
-- era. Così la vista non dipende da come è scritta la nota.

alter table public.s_presenze_extra
  add column if not exists incontro_rsu boolean not null default false;

comment on column public.s_presenze_extra.incontro_rsu is
  'Incontro della RSU con la Presidenza o la Direzione (27/11/2026). Causale «Riunione» = convocato dall''ente, orario di lavoro; «Permesso sindacale RSU» = chiesto dalla RSU (art. 17 A). Lo mostra la tabella «Incontri RSU con la Presidenza» dei contatori.';

-- le righe già registrate, riconosciute una per una (27/11/2026): note che dicono
-- RSU e Presidenza, più la 1259 (22/07, «riunione con presidenza», nata come permesso
-- RSU e spostata dall'utente su «Riunione») e la 1271 (24/09, richiesta n° 2 «per
-- riunione con presidenza», permesso RSU). Non la 1199 (preparazione del tavolo, senza
-- Presidenza) né le riunioni «tecnici e presidenza», che non sono della RSU.
update public.s_presenze_extra set incontro_rsu = true
 where id in (1202, 1232, 1240, 1253, 1259, 1271, 1282, 1342)
   and dipendente = 'Renato Squizzato'
   and causale in ('Riunione', 'Permesso sindacale RSU');
