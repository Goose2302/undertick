import { randomUUID } from "node:crypto";
import { HttpError, RobloxHttp } from "./http.ts";
import type { CatalogSource, ChartList, FoundGame, GameSnapshot, Pass, StoreItem } from "./types.ts";

/**
 * Adapter sulle API web pubbliche di Roblox, senza autenticazione.
 * games.roblox.com è documentata tra le API legacy; explore-api e search-api sono quelle usate
 * dal sito e possono cambiare senza preavviso: se falliscono, il resto della raccolta continua.
 */
// Distanze minime sotto i limiti che Roblox dichiara negli header (search 4/s, creator 30/min, pass 50/s).
const LANE = {
  // /v1/games ha anche un limite non dichiarato, 550 giochi al minuto (misurato il 24 dicembre 2026): la raccolta ne usa 460, il resto va ai grafici live.
  games: { name: "games", spacing: 6500 },
  live: { name: "live", spacing: 1500 }, // poche righe a richiesta: i giochi aperti e, una volta al minuto, i 50 più giocati
  votes: { name: "votes", spacing: 1000 },
  creator: { name: "creator", spacing: 2500 },
  groups: { name: "groups", spacing: 1500 },
  icons: { name: "icons", spacing: 1000 },
  explore: { name: "explore", spacing: 1000 },
  search: { name: "search", spacing: 600 },
  places: { name: "places", spacing: 1000 },
  passes: { name: "passes", spacing: 150 },
  products: { name: "products", spacing: 400 }, // limite dichiarato: 200 al minuto
};
type ApiGame = {
  id: number; rootPlaceId?: number; name?: string; creator?: { id?: number; type?: string; name?: string };
  price?: number | null; playing?: number | null; visits?: number | null; maxPlayers?: number; created?: string; updated?: string;
  favoritedCount?: number; genre?: string; genre_l1?: string; genre_l2?: string;
};
type ApiFound = { universeId?: number; rootPlaceId?: number; name?: string };
const found = (g: ApiFound): FoundGame[] => (g.universeId ? [{ id: g.universeId, placeId: g.rootPlaceId ?? null, name: g.name?.trim() ?? "" }] : []);
type ApiPass = { id: number; name?: string; displayName?: string; isForSale?: boolean; price?: number | null; created?: string };
type ApiProduct = { ProductId: number; DeveloperProductId?: number; Name?: string; DisplayName?: string; IsForSale?: boolean; PriceInRobux?: number | null; Created?: string };
type ApiPage<T> = { data?: T[]; nextPageCursor?: string | null };

export class RobloxSource implements CatalogSource {
  private session = randomUUID();
  constructor(private http = new RobloxHttp()) {}

  async fetchGames(ids: number[]): Promise<GameSnapshot[]> {
    if (ids.length === 0) return [];
    if (ids.length > 50) throw new Error("fetchGames accetta al massimo 50 id");
    const q = `universeIds=${ids.join(",")}`;
    // I voti sono accessori: pochi tentativi, e se mancano il campione CCU resta valido.
    const [games, votes] = await Promise.all([
      this.http.json<{ data?: ApiGame[] }>(`https://games.roblox.com/v1/games?${q}`, LANE.games),
      this.http.json<{ data?: { id: number; upVotes: number; downVotes: number }[] }>(`https://games.roblox.com/v1/games/votes?${q}`, LANE.votes, undefined, 1).catch(() => null),
    ]);
    if (!Array.isArray(games.data.data)) throw new Error("Unexpected response from /v1/games: data[] is missing");
    const v = new Map(votes?.data.data?.map((x) => [x.id, x]));
    return games.data.data
      .filter((g) => g.id > 0 && typeof g.playing === "number") // i giochi moderati tornano con id 0
      .map((g) => ({
        id: g.id, rootPlaceId: g.rootPlaceId ?? null, name: g.name?.trim() ?? "",
        creatorId: g.creator?.id ?? null, creatorName: g.creator?.name ?? null,
        creatorType: g.creator?.type === "Group" ? "Group" : g.creator?.type === "User" ? "User" : null,
        genre: g.genre_l1 || g.genre || null, genreL2: g.genre_l2 || null, price: g.price ?? null, maxPlayers: g.maxPlayers ?? null,
        createdAt: g.created ?? null, updatedAt: g.updated ?? null,
        playing: g.playing!, visits: g.visits ?? 0, favorites: g.favoritedCount ?? null,
        upVotes: v.get(g.id)?.upVotes ?? null, downVotes: v.get(g.id)?.downVotes ?? null,
      }));
  }

