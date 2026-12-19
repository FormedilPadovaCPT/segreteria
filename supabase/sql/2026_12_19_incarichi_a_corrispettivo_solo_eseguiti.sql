-- 19/12/2026 — SERVIZI A CORRISPETTIVO: SI PAGA L'INCARICO SVOLTO, NON QUELLO SOLO AUTORIZZATO.
-- Dalla consulenza m11 Vittadello. Fino a oggi l'app creava l'incarico di una consulenza (o conferenza) a corrispettivo
-- SENZA ore e tariffa, quindi la parte c) di s_prestazioni_calcola_interna («servizi con corrispettivo») non lo vedeva
-- mai. Da oggi l'app le copia all'autorizzazione (js/incarico-corrispettivo.js). Ma la parte c) contava l'incarico in
-- qualunque stato, nel mese della richiesta: una consulenza autorizzata e non ancora svolta sarebbe andata in pagamento
-- (la consulenza 6, incarico 1084, autorizzata il 24/09 e mai eseguita, sarebbe comparsa a settembre).
-- Si aggiunge una sola condizione: l'incarico conta se è «eseguito» o «chiuso». Gli incarichi storici con tariffa
-- (import Access) sono tutti chiusi o già pagati; il 1022 (conferenza, aperto) ha già la sua prestazione e resta pagato.
-- Applicata il 19/12/2026 in questa forma, che cambia il solo punto e si ferma se non lo trova una volta esatta.
do $$
declare d text := pg_get_functiondef('public.s_prestazioni_calcola_interna(text,integer,integer)'::regprocedure);
  vecchio text := E'and i.esito_senza_visita is null   -- 07/10/2026: l''uscita senza verbale si paga come visita, parte e)\n      and coalesce(i.eseguito_il::date, i.data_risposta, i.data_richiesta) between v_dal and v_al';
  nuovo text := E'and i.esito_senza_visita is null   -- 07/10/2026: l''uscita senza verbale si paga come visita, parte e)\n      and i.stato in (''eseguito'', ''chiuso'')   -- 19/12/2026: si paga il servizio svolto, non quello solo autorizzato\n      and coalesce(i.eseguito_il::date, i.data_risposta, i.data_richiesta) between v_dal and v_al';
  n int := (length(d) - length(replace(d, vecchio, ''))) / length(vecchio);
begin
  if n <> 1 then raise exception 'trovate % occorrenze del punto da cambiare, mi fermo', n; end if;
  execute replace(d, vecchio, nuovo);
end $$;

-- Verifica fatta il 19/12/2026: Visentini dicembre 2026 → incarico 1089, 150 €, già registrato (prestazione 2203);
-- De Marco settembre e dicembre 2026 → l'incarico 1084 non compare finché non è eseguito.
