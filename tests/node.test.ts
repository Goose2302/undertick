import { expect, test } from "vitest";
import { nodeWarning } from "../scripts/node.mjs";

test("avvisa solo per le versioni di Node.js 26 con la falla di JSON.parse", () => {
  for (const v of ["26.0.0", "26.9.1", "26.15.0"]) expect(nodeWarning(v)).toContain(v);
  for (const v of ["20.9.0", "22.24.0", "24.24.0", "26.15.1", "26.16.0", "28.0.0"]) expect(nodeWarning(v)).toBeNull();
});
