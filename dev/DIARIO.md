# Diario

## In attesa del sì

- Scheda di ogni gioco: accanto a 24h, 7d e gli altri periodi ci sono Live, 5m, 15m, 30m e 1h. La linea avanza da sola, con il pallino verde che pulsa.

## Idee

- Pagina "In arrivo": giochi usciti da poco che crescono più in fretta, con la curva dei primi giorni.
- Avviso quando un gioco nella Watchlist fa un aggiornamento, con l'effetto sui giocatori dopo 24 ore.
- Orari migliori: quando un genere ha più giocatori, per giorno e ora.
- Confronto fra creator, come quello fra giochi.
- Nella scheda di un gioco: ogni pass confrontato con il prezzo solito del suo tipo e genere (la logica è già in `src/lib/passes.ts`).
- Prezzi dei pass nei giochi che guadagnano di più: per ora no, perché la nostra stima delle revenue parte proprio dal prezzo dei pass e il risultato si confermerebbe da solo.
- Pass che mancano: i tipi di pass che i giochi simili vendono e il tuo no.
- Eventi ufficiali di Roblox segnati sui grafici e in Trending: durante un evento i giochi partner salgono per l'evento, non per il tema. Il primo è Giftsplosion, dal 17 al 31 dicembre 2026, con 29 giochi partner.

## Da migliorare

- Live: Roblox pubblica un numero nuovo di giocatori ogni 1-2 minuti circa, e per un po' alterna quello nuovo e quello vecchio. Noi leggiamo ogni 5 secondi e scartiamo i ritorni (`src/lib/steady.ts`). L'elenco dei server sarebbe più fine ma ammette 3 richieste al minuto. Oltre circa 1.000 giochi al minuto `/v1/games` risponde 429 anche se dichiara 300 richieste: raccolta e grafici live insieme devono starci dentro. Misurato il 24 dicembre 2026.
- Revenue: dal 15 dicembre 2026 Roblox mostra annunci prima dell'ingresso nei giochi gratuiti (prima a pochi utenti da telefono) e dà il 70% allo sviluppatore. La nostra stima conta solo gli acquisti. Da rivedere quando escono dati pubblici: i resoconti per gli sviluppatori sono attesi a metà gennaio. Fonte: devforum.roblox.com/t/5032249
- Dal 14 gennaio 2027 gli ID dei giochi nuovi non saranno più in ordine di creazione. Il codice non usa quell'ordine: non aggiungere funzioni che ci contano. Fonte: devforum.roblox.com/t/5038569
- L'aggiornamento automatico e i suoni non sono ancora stati provati da noi su Windows.
- Live: quando le letture arrivano a ondate, i minuti in mezzo sono fermi.

## Scartate da Andrea

- Candele e aspetto da sito crypto (la linea live in stile Coinbase invece l'ha chiesta lui il 24 dicembre 2026), giochi dimostrativi o inventati, suoni aspri.

## Pubblicate

- 0.7.0: pagina Pass prices con i prezzi dei game pass per genere e per tipo; 3.836 giochi in più (48.336 in tutto); testi tagliati corretti sul telefono; "Over 1,000 online" apre tutti i giochi sopra 1.000 giocatori; lista per variazione più chiara quando manca lo storico.
- 0.6.0: temi di tendenza nella pagina Trending, con voto e percentuale di successo.
- 0.5.0: pagina Trending con punteggio di successo da 0 a 100 e percentuale di giochi nuovi riusciti per genere; 171 giochi che mancavano nel catalogo.
- 0.4.1: aggiornamento automatico all'avvio.
- 0.4.0: Live, Map, Genres, Compare, Calculator, effetti nuovi.
- 0.3.0: vendite stimate per gioco, Watchlist, Creators, ricerca rapida, CSV, sito in inglese.
