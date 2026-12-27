/** Moves vertices along the skin without changing its shape: the hems ride on vertices, and the forms slid them down. */

/**
 * `lift` says how far up each vertex goes. Every row takes the values of the place on the skin where the vertex arrives,
 * which keeps its direction from the middle of the trunk, or of its leg when it is below `fork`. `body` is false for triangles
 * that are not trunk or legs.
 */
export function settle(rows: Float32Array[], average: Float32Array, triangles: ArrayLike<number>, lift: Float32Array, fork: number, leg: number, body: (triangle: number) => boolean): Float32Array[] {
  const moved = Array.from(lift.keys()).filter((v) => Math.abs(lift[v]) > 1e-6), high = Math.max(...moved.map((v) => average[v * 3 + 1])) + 0.06, low = Math.min(...moved.map((v) => average[v * 3 + 1])) - 0.06
  const near: number[] = []
  for (let t = 0; t < triangles.length; t += 3) if (body(t / 3) && [0, 1, 2].some((k) => average[triangles[t + k] * 3 + 1] > low && average[triangles[t + k] * 3 + 1] < high)) near.push(t)
  const out = rows.map((row) => row.slice())
  for (const v of moved) {
    const [x, y, z] = average.subarray(v * 3, v * 3 + 3), middle = y < fork ? Math.sign(x) * leg : 0, far = Math.hypot(x - middle, z), dx = (x - middle) / far, dz = z / far
    let best: { at: number[]; share: number[]; off: number } | undefined
    for (const t of near) {
      // the triangle seen along the ray: across it and up, with the ray's own height as zero
      const at = [0, 1, 2].map((k) => triangles[t + k]), q = at.map((i) => [(average[i * 3] - middle) * dz - average[i * 3 + 2] * dx, average[i * 3 + 1] - y - lift[v]])
      const whole = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])
      if (Math.abs(whole) < 1e-12) continue
      const share = [0, 1, 2].map((k) => (q[(k + 1) % 3][0] * q[(k + 2) % 3][1] - q[(k + 2) % 3][0] * q[(k + 1) % 3][1]) / whole)
      if (share.some((s) => s < -1e-6)) continue
      const off = Math.abs(share.reduce((sum, s, k) => sum + s * ((average[at[k] * 3] - middle) * dx + average[at[k] * 3 + 2] * dz), 0) - far)
      if (!best || off < best.off) best = { at, share, off }
    }
    if (best && best.off < 0.04) rows.forEach((row, r) => [0, 1, 2].forEach((k) => (out[r][v * 3 + k] = best!.share.reduce((sum, s, i) => sum + s * row[best!.at[i] * 3 + k], 0))))
  }
  return out
}
