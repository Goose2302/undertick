# Diario

## In attesa del sì

- Pagina Lifespan: quanto durano i giochi. Fra quelli arrivati a 1, 3 o 10 milioni di visite, quanti hanno ancora giocatori a ogni età, quali sottogeneri durano di più e quanti vengono ancora aggiornati. Si apre anche dai sottogeneri in Genres.
- 12.196 giochi in più nel catalogo (71.936 in tutto).
- Sul telefono i nomi dei giochi vanno su due righe invece di essere tagliati (Games, Charts, Creators, Watchlist, Calculator).
- Ricerca rapida: Invio premuto subito apre il primo risultato, non più l'elenco generico. Overview, Lifespan e Launches più veloci quando si riaprono.
- Testi più onesti: Lifespan dice quando i giochi sono troppo pochi per essere sicuri, All earned non chiama più "ultimi 12 mesi" le visite di sempre, niente più "-0%" nel grafico live.
- Visite nei grafici: dopo giorni a sito chiuso, le visite di tutta la pausa finivano in un giorno solo (RIVALS: 169 milioni invece di circa 24). Ora si dividono sul tempo passato, e una riga sotto il grafico lo dice.
- Compare: niente coppa quando due giochi mostrano lo stesso valore; sul telefono i nomi delle righe restano fermi mentre si scorre. In Trending i nomi lunghi vanno su due righe.
- Grafici: dove mancano letture per molto tempo, per esempio con Undertick chiuso, la linea è tratteggiata e una riga lo spiega. Prima sembrava un andamento letto davvero. Il grafico delle visite dice ogni quanto sono contate (ogni 4 ore, al giorno).
- Compare, Launches e scheda creator: Invio premuto prima dei risultati non va più perso, e se nessun gioco corrisponde lo si legge. In Compare e Live, sul telefono, i nomi dei giochi vanno su due righe.
- Genres: nel grafico non compaiono più i generi con meno di 10 giochi attivi, che segnavano 0% per uno o due giochi.
- My Games: quando si collega una chiave, trova di nuovo tutti i gruppi di cui si è proprietari. Roblox ha cambiato i ranghi dei gruppi e alcuni venivano saltati. Chi ha già collegato la chiave e non vede i giochi di un gruppo può collegarla di nuovo.
- All earned: dopo giorni a sito chiuso, e al primo avvio, il totale contava la classifica vecchia come se fosse di oggi (Anime Pixel Legends: 2,2 milioni di dollari invece di 1,4; Blox Fruits: 231 milioni invece di 369). Ora aspetta la classifica nuova. Chi ha già un totale sbagliato lo vede correggersi da solo in qualche settimana.
- Genres: anche nella tabella niente quote per i generi con meno di 10 giochi attivi, che segnavano 0% e 100%.
- Launches: i cursori rispondono più in fretta. Al primo avvio, e quando arrivano giochi nuovi con un aggiornamento, il sito dice che li sta caricando invece di "Data is out of date". Un aggiornamento di quasi un giorno fa non è più scritto "24h ago".
- Live: appena aperto il sito, "Latest moves" mostrava come successi un secondo fa cambi rispetto a giorni prima (Shinobi Origins: -84%). Ora ci finiscono solo i cambi fra due letture vicine, e i nomi dei giochi stanno su due righe invece di essere tagliati.
- Watchlist: se il numero di partenza di un avviso ha più di un'ora, l'avviso dice di quando è ("from 1,000 9d ago to 500"). Prima sembrava un calo improvviso anche dopo giorni a sito chiuso.
- Sicurezza: all'avvio la finestra avvisa se il PC ha una versione di Node.js 26 con una falla critica (fino alla 26.15.0) e dice dove scaricare quella corretta.

## Idee

