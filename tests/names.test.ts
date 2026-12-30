import { expect, test } from "vitest";
import { against, commonWords, matchName, nameIndex, nameKey, nameVerdict, wordsOf, type Named } from "@/lib/names";
const keys = (s: string) => wordsOf(s).map((w) => w.key);
const game = (id: number, name: string, playing = 0, started = false): Named => ({ id, name, playing, started, hit: started && playing >= 1000 });

test("legge le parole senza etichette, emoji e apostrofi", () => {
  expect(keys("[🎄UPD] Steal a Brainrot! 🐟 (BETA)")).toEqual(["steal", "a", "brainrot"]);
  expect(keys("+1 Speed Don’t Fall")).toEqual(["+1", "speed", "dont", "fall"]);
  expect(keys("Animals Christmas Boss Bus")).toEqual(["animal", "christma", "boss", "bus"]);
  expect(keys("[RIVALS]")).toEqual(["rival"]); expect(keys("🎁🎁")).toEqual([]); expect(keys("Dig ⛏️ It")).toEqual(["dig", "it"]); expect(keys("ＦＩＳＨ คนใต้")).toEqual(["fish", "คนใต้"]);
});
test("la forma mostrata è quella scritta, apostrofo compreso", () => {
  expect(wordsOf("'Don’t' Dandy's")).toEqual([{ label: "don't", key: "dont" }, { label: "dandy's", key: "dandy" }]);
});
test("lo stesso nome resta tale con spazi, articoli, plurali ed emoji diversi", () => {
  for (const n of ["Steal A Brainrot", "StealBrainrot", "🔥 Steal the Brainrots [NEW]"]) expect(nameKey(n)).toBe("stealbrainrot");
  expect(nameKey("Brainrot Steal")).not.toBe("stealbrainrot"); expect(nameKey("Pet Simulator 2")).not.toBe(nameKey("Pet Simulator")); expect(nameKey("Fish It!")).not.toBe(nameKey("Fish")); expect(nameKey("The A")).toBe("thea"); expect(nameKey("!!")).toBe("");
});
test("trova chi ha il nome e chi gli somiglia, con le parole rare che pesano di più", () => {
  const filler = Array.from({ length: 200 }, (_, i) => game(100 + i, `Zeta${i} Simulator`));
  const ix = nameIndex([game(1, "Brookhaven RP", 9000), game(2, "Fish Simulator", 50), game(3, "[NEW] Fish Simulator", 700), ...filler]);
  expect(matchName(ix, "fish simulators")).toMatchObject({ same: [3, 2], sameTotal: 2, close: [], closeTotal: 0 });
  expect(matchName(ix, "Volcano Simulator").close).toEqual([]); // "simulator" da sola non basta
  const m = matchName(ix, "Fish Simulator World"); expect(m.sameTotal).toBe(0); expect(m.close).toEqual([3, 2]); expect(m.words.map((w) => [w.word, w.games])).toEqual([["fish", 2], ["simulator", 202], ["world", 0]]);
  expect(matchName(ix, "Simulators").words).toMatchObject([{ word: "simulators", games: 202 }]); // la parola resta come l'ha scritta chi cerca
  expect(matchName(ix, "🎁")).toMatchObject({ sameTotal: 0, closeTotal: 0, words: [] });
  expect(matchName(nameIndex([]), "Fish")).toMatchObject({ sameTotal: 0, closeTotal: 0 });
  expect(matchName(ix, "Fish Simulator", 1)).toMatchObject({ same: [3], sameTotal: 2 });
});
test("conta ogni gioco una volta per parola e solo quelli nuovi nella percentuale", () => {
  const ix = nameIndex([...Array.from({ length: 30 }, (_, i) => game(i + 1, i < 20 ? "Eggs eggs the 7" : "Egg x", i < 6 ? 2000 : 5, true)), game(99, "Egg", 1e6), game(98, "Rare", 5, true)]);
  expect([ix.started, ix.hits]).toEqual([31, 6]); expect(commonWords(ix)).toEqual([{ word: "eggs", games: 31, started: 30, hits: 6, top: [1, 2, 3] }]);
});
test("la differenza si segnala solo quando non è un caso", () => {
  const all = { started: 8000, hits: 1120 }; // 14%
  expect(against({ started: 271, hits: 73 }, all)).toBe("more"); expect(against({ started: 59, hits: 1 }, all)).toBe("fewer");
  expect(against({ started: 40, hits: 9 }, all)).toBe("usual"); expect(against({ started: 29, hits: 29 }, all)).toBeNull(); expect(against({ started: 30, hits: 0 }, { started: 0, hits: 0 })).toBeNull();
});
test("il giudizio guarda quanto è grande chi ha il nome", () => {
  const v = (sameTotal: number, biggestSame: number, closeTotal: number, biggestClose: number) => nameVerdict({ sameTotal, biggestSame, closeTotal, biggestClose }, 1000);
  expect(v(3, 1000, 0, 0).tone).toBe("bad"); expect(v(1, 5, 9, 9e5).title).toBe("One game already has this name"); expect(v(1200, 5, 0, 0).title).toBe("1,200 games already have this name");
  expect(v(0, 0, 2, 5000).title).toContain("close to a big game"); expect(v(0, 0, 2, 50).tone).toBe("good");
});
