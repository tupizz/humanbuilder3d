/** Taubin smoothing: takes the ripples of ray casting out without shrinking the form. */
export function neighbours(quads: number[][], count: number): Uint32Array[] {
  const sets = Array.from({ length: count }, () => new Set<number>())
  for (const q of quads) {
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length]
      sets[a].add(b)
      sets[b].add(a)
    }
  }
  return sets.map((s) => Uint32Array.from(s))
}

/** `amount` per vertex, 0 keeps it still. */
export function smooth(positions: Float32Array, near: Uint32Array[], amount: Float32Array, rounds: number): void {
  const next = new Float32Array(positions.length)
  for (let round = 0; round < rounds * 2; round++) {
    const step = round % 2 === 0 ? 0.55 : -0.57
    next.set(positions)
    for (let i = 0; i < near.length; i++) {
      if (!amount[i]) continue
      for (let c = 0; c < 3; c++) {
        let sum = 0
        for (const j of near[i]) sum += positions[j * 3 + c]
        next[i * 3 + c] += step * amount[i] * (sum / near[i].length - positions[i * 3 + c])
      }
    }
    positions.set(next)
  }
}
