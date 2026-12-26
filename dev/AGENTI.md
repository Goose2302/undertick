# Guida per chi lavora su Undertick

Undertick è un sito di analytics per giochi Roblox, usato sul PC di Andrea e di un suo amico. Il sito è in inglese, i commenti nel codice e i messaggi ad Andrea sono in italiano semplice.

## Rami

- `dev`: il codice. Si lavora qui, con commit piccoli e chiari. Prima di ogni push: `git pull --rebase origin dev`.
- `main`: solo la versione pubblicata (`latest.json`, il `.pack`, lo zip). **Un push su `main` arriva sui PC di chi usa Undertick al prossimo avvio.** Si tocca solo dopo il sì di Andrea.

Il repository è pubblico: niente chiavi, email o dati personali nel codice, nei commit o nei file di `dev/`.

## Regole del prodotto

1. Solo dati veri letti dalle API pubbliche di Roblox. Mai giochi, numeri o grafici inventati. Quando un dato manca si scrive che manca.
2. Ogni revenue o acquisto di giochi altrui è una stima e si chiama stima (`Est.`), con l'intervallo dove c'è posto.
3. Aspetto professionale e sobrio: niente candele, niente stile crypto, effetti al servizio dei dati, suoni morbidi. Rispettare `prefers-reduced-motion`.
4. Mai chiedere o accettare il cookie `.ROBLOSECURITY`. Le chiavi Open Cloud restano cifrate e con il solo permesso di lettura.
5. Verso Roblox si passa solo da `src/server/sources`, dentro i limiti dichiarati. Niente protezioni aggirate, niente dati copiati da altri siti di analytics. Unica eccezione, chiesta da Andrea il 24 dicembre 2026: i picchi storici in `data/peaks.json`, cifre singole con la fonte, da siti che lo permettono (`data/README.md`). Il 25 dicembre 2026 Andrea ha chiesto anche i dati vecchi nei grafici: `data/past.ndjson.gz` accetta solo raccolte con una licenza che ne permette il riuso, con la fonte nel sito.
6. Lo storico dell'utente non si perde: le migrazioni aggiungono, non cancellano. Una migrazione nuova va registrata in `migrate()` dentro `src/server/db.ts`.
7. Niente dipendenze nuove se bastano quelle che ci sono. Niente test saltati o tolti per far passare le prove.

## Prove, prima di ogni push

```
npm ci
npm run typecheck
npm test
npm run build
UNDERTICK_DATA=/tmp/ud NODE_USE_ENV_PROXY=1 npm start -- --no-open     # in sottofondo, pronto in circa mezzo minuto
node dev/shot.mjs http://127.0.0.1:3000 /tmp/shot "/dashboard|dash" "/dashboard|dash-tel|390|844"
```

Le foto vanno guardate davvero: niente errori in console, niente sbordi a 390 px, testi leggibili. Next.js 16 è diverso dalle versioni che conosci: vedi `AGENTS.md`. Una pagina che non usa `useSearchParams` non va chiusa in `<Suspense>`: dà errori di idratazione saltuari.

## Diario

`dev/DIARIO.md` è la memoria comune. Leggilo prima di cominciare e aggiorna la parte che ti riguarda. Ogni novità visibile va sotto **In attesa del sì**, in una riga scritta per Andrea.

## Pubblicare (solo dopo il sì di Andrea)

1. Sul commit mostrato ad Andrea: alza `version` in `package.json` (minore per funzioni nuove, ultima cifra per correzioni), sposta le righe del diario sotto **Pubblicate**, commit e push su `dev`.
2. `git worktree add ../main main`, poi `node dev/release.mjs ../main`.
3. Prova: scompatta lo zip in una cartella vuota e avvialo. Poi commit e push di `main`.
4. Controlla che `https://raw.githubusercontent.com/Goose2302/undertick/main/latest.json` mostri la versione nuova.

## Raccolta dei giochi

`NODE_USE_ENV_PROXY=1 node_modules/.bin/tsx dev/grow.ts <minuti> <cartella>` usa la raccolta vera, con gli stessi limiti verso Roblox. Aggiunge a `data/extra.ndjson.gz` i giochi che mancano (chi usa già Undertick li riceve con l'aggiornamento) e scrive il riassunto del giorno nella cartella. `data/catalog.ndjson.gz` non si tocca. Si lancia in sottofondo: dopo i minuti indicati servono alcuni minuti in più per leggere i giochi trovati.

## File che non vanno nel repository

I consigli, i riassunti e le analisi per Andrea stanno nei file del progetto, in `/mnt/project-files/agenti/`: `ricerca/` (un JSON al giorno), `consigli/`, `social/`. Il repository è pubblico, quei file no.

## Vault di Andrea

Andrea vuole che ogni blocco di lavoro finisca nel suo vault Obsidian. Il vault sta su un suo PC che dalle sessioni programmate non si raggiunge. A fine lavoro scrivi 3-6 righe (Fatto, Problemi, Prossimo) in `/mnt/project-files/vault/in-attesa/AAAA-MM-GG-<agent>.md`. Vanno copiate nel vault quando quel PC è collegato.
