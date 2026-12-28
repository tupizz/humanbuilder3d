/** The same person in fewer triangles: every point goes over to one of its neighbours that stays, so nothing else about the person changes. */

/** The four surfaces of a person, each with its own points. */
export const SHEETS = ['body', 'head', 'shirt', 'trousers'] as const
export type Sheet = (typeof SHEETS)[number]
/** For each point the point it goes over to; a point that stays goes to itself. */
export type Onto = Record<Sheet, Uint16Array>

/** The triangles that are left of a list when its points go over; `kept` gets the place of each of them in the list. */
export function thinned(indices: ArrayLike<number>, onto: Uint16Array, kept?: number[]): Uint32Array {
  const out: number[] = [], seen = new Set<number>()
  for (let i = 0; i < indices.length; i += 3) {
    const a = onto[indices[i]], b = onto[indices[i + 1]], c = onto[indices[i + 2]]
    if (a === b || b === c || c === a) continue
    // two triangles that lay side by side may come to lie on each other
    const low = Math.min(a, b, c), [p, q] = low === a ? [b, c] : low === b ? [c, a] : [a, b], key = (low * 65536 + p) * 65536 + q
    if (seen.has(key)) continue
    seen.add(key)
    out.push(a, b, c)
    kept?.push(i / 3)
  }
  return Uint32Array.from(out)
}
