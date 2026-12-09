-- 2026_12_09 — Nomi e cognomi delle persone con l'iniziale maiuscola
-- (deciso dall'utente il 09/12/2026: dai moduli arrivano nomi scritti tutti in maiuscolo o in minuscolo.
--  Scelte: nome e cognome delle persone e nominativo degli iscritti ai corsi, anche le righe con
--  l'attestato già emesso; particelle sempre maiuscole, «De Marchi», «Dall'Acqua»; le IMPRESE NON SI
--  TOCCANO; vale per i dati nuovi e per l'esistente, convertito a lotti dopo l'anteprima.)
--
-- PRIMA PARTE: solo la funzione, che non scrive niente. I trigger sono nella seconda parte
-- (2026_12_09_nome_proprio_trigger.sql), applicata dopo l'ok all'anteprima.
--
-- La regola: tutto minuscolo, poi maiuscola la prima lettera di ogni parte, cioè dopo uno spazio,
-- un trattino, un apostrofo (' e ’), una parentesi o una barra. Dopo un PUNTO solo se la parte
-- prima era una lettera sola (le iniziali: «G.B.»), altrimenti «Dott.ssa» e «Sig.ra» diventerebbero
-- «Dott.Ssa» e «Sig.Ra» (visto sull'anteprima del 09/12). initcap() di Postgres non basta:
-- con la collazione en_US lascia «Dall'acqua» e «D’antoni».
-- Un valore con una @ o una cifra non è un nome (un indirizzo mail finito nel campo, un numero):
-- resta com'è, e va sistemato a mano.

create or replace function public.nome_proprio(p text)
returns text
language plpgsql
immutable
set search_path to 'public'
as $function$
declare s text; o text := ''; c text; prima boolean := true; i int; lung int := 0;
begin
  if p is null then return null; end if;
  s := regexp_replace(btrim(p), '\s+', ' ', 'g');
  if s = '' or s ~ '[@0-9]' then return s; end if;
  s := lower(s);
  for i in 1 .. length(s) loop
    c := substr(s, i, 1);
    if c ~ '[[:alpha:]]' then
      o := o || case when prima then upper(c) else c end;
      prima := false;
      lung := lung + 1;
    else
      o := o || c;
      prima := case when c = '.' then lung = 1 else true end;
      lung := 0;
    end if;
  end loop;
  /* le sigle del titolo che hanno la loro forma: TdP. e T.d.P. (tecnico della prevenzione) */
  o := regexp_replace(o, '(^|[^[:alpha:]])Tdp\.', '\1TdP.', 'g');
  o := regexp_replace(o, '(^|[^[:alpha:]])T\.D\.P\.', '\1T.d.P.', 'g');
  return o;
end $function$;

revoke execute on function public.nome_proprio(text) from public, anon;
grant execute on function public.nome_proprio(text) to authenticated, service_role;
