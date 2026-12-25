import { afterEach, expect, test, vi } from "vitest";
import { assertSameOrigin } from "@/server/api";

const post = (headers: Record<string, string>) => () => assertSameOrigin(new Request("http://127.0.0.1:3000/api/track", { method: "POST", headers: { "content-type": "application/json", ...headers } }));
afterEach(() => vi.unstubAllEnvs());

test("sul PC le scritture passano solo da un indirizzo locale", () => {
  vi.stubEnv("DATABASE_URL", "");
  for (const host of ["127.0.0.1:3000", "localhost:3010", "[::1]:3000", "localhost"]) expect(post({ host, "sec-fetch-site": "same-origin" })).not.toThrow();
  for (const host of ["evil.example:3000", "127.0.0.1.evil.example", "localhost.evil.example:3000", ""]) expect(post({ host, "sec-fetch-site": "same-origin" })).toThrow("not allowed");
});
test("su un server vale il suo dominio", () => {
  vi.stubEnv("DATABASE_URL", "postgres://x");
  expect(post({ host: "undertick.example", "sec-fetch-site": "same-origin" })).not.toThrow();
});
test("rifiuta gli altri siti e ciò che non è JSON", () => {
  vi.stubEnv("DATABASE_URL", "");
  expect(post({ host: "127.0.0.1:3000", "sec-fetch-site": "cross-site" })).toThrow("not allowed");
  expect(post({ host: "127.0.0.1:3000", "content-type": "text/plain" })).toThrow("not allowed");
});
