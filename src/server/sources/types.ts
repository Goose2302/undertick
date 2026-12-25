export interface GameSnapshot {
  id: number; rootPlaceId: number | null; name: string;
  creatorId: number | null; creatorType: "User" | "Group" | null; creatorName: string | null;
  genre: string | null; genreL2: string | null; price: number | null; maxPlayers: number | null;
  createdAt: string | null; updatedAt: string | null;
  playing: number; visits: number; favorites: number | null;
  upVotes: number | null; downVotes: number | null;
}
/** Riga leggera restituita da ricerca, classifiche e pagine creator. */
export interface FoundGame { id: number; placeId: number | null; name: string }
export interface ChartList { id: string; name: string; games: FoundGame[] }
export type Pass = [name: string, price: number];
/** Un oggetto in vendita dentro un gioco: game pass (si compra una volta) o prodotto (si ricompra). */
export interface StoreItem { kind: "pass" | "product"; id: number; name: string; price: number; createdAt: string | null }

export interface CatalogSource {
  /** Massimo 50 id. Gli id mancanti nella risposta sono giochi rimossi o moderati. */
  fetchGames(ids: number[]): Promise<GameSnapshot[]>;
  /** Solo giocatori e visite, per i grafici live. Massimo 50 id. */
  players(ids: number[]): Promise<{ id: number; playing: number; visits: number }[]>;
  /** Tutte le classifiche pubbliche della pagina Charts di Roblox, nell'ordine originale. */
  charts(): Promise<ChartList[]>;
  /** Tutti i giochi pubblici di un creator: è la via per i titoli a 0 CCU. */
  gamesByCreator(type: "User" | "Group", id: number): Promise<FoundGame[]>;
  ownedGroups(userId: number): Promise<number[]>;
  search(query: string, pages?: number): Promise<FoundGame[]>;
  placeToUniverse(placeId: number): Promise<number | null>;
  /** Game pass in vendita con il prezzo pubblico. */
  passes(universeId: number): Promise<Pass[]>;
  /** Listino completo: game pass e prodotti in vendita. */
  items(universeId: number): Promise<StoreItem[]>;
  /** Massimo 100 id. */
  icons(ids: number[]): Promise<Map<number, string>>;
}
