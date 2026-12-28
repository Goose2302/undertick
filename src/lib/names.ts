/** Nomi dei giochi: chi usa già un nome, chi ne ha uno simile e quali parole hanno i giochi nuovi riusciti. Tutto dai nomi veri del catalogo. */

/** Giochi nuovi con quella parola che servono per confrontare la sua percentuale. */
export const MIN_WORD_GAMES = 30;
/** Quanto due nomi si somigliano, da 0 a 1, per dirli simili. Le parole rare pesano di più: "Brookhaven" conta più di "simulator". */
export const CLOSE = 0.6;
/** Oltre questo scarto la differenza non è un caso. Si guardano più di cento parole insieme, quindi la soglia è più alta del solito 2. */
const SURE = 2.6;
const COMMON = new Set("a an the and or of to in on at by for from with is it its be are am i me my you your we our this that s t".split(" "));

export interface Word { key: string; label: string }
/** Le parole di un nome, senza le etichette fra parentesi come [UPDATE] e senza emoji. Singolare e plurale sono la stessa parola, "+1" resta intero. */
export function wordsOf(name: string): Word[] {
  const plain = name.normalize("NFKC").toLowerCase().replace(/[’`]/g, "'"), bare = plain.replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, " ");
  const read = (s: string) => s.match(/\+\d+|[\p{L}\p{N}][\p{L}\p{M}\p{N}']*/gu) ?? [];
  const found = read(bare);
  return (found.length ? found : read(plain)).map((word) => { const label = word.replace(/'+$/, ""), key = label.replace(/'/g, ""); return { label, key: /^[a-z]{3,}s$/.test(key) && !/(ss|us|is)$/.test(key) ? key.slice(0, -1) : key }; });
}
/** Le parole che distinguono il nome. Se ci sono solo parole comuni, valgono quelle. */
const telling = (words: Word[]) => { const w = words.filter((x) => !COMMON.has(x.key)); return w.length ? w : words; };
const ARTICLES = new Set(["a", "an", "the"]);
const join = (words: Word[]) => { const w = words.filter((x) => !ARTICLES.has(x.key)); return (w.length ? w : words).map((x) => x.key).join(""); };
/** Due giochi con la stessa chiave hanno lo stesso nome, a parte etichette, emoji, spazi e articoli: "Fish It" e "Fish" restano due nomi. */
export const nameKey = (name: string) => join(wordsOf(name));

export interface Named { id: number; name: string; playing: number | null; started: boolean; hit: boolean }
interface Entry extends Named { key: string; words: Set<string> }
export interface WordStat { word: string; games: number; started: number; hits: number; top: number[] }
export interface NameIndex { games: Entry[]; words: Map<string, WordStat>; started: number; hits: number }

/** `games` va in ordine di giocatori: i primi con una parola sono i suoi esempi. */
export function nameIndex(games: Named[]): NameIndex {
  const words = new Map<string, WordStat>(), labels = new Map<string, Map<string, number>>(), out: Entry[] = [];
  let started = 0, hits = 0;
  for (const g of games) {
    const read = wordsOf(g.name), list = telling(read), mine = new Map(list.map((w) => [w.key, w.label]));
    if (g.started) { started++; if (g.hit) hits++; }
    out.push({ ...g, key: join(read), words: new Set(mine.keys()) });
    for (const [key, label] of mine) {
      let s = words.get(key); if (!s) { words.set(key, (s = { word: key, games: 0, started: 0, hits: 0, top: [] })); labels.set(key, new Map()); }
      s.games++;
      if (g.started) { s.started++; if (g.hit) s.hits++; if (s.top.length < 3) s.top.push(g.id); }
      const l = labels.get(key)!; l.set(label, (l.get(label) ?? 0) + 1);
    }
  }
  for (const [key, s] of words) s.word = [...labels.get(key)!].reduce((a, b) => (b[1] > a[1] ? b : a))[0]; // si mostra la forma più usata
  return { games: out, words, started, hits };
}

export type Against = "more" | "usual" | "fewer";
/** La percentuale di riusciti con una parola rispetto a quella di tutti i giochi nuovi. Null quando i giochi sono troppo pochi. */
export function against(w: { started: number; hits: number }, all: { started: number; hits: number }): Against | null {
  if (w.started < MIN_WORD_GAMES || !all.started) return null;
  const p = all.hits / all.started, z = (w.hits / w.started - p) / Math.sqrt(p * (1 - p) / w.started);
  return z >= SURE ? "more" : z <= -SURE ? "fewer" : "usual";
}

/** Le parole usate da abbastanza giochi nuovi, dalla più usata. Numeri e lettere da soli non dicono niente. */
export const commonWords = (ix: NameIndex): WordStat[] =>
  [...ix.words].filter(([key, w]) => w.started >= MIN_WORD_GAMES && !COMMON.has(key) && !/^(\p{N}+|[a-z])$/u.test(key)).map(([, w]) => w).sort((a, b) => b.started - a.started || (a.word < b.word ? -1 : 1));

export interface NameMatch { same: number[]; sameTotal: number; close: number[]; closeTotal: number; words: WordStat[] }
/** Chi ha già questo nome e chi ne ha uno simile, dal più giocato. */
export function matchName(ix: NameIndex, name: string, show = 6): NameMatch {
  const list = [...new Map(telling(wordsOf(name)).map((w) => [w.key, w])).values()], key = nameKey(name), keys = list.map((w) => w.key), n = ix.games.length;
  const weight = (k: string) => Math.log(1 + n / (ix.words.get(k)?.games ?? 1)), sum = (ks: Iterable<string>) => { let t = 0; for (const k of ks) t += weight(k); return t; };
  const total = sum(keys), same: Entry[] = [], close: Entry[] = [];
  if (key) for (const g of ix.games) {
    if (g.key === key) { same.push(g); continue; }
    const shared = keys.filter((k) => g.words.has(k));
    if (shared.length && 2 * sum(shared) / (total + sum(g.words)) >= CLOSE) close.push(g);
  }
  const top = (gs: Entry[]) => gs.sort((a, b) => (b.playing ?? 0) - (a.playing ?? 0)).slice(0, show).map((g) => g.id);
  return { sameTotal: same.length, closeTotal: close.length, same: top(same), close: top(close), words: list.map((w) => ({ ...(ix.words.get(w.key) ?? { games: 0, started: 0, hits: 0, top: [] }), word: w.label })) /* come l'ha scritta chi cerca, non la forma più usata */ };
}

/** Il giudizio in una riga. Conta quanto è grande chi ha già il nome: una copia vuota non toglie visibilità. */
export function nameVerdict(m: { sameTotal: number; closeTotal: number; biggestSame: number; biggestClose: number }, big: number): { title: string; tone: "good" | "warn" | "bad" } {
  if (m.sameTotal && m.biggestSame >= big) return { title: "A big game already has this name", tone: "bad" };
  if (m.sameTotal) return { title: m.sameTotal === 1 ? "One game already has this name" : `${m.sameTotal.toLocaleString("en-US")} games already have this name`, tone: "warn" };
  if (m.closeTotal && m.biggestClose >= big) return { title: "Not taken, but close to a big game", tone: "warn" };
  return { title: "No game we know has this name", tone: "good" };
}
