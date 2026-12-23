export interface Tile { x: number; y: number; w: number; h: number }
/** Mappa "squarified" (Bruls, Huizing e van Wijk): riquadri con area proporzionale al valore e il più possibile quadrati. Valori in ordine decrescente. */
export function treemap(values: number[], width: number, height: number): Tile[] {
  const total = values.reduce((a, b) => a + b, 0), out: Tile[] = [];
  if (!(total > 0) || width <= 0 || height <= 0) return out;
  const area = values.map((v) => (v / total) * width * height);
  let x = 0, y = 0, w = width, h = height, i = 0;
  const worst = (row: number[], sum: number, side: number) => Math.max((side * side * row[0]!) / (sum * sum), (sum * sum) / (side * side * row.at(-1)!));
  while (i < area.length) {
    const side = Math.min(w, h), row = [area[i]!];
    let sum = area[i]!;
    while (i + row.length < area.length) {
      const next = area[i + row.length]!;
      if (worst([...row, next], sum + next, side) > worst(row, sum, side)) break;
      row.push(next); sum += next;
    }
    const thick = sum / side;
    let at = 0;
    for (const a of row) {
      const len = a / thick;
      out.push(w >= h ? { x, y: y + at, w: thick, h: len } : { x: x + at, y, w: len, h: thick });
      at += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    i += row.length;
  }
  return out;
}
