/* ============================================================
   AIUTO AL PASSAGGIO DEL MOUSE — App segreteria
   (23/09/2026, chiesto dall'utente: «in Access, fermandomi col
   mouse su un tasto, si apriva un pop che spiegava che cosa
   succedeva se lo premevo»)

   Ci si ferma mezzo secondo col mouse su un pulsante o su una voce
   del menu e compare una nuvoletta di due righe che dice CHE COSA
   SUCCEDE se si preme. Sul telefono si tiene premuto il dito. Non
   cambia niente del funzionamento.

   Da dove viene il testo, in quest'ordine: data-aiuto sull'elemento;
   il dizionario per id; il dizionario per testo («t:» + testo senza
   emoji, minuscolo); per prefisso del testo («p:», per i pulsanti il
   cui testo cambia); l'attributo title. Per aggiungere una
   spiegazione basta una riga nel dizionario. Il motore è lo stesso
   del gestionale visite (aiuto.js) e dell'asseverazione (Aiuto.tsx).
   ============================================================ */

window.AIUTO_TESTI = {
  /* ── menu ── */
  't:commissione sicurezza': 'I membri della Commissione Sicurezza (le nomine attive) e i loro accessi al gestionale: chi non è mai entrato, a chi va creato o chiuso l\'accesso, il benvenuto protocollato.',
  't:cruscotto':'La pagina iniziale: che cosa aspetta una risposta, le scadenze vicine, la posta letta dall\'app e i moduli arrivati dal portale.',
  't:registro protocollo': 'Il registro unico dell\'ente: cerca un numero, apri il documento su Drive, timbra, invia, inoltra. Un numero, un documento.',
  't:nuovo protocollo in': 'Registra un documento arrivato: prende il primo numero libero in entrata (dal 1° ottobre un contatore solo). Il file si collega o si carica su Drive.',
  't:nuovo protocollo out': 'Registra un documento che esce dall\'ufficio: prende il numero in uscita e prepara timbro e bozza mail. Si fa quando il documento è pronto per uscire.',
  't:imprese': 'L\'anagrafica delle imprese: partita IVA come chiave, codici CEIV e ATECO, sedi, persone e tutto ciò che l\'ente ha con quell\'impresa.',
  't:documenti tecnici': 'I documenti dei tecnici con una scadenza (attestati, idoneità, nomine): l\'app avvisa prima che scadano.',
  't:pratiche rlst': 'Le richieste di affidamento al servizio RLST: dalla richiesta dell\'impresa alla risposta protocollata.',
  't:anagrafe rls': 'Le comunicazioni di nomina dei RLS aziendali e l\'anagrafe delle persone nominate.',
  't:segnalazioni cantiere': 'Le segnalazioni di cantiere arrivate al CPT (dai sindacati, dalle imprese, dai tecnici): richiedono l\'autorizzazione del Direttore prima di mandare un tecnico.',
  't:consulenze': 'Le richieste di consulenza delle imprese: quesito, risposta del coordinatore, eventuale uscita in cantiere da autorizzare.',
  't:richieste visita': 'Le richieste di visita o di serie di visite: dalla richiesta all\'autorizzazione del Direttore e all\'incarico al tecnico nel gestionale.',
  't:stage allievi': 'Gli abbinamenti allievi-aziende mandati dalla Scuola: dall\'elenco nascono gli incarichi di visita ai tecnici, senza passare dal Direttore.',
  't:cantieri notificati': 'Le notifiche preliminari di cantiere arrivate: si protocollano e si risponde a chi le manda.',
  't:conferenze cantiere': 'Le conferenze di cantiere chieste dalle imprese: formazione in cantiere ai dipendenti di una sola impresa, da autorizzare.',
  't:attestazioni dm 132': 'Le richieste di attestazione ai sensi del DM 132/2024: autorizzazione, rilascio protocollato e mail all\'impresa.',
  't:questionari sopralluogo': 'I questionari di gradimento compilati dalle imprese dopo il sopralluogo, con il riepilogo.',
  't:corsi e formazione': 'Corsi, giornate, docenti, iscritti, presenze e attestati; iscrizioni agli eventi, questionari e test.',
  't:persone': 'L\'anagrafica delle persone: lavoratori, referenti, RLS, docenti. Una persona sola anche se compare in più imprese.',
  't:nomine': 'Le nomine delle figure della sicurezza (RSPP, addetti emergenza, RLS…) con inizio e fine, per impresa e per persona.',
  't:presenze e ferie': 'Il foglio presenze mensile del personale interno e le richieste di ferie e permessi, con il giro di approvazione del Direttore.',
  't:incarichi e fatture tecnici': 'Gli incarichi mensili di visita ai tecnici, le prestazioni fatte, le fatture ricevute e il loro giro: verifica, approvazione della segreteria, mandato.',
  't:amministrazione — mandati': 'I mandati di pagamento delle fatture dei tecnici: PDF, firma dell\'Amministrazione, registrazione del pagamento e avviso automatico al tecnico.',
  't:comunicazione': 'La redazione dei post: bozze proposte dal lunedì, visto del Coordinatore e approvazione del Direttore, pubblicazione su Telegram e nel portale, kit per l\'agenzia.',
  't:statistiche': 'I numeri dell\'attività: protocollo, servizi, visite, formazione.',
  'nav-manuali': 'Scarica i manuali d\'uso nell\'ultima versione pubblicata. Non serve tenerne una copia.',
  'logout-btn': 'Esci dall\'app su questo dispositivo.',
  'veste-cerca': 'Cerca in tutta l\'app: una pagina, un numero di protocollo, un\'impresa. Da tastiera: Ctrl+K.',

  /* ── registro protocollo ── */
  't:nuovo out': 'Registra un documento in uscita: prende il numero adesso, quindi si fa quando il documento è pronto.',
  't:nuovo in': 'Registra un documento arrivato.',
  'f-reset': 'Toglie tutti i filtri del registro.',
  'btn-salva': 'Salva la registrazione. Se è un protocollo nuovo, il numero viene preso dal registro in questo momento e non si restituisce.',
  't:timbra un documento': 'Mette il timbro di protocollo (numero, data, QR) sul PDF: scegli tu dove, sulla pagina. L\'originale resta su Drive accanto al timbrato.',
  't:invia protocollato': 'Prepara la bozza di mail in Outlook con il documento timbrato allegato e la firma dell\'ufficio. L\'invio lo fai tu.',
  't:avviso al mittente': 'Prepara la mail che avvisa chi ha mandato il documento che è stato protocollato, con numero e data.',
  't:segna come inviato oggi': 'Segna che la mail è partita oggi, senza preparare niente: per quando l\'hai già mandata da Outlook.',
  't:l’ho inviata': 'Conferma che la bozza preparata è stata spedita: il protocollo passa a «inviato».',
  't:inoltra': 'Prepara la mail per inoltrare il documento a un altro destinatario (un tecnico, un ente), con il protocollo in oggetto.',
  't:duplica come nuovo': 'Apre un protocollo nuovo già compilato con i dati di questo: comodo per le lettere in serie.',
  't:annulla protocollo': 'Annulla la registrazione: il numero resta bruciato e la riga resta visibile come annullata. Non si cancella niente.',
  't:collega un documento già su drive': 'Aggancia al protocollo un file che sta già nella cartella giusta su Drive, senza copiarlo.',
  't:carica un documento nuovo': 'Carica il file dal computer nella cartella scelta su Drive e lo aggancia al protocollo.',
  't:scheda impresa': 'Apre la scheda dell\'impresa collegata a questo protocollo.',
  't:correggi il testo': 'Corregge oggetto o note del protocollo. Il numero e la data non si toccano.',

  /* ── imprese e persone ── */
  'imp-nuova': 'Crea un\'impresa nuova. Prima cerca per partita IVA: se esiste, l\'app ti porta sulla scheda invece di fare un doppione.',
  'imp-nuova2': 'Crea un\'impresa nuova. Prima cerca per partita IVA.',
  'ni-crea': 'Crea la scheda e la apre. CAP, provincia e forma giuridica li completa l\'app da sola.',
  'ia-salva': 'Salva le modifiche all\'anagrafica dell\'impresa.',
  'ia-cambia-chiave': 'Cambia il codice fiscale che identifica l\'impresa: da fare solo se è sbagliato, perché tutto il resto ci si aggancia.',
  't:ufficiocamerale.it': 'Apre il sito con cui si verificano i dati camerali e l\'ATECO dell\'impresa.',
  'pe-nuova': 'Crea una persona nuova. Cerca prima per cognome: una persona sola anche se lavora per più imprese.',
  'pe-nuova2': 'Crea una persona nuova. Cerca prima per cognome.',
  'pe-nomina': 'Registra una nomina per questa persona (RSPP, RLS, addetto…), con la data di inizio.',
  'nm-nuova': 'Registra una nomina nuova.',
  'nm-elenco': 'Stampa l\'elenco delle nomine in PDF.',
  'nm-presenze': 'Stampa il foglio presenze per la riunione del ruolo scelto.',
  'fn-chiudi': 'Chiude la nomina a oggi: resta nello storico, non compare più fra quelle in corso.',
  'fn-salva': 'Registra la nomina. Se il ruolo è Dipendente, Titolare, Socio, Apprendista o Tirocinante registra invece il rapporto; per preposto, capocantiere, RLS e le altre funzioni interne apre anche il rapporto, se manca.',
  'imp-agg-persona': 'Aggiunge una persona a questa impresa: la scegli dall\'anagrafica o la crei, con il rapporto e le sue funzioni in un colpo solo.',
  'cons-n-aggiungi': 'Registra a mano il consulente di questa impresa. Se lo studio è già in anagrafica lo riconosce da nome ed e-mail; il consulente attuale passa nello storico.',
  'imp-nuova-nomina':'Registra una nomina per questa impresa, anche di una figura esterna (medico, RSPP di uno studio, coordinatore).',
  'ap-salva': 'Registra persona, rapporto e nomine. Non crea doppioni: stesso codice fiscale = stessa persona, rapporto o nomina già in corso = non se ne apre un altro.',
  'rp-salva': 'Salva tipo, qualifica, mansione e data di assunzione del rapporto.',
  'rp-cessa': 'Chiude il rapporto alla data scritta: resta nello storico. Con la spunta chiude alla stessa data anche le nomine della persona per questa impresa.',

  /* ── servizi alle imprese (segnalazioni, consulenze, visite, conferenze, attestazioni) ── */
  'p:crea la pratica': 'Apre la pratica con i dati inseriti: da qui il giro è sempre lo stesso, richiesta di autorizzazione al Direttore, esito, esecuzione.',
  'p:richiesta di autorizzazione (pdf': 'Prepara la richiesta di autorizzazione al Direttore in PDF e la bozza mail. Nessuna uscita in cantiere parte senza la sua firma.',
  'p:approva (direttore)': 'Registra l\'approvazione del Direttore: la pratica passa a «autorizzata» e si può assegnare al tecnico.',
  't:chiudi cantiere': 'Chiude il cantiere proposto dal tecnico: si chiudono anche le sue visite e i suoi incarichi (prima te li elenca) ed esce dalle scadenze e dai cantieri attivi. La proposta risulta accolta.',
  't:respingi proposta': 'Il cantiere resta aperto. Chiede il motivo, che resta scritto accanto alla proposta per il tecnico che l\'ha fatta.',
  't:respingi': 'Registra il diniego del Direttore, con il motivo. La pratica si chiude e resta nello storico.',
  'p:registra l\'esito del giro cartaceo': 'Per quando il Direttore ha firmato su carta: registri l\'esito con la data, senza rifare il giro nell\'app.',
  'p:protocolla la richiesta (in)': 'Prende il numero in entrata per la richiesta arrivata e la collega alla pratica.',
  'p:protocolla la segnalazione (in)': 'Prende il numero in entrata per la segnalazione e la collega alla pratica.',
  'p:protocolla la notifica (in)': 'Prende il numero in entrata per la notifica preliminare.',
  'p:protocolla la comunicazione (in)': 'Prende il numero in entrata per la comunicazione di nomina.',
  'p:mail di conferma all\'impresa': 'Prepara la bozza mail che conferma all\'impresa che la richiesta è stata presa in carico.',
  'vs-incarico': 'Crea l\'incarico al tecnico nel gestionale visite: lui lo trova nei suoi incarichi e, se ha le notifiche, riceve l\'avviso. Serve prima il cantiere dell\'incarico.',
  'vs-tipo': 'Visita singola o serie di visite. Cambiandolo si salva subito: con «Serie di visite» compare il numero di visite da far autorizzare al Direttore. Dopo l\'autorizzazione non si cambia più.',
  'vs-previste': 'Quante visite comprende la serie: di norma 10. Se ne scrivi un numero diverso, esce sul foglio di autorizzazione e, una volta autorizzato dal Direttore, passa all\'incarico del tecnico, che si ferma all\'ultima.',
  'ci-usa':'Il cantiere scelto (un lotto, o tutti i lotti del complesso) va sulla pratica e sull\'incarico: il tecnico, scegliendo quel cantiere nel verbale, si ritrova l\'incarico agganciato da solo. Una visita su un altro cantiere non si chiude.',
  'ci-cambia': 'Sceglie un altro cantiere per la richiesta. Se l\'incarico c\'è già, cambia anche lì.',
  'cn-conferma': 'Prepara la bozza di conferma all\'impresa (tecnico incaricato, data se c\'è) e segna nella pratica che la conferma è partita. L\'invio lo fai tu da Outlook.',
  'cn-lettera': 'Crea l\'incarico al tecnico nel gestionale (se manca) e prepara la bozza della lettera di incarico, con l\'autorizzazione del Direttore allegata. L\'invio lo fai tu da Outlook.',
  'vs-lettera': 'Crea l\'incarico al tecnico nel gestionale (se manca) e prepara la bozza della lettera di incarico, con l\'autorizzazione del Direttore allegata. L\'invio lo fai tu da Outlook.',
  'cf-lettera': 'Crea l\'incarico al tecnico nel gestionale (se manca) e prepara la bozza della lettera di incarico, con l\'autorizzazione del Direttore allegata. L\'invio lo fai tu da Outlook.',
  'sg-lettera': 'Crea l\'incarico al tecnico nel gestionale (se manca) e prepara la bozza della lettera di incarico, con l\'autorizzazione del Direttore allegata. L\'invio lo fai tu da Outlook.',
  'p:🎓 formazione mancante segnalata': 'Le segnalazioni partite da sole all\'ufficio corsi dai verbali con «contattare l\'ufficio corsi». Dalla tendina registri com\'è andata (contattata, iscritta, non interessata).',
  'cn-gira': 'Prepara la mail con il quesito per chi hai scelto nella tendina (di norma il coordinatore; un altro tecnico se lui lo chiede). La pratica passa «girata» a quella persona e la data riparte.',
  'cn-gira-a': 'A chi girare il quesito: coordinatore, tecnici in servizio, rubrica interna o un altro indirizzo.',
  'cn-trasmetti': 'Prende un numero di protocollo in uscita (se la risposta ne ha già uno riusa quello), deposita la mail nel vault e prepara la bozza per l\'impresa, con in copia il coordinatore e chi ha dato la risposta. Chiude la pratica. L\'invio lo fai tu da Outlook.',
  'cn-uscita': 'La consulenza richiede un sopralluogo: apre la richiesta di autorizzazione al Direttore, come per una visita.',
  'cn-protout': 'Prende il numero in uscita per la risposta e prepara la bozza mail.',
  'at-rilascia': 'Rilascia l\'attestazione: prende il numero in uscita, genera il PDF e prepara la mail all\'impresa. Dopo non si modifica.',
  'p:scarica di nuovo la bozza': 'Riprepara la bozza mail già generata, se l\'hai persa o chiusa senza mandarla.',
  'p:protocolla e prepara': 'Prende il numero in uscita per la lettera, la genera in PDF e prepara la bozza mail. Il numero non si restituisce.',
  'p:esito: scarica di nuovo': 'Riprepara la bozza mail dell\'esito.',
  'p:presa in carico: scarica': 'Riprepara la bozza mail della presa in carico.',
  'p:storico access': 'Le pratiche registrate nel vecchio database Access, solo in lettura.',
  'cf-corso': 'Apre il corso collegato alla conferenza: giornate, docenti, iscritti, presenze e attestati.',
  'nt-grazie': 'Prepara la mail di ringraziamento a chi ha mandato la notifica.',
  'nt-riscontro': 'Prende il numero in uscita e prepara la lettera di riscontro completa.',
  'nt-anteprima': 'Mostra la lettera in PDF senza prendere nessun numero.',
  'nt-riepilogo': 'Genera il riepilogo della notifica in PDF.',
  'rc-riscontro': 'Prende il numero in uscita e prepara il riscontro alla comunicazione di nomina.',
  'rl-risposta': 'Prende il numero in uscita e prepara la risposta all\'impresa sull\'affidamento RLST.',
  'st-manuale': 'Registra un elenco di abbinamenti scrivendolo a mano, quando la Scuola non manda il file Excel.',

  /* ── cantieri critici ── */
  'cc-nuovo': 'Apre un caso di cantiere critico: accesso negato o situazione da segnalare agli organi di vigilanza.',
  'cc-incarico': 'Prendi in gestione il caso: da qui in poi le decisioni e le lettere partono da te.',
  'cc-d-visita': 'Decide un\'ulteriore visita: nasce l\'incarico al tecnico.',
  'cc-d-conf': 'Propone all\'impresa una conferenza di cantiere invece della segnalazione.',
  'cc-d-demanda': 'Porta il caso al Presidente, che decide, o chiede la proposta della Commissione Sicurezza.',
  'cc-d-organo': 'Registra la decisione del Presidente, o la proposta del Direttore o della Commissione, arrivata per mail o a voce.',
  'cc-d-dir': 'Chiede al Direttore la sua proposta sulla segnalazione: la proposta porta il caso al Presidente, che decide.',
  'cc-d-segnala': 'Prepara la segnalazione a SPISAL o Ispettorato: si protocolla e la mail la mandi tu.',
  'cc-risolta': 'Chiude il caso come risolto con questo verbale.',
  'cm-vai': 'Prende il numero in uscita e prepara le bozze delle lettere.',
  'cm-anteprima': 'Mostra la lettera in PDF senza prendere nessun numero.',
  'cd-si': 'Registra che il Direttore propone di segnalare: il caso passa al Presidente, che decide.',
  'cd-no': 'Registra che il Direttore propone di non segnalare: il caso passa al Presidente, che decide.',

  /* ── corsi e formazione ── */
  'co-nuovo': 'Crea un corso nuovo: poi giornate, docenti, iscritti e presenze.',
  /* la scheda del corso a linguette (18/11/2026) */
  'cs-n-iscritti': 'Gli iscritti al corso, senza annullati e sostituiti. Porta alla linguetta «Iscritti».',
  'cs-n-firme': 'Le firme dal QR arrivate e non ancora confermate né respinte. Si rileggono da sole ogni 30 secondi. Porta alle firme.',
  'cs-n-conf': 'Le firme dal QR confermate dal docente o da te: solo queste scrivono le presenze.',
  'cs-n-quest': 'Quanti hanno compilato il questionario di gradimento. Porta a «Questionario e test».',
  'cs-n-test': 'Le prove del test finale consegnate, e quante sono superate. Porta a «Questionario e test».',
  'cs-n-att': 'Gli attestati già emessi su quanti sono gli iscritti. Porta a «Documenti e attestati», dove si generano.',
  'cs-l-riepilogo': 'Dati del corso, stato, giornate e promemoria delle lezioni.',
  'cs-l-docenti': 'Programma con i docenti, incarichi di docenza, lettere da firmare e compensi.',
  'cs-l-iscritti': 'Chi partecipa: esito, frequenza, test, questionario e attestato, con quello che manca per l\'attestato.',
  'cs-l-iscrizioni': 'Il modulo d\'iscrizione del portale: link, vetrina, chiusura e iscrizioni arrivate da confermare.',
  'cs-l-firme': 'Le firme di presenza dal QR. Il pallino arancione dice che ce ne sono da guardare: le confermi tu o il docente.',
  'cs-l-quest': 'Il questionario di gradimento e il test di verifica finale.',
  'cs-l-documenti': 'Materiali da condividere, fascicolo del corso, registro, Allegato 1 e attestati.',
  'cs-avviso-vai': 'Rilegge la scheda e apre le firme: le nuove si colorano per qualche secondo. Non conferma niente.',
  'cs-avviso-chiudi': 'Chiude l\'avviso. Le firme restano da guardare: il numero nella barra resta acceso.',
  'co-addg': 'Aggiunge una giornata al calendario del corso.',
  'co-addint': 'Aggiunge un intervento con il suo docente.',
  'co-geninc': 'Propone gli incarichi di docenza a partire dai docenti messi nel programma.',
  'co-addiscr': 'Iscrive una persona che è già in anagrafica.',
  'co-calcola': 'Calcola le frequenze di ogni iscritto dalle presenze registrate: serve per sapere chi ha diritto all\'attestato.',
  'co-registro': 'Stampa il registro presenze in PDF, da far firmare in aula.',
  'p:genera attestati': 'Genera gli attestati del corso, uno per iscritto con la frequenza sufficiente, con la numerazione in serie. I dati mancanti bloccano l\'attestato di quella persona.',
  /* promemoria delle lezioni e materiali (28/09/2026) */
  'pm-salva': 'Salva quanti giorni prima di ogni lezione parte il promemoria agli iscritti. Da quel momento le mail partono da sole, al mattino. Campo vuoto = nessun promemoria.',
  'pm-anteprima': 'Mostra il promemoria della prossima lezione: a chi andrebbe, con che testo, e chi non ha un indirizzo. È una prova: non parte niente.',
  't:manda adesso': 'Manda SUBITO il promemoria di questa lezione agli iscritti che non l\'hanno ancora ricevuto. Le mail partono dall\'ufficio: non è una bozza, e non si richiamano.',
  'mat-aggiungi': 'Aggiunge il link all\'elenco dei materiali: finirà nella mail degli attestati. Non sposta e non condivide nessun file.',
  'mat-cerca-btn': 'Cerca un file su Drive per nome e lo aggiunge ai materiali col suo link. La condivisione del file non cambia: va aperta a «chiunque abbia il link» da Drive.',
  'p:invia attestati': 'Prepara le bozze con gli attestati in allegato, per impresa o per persona. Se il corso ha dei materiali, la mail ne elenca i link e la data entro cui scaricarli. Le mandi tu da Outlook.',
  'co-copia-dati': 'Copia nel corso i dati anagrafici degli iscritti già presenti.',
  'co-chiedi-dati': 'Prepara la mail per chiedere all\'impresa i dati anagrafici mancanti per gli attestati.',
  'co-excel-iscritti': 'Scarica un Excel con persona, iscrizione e impresa di ogni iscritto, più le richieste da confermare: «MANCA» segna i dati che servono all\'attestato e non ci sono.',
  'pr-salva': 'Salva le presenze della giornata.',
  'iz-apri': 'Apre le iscrizioni all\'evento: nasce il modulo pubblico sul portale.',
  'iz-manda': 'Prepara la mail al referente con il modulo di iscrizione da far girare.',
  'iz-copia': 'Copia negli appunti il link del modulo di iscrizione.',
  'iz-ripubblica': 'Rimanda al portale i dati aggiornati dell\'evento.',
  'iz-mano': 'Registra un\'iscrizione arrivata per mail o a voce, come se venisse dal modulo.',
  'iz-sala-foglio': 'Stampa il foglio col QR per chi arriva senza iscrizione: si registra dal telefono, la presenza la confermi tu dopo.',
  'iz-sala-solo': 'La persona era già iscritta: scrive solo le sue firme di entrata e uscita, senza iscriverla due volte.',
  'iz-chiudi': 'Chiude le iscrizioni: il modulo sul portale non accetta più risposte.',
  'iz-conferma': 'Conferma le iscrizioni selezionate: a ciascuno parte da sola la mail di conferma col suo codice per firmare. Le imprese con «➕ crea l\'impresa coi dati ufficiali» nascono in anagrafica, quelle già presenti si completano nei soli campi vuoti.',
  'qz-apri': 'Apre il questionario di gradimento dell\'evento, con il QR da proiettare o stampare.',
  'co-anagrafiche': 'Scarica l\'Allegato 1 (cognome, nome e codice fiscale dei partecipanti, con dati del corso e firme di docente e responsabile) e la pagina dell\'analisi aula (azienda, ruolo e mansione; a corso svolto anche presenze e composizione dell\'aula). Il registro non porta i codici fiscali.',
  'qz-apre': 'Da quando il questionario risponde (per esempio a fine incontro). Vuoto = da subito. Codice e QR nascono comunque adesso, e si stampano.',
  'qz-apre-cambia': 'Da quando il questionario risponde. Prima di quell’ora chi inquadra il QR legge quando si apre; vuoto = risponde già adesso.',
  'qz-apre-salva': 'Salva la nuova ora di apertura e la manda al portale. Il QR stampato resta buono.',
  'qz-riepilogo': 'Scarica il PDF con quello che hanno risposto: media e voti di ogni domanda, conteggi delle scelte, commenti per esteso. Anonimo; se il questionario è ancora aperto il PDF lo dice.',
  'qz-foglio': 'Stampa il foglio con il QR del questionario.',
  'qz-cartaceo': 'Stampa il questionario da compilare a mano.',
  'qz-carta': 'Registra le risposte di un questionario compilato su carta.',
  'tz-apri': 'Apre il test di verifica finale: ogni iscritto ha il suo codice personale.',
  'tz-codici': 'Mostra i codici personali: una copia per chi ha perso il biglietto.',
  'tz-biglietti': 'Scarica i biglietti dei codici personali, dieci per pagina: si ritagliano e se ne dà uno in mano a ciascuno. Il codice non sta più sul registro.',
  /* firme: il riepilogo al Presidente (14/10/2026) */
  'p:avvisa il presidente': "Manda al Presidente UNA mail con l'elenco di tutto quello che aspetta la sua firma nell'app, i nuovi segnati. A ogni richiesta di firma non gli parte niente: lo decidi tu da qui.",
  /* (26/10/2026) un PDF qualsiasi alla firma */
  'hm-fp-documento': "Carichi un PDF preparato fuori dall'app e lo mandi alla firma del Direttore o del Presidente: la firma va sotto la scritta della carica. Il protocollo si prende dopo, quando esce.",
  'p:ricorda agli altri firmatari': "Rimanda la mail a Direttore, docenti e responsabili che hanno documenti da firmare. Il Presidente no: a lui va il riepilogo col suo pulsante.",
  'pq-apri': 'Apre le firme di presenza dal QR: nascono il codice del corso e un codice personale per ogni iscritto. Poi ristampa il registro: il QR è in copertina.',
  'pq-foglio': 'Stampa il foglio col QR delle firme da esporre in aula.',
  'pq-pubblica': 'Assegna il codice a chi non ce l\'ha e rimanda il corso al portale: senza, il QR non apre niente.',
  'pq-codici': 'Mostra i codici personali: non si mandano per mail insieme al nome.',
  'pq-biglietti': 'Scarica i biglietti dei codici personali, dieci per pagina: si ritagliano e se ne dà uno in mano a ciascuno. Alla firma si chiede anche l’anno di nascita.',
  'pq-link': 'Copia il link del QR, per proiettarlo o incollarlo.',
  'pq-senza-limite': 'Toglie il limite di 80 invii all’ora dalla stessa rete per le firme di questo corso: serve quando tante persone firmano insieme dal Wi-Fi della sede. Il corso si ripubblica da solo.',
  'td-invita': 'Chiede a un docente di preparare le domande del test del suo modulo.',
  'tc-salva': 'Convalida il test: il risultato entra nella scheda dell\'iscritto.',
  'pg-nuovo': 'Crea un progetto finanziato a cui collegare corsi e spese.',
  'rd-pdf': 'Genera la rendicontazione del progetto in PDF.',

  /* ── incarichi, fatture, mandati, presenze ── */
  'p:chiudi il mese': 'Chiude il mese del tecnico: calcola le prestazioni fatte dai verbali e prepara il riepilogo per la fattura. Dopo la chiusura le prestazioni non cambiano.',
  'di-fatt': 'Registra la fattura arrivata per questo mese e la aggancia alle prestazioni.',
  'fi-pdf': 'Mostra la lettera di incarico del mese in PDF, senza protocollare.',
  'fi-senza-elenco': 'La lettera esce senza i cantieri da richiudere, solo col numero dei cantieri assegnati. Vale solo per questa lettera: l’elenco resta nello scadenzario.',
  'p:prepara integrazione': 'La lettera è già protocollata: prepara l\'integrazione con le visite aggiunte dopo.',
  'cm-chiudi-arr': 'Chiude le prestazioni arretrate senza spunta: non verranno più fatturate.',
  'cm-senza': 'Chiude il mese a zero, per un tecnico che non ha fatto nulla: niente riepilogo, niente protocollo, niente mail; il motivo resta scritto sull’incarico.',
  'cm-congela': 'Congela le prestazioni del mese, protocolla il riepilogo e prepara la mail al tecnico. Se il mese ha già un riepilogo protocollato e mai spedito, lo rifà sullo stesso numero: il PDF di prima va nel cestino di Drive e al suo posto entra quello nuovo. Se quello di prima è già partito, il nuovo prende un numero nuovo.',
  'ff-nuova': 'Registra una fattura ricevuta da un tecnico.',
  'ff-annulla': 'Annulla la fattura: resta visibile come annullata, le prestazioni tornano da fatturare.',
  'df-prot': 'Apre il protocollo in entrata già compilato con i dati della fattura.',
  'df-aggancia': 'Aggancia alla fattura le prestazioni ancora aperte del tecnico.',
  'df-verif': 'Segna la fattura come verificata dalla segreteria: importi e prestazioni tornano. Se dei verbali la fermano, al coordinatore parte da solo l\'avviso con l\'elenco.',
  'df-appr': 'Approva la fattura: passa fra quelle da mettere in mandato per l\'Amministrazione. Spento finché un verbale la ferma: lo chiude il coordinatore nel gestionale visite.',
  'df-standby': 'Mette la fattura in stand-by: il mandato non si genera finché non si risolve l\'anomalia sui verbali. Il motivo resta scritto.',
  'p:avvisa': 'Manda di nuovo al coordinatore l\'elenco dei verbali che fermano la fattura, da chiudere nel gestionale visite. Parte solo se ce ne sono.',
  'df-pagata': 'Segna la fattura come pagata, con la data. Al tecnico parte l\'avviso automatico di avvenuto pagamento.',
  'md-nuovo': 'Crea un mandato di pagamento con le fatture approvate non ancora pagate.',
  'mp-pdf': 'Genera il mandato in PDF, da firmare.',
  'mp-visto': 'L\'Amministrazione firma il mandato dall\'app: la firma resta registrata con data e ora.',
  'mp-carta': 'Registra che il visto è arrivato firmato su carta.',
  'mp-rigenera': 'Rigenera il PDF del mandato con il visto stampato sopra.',
  'p:pagato tutto il mandato': 'Segna pagate tutte le fatture del mandato: ai tecnici parte l\'avviso automatico.',
  'mp-paga-sel': 'Segna pagate solo le fatture spuntate.',
  'p:invia l\'avviso ai tecnici': 'Manda l\'avviso di pagamento ai tecnici che non l\'hanno ancora ricevuto.',
  'pr-nuova': 'Aggiunge una prestazione a mano, non nata da un verbale.',
  'pp-riapri': 'Riporta la prestazione fra quelle da fatturare.',
  'pp-chiudi': 'Segna che la prestazione non si fattura più.',
  'pz-nuovo': 'Registra una giornata di presenza del personale.',
  'pz-pdf': 'Genera il foglio presenze del mese in PDF.',
  'pz-chiudi': 'Chiude il mese: genera il foglio e prepara la mail all\'Amministrazione.',
  'pz-periodo': 'Un foglio solo per più mesi scelti da te (es. giugno-settembre): ore per mese, totale e giornate.',
  'pp-pdf': 'Scarica il prospetto del periodo in PDF, senza depositarlo né preparare la mail.',
  'pp-mail': 'Deposita il prospetto in fogli_presenze e prepara la bozza per l\'Amministrazione: l\'invio resta a te.',
  'ct-csv': 'Scarica i contatori del periodo, giornata per giornata, in un file che si apre con Excel.',
  'ct-pdf': 'Scarica i contatori del periodo in PDF: ore per attività e le giornate di ognuna.',
  'fe-busta': 'Copia dal cedolino il goduto e il residuo di ferie ed ex festività: l’app li confronta con le sue righe del mese.',
  'bu-salva': 'Salva le cifre della busta e mostra subito se l’app è in pari o in quale monte c’è una differenza.',
  'fe-al-mese': 'Porta i saldi all\'ultimo giorno del mese scorso, per confrontarli con la busta o col prospetto dell\'Amministrazione. Non cambia nessun dato.',
  'fe-al-oggi': 'Torna ai saldi di adesso.',
  'fe-spettanze': 'Scrivi le ore di ferie e permessi spettanti nell\'anno, dalla busta paga: servono a calcolare il saldo.',
  'sp-salva': 'Salva le spettanze dell\'anno: il saldo si ricalcola subito nella scheda Ferie e permessi.',
  'ct-nuovo': 'Registra le ore di una riunione, formazione o progetto: sono già dentro le ore lavorate e non si sommano.',
  'fe-piano': 'Apre il piano ferie dell\'anno: le chiusure dell\'Ente, le ferie che chiedi in più e quanto ti resta. Non manda niente a nessuno.',
  'pf-salva': 'Salva il piano nell\'app. Non parte nessuna mail e i giorni non vengono registrati.',
  'pf-pdf': 'Salva e scarica il modulo compilato, da firmare e consegnare alla Direzione. L\'invio resta a te.',
  'pf-registra': 'Scrive nella griglia e in banca ore i giorni di chiusura che mancano, scalandoli dal monte scelto. Le ferie chieste in più non si registrano da qui: serve la richiesta.',
  'fe-nuova': 'Apre una richiesta di ferie, permesso, recupero, visita medica, ore supplementari o la partecipazione a un\'assemblea sindacale.',
  'fr-crea': 'Crea la richiesta. Per l\'assemblea sindacale la registra già approvata, senza nulla osta, e la conta nelle 12 ore retribuite dell\'anno formativo.',
  'mv-incontro': 'Segna la riga come incontro della RSU con la Presidenza: compare nella tabella a parte dei contatori. Non cambia ore né monti: quelli li decide la causale.',
  'fe-non-usata': 'Segna la richiesta approvata come non usata: il nulla osta resta, ma esce da contatori e ore in arrivo. Se le righe erano già generate, le mostra e le toglie.',
  'fe-genera': 'Genera le righe dei giorni richiesti, una per giorno. Per la visita medica le ore oltre il tetto dell\'anno (18, in proporzione al part-time) vanno in banca ore come «Recupero».',
  'fr-vm-perse-et': 'Il permesso per visita medica (art. 45 c.4) vale solo per sé: per i figli ci sono altre regole.',
  'fr-vm-ssn-et': 'Vale per visite specialistiche ed esami prescritti dal SSN o in struttura convenzionata.',
  'fr-vm-orario-et': 'Se la visita si può fare fuori orario il permesso non spetta: si dichiara che per comprovati motivi non si può.',
  'fr-vm-urgente-et': 'Per il CCNL le prescrizioni urgenti «non sono soggette a limitazioni»: come si contano lo dice l\'ufficio personale.',
  'fe-pdf': 'Scarica il modulo della richiesta in PDF.',
  'fe-manda': 'Prepara modulo e mail per il Direttore, dall\'app.',
  'fe-approva': 'Registra l\'approvazione del Direttore.',
  'fe-banca': 'Sceglie da quali ore supplementari si recupera: Direttore e Amministrazione le vedono sulla richiesta, col saldo prima e dopo.',
  'sr-salva': 'Salva sulla richiesta le ore scalate e il saldo della banca ore di adesso.',
  'fe-amm': 'Prepara la bozza per l\'Amministrazione col modulo col visto e il link alla richiesta: l\'invio resta a te.',
  'fe-amm-primo': 'Apre la richiesta approvata più vecchia ancora da prendere in visione.',
  'fa-visto': 'L\'Amministrazione registra di aver visto la richiesta approvata: resta scritto con data e ora.',
  'fa-pdf': 'Apre il modulo della richiesta col visto del Direttore.',

  /* ── documenti tecnici, comunicazione ── */
  'dt-avviso': 'Prepara la bozza mail al tecnico per il documento in scadenza.',
  'dt-protocolla': 'Apre un protocollo in uscita già compilato con i dati del documento.',
  'la-nuova': 'Apre la lettera di affiancamento di un tecnico nuovo: chi è affiancato, da chi e da quando. Firma il Direttore, poi il tecnico per accettazione.',
  'la-manda': 'Prende un numero di protocollo in uscita (se la lettera ne ha già uno riusa quello), la genera sulla carta intestata e la manda in firma: al Direttore arriva la mail, poi tocca al tecnico.',
  't:deposita e prepara la mail': 'Mette la lettera firmata da tutti e due nella cartella del tecnico, la collega al protocollo e scarica la bozza mail per il tecnico. La mail la mandi tu.',
  'cm-nuovo': 'Apre un post nuovo in bozza.',
  /* benvenuto alle imprese nuove iscritte (27/11/2026) */
  't:post social': 'La coda dei post dell’Area: bozze della redazione del lunedì, visto del Coordinatore e del Direttore, pubblicazione.',
  't:benvenuto nuove imprese': 'Le imprese comparse nell’ultima lista della Cassa Edile e attive: da qui si prepara la mail di benvenuto approvata dal Direttore.',
  'bv-prepara': 'Prende il numero di protocollo in uscita (testo completo nelle note) e scarica le bozze: A cpt@, le imprese spuntate in copia nascosta, 100 per bozza. Non spedisce niente: la mail si manda da Outlook.',
  'bv-escludi': 'Toglie le imprese spuntate dal benvenuto, con un motivo che resta scritto. Si può tornare indietro col ↩.',
  'cm-linee': 'Le indicazioni per la prossima redazione automatica del lunedì.',
  'cm-materia': 'I numeri con cui la redazione lavora: visite, corsi, eventi del periodo.',
  'pd-al-coord': 'Manda il post al Coordinatore per il visto: dopo passa da solo al Direttore.',
  'pd-al-dir': 'Manda il post direttamente al Direttore, che lo approva nel gestionale.',
  'pd-cal': 'Rimette in pari il promemoria del post nel calendario di cptpd@: lo crea, lo sposta o lo segna pubblicato.',
  'pd-ritira': 'Ritira il post da chi lo sta guardando e lo riporta in bozza, per correggerlo.',
  'pd-bozza': 'Riporta il post a bozza.',
  'pd-scarta': 'Scarta il post scrivendo il motivo: la redazione impara da qui.',
  'pd-prova': 'Manda il post al canale Telegram di prova, per vederlo com\'è.',
  'pd-tg': 'Pubblica il post sul canale Telegram dell\'Area. Dopo, non si ritira dall\'app.',
  'pd-notizia': 'Pubblica il post come notizia nell\'app servizi dal giorno scelto accanto: con oggi esce subito e chi ha attivato gli avvisi riceve la notifica; con una data futura resta nascosta e compare da sola quel giorno, con l\'avviso dalle 7.',
  'pd-notizia-sposta': 'Cambia il giorno in cui la notizia programmata compare nell\'app servizi. Con la data di oggi esce subito.',
  'pd-kit': 'Prepara la bozza per l\'agenzia: testi, immagini e video del post e il materiale per l\'agenzia, allegati. Se un file non si scarica, la bozza non nasce.',
  'pd-kit-carica': 'Carica i file per Instagram, Facebook e LinkedIn: finiscono solo nel kit per l\'agenzia, non su Telegram né nell\'app servizi.',
  'hm-respinte-cerca': 'Rilegge adesso i rapporti di mancata consegna delle mail dei verbali.',

  /* ── cruscotto: titoli delle tessere e pastiglie «A posto» (26/09/2026).
     Le spiegazioni che prima stavano scritte in fondo alle tessere. La
     chiave è hm-<k>, dove k è l'opzione passata a card() in home.js ── */
  'hm-aposto': 'Aree senza niente in sospeso. Clic su una pastiglia per aprire la sua pagina. Il cruscotto conta le righe delle tabelle, non tiene una lista sua: le pratiche chiuse e scartate non compaiono.',
  'hm-non-letto': 'Non sono riuscito a leggere questi dati: il numero non si conosce, non vuol dire che non ci sia niente. Ricarica la pagina; se resta così, avvisa chi segue l\'app.',
  'hm-giorni': 'Giorni passati da quando la richiesta è arrivata. Oltre 60 la cifra diventa rossa.',
  'hm-efficacia': 'I promemoria della verifica di efficacia della formazione (Accordo 17/04/2025: la fa il datore di lavoro 6-12 mesi dopo il corso). Una riga per impresa dei partecipanti: «bozza» scarica la mail da mandare da Outlook, «inviata» la segna fatta. Le righe nascono da sole il primo del mese per i corsi dell\'Accordo svolti.',
  'fs-dep': 'Deposita nella cartella del corso su Drive i documenti firmati che mancano (scheda, progetto, registri, verbale, accettazioni). La cartella nasce al primo deposito.',
  'fs-chiudi': 'Chiude il fascicolo: deposita quello che manca, l’elenco dei docenti e la traccia delle firme, prepara il pacchetto .zip e lo mette nella cartella del corso su Drive, scrive la nota _indice.md e il corso passa a «chiuso». Si può riaprire.',
  'fs-scan': 'Carica la scansione del registro firmato su carta di questa giornata: va nella cartella del corso su Drive ed entra nel pacchetto. Serve per chiudere il fascicolo quando il registro non è firmato nell\'app. Se ne carichi un\'altra, la vecchia va nel cestino.',
  'fs-pacchetto': 'Scarica il pacchetto del corso: un .zip con documenti firmati, scansioni dei registri di carta, elenco docenti, traccia delle firme, attestati, dati e impronte. Serve solo se ne vuoi una copia sul PC: alla chiusura il pacchetto va già da solo nella cartella del corso su Drive. Non deposita niente.',
  'hm-direttore':'Quello che aspetta il Direttore: le pratiche dei servizi CPT da autorizzare (finché non c\'è, non si lavorano) e i preventivi di asseverazione da approvare, con quelli rimandati da correggere e quelli approvati da protocollare nell\'app asseverazione.',
  'hm-post': 'I post per i social mandati al Coordinatore o al Direttore: quelli in attesa, con chi li ha già aperti nel gestionale e da quanti giorni aspettano; quelli rimandati indietro, con la nota da leggere; quelli approvati, da pubblicare. Un clic apre il post in Comunicazione.',
  'hm-firme': 'Le lettere di incarico mandate al Presidente da firmare nell\'app: quelle in attesa, quelle rimandate col motivo e quelle firmate da spedire. In fondo, gli originali firmati a mano (facoltativi) da segnare.',
  't:ricorda al presidente': 'Rimanda al Presidente la mail con l\'elenco di tutto quello che aspetta la sua firma nell\'app.',
  'p:lettera al presidente': 'Rigenera la lettera col suo numero di protocollo e la mette fra le firme del Presidente nell\'app. Nessuna mail adesso: il riepilogo lo mandi dal cruscotto («Avvisa il Presidente»).',
  't:lettera da firmare': 'Prende il numero in uscita, genera la lettera di incarico SENZA firma e la mette fra le firme del Presidente nell\'app (nessuna mail adesso: il riepilogo lo mandi dal cruscotto). Firmata, da qui prepari la mail al docente.',
  't:rigenera la lettera': 'La lettera aspetta già la firma del Presidente: la rigenera con lo stesso numero (per esempio dopo una correzione) e sostituisce quella in attesa.',
  't:mail con la lettera firmata': 'Deposita su Drive la lettera firmata dal Presidente, la collega al protocollo e scarica la bozza mail al docente con la lettera allegata. La mail la mandi tu.',
  'hm-rifiutati': 'Il tecnico ha dichiarato di non essere disponibile. «Riassegna» passa l\'incarico a un altro tecnico, per il quale torna «da vedere».',
  'hm-proposte': 'Il tecnico dice che il cantiere è finito. Chiudendolo si chiudono anche le sue visite ed esce dalle scadenze; respingendo, il motivo resta scritto per chi l\'ha proposto.',
  'hm-formazione': 'Partono da sole quando il tecnico manda un verbale con «contattare l\'ufficio corsi». L\'ufficio corsi (corsi@formedilpadova.it) chiama l\'impresa; l\'esito lo registri tu dalla tendina.',
  'hm-critici': 'Accessi negati segnalati dal tecnico e proposte di segnalazione a SPISAL / ITL dai verbali. Clic sulla pastiglia: tutti i casi, anche chiusi, e nuovo caso.',
  'hm-questionari': 'Questionari arrivati dopo il sopralluogo, da leggere: prima i voti bassi e chi chiede di essere richiamato.',
  'hm-iscrizioni': 'Iscrizioni arrivate dal portale e non ancora confermate. Finché restano in coda occupano il posto nel conteggio dei liberi.',
  'hm-eseguire': 'Pratiche autorizzate in mano al tecnico: quando registra la visita la riga esce da qui. Sotto ogni riga, il passo del tecnico; a destra, da quanti giorni è arrivata la richiesta.',
  'hm-consulenze': 'Le consulenze della corsia immediata: quesito girato al coordinatore, risposta, trasmissione all\'impresa.',
  'hm-segnalazioni': 'Le segnalazioni in cui tocca alla segreteria: da autorizzare, oppure visita fatta e pratica da chiudere (esito alla Cassa Edile, riscontro al sindacato da decidere). Quelle in mano al tecnico stanno fra le «da eseguire».',
  'sg-chiedi-dir': 'Apre la questione nel registro del Direttore: la vede nella sua pagina del gestionale, e la decisione torna scritta qui sulla pratica.',
  'sg-chiudi': 'Chiude la segnalazione: esce dal cruscotto e dagli elenchi da lavorare. Si fa dopo aver mandato l’esito (Cassa Edile) o deciso il riscontro.',
  'hm-eseguite': 'Visite eseguite nel gestionale, in attesa della chiusura della segreteria: da qui si decide se e a chi comunicare l\'esito.',
  'hm-canale': 'Il portale servizi funziona: il battito lo scrive ogni notte un controllo automatico, e serve a distinguere «nessuno ha inviato» da «il canale è rotto». Se qualcosa non va, compare una tessera rossa.',
  'hm-tendine': 'Ogni lunedì il database confronta i valori scritti nelle colonne condivise (imprese, persone, verbali, cantieri, protocollo, corsi) con le voci delle tendine di tutte le app. Arancione = è comparso un valore che nessuna tendina conosce: qualcuno scrive con parole diverse. Rossa se il controllo non gira da più di 9 giorni.',
  'hm-backup': 'Ogni notte il database viene salvato cifrato su Drive; una volta al mese un controllo automatico lo riapre in un database vuoto e verifica che ogni tabella torni con le stesse righe. Verde = l\'ultima prova è riuscita ed è recente; rossa se è fallita, o se manca da più di 35 giorni.',
  'hm-test': 'Controlli automatici sulle app: ogni lunedì i test del database (regole, permessi, numerazioni), ogni mattina feriale l\'apertura del gestionale da telefono e da computer. Verde = l\'ultimo giro di ciascuno è passato ed è recente; rossa se un test è fallito o se un giro manca da troppi giorni.',
  'hm-rlst':'Le richieste di affidamento al servizio RLST non ancora chiuse.',
  'hm-documenti': 'Per ogni tecnico e ogni requisito conta il documento più recente, con la stessa regola della pagina Documenti tecnici (rinnovo tacito compreso); per l’aggiornamento del coordinatore e per i formatori si sommano le ore degli aggiornamenti nel periodo. «Mai registrati» sono i requisiti per cui la pagina non ha nessun documento.',
  'hm-promemoria': 'I promemoria delle lezioni partono da soli al mattino, per i corsi aperti che li hanno impostati. Qui compaiono solo quelli non partiti, gli iscritti senza indirizzo (da avvisare a mano) e il giro fermo. A posto = niente in sospeso.',
  'hm-corsi': 'Corsi non ancora chiusi né annullati.',
  'hm-fatture': 'Mesi passati ancora aperti, fatture da verificare o approvare, approvate da mettere in mandato, stand-by e avvisi automatici non partiti.',
  'hm-flussi': 'Flussi mai usati su un caso vero: vanno provati prima che servano, con un caso di prova da annullare subito dopo. Lo storico importato e gli annullati non contano.',
  'hm-agenda': 'Gli eventi dei calendari dell\'ufficio nei prossimi giorni, letti dall\'app dal lunedì al giovedì alle 8.',
  'hm-agenda-corsi': 'I corsi e le attività della Scuola Edile CPT nei prossimi giorni, dal calendario corsi: letti con l\'agenda, dal lunedì al giovedì alle 8. I giorni da oggi in avanti in colonna, mattina e pomeriggio in riga; il numero conta le lezioni. Premi un corso per leggere titolo intero, sede e orario.',
  'hm-posta': 'Le mail che le regole hanno segnato come importanti. Si aprono in Gmail; l\'app non risponde e non archivia. Il numero a destra è il punteggio delle regole.',
  'hm-respinte-altre': 'Mail partite dalla casella dell\'ufficio e tornate indietro, che non sono verbali: di solito un indirizzo scritto male. Le vede solo la segreteria. Clicca la riga per chiuderla con una nota.',
  'hm-respinte':'Il rapporto di mancata consegna torna alla casella dell\'ufficio. Quelli definitivi (5.x.x) fanno partire da soli l\'avviso al tecnico; i rinvii (4.x.x) si registrano e basta. L\'indirizzo lo corregge il tecnico.',
  't:aggiorna adesso': 'Rilegge adesso posta e calendario invece di aspettare il giro automatico.',
  'ant-ok': 'Applica il timbro nel punto scelto e salva il PDF timbrato su Drive.',
  'ant-auto': 'Cerca da solo uno spazio bianco sulla pagina dove mettere il timbro.',
  'm-invia': 'Apre in Outlook la bozza pronta, con allegati e firma: l\'invio lo fai tu.',
  /* ── Tecnici e zone (27/09/2026) ── */
  "t:tecnici e zone": "Le aree dei tecnici con comuni e quartieri di Padova, chi vede solo le sue visite, e le pratiche aperte rimaste senza un tecnico in zona.",
  "t:passa l'area a…": "Da oggi l'area intera va a un altro tecnico: le sue visite aperte passano al nuovo, gli incarichi no. Chi l'aveva resta nello storico.",
  "t:+ comune": "Mette un comune (o un quartiere di Padova) in quest'area da oggi. Se era in un'altra area, viene spostato con le sue visite aperte.",
  "zt-conferma": "Sposta: da oggi il comune passa all'area scelta e le visite aperte al suo tecnico. Condividi: resta anche qui e le visite aperte restano a chi le ha. Il verbale resta di chi l'ha fatto; gli incarichi si riassegnano a parte.",
  "zt-condividi": "Con la spunta il comune si aggiunge a quest'area senza toglierlo a quella dove già sta: lo seguono tutti e due i tecnici e le visite aperte restano a chi le ha.",
  "cm-chiudi-mai": "Le attività di mesi già chiusi mai entrate in un riepilogo che hai lasciato senza spunta si registrano come non da fatturare, col motivo: non torneranno più nelle chiusure.",
  "ft-avviso-salva": "Salva l'avviso del mese: esce in tutte le lettere di incarico di quel mese ancora da protocollare. Se il riquadro è vuoto, l'avviso si toglie.",
  "ft-testo-fisso": "Apre il testo fisso in fondo a tutte le lettere mensili (modalità visite e consulenze) per cambiarlo. Resta scritto chi l'ha cambiato e quando.",
  "ft-tf-salva": "Salva il testo fisso: vale per le lettere preparate da adesso, quelle già protocollate non cambiano.",
  "zt-mappa": "Apre in una finestra nuova la mappa della provincia con i comuni colorati per tecnico e la legenda: si stampa su un A4 orizzontale.",
  "zt-aggiungi-ok": "Mette il comune nell'area da oggi. Se era altrove, lo sposta e ne passano anche le visite aperte.",
  "zt-passa-ok": "L'area passa da oggi al tecnico scelto con le visite aperte dei suoi comuni. Gli incarichi restano dove sono.",
  "zt-nuova-area": "Apre un'area nuova, col numero dopo l'ultimo, per un tecnico da oggi. Nasce vuota: i comuni si aggiungono subito dopo.",
  "zt-nuova-ok": "Crea l'area col numero dopo l'ultimo e la dà da oggi al tecnico scelto. Poi si apre la finestra per aggiungere i comuni.",
  "zt-assegna-tutte": "Passa ogni pratica elencata al tecnico proposto (quello che oggi ha il comune). Quelle senza proposta restano da fare a mano.",
  "t:assegna": "Da oggi è questo tecnico a dover tornare in cantiere per questa pratica. Il verbale resta di chi l'ha fatto.",
};