- Lifespan, seguito: seguire gli stessi giochi nel tempo (quanti dei riusciti di un mese fa lo sono ancora) quando avremo qualche mese di storico. Oggi confronta giochi diversi per età.
- Lifespan accanto alla percentuale di successo dei temi in Trending: un tema dove si emerge facilmente ma ci si svuota in fretta oggi sembra solo buono.
- Launches, seguito: la curva vera dei primi giorni di un singolo gioco sopra la fascia, quando avremo abbastanza letture nostre (oggi ogni gioco è un punto solo).
- Launches in My Games: lo stesso controllo già pronto per i propri giochi appena usciti.
- Avviso quando un gioco nella Watchlist fa un aggiornamento, con l'effetto sui giocatori dopo 24 ore.
- Orari migliori: quando un genere ha più giocatori, per giorno e ora.
- Scheda creator, seguito: la curva dei giocatori di tutti i suoi giochi insieme nel tempo, quando ci sarà abbastanza storico.
- Seguire un creator nella Watchlist, con un avviso quando pubblica un gioco nuovo.
- Prezzi dei pass nei giochi che guadagnano di più: per ora no, perché la nostra stima delle revenue parte proprio dal prezzo dei pass e il risultato si confermerebbe da solo.
- Lo stesso confronto dei pass anche in My Games (il riquadro è `PassCheckPanel`, basta l'id del gioco): va provato con una chiave Open Cloud vera.
- Riconoscere più tipi di pass: nei giochi più grandi molti nomi (set, personaggi, pacchetti) restano senza tipo e non si possono confrontare.
- Eventi ufficiali di Roblox segnati sui grafici e in Trending: durante un evento i giochi partner salgono per l'evento, non per il tema. Il primo è Giftsplosion, dal 17 al 31 dicembre 2026, con 29 giochi partner.
- Names, seguito: coppie di parole ("tower defense") oltre alle parole singole, un filtro per genere, e le parole che crescono di settimana in settimana quando avremo abbastanza storico.
- Calculator e My Games: mostrare anche il cambio DevEx per adulti USA (0,0054 dollari), come seconda cifra, con la condizione R15 spiegata. Oggi si usa solo quello standard.
- Dal controllo della concorrenza del 29 dicembre 2026 (RoTrack, CCUCheck, BloxScout, Hextic Stats, RoWatcher, Rotrends: solo pagine pubbliche). Le prime due vanno iniziate presto, perché Roblox mostra solo lo stato di adesso e i giorni non registrati non si recuperano:
  - Storico delle classifiche: oggi `chart_ranks` viene svuotata a ogni lettura. Tenere entrate, uscite e posizione migliore di ogni gioco, mostrarle nella scheda e sul grafico dei giocatori, e avvisare quando un gioco della Watchlist entra in classifica.
  - Storico di icone e miniature: salvare la data e il nuovo indirizzo quando cambiano, con un segno sul grafico accanto ad aggiornamenti e cambi di nome. Prima va provato che l'indirizzo dell'immagine cambi solo quando cambia l'icona, e che quelle vecchie restino visibili.
  - Effetto vero degli aggiornamenti: giocatori prima e dopo, confrontati con giochi simili che negli stessi giorni non si sono aggiornati, così weekend e feste non ingannano. Con pochi casi si scrive che non basta. Completa l'avviso sugli aggiornamenti qui sopra.
  - Charts per paese: provato, l'API delle classifiche che già usiamo accetta il paese e le liste cambiano (Italia, Giappone, Brasile). Dice dove un gioco piace e dove manca.
  - Rivali in My Games: elenco di giochi simili che si può correggere a mano, con le loro novità recenti (aggiornamenti, pass, prezzi) in un posto solo.
  - Prova dell'icona: mettere la propria immagine in mezzo ai giochi veri dello stesso genere, a misura di telefono e PC. L'immagine resta sul PC. Non prevede i giocatori, fa vedere solo se si legge.

## Da migliorare

- Revenue: a ogni trimestrale di Roblox aggiornare `CREATOR_PAYOUT_DAY` in `src/lib/revenue.ts` e rilanciare `dev/taratura.ts`. La prossima è attesa a febbraio 2027.
- Revenue, controllo del 28 dicembre 2026: modello lasciato com'è. DevEx standard 0,0038 e quota 70% confermati; `dev/taratura.ts` ridà le fasce della RDC 2026 (484 giochi in classifica). Dall'8 giugno 2026 c'è anche il cambio di 0,0054 per gli acquisti di adulti USA verificati nei giochi solo R15. In classifica è già dentro il totale pagato da Roblox; fuori classifica la stima può essere un po' bassa, ma la quota di quegli acquisti non è pubblica. Nessuna cifra recente dichiarata dagli sviluppatori dei giochi grandi: solo stime di altri siti, non usate. Fonti: create.roblox.com/docs/production/monetization/18-plus-devex-rate, en.help.roblox.com (articolo 13061189551124), lettera agli azionisti del terzo trimestre 2026.
- Live: Roblox pubblica un numero nuovo di giocatori ogni 1-2 minuti circa, e per un po' alterna quello nuovo e quello vecchio. Noi leggiamo ogni 5 secondi e scartiamo i ritorni (`src/lib/steady.ts`). L'elenco dei server sarebbe più fine ma ammette 3 richieste al minuto. Oltre 550 giochi al minuto `/v1/games` risponde 429 anche se dichiara 300 richieste: raccolta e grafici live insieme devono starci dentro. Misurato il 24 dicembre 2026.
- Revenue: dal 15 dicembre 2026 Roblox mostra annunci prima dell'ingresso nei giochi gratuiti (prima a pochi utenti da telefono) e dà il 70% allo sviluppatore. La nostra stima conta solo gli acquisti. Da rivedere quando escono dati pubblici: i resoconti per gli sviluppatori sono attesi a metà gennaio. Fonte: devforum.roblox.com/t/5032249
- Dal 14 gennaio 2027 gli ID dei giochi nuovi non saranno più in ordine di creazione. Il codice non usa quell'ordine: non aggiungere funzioni che ci contano. Fonte: devforum.roblox.com/t/5038569
- Mosse in Live: la regola sta in `src/lib/moves.ts` (due letture entro mezz'ora). Se cambia la frequenza in `planner.ts` va rivista.
- Overview e Live al primo avvio: il totale dei giocatori somma le letture vecchie del catalogo finché non arrivano quelle nuove (2 gennaio 2027: da 20,2 a 17,7 milioni in pochi minuti), ma in Live c'è scritto "Live now".
- L'aggiornamento automatico e i suoni non sono ancora stati provati da noi su Windows.
- Live: quando le letture arrivano a ondate, i minuti in mezzo sono fermi.
- Launches: i "successi" sono i giochi sopra 1.000 giocatori all'ultima lettura, quindi il confronto cambia con l'ora e, al primo avvio, mentre le letture del catalogo si aggiornano. Provato il 26 dicembre 2026: 14 giorni e 320k visite passano dal 12% all'1% in un quarto d'ora. Il 27 dicembre di nuovo: dal 12% al 2% circa al primo avvio. Da rendere più stabile, per esempio con la media dei giocatori degli ultimi giorni invece dell'ultima lettura.
- Stili: le regole generali per `button`, `select` e `input` stanno in `@layer base`. Fuori da lì vincono sulle classi Tailwind e colori e dimensioni scritti sui pulsanti non si vedono (corretto il 28 dicembre 2026).
- Al primo avvio la media dei successi in Names passa dal 15% all'11% in cinque minuti, mentre arrivano le letture nuove: stesso limite di Launches qui sopra.
- Names: i successi sono i giochi sopra 1.000 giocatori all'ultima lettura, come in Launches, quindi le percentuali cambiano un po' con l'ora. Una parola si colora solo con uno scarto netto (`against` in `src/lib/names.ts`).
- Vuoti nei grafici: la soglia sta in `src/lib/gaps.ts` e si adatta al ritmo di lettura del gioco. Se cambia la frequenza in `planner.ts` va rivista.
- `/api/charts` manda circa 500 KB solo per la classifica intera; la pagina parte da 50 giochi (misurato il 1 gennaio 2027).
- Media del guadagno (`earned_day`): una lettura entra solo se la classifica in `chart_lists` non è più vecchia di un'ora rispetto a lei (`CHART_LATE` in `ingest.ts`). Se le classifiche di Roblox smettessero di rispondere, la media resterebbe ferma.
- Launches: a ogni passo del cursore il tempo che resta è quasi tutto disegno del grafico (1.200 punti e l'onda del proprio gioco).
- Letture pesanti uguali per tutti (`home`, `overview`, `launches`, `lifespan`): passano da `remember` in `src/server/api.ts`, che le tiene da 10 a 60 secondi. Ancora da alleggerire: `/api/launches` manda circa 500 KB, `/api/home` impiega circa mezzo secondo la prima volta (misurato il 29 dicembre 2026).
- Eventi, controllo del 31 dicembre 2026. Tutte le API pubbliche che usiamo rispondono come prima, tranne i ranghi dei gruppi (corretto: il proprietario si legge da `groups.roblox.com/v2/groups`, mai dal rango 255; devforum.roblox.com/t/4861700). Cose da sapere:
  - Dal 12 gennaio 2027 i game pass non portano più il campo `creator`: non lo usiamo, non aggiungerlo. Dal 21 gennaio `ProductId` vale 0 per pass e oggetti in `GetProductInfoAsync`: riguarda Luau, non noi. Fonti: devforum.roblox.com/t/62889/129 e /t/5027794
  - Roblox chiede l'accesso per sempre più API (amici, presenza, preferiti dall'8 gennaio, inventario dal 15 gennaio). Nessuna è nostra. Se toccasse a `games.roblox.com`, la raccolta si fermerebbe: ricontrollare quell'elenco ogni giovedì.
  - Giftsplosion finisce il 31 dicembre alle 18 ora italiana, scatole apribili fino al 1 gennaio alle 18 (orari da outputlag.com, non da Roblox). Nei primi giorni di gennaio un calo dei giochi partner può venire da lì e non dal gioco.
  - Dopo il riassunto del 18 dicembre non ho trovato altri annunci ufficiali; l'elenco aggiornato del DevForum non era leggibile. Da riguardare il 7 gennaio.
- Sicurezza, controllo del 1 gennaio 2027. Corretto: avviso per Node.js 26 prima della 26.15.1 (`scripts/node.mjs`, CVE-2026-143945 in `JSON.parse`; la 22 e la 24 non sono toccate; nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability). Il resto è a posto:
  - `npm audit` senza falle su `dev` e sulla 0.13.0 pubblicata; Next.js è alla 16.5.3, dopo le correzioni di dicembre (16.5.2).
  - Nessuna chiave, email personale o percorso del PC trovati nei file e nella cronologia dei rami. Il pacchetto pubblicato corrisponde alla sua impronta in `latest.json`.
  - Chiavi Open Cloud cifrate e cancellate alla scadenza; scritture locali solo dallo stesso sito e da un indirizzo locale.

## Scartate da Andrea

- Candele e aspetto da sito crypto (la linea live in stile Coinbase invece l'ha chiesta lui il 24 dicembre 2026), giochi dimostrativi o inventati, suoni aspri.

## Pubblicate

- 0.13.0: pagina Names, per vedere se un nome è già usato, quali giochi grandi gli somigliano e quali parole hanno più spesso i giochi nuovi riusciti; 2.449 giochi in più (59.740 in tutto); sul telefono "More" acceso nelle sue pagine, classifica aperta sempre visibile in Charts, nome del gioco intero nel grafico di Launches; nomi interi in Overview, filtri di Games su una riga, pulsanti secondari in grigio.
- 0.12.0: scheda di ogni creator, con tutti i suoi giochi, le stime, i traguardi di visite e il confronto fra due creator; 2.416 giochi in più (57.291 in tutto); Games ordinato sempre sui numeri mostrati; "Open to new games" senza i generi dominati da tre giochi; Charts parte dai primi 50 giochi; righe di Creators più chiare sul telefono.
- 0.11.0: pagina Launches, come partono i giochi nuovi nei primi 90 giorni, con il controllo del proprio gioco e il pulsante "Launch check" nelle schede; ricerca rapida che trova anche le pagine; Overview che dice di quando è l'ultima lettura e non accavalla i totali; testi tagliati corretti in Map e Trending.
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
