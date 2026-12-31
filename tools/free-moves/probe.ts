/**
 * Maximum depth along the lateral axis, mm. The first surface on either side of a hand
 * vertex must face out. This excludes the space between two legs and open cloth edges.
 * It is a vertex test, so a triangle cutting another between vertices can escape it.
 */
export function through(hand: Float32Array, vertices: number[], cloth: Float32Array, panels: Uint32Array) {
  const count = vertices.length
  if (!count) throw new Error('No hand vertices')
  const left = new Float64Array(count).fill(Infinity), right = left.slice()
  let low = Infinity, high = -Infinity, near = Infinity, far = -Infinity
  for (const vertex of vertices) {
    const k = vertex * 3
    low = Math.min(low, hand[k + 1])
    high = Math.max(high, hand[k + 1])
    near = Math.min(near, hand[k + 2])
    far = Math.max(far, hand[k + 2])
  }
  for (let j = 0; j < panels.length; j += 3) {
    const a = panels[j] * 3, b = panels[j + 1] * 3, c = panels[j + 2] * 3
    const y = cloth[a + 1], by = cloth[b + 1], cy = cloth[c + 1]
    const top = Math.max(y, by, cy), bottom = Math.min(y, by, cy)
    if (top < low || bottom > high) continue
    const z = cloth[a + 2], bz = cloth[b + 2], cz = cloth[c + 2]
    const front = Math.max(z, bz, cz), back = Math.min(z, bz, cz)
    if (front < near || back > far) continue
    const det = (by - y) * (cz - z) - (cy - y) * (bz - z)
    if (Math.abs(det) < 1e-13) continue
    for (let i = 0; i < count; i++) {
      const k = vertices[i] * 3, h = hand[k + 1], d = hand[k + 2]
      if (h < bottom || h > top || d < back || d > front) continue
      const u = ((h - y) * (cz - z) - (d - z) * (cy - y)) / det
      const v = ((by - y) * (d - z) - (bz - z) * (h - y)) / det
      if (u < 0 || v < 0 || u + v > 1) continue
      const dx = cloth[a] + u * (cloth[b] - cloth[a]) + v * (cloth[c] - cloth[a]) - hand[k]
      const first = dx < 0 ? left : right
      if (Math.abs(dx) < Math.abs(first[i])) first[i] = det > 0 ? dx : -dx
    }
  }
  let worst = 0
  for (let i = 0; i < count; i++) if (Number.isFinite(left[i] + right[i])) worst = Math.max(worst, Math.min(left[i], right[i]))
  return worst * 1000
}
