import type { CatalogSource } from "./types.ts";
import { RobloxSource } from "./roblox.ts";

const g = globalThis as unknown as { __undertickSource?: CatalogSource };
export const getSource = (): CatalogSource => (g.__undertickSource ??= new RobloxSource());
