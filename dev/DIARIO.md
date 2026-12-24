# Diario

## In attesa del sì

Anteprima del 24 dicembre: commit `1278cf9` (il tag `anteprima-2026-12-24` non si è potuto caricare su GitHub, errore 403).

- 3.836 giochi in più nel catalogo (raccolta del 24 dicembre): 48.336 in tutto.
- Pagina "Pass prices": quanto costano i game pass nei giochi veri, per genere e per tipo di pass (VIP, 2x soldi, admin…). Scrivi un prezzo e vedi quanti giochi chiedono di più o di meno.
- Correzioni sul telefono: nomi leggibili in Genres, in Compare e fra i giochi che guadagnano di più; niente più scritte tagliate in Trending e in Pass prices.
- "Over 1,000 online" nella panoramica apre tutti i giochi sopra 1.000 giocatori (prima lasciava fuori quelli sopra 10.000).
- Games, ordinati per variazione a 7 giorni o più: finché manca lo storico si vedono prima i giochi più giocati, con una riga che lo spiega (prima uscivano giochi vuoti a caso).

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

- Revenue: dal 15 dicembre 2026 Roblox mostra annunci prima dell'ingresso nei giochi gratuiti (prima a pochi utenti da telefono) e dà il 70% allo sviluppatore. La nostra stima conta solo gli acquisti. Da rivedere quando escono dati pubblici: i resoconti per gli sviluppatori sono attesi a metà gennaio. Fonte: devforum.roblox.com/t/5032249
- Dal 14 gennaio 2027 gli ID dei giochi nuovi non saranno più in ordine di creazione. Il codice non usa quell'ordine: non aggiungere funzioni che ci contano. Fonte: devforum.roblox.com/t/5038569
- L'aggiornamento automatico e i suoni non sono ancora stati provati da noi su Windows.
- Live: quando le letture arrivano a ondate, i minuti in mezzo sono fermi.

## Scartate da Andrea

- Candele e aspetto da sito crypto, giochi dimostrativi o inventati, suoni aspri.

## Pubblicate

- 0.6.0: temi di tendenza nella pagina Trending, con voto e percentuale di successo.
- 0.5.0: pagina Trending con punteggio di successo da 0 a 100 e percentuale di giochi nuovi riusciti per genere; 171 giochi che mancavano nel catalogo.
- 0.4.1: aggiornamento automatico all'avvio.
- 0.4.0: Live, Map, Genres, Compare, Calculator, effetti nuovi.
- 0.3.0: vendite stimate per gioco, Watchlist, Creators, ricerca rapida, CSV, sito in inglese.
