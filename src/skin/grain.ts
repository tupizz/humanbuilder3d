// The grain of skin as two small tiles that repeat without a seam, drawn once from a fixed seed.
// Slopes are stored instead of heights, so far away the grain averages out to smooth skin and never flickers.
import { createRng } from '../person/rng.ts'

export const GRAIN = 512 // texels along a tile
/** What one tile covers, metres. */
export const FINE_TILE = 0.022, COARSE_TILE = 0.07

const wrap = (i: number) => i & (GRAIN - 1)
const at = (h: Float32Array, x: number, y: number) => h[wrap(y) * GRAIN + wrap(x)]

/** Pores: pits of uneven size and strength, millimetres deep. */
function pores(): Float32Array {
  const random = createRng(1, 'skin.pores')
  const h = new Float32Array(GRAIN * GRAIN), cells = 26, cell = GRAIN / cells, mm = GRAIN / (FINE_TILE * 1000)
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const x = (i + 0.5 + (j % 2) * 0.5 + 0.75 * (random.next() - 0.5)) * cell, y = (j + 0.5 + 0.75 * (random.next() - 0.5)) * cell
    const size = (0.1 + 0.13 * random.next() ** 1.6) * mm, deep = (0.02 + 0.055 * random.next()) * (size / (0.17 * mm))
    const turn = random.next() * Math.PI, long = 1 + 0.5 * random.next(), c = Math.cos(turn), s = Math.sin(turn), reach = Math.ceil(size * 3.2)
    for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) {
      const px = Math.floor(x) + u, py = Math.floor(y) + v, dx = px - x, dy = py - y
      const r = Math.hypot((dx * c + dy * s) / long, dy * c - dx * s) / size
      // a pit with a faint swelling round it
      h[wrap(py) * GRAIN + wrap(px)] -= deep * (Math.exp(-r * r * 1.4) - 0.16 * Math.exp(-((r - 1.9) ** 2) * 2.2))
    }
  }
  return h
}

/** The net of fine furrows between the pores: borders of small uneven cells, drawn out sideways. */
function furrows(): Float32Array {
  const random = createRng(2, 'skin.furrows')
  const wide = 22, high = 34, h = new Float32Array(GRAIN * GRAIN), place = Array.from({ length: wide * high }, () => [random.next(), random.next(), 0.5 + 0.5 * random.next()])
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const u = (x / GRAIN) * wide, v = (y / GRAIN) * high, i = Math.floor(u), j = Math.floor(v)
    let first = 9, second = 9, strength = 1
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const [px, py, k] = place[((j + b + high) % high) * wide + ((i + a + wide) % wide)]
      const d = Math.hypot(i + a + px - u, j + b + py - v)
      if (d < first) (second = first), (first = d), (strength = k)
      else if (d < second) second = d
    }
    h[y * GRAIN + x] = -0.022 * strength * Math.exp(-(((second - first) / 0.16) ** 2))
  }
  return h
}

/** Smooth noise that repeats: `waves` lumps along the tile, with finer ones on top. */
function lumps(stream: string, waves: number, octaves: number): Float32Array {
  const h = new Float32Array(GRAIN * GRAIN)
  for (let o = 0, n = waves, strength = 1; o < octaves; o++, n *= 2, strength *= 0.55) {
    const random = createRng(3 + o, stream), values = Float32Array.from({ length: n * n }, () => random.next() * 2 - 1)
    const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
    for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
      const u = (x / GRAIN) * n, v = (y / GRAIN) * n, i = Math.floor(u), j = Math.floor(v), s = soft(u - i), t = soft(v - j)
      const p = (a: number, b: number) => values[((j + b) % n) * n + ((i + a) % n)]
      h[y * GRAIN + x] += strength * ((p(0, 0) * (1 - s) + p(1, 0) * s) * (1 - t) + (p(0, 1) * (1 - s) + p(1, 1) * s) * t)
    }
  }
  return h
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 127 + 128)))

/** fine: slopes of the pores and of the furrows. coarse: slopes of the unevenness, blotches of colour, share of a pore. */
export function skinGrain(): { fine: Uint8Array<ArrayBuffer>; coarse: Uint8Array<ArrayBuffer> } {
  const pore = pores(), furrow = furrows(), uneven = lumps('skin.uneven', 18, 3), blotch = lumps('skin.blotch', 9, 4)
  const fine = new Uint8Array(GRAIN * GRAIN * 4), coarse = new Uint8Array(GRAIN * GRAIN * 4)
  const step = (2 * FINE_TILE * 1000) / GRAIN, wide = (2 * COARSE_TILE * 1000) / GRAIN
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const o = (y * GRAIN + x) * 4
    const slope = (h: Float32Array, over: number): [number, number] => [(at(h, x + 1, y) - at(h, x - 1, y)) / over, (at(h, x, y + 1) - at(h, x, y - 1)) / over]
    const [a, b] = slope(pore, step), [c, d] = slope(furrow, step), [e, f] = slope(uneven, wide)
    fine.set([byte(a), byte(b), byte(c), byte(d)], o)
    coarse.set([byte(e * 0.6), byte(f * 0.6), byte(blotch[o / 4] * 0.6), byte(-pore[o / 4] * 12)], o)
  }
  return { fine, coarse }
}