  async players(ids: number[]) {
    if (!ids.length) return [];
    const { data } = await this.http.json<{ data?: ApiGame[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, LANE.live, undefined, 0);
    if (!Array.isArray(data.data)) throw new Error("Unexpected response from /v1/games: data[] is missing");
    return data.data.flatMap((g) => (g.id > 0 && typeof g.playing === "number" ? [{ id: g.id, playing: g.playing, visits: g.visits ?? 0 }] : []));
  }

  async charts(): Promise<ChartList[]> {
    type Sort = { sortId?: string; sortDisplayName?: string; games?: ApiFound[] };
    const out: ChartList[] = [];
    let token = "";
    for (let page = 0; page < 10; page++) {
      const { data } = await this.http.json<{ sorts?: Sort[]; nextSortsPageToken?: string }>(
        `https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=${this.session}&device=all&country=all&sortsPageToken=${encodeURIComponent(token)}`, LANE.explore);
      for (const s of data.sorts ?? []) if (s.sortId && s.games?.length) out.push({ id: s.sortId, name: s.sortDisplayName ?? s.sortId, games: s.games.flatMap(found) });
      if (!data.nextSortsPageToken) break;
      token = data.nextSortsPageToken;
    }
    // L'elenco generale dà solo i primi 100. Top Earning continua fino a circa 500, e quelle posizioni servono alle stime.
    const earning = out.find((l) => l.id === "top-earning");
    if (earning) {
      const all = await this.wholeChart("top-earning").catch(() => []); // se manca, restano i primi 100
      if (all.length > earning.games.length) earning.games = all;
    }
    return out;
  }

  private async wholeChart(id: string): Promise<FoundGame[]> {
    const out = new Map<number, FoundGame>();
    let token = "";
    for (let page = 0; page < 10; page++) {
      const { data } = await this.http.json<{ games?: ApiFound[]; nextPageToken?: string }>(
        `https://apis.roblox.com/explore-api/v1/get-sort-content?sessionId=${this.session}&sortId=${id}&device=all&country=all&pageToken=${encodeURIComponent(token)}`, LANE.explore);
      for (const g of (data.games ?? []).flatMap(found)) if (!out.has(g.id)) out.set(g.id, g);
      if (!data.nextPageToken || !data.games?.length) break;
      token = data.nextPageToken;
    }
    return [...out.values()];
  }

  async gamesByCreator(type: "User" | "Group", id: number): Promise<FoundGame[]> {
    const out: FoundGame[] = [];
    let cursor = "";
    for (let page = 0; page < 10; page++) {
      const { data } = await this.http.json<ApiPage<{ id: number; name?: string; rootPlace?: { id?: number } }>>(
        `https://games.roblox.com/v2/${type === "User" ? `users/${id}/games` : `groups/${id}/gamesV2`}?accessFilter=2&limit=50&sortOrder=Desc&cursor=${encodeURIComponent(cursor)}`, LANE.creator);
      out.push(...(data.data ?? []).map((g) => ({ id: g.id, placeId: g.rootPlace?.id ?? null, name: g.name?.trim() ?? "" })));
      if (!data.nextPageCursor) break;
      cursor = data.nextPageCursor;
    }
    return out;
  }

  /**
   * I gruppi di cui l'utente è proprietario. Il rango non basta: dopo l'unificazione dei ruoli il proprietario
   * può avere un rango qualsiasi (visto 1 invece di 255 il 31 dicembre 2026), quindi si legge il proprietario del gruppo.
   */
  async ownedGroups(userId: number): Promise<number[]> {
    const { data } = await this.http.json<{ data?: { group: { id: number } }[] }>(
      `https://groups.roblox.com/v2/users/${userId}/groups/roles`, LANE.groups);
    const ids = [...new Set((data.data ?? []).map((g) => g.group.id))]; // con più ruoli un gruppo può tornare più volte
    const out: number[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await this.http.json<{ data?: { id: number; owner?: { id?: number; type?: string } | null }[] }>(
        `https://groups.roblox.com/v2/groups?groupIds=${ids.slice(i, i + 100).join(",")}`, LANE.groups);
      out.push(...(data.data ?? []).filter((g) => g.owner?.type === "User" && g.owner.id === userId).map((g) => g.id));
    }
    return out;
  }

  async search(query: string, pages = 1): Promise<FoundGame[]> {
    const out: FoundGame[] = [];
    let token = "";
    for (let i = 0; i < pages; i++) {
      const { data } = await this.http.json<{ searchResults?: { contentGroupType?: string; contents?: ApiFound[] }[]; nextPageToken?: string }>(
        `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(query)}&sessionId=${this.session}&pageType=all&pageToken=${encodeURIComponent(token)}`, LANE.search);
      const rows = (data.searchResults ?? []).filter((r) => r.contentGroupType === "Game").flatMap((r) => r.contents ?? []).flatMap(found);
      out.push(...rows);
      if (!data.nextPageToken || !rows.length) break;
      token = data.nextPageToken;
    }
    return out;
  }

  async placeToUniverse(placeId: number): Promise<number | null> {
    try {
      const { data } = await this.http.json<{ universeId: number | null }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, LANE.places);
      return data.universeId ?? null;
    } catch (e) {
      if (e instanceof HttpError && (e.status === 404 || e.status === 400)) return null;
      throw e;
    }
  }

