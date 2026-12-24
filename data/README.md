# Catalogo di partenza

`catalog.ndjson.gz` contiene giochi Roblox reali, letti il 23 dicembre 2026 dalle API pubbliche di Roblox (ricerca, classifiche, giochi per creator, `v1/games`, game pass, icone). Nessun dato viene da altri siti di analytics.

La prima riga descrive il file: ora dell'ultima lettura, numero di giochi, classifiche, totale dei giocatori nel tempo. Ogni riga seguente è un gioco:

| Campo | Contenuto |
|---|---|
| `id`, `pl`, `n` | universe ID, place ID, nome |
| `c` | creator: id, tipo, nome |
| `g`, `g2` | genere e sottogenere di Roblox |
| `pr`, `mp`, `cr`, `up` | prezzo d'accesso, giocatori per server, creazione, ultimo aggiornamento |
| `fav`, `v`, `ic` | preferiti, like e dislike, icona |
| `s` | letture: ora Unix, giocatori, visite totali |
| `ps`, `pt` | game pass in vendita con il prezzo, ora della lettura |

# Picchi storici

`peaks.json` contiene i picchi di giocatori avvenuti prima che Undertick leggesse quei giochi. Roblox non li pubblica, quindi vengono da altri: ogni cifra è scelta una per una, ha una fonte citata nel sito con il link, e vale solo finché Undertick non ne legge una più alta. Non è una copia dell'archivio di nessuno.

| Campo | Contenuto |
|---|---|
| `id`, `n` | universe ID, nome (serve solo a chi legge il file) |
| `p` | giocatori |
| `from`, `to` | giorno del picco. Con `to`, il periodo in cui è stato visto |
| `min` | la fonte dice "più di", non la cifra esatta |
| `s`, `u` | fonte in `sources`, pagina precisa se c'è |

L'elenco di EverybodyWiki è sotto licenza CC BY-SA 3.0. RoVitals permette singole cifre con la citazione. Non si usano Rolimon's (vieta raccolta e ripubblicazione dei dati) e lo storico di RoWatcher (dal 20 dicembre 2026 solo per i propri giochi).
