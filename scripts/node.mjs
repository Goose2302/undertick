import { newer } from "./update.mjs";

/**
 * Node.js 26 fino alla 26.15.0 ha una falla critica in JSON.parse (CVE-2026-143945), che Undertick usa di continuo. La 22 e la 24 non ce l'hanno.
 * Fonte: https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability
 */
export const nodeWarning = (v) => v.startsWith("26.") && newer("26.15.1", v)
  ? `Your Node.js (${v}) has a serious security flaw. Install the latest LTS version from https://nodejs.org/en/download and start Undertick again. Your data stays where it is.` : null;