  async passes(universeId: number): Promise<Pass[]> {
    return (await this.passItems(universeId, 1)).map((p) => [p.name, p.price]);
  }

  private async passItems(universeId: number, pages: number): Promise<StoreItem[]> {
    const out: StoreItem[] = [];
    let token = "";
    for (let page = 0; page < pages; page++) {
      const { data } = await this.http.json<{ gamePasses?: ApiPass[]; nextPageToken?: string | null }>(
        `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?passView=Full&pageSize=100${token && `&pageToken=${encodeURIComponent(token)}`}`, LANE.passes);
      for (const p of data.gamePasses ?? []) if (p.isForSale && (p.price ?? 0) > 0) out.push({ kind: "pass", id: p.id, name: p.displayName || p.name || "Pass", price: p.price!, createdAt: p.created ?? null });
      if (!data.nextPageToken || !data.gamePasses?.length) break;
      token = data.nextPageToken;
    }
    return out;
  }

  async items(universeId: number): Promise<StoreItem[]> {
    const out = await this.passItems(universeId, 10);
    let cursor = "";
    for (let page = 0; page < 20; page++) {
      const { data } = await this.http.json<{ developerProducts?: ApiProduct[]; nextPageCursor?: string | null }>(
        `https://apis.roblox.com/developer-products/v2/universes/${universeId}/developerproducts?limit=400&cursor=${encodeURIComponent(cursor)}`, LANE.products);
      // Un elenco mancante non è un elenco vuoto: scambiarli segnerebbe tutto come ritirato.
      if (!Array.isArray(data.developerProducts)) throw new Error("Unexpected response from the item list");
      for (const p of data.developerProducts) if (p.IsForSale && (p.PriceInRobux ?? 0) > 0)
        out.push({ kind: "product", id: p.DeveloperProductId ?? p.ProductId, name: p.DisplayName || p.Name || "Item", price: p.PriceInRobux!, createdAt: p.Created ?? null });
      if (!data.nextPageCursor) break;
      cursor = data.nextPageCursor;
    }
    return out;
  }

  async icons(ids: number[]): Promise<Map<number, string>> {
    const { data } = await this.http.json<{ data?: { targetId: number; state: string; imageUrl?: string }[] }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids.join(",")}&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false`, LANE.icons, undefined, 1);
    return new Map((data.data ?? []).flatMap((x) => (x.state === "Completed" && x.imageUrl ? [[x.targetId, x.imageUrl] as const] : [])));
  }
}
