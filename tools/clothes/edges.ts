/** How far a stitch departs from a cubic through its neighbours 10 and 20 mm away, by arc length. */
import { rings } from '../../src/clothes/cut.ts'
import type { Pattern } from '../../src/clothes/cut.ts'
import type { Layer } from '../../src/clothes/footwear.ts'
import { upperRows } from '../../src/clothes/footwear.ts'
import { LAST_SHAPE } from '../../src/body/shoe.ts'

export function deviation(p: Float32Array, loops: number[][], indices: Uint32Array) {
  const used = new Set(indices)
  let worst = 0
  for (const loop of loops) {
    const ring = loop.filter((v) => used.has(v))
    if (ring.length < 5) throw new Error('Missing garment edge')
    const xyz = (i: number, c: number) => p[3 * ring[(i + ring.length) % ring.length] + c]
    const ds = ring.map((_, i) => Math.hypot(...[0, 1, 2].map((c) => xyz(i + 1, c) - xyz(i, c))))
    for (let i = 0; i < ring.length; i++) {
      function at(distance: number, k: number) {
        const step = Math.sign(distance)
        let j = i, d = Math.abs(distance)
        for (let t = 0; t < ring.length; t++) {
          const length = ds[(Math.min(j, j + step) + ring.length) % ring.length]
          if (length > d) return xyz(j, k) + (xyz(j + step, k) - xyz(j, k)) * d / length
          d -= length
          j += step
        }
        throw new Error('Degenerate loop')
      }
      const miss = [0, 1, 2].map((k) => (4 * (at(-0.01, k) + at(0.01, k)) - at(-0.02, k) - at(0.02, k)) / 6 - xyz(i, k))
      worst = Math.max(worst, Math.hypot(...miss) * 1000)
    }
  }
  return worst
}

export function rim(l: Layer, sock: Pattern | undefined, boot: boolean) {
  if (l.slot === 'socks') return rings(sock!.corners)
  const n = LAST_SHAPE.ring, rows = upperRows(boot)
  return [0, l.positions.length / 6].flatMap((side) => [0, rows - 3].map((r) => Array.from({ length: n }, (_, i) => side + i * rows + r)))
}
