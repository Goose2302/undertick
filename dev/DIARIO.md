# Diario

## In attesa del sì

- Pagina Launches: come partono i giochi nuovi nei primi 90 giorni. Scegli un gioco, o metti giorni e visite del tuo, e vedi dove sta rispetto ai giochi della stessa età che oggi hanno almeno 1.000 giocatori, e quanti giochi simili ce l'hanno fatta. Sotto c'è la classifica delle partenze più veloci. Nella scheda dei giochi nuovi c'è il pulsante "Launch check".
- Correzioni: nell'Overview il grafico dei giocatori totali non chiama più "Now" una lettura vecchia, scrive di quando è e si interrompe dove Undertick era chiuso; i totali non si accavallano più sugli schermi medi; nella Map i nomi dei riquadri piccoli non sono più tagliati; in Trending i motivi del punteggio si leggono per intero.
- Ricerca rapida: scrivendo il nome di una pagina (per esempio "launch" o "map") compare anche la pagina, non solo i giochi.

## Idee

- Launches, seguito: la curva vera dei primi giorni di un singolo gioco sopra la fascia, quando avremo abbastanza letture nostre (oggi ogni gioco è un punto solo).
- Launches in My Games: lo stesso controllo già pronto per i propri giochi appena usciti.
- Avviso quando un gioco nella Watchlist fa un aggiornamento, con l'effetto sui giocatori dopo 24 ore.
- Orari migliori: quando un genere ha più giocatori, per giorno e ora.
- Confronto fra creator, come quello fra giochi.
- Prezzi dei pass nei giochi che guadagnano di più: per ora no, perché la nostra stima delle revenue parte proprio dal prezzo dei pass e il risultato si confermerebbe da solo.
- Lo stesso confronto dei pass anche in My Games (il riquadro è `PassCheckPanel`, basta l'id del gioco): va provato con una chiave Open Cloud vera.
- Riconoscere più tipi di pass: nei giochi più grandi molti nomi (set, personaggi, pacchetti) restano senza tipo e non si possono confrontare.
- Eventi ufficiali di Roblox segnati sui grafici e in Trending: durante un evento i giochi partner salgono per l'evento, non per il tema. Il primo è Giftsplosion, dal 17 al 31 dicembre 2026, con 29 giochi partner.

## Da migliorare

- Revenue: a ogni trimestrale di Roblox aggiornare `CREATOR_PAYOUT_DAY` in `src/lib/revenue.ts` e rilanciare `dev/taratura.ts`. La prossima è attesa a febbraio 2027.
- Live: Roblox pubblica un numero nuovo di giocatori ogni 1-2 minuti circa, e per un po' alterna quello nuovo e quello vecchio. Noi leggiamo ogni 5 secondi e scartiamo i ritorni (`src/lib/steady.ts`). L'elenco dei server sarebbe più fine ma ammette 3 richieste al minuto. Oltre 550 giochi al minuto `/v1/games` risponde 429 anche se dichiara 300 richieste: raccolta e grafici live insieme devono starci dentro. Misurato il 24 dicembre 2026.
- Revenue: dal 15 dicembre 2026 Roblox mostra annunci prima dell'ingresso nei giochi gratuiti (prima a pochi utenti da telefono) e dà il 70% allo sviluppatore. La nostra stima conta solo gli acquisti. Da rivedere quando escono dati pubblici: i resoconti per gli sviluppatori sono attesi a metà gennaio. Fonte: devforum.roblox.com/t/5032249
- Dal 14 gennaio 2027 gli ID dei giochi nuovi non saranno più in ordine di creazione. Il codice non usa quell'ordine: non aggiungere funzioni che ci contano. Fonte: devforum.roblox.com/t/5038569
- L'aggiornamento automatico e i suoni non sono ancora stati provati da noi su Windows.
- Live: quando le letture arrivano a ondate, i minuti in mezzo sono fermi.
- Launches: i "successi" sono i giochi sopra 1.000 giocatori all'ultima lettura, quindi il confronto cambia con l'ora e, al primo avvio, mentre le letture del catalogo si aggiornano. Provato il 26 dicembre 2026: 14 giorni e 320k visite passano dal 12% all'1% in un quarto d'ora. Da rendere più stabile, per esempio con la media dei giocatori degli ultimi giorni invece dell'ultima lettura.

## Scartate da Andrea

- Candele e aspetto da sito crypto (la linea live in stile Coinbase invece l'ha chiesta lui il 24 dicembre 2026), giochi dimostrativi o inventati, suoni aspri.

## Pubblicate

- 0.10.0: dati di prima di Undertick nei grafici da 7 giorni ad All (visite medie dall'uscita, letture vecchie di giocatori e record, sempre con la fonte), anche in Compare; All earned più stabile, con la media del guadagno al giorno invece della posizione di oggi in Top Earning.
- 0.9.0: All earned, quanto ha guadagnato ogni gioco dall'uscita, stimato dalle visite vere (scheda, Games anche come ordine, Compare, CSV); 3.143 giochi in più (54.875 in tutto).
- 0.8.2: sicurezza, un sito esterno non può più far passare le sue richieste per quelle di Undertick aperto sul PC (non dava accesso alle chiavi, solo ad aggiungere giochi).
- 0.8.1: Games sul telefono con nomi leggibili e la colonna scelta per l'ordine sempre visibile; ordine per voto che conta anche quanti sono i voti; ricerca da link Roblox; Invio in Compare, date dei grafici brevi e "1 player" corretti.
- 0.8.0: grafico Live, 5m, 15m, 30m e 1h nella scheda di ogni gioco; stime revenue dalla posizione vera in Top Earning; picco massimo di ogni gioco con data e fonte (scheda, Games, Compare, CSV); pass confrontati con quelli dei giochi simili e tipi che mancano; 3.396 giochi in più (51.732 in tutto).
- 0.7.0: pagina Pass prices con i prezzi dei game pass per genere e per tipo; 3.836 giochi in più (48.336 in tutto); testi tagliati corretti sul telefono; "Over 1,000 online" apre tutti i giochi sopra 1.000 giocatori; lista per variazione più chiara quando manca lo storico.
- 0.6.0: temi di tendenza nella pagina Trending, con voto e percentuale di successo.
- 0.5.0: pagina Trending con punteggio di successo da 0 a 100 e percentuale di giochi nuovi riusciti per genere; 171 giochi che mancavano nel catalogo.
- 0.4.1: aggiornamento automatico all'avvio.
- 0.4.0: Live, Map, Genres, Compare, Calculator, effetti nuovi.
- 0.3.0: vendite stimate per gioco, Watchlist, Creators, ricerca rapida, CSV, sito in inglese.
