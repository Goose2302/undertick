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