(function () {
  const T = window.AIUTO_TESTI || {};
  const SEL = 'button, a[href], [data-aiuto], [data-view], summary, label[for]';
  const RITARDO = 500;
  let bolla = null, timer = null, corrente = null, titoloTolto = null;

  const norm = (s) => String(s || '')
    .replace(/&[#\w]+;/g, ' ')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2190}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{25B6}\u{25C0}\u{23F8}\u{2705}\u{274C}\u{2716}\u{2714}\u{00D7}]/gu, ' ')
    .replace(/\s+/g, ' ').trim().toLowerCase();

  function testoPer(el) {
    if (!el) return null;
    if (el.dataset && el.dataset.aiuto) return el.dataset.aiuto;
    if (el.id && T[el.id]) return T[el.id];
    const t = norm(el.textContent);
    if (t && T['t:' + t]) return T['t:' + t];
    if (t) for (const k in T) if (k.startsWith('p:') && t.startsWith(k.slice(2))) return T[k];
    if (el.dataset && el.dataset.view && T['v:' + el.dataset.view]) return T['v:' + el.dataset.view];
    if (el.title) return el.title;
    return null;
  }

  function creaBolla() {
    if (bolla) return bolla;
    bolla = document.createElement('div');
    bolla.id = 'aiuto-bolla';
    bolla.setAttribute('role', 'tooltip');
    bolla.style.cssText = 'position:fixed;z-index:2147483000;max-width:320px;background:#565c66;color:#fff;border-left:3px solid #e7500f;padding:8px 11px;border-radius:7px;font:12.5px/1.45 system-ui,Segoe UI,Arial,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25);pointer-events:none;opacity:0;transition:opacity .12s;white-space:normal;text-align:left';
    document.body.appendChild(bolla);
    return bolla;
  }

  function mostra(el, testo) {
    const b = creaBolla();
    b.textContent = testo;
    if (el.title) { titoloTolto = { el, title: el.title }; el.removeAttribute('title'); }
    const r = el.getBoundingClientRect();
    b.style.left = '0px'; b.style.top = '0px'; b.style.opacity = '0';
    const w = b.offsetWidth, h = b.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    let y = r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = r.top - h - 8;
    if (y < 8) y = 8;
    b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.opacity = '1';
    corrente = el;
  }

  function nascondi() {
    clearTimeout(timer); timer = null;
    if (bolla) bolla.style.opacity = '0';
    if (titoloTolto) { titoloTolto.el.setAttribute('title', titoloTolto.title); titoloTolto = null; }
    corrente = null;
  }

  function candidato(target) {
    const el = target && target.closest ? target.closest(SEL) : null;
    if (!el || el.disabled) return null;
    return el;
  }

  document.addEventListener('mouseover', (e) => {
    const el = candidato(e.target);
    if (!el || el === corrente) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const testo = testoPer(el);
      if (testo && el.matches(':hover')) mostra(el, testo);
    }, RITARDO);
  });
  document.addEventListener('mouseout', (e) => {
    const el = candidato(e.target);
    if (!el) return;
    const verso = e.relatedTarget;
    if (verso && el.contains(verso)) return;
    nascondi();
  });
  ['mousedown', 'keydown', 'wheel', 'scroll'].forEach((ev) => document.addEventListener(ev, nascondi, { passive: true, capture: true }));

  let tocco = null;
  document.addEventListener('touchstart', (e) => {
    nascondi();
    const el = candidato(e.target);
    if (!el) return;
    tocco = setTimeout(() => { const testo = testoPer(el); if (testo) mostra(el, testo); }, 550);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => document.addEventListener(ev, () => { clearTimeout(tocco); tocco = null; }, { passive: true }));

  window.aiutoSpiega = testoPer;
})();
