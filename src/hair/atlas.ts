// The texture of the ribbons, baked from locks of our own strands when first needed, with its own mip levels.
// Red: how much hair covers. Green: how near the front of the lock. Blue: the shade of that hair. Alpha: its lean.
import { createRng, type Rng } from '../person/rng.ts'
import { Column } from './strand.ts'

export interface Mips { width: number; height: number; levels: { width: number; height: number; data: Uint8Array }[] }

export const ATLAS_COLUMNS = 18
const WIDE = 128, TALL = 512
/** samples per texel, across and along */
const SX = 3, SY = 2

/** Halves the texture until each column is one texel wide; colour is weighed by coverage, and columns never mix. */
function mips(width: number, height: number, data: Uint8Array): Mips {
  const levels = [{ width, height, data }]
  for (let w = width, h = height, from = data; w > ATLAS_COLUMNS; ) {
    const nw = w >> 1, nh = h >> 1
    const sx = w / nw, sy = h / nh
    const out = new Uint8Array(nw * nh * 4)
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let cover = 0, g = 0, b = 0, a = 0
      for (let dy = 0; dy < sy; dy++) for (let dx = 0; dx < sx; dx++) {
        const i = ((y * sy + dy) * w + x * sx + dx) * 4
        const c = from[i] + 0.5
        cover += from[i]; g += from[i + 1] * c; b += from[i + 2] * c; a += from[i + 3] * c
      }
      const n = sx * sy, o = (y * nw + x) * 4, sum = cover + 0.5 * n
      out[o] = cover / n + 0.5; out[o + 1] = g / sum + 0.5; out[o + 2] = b / sum + 0.5; out[o + 3] = a / sum + 0.5
    }
    levels.push({ width: nw, height: nh, data: out })
    ;[w, h, from] = [nw, nh, out]
  }
  return { width, height, levels }
}

/** A hair in a lock: x across (0..1), z towards the viewer (0..1), and where it is along the lock (0..1), all by its own parameter. */
interface Hair { at(t: number, out: Float32Array): void; samples: number; half: number; shade: number; /** no tip */ whole?: boolean }

function bake(out: Uint8Array, column: number, hairs: Hair[]) {
  const w = WIDE * SX, h = TALL * SY
  const z = new Float32Array(w * h), shade = new Uint8Array(w * h), lean = new Uint8Array(w * h)
  const p = new Float32Array(3), q = new Float32Array(3)
  for (const hair of hairs) {
    hair.at(0, p)
    for (let i = 1; i <= hair.samples; i++) {
      hair.at(i / hair.samples, q)
      const dx = (q[0] - p[0]) * w, dy = (q[2] - p[2]) * h
      const slope = Math.atan2(dx / SX, Math.abs(dy) / SY + 1e-6) / Math.PI + 0.5
      const row = Math.floor(q[2] * h)
      const half = hair.half * w * (hair.whole ? 1 : Math.min(1, (1 - i / hair.samples) * 6 + 0.25))
      // A strand running across is thin along the column instead.
      const flat = Math.abs(dx) > Math.abs(dy) * (SX / SY)
      const rows = flat ? Math.max(1, Math.round(half * (SY / SX))) : 0
      for (let r = row - rows; r <= row + rows; r++) {
        if (r < 0 || r >= h) continue
        for (let x = Math.max(2, Math.round(q[0] * w - half)); x <= Math.min(w - 3, Math.round(q[0] * w + half)); x++) {
          const k = r * w + x
          // round, so its middle stands in front
          const near = q[1] * 0.9 + 0.08 + 0.02 * (1 - Math.abs(x - q[0] * w) / (half + 1))
          if (near <= z[k]) continue
          z[k] = near
          shade[k] = hair.shade * 255
          lean[k] = Math.max(0, Math.min(1, slope)) * 255
        }
      }
      p.set(q)
    }
  }
  for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) {
    let n = 0, near = 0, s = 0, l = 0
    for (let dy = 0; dy < SY; dy++) for (let dx = 0; dx < SX; dx++) {
      const k = (y * SY + dy) * w + x * SX + dx
      if (z[k] === 0) continue
      n++; near += z[k]; s += shade[k]; l += lean[k]
    }
    const o = (y * WIDE * ATLAS_COLUMNS + column * WIDE + x) * 4
    out[o] = (n / (SX * SY)) * 255
    out[o + 1] = n ? (near / n) * 255 : 60
    out[o + 2] = n ? s / n : 128
    out[o + 3] = n ? l / n : 128
  }
}

/** Straight lock: hairs side by side in depth, closing on a few small bunches towards the tip, each ending on its own. */
function lock(random: Rng, count: number, half: number, shortest: number, wander: number): Hair[] {
  const bunches = Array.from({ length: 4 }, () => [0.2 + random.next() * 0.6, random.next()])
  return Array.from({ length: count }, () => {
    const x0 = 0.05 + random.next() * 0.9, z = random.next()
    const bunch = bunches.reduce((a, b) => (Math.abs(b[0] - x0) < Math.abs(a[0] - x0) ? b : a))
    const pull = random.next() * 0.55, end = shortest + (1 - shortest) * random.next(), phase = random.range(0, 6.283), turns = 1 + random.next() * 2.5
    const w = wander * random.normal()
    return {
      samples: Math.ceil(TALL * SY * end), half, shade: random.next(),
      at(t, out) {
        const v = t * end, c = v * v * pull
        out[0] = x0 + (bunch[0] - x0) * c + w * Math.sin(v * turns * 6.283 + phase) * Math.min(1, v * 4)
        out[1] = z
        out[2] = v
      },
    }
  })
}

/** Tight coils: helices of a few millimetres, seen from the side. The column stands for 6 by 40 mm. */
function coils(random: Rng, count: number, spread: number): Hair[] {
  return Array.from({ length: count }, () => {
    const centre = 0.5 + (random.next() - 0.5) * spread, z = random.next()
    const radius = 0.13 + random.next() * 0.14, turns = 7 + random.next() * 6, end = 0.55 + 0.45 * random.next()
    const phase = random.range(0, 6.283), hand = random.next() < 0.5 ? -1 : 1, sway = random.normal() * 0.09, bob = 0.6 + random.next()
    return {
      samples: 2600, half: 0.0085, shade: random.next(),
      at(t, out) {
        const a = t * end * turns * 6.283 + phase, r = radius * Math.min(1, t * 8 + 0.2)
        out[0] = centre + hand * r * Math.sin(a) + sway * Math.sin(t * 7 * bob + phase)
        out[1] = 0.5 * z + 0.25 + 0.25 * Math.cos(a)
        out[2] = t * end + ((r * 6) / 40) * 0.8 * Math.cos(a + 0.6)
      },
    }
  })
}

/** A curl: every hair winds on its own, most of them nearly in step, so that it shows threads and gaps and never a flat band. Stands for 10 by 50 mm and repeats. */
function curl(random: Rng, count: number): Hair[] {
  return Array.from({ length: count }, () => {
    const phase = random.normal() * 1.15, radius = 0.17 + 0.2 * random.next(), x0 = 0.5 + random.normal() * 0.05, bob = random.range(0, 6.283), z = random.next()
    return {
      whole: true, samples: 2200, half: 0.0065, shade: random.next(),
      at(t, out) {
        const a = t * 6.283 * 2 + phase + 0.7 * Math.sin(t * 6.283 + bob)
        out[0] = x0 + radius * Math.sin(a) + 0.05 * Math.sin(t * 6.283)
        out[1] = 0.3 + 0.28 * Math.cos(a) + 0.4 * z
        out[2] = t * 0.9999
      },
    }
  })
}

/** A spring of hair: five bunches that wind side by side, in front on the way down to the right and behind on the way back, and a few hairs that wind on their own. Stands for two turns and repeats; `hand` -1 winds the other way. */
function ringlet(random: Rng, count: number, hand: number): Hair[] {
  const bunches = Array.from({ length: 5 }, (_, i) => ({ beside: (i - 2) * 0.36 + random.range(-0.06, 0.06), radius: 0.33 + 0.05 * random.next(), shade: random.next(), phase: random.range(0, 6.283) }))
  return Array.from({ length: count }, (_, i) => {
    const bunch = bunches[i % 5], alone = random.next() < 0.12
    const beside = bunch.beside + (alone ? 0.3 : 0.1) * random.normal(), radius = bunch.radius + (alone ? 0.06 : 0.018) * random.normal(), z = random.next(), bob = random.range(0, 6.283)
    return {
      whole: true, samples: 3000, half: alone ? 0.0045 : 0.006, shade: 0.6 * bunch.shade + 0.4 * random.next(),
      at(t, out) {
        const a = t * 6.283 * 2 + 0.55 * beside + 0.13 * Math.sin(t * 6.283 + bunch.phase) + 0.08 * Math.sin(t * 12.566 + bob)
        out[0] = 0.5 + hand * Math.max(-0.47, Math.min(0.47, 0.92 * radius * Math.sin(a) + 0.13 * beside))
        out[1] = 0.57 + 0.28 * Math.cos(a) + 0.15 * z
        out[2] = t * 0.9999
      },
    }
  })
}

/** Cut hair a few millimetres long: many roots all along the ribbon, nearly parallel. The column stands for 5 by 10 mm. */
function clipped(random: Rng, count: number): Hair[] {
  return Array.from({ length: count }, () => {
    const x0 = 0.05 + random.next() * 0.9, from = random.next() * 0.78 - 0.08, long = Math.min(0.97 - from, 0.3 + random.next() * 0.25), lean = random.normal() * 0.09, z = random.next()
    return {
      samples: 900, half: 0.0085, shade: random.next(),
      at(t, out) {
        out[0] = x0 + lean * t + lean * 0.5 * t * t
        out[1] = z * 0.7 + 0.3 * t
        out[2] = from + long * t
      },
    }
  })
}

/** The edge of hair that is combed back: fine hairs with bare skin between them, in small bunches, their roots scattered over half the ribbon and thinning out to its sides. Stands for 7 by 22 mm. */
function fringe(random: Rng, count: number): Hair[] {
  const bunches = Array.from({ length: 8 }, (_, i) => [0.08 + (0.84 * (i + random.next())) / 8, random.next() * 0.45])
  return Array.from({ length: count }, (_, i) => {
    const [middle, start] = bunches[i % bunches.length], x0 = Math.max(0.03, Math.min(0.97, middle + random.normal() * 0.035)), from = Math.max(0, start + random.normal() * 0.1), long = (0.97 - from) * (0.45 + 0.55 * random.next()), lean = random.normal() * 0.09, bend = random.normal() * 0.05
    return {
      samples: 1100, half: 0.0055, shade: random.next(),
      at(t, out) {
        out[0] = x0 + lean * t + bend * t * t
        out[1] = 0.3 + (0.6 * i) / count
        out[2] = from + long * t
      },
    }
  })
}

/** A few hairs of a beard: they start scattered, close to thin bunches and end one bunch after another, with gaps between them all the way, so the patch has no outline of its own. Stands for 4 by 20 mm. */
function whiskers(random: Rng, count: number): Hair[] {
  const bunches = Array.from({ length: 6 }, (_, i) => ({ x: 0.1 + (0.8 * (i + 0.15 + 0.7 * random.next())) / 6, from: 0.02 + random.next() * 0.22, to: 0.6 + random.next() * 0.37, lean: random.normal() * 0.05, bend: random.normal() * 0.05, z: random.next(), shade: random.next() }))
  return Array.from({ length: count }, (_, i) => {
    const b = bunches[i % bunches.length], off = random.normal() * 0.04, from = b.from + random.next() * 0.16, to = b.to - random.next() ** 2 * 0.25, z = random.next(), own = 0.65 * b.shade + 0.35 * random.next()
    return {
      samples: 1000, half: 0.0065, shade: own,
      at(t, out) {
        const v = from + (to - from) * t
        out[0] = Math.max(0.03, Math.min(0.97, b.x + off * (1 - 0.8 * v) + b.lean * v + b.bend * v * v))
        out[1] = 0.32 + 0.4 * b.z + 0.28 * z
        out[2] = v
      },
    }
  })
}

/** Hair of one or two millimetres, with no border to the patch: the stubs thin out towards all its sides. Stands for 10 by 10 mm. */
function stubble(random: Rng, count: number): Hair[] {
  return Array.from({ length: count }, () => {
    const x0 = 0.5 + (random.next() + random.next() - 1) * 0.47, from = 0.44 + (random.next() + random.next() - 1) * 0.44, long = 0.05 + random.next() * 0.07, lean = random.normal() * 0.025
    return {
      samples: 160, half: 0.005, shade: random.next(),
      at(t, out) {
        out[0] = x0 + lean * t
        out[1] = 0.6 + 0.3 * t
        out[2] = from + long * t
      },
    }
  })
}

/** Three strands plaited, each of many hairs. Stands for 7 by 80 mm and repeats without a seam. */
function braid(random: Rng, count: number): Hair[] {
  return Array.from({ length: count }, (_, i) => {
    const phase = ((i % 3) * 2 * Math.PI) / 3, across = (random.next() - 0.5) * 0.3, deep = random.next()
    return {
      whole: true, samples: 3000, half: 0.011, shade: random.next(),
      at(t, out) {
        const a = t * 6.283 * 7 + phase
        out[0] = 0.5 + 0.24 * Math.sin(a) + across * (0.6 + 0.4 * Math.abs(Math.cos(a)))
        // The strand coming over the middle lies in front.
        out[1] = 0.42 + 0.35 * Math.sin(2 * a) + 0.18 * deep * (1 - Math.abs(across) * 5)
        out[2] = t * 0.9999
      },
    }
  })
}

/** A loc: hair matted to felt that runs along it in no order, thicker here and thinner there, with short ends standing off. Stands for 8 by 90 mm and repeats. */
function loc(random: Rng, count: number): Hair[] {
  return Array.from({ length: count }, (_, i) => {
    const loose = i % 5 === 0, phase = random.range(0, 6.283), r = 0.36 * Math.sqrt(random.next()), hand = random.next() < 0.5 ? 1 : -1, from = random.next() * 0.93
    const own = random.range(0, 6.283), other = random.range(0, 6.283), slow = 1 + Math.floor(random.next() * 3), quick = 4 + Math.floor(random.next() * 6)
    return {
      whole: !loose, samples: loose ? 300 : 2600, half: loose ? 0.006 : 0.012, shade: 0.3 + 0.4 * random.next(),
      at(t, out) {
        const a = phase + 0.8 * Math.sin(t * 6.283 * slow + own) + 0.35 * Math.sin(t * 6.283 * quick + other)
        const thick = 0.95 + 0.11 * Math.sin(t * 6.283 * 2 + 1) + 0.09 * Math.sin(t * 6.283 * 5) + 0.06 * Math.sin(t * 6.283 * 9 + 2)
        out[0] = loose ? 0.5 + hand * (0.3 + 0.14 * t) : 0.5 + r * thick * Math.sin(a) + 0.03 * Math.sin(t * 6.283 * 3)
        out[1] = loose ? 0.2 : 0.45 + r * 1.4 * Math.cos(a)
        out[2] = loose ? from + 0.025 * t : t * 0.9999
      },
    }
  })
}

/** Hair twisted round itself, with a few short ends standing off. Stands for 7 by 80 mm and repeats. */
function twist(random: Rng, count: number): Hair[] {
  return Array.from({ length: count }, (_, i) => {
    const loose = i % 9 === 0, phase = random.range(0, 6.283), r = 0.1 + 0.26 * Math.sqrt(random.next()), hand = random.next() < 0.5 ? 1 : -1, from = random.next() * 0.93, own = random.range(0, 6.283)
    return {
      whole: !loose, samples: loose ? 300 : 2600, half: loose ? 0.006 : 0.014, shade: random.next(),
      at(t, out) {
        const a = t * 6.283 * 4 + phase + 0.5 * Math.sin(t * 6.283 * 3 + own)
        const thick = 1 + 0.1 * Math.sin(t * 6.283 * 5) + 0.07 * Math.sin(t * 6.283 * 8 + 2)
        out[0] = loose ? 0.5 + hand * (0.32 + 0.12 * t) : 0.5 + r * thick * Math.sin(a) + 0.025 * Math.sin(t * 6.283 * 3)
        out[1] = loose ? 0.2 : 0.4 + r * 1.55 * Math.cos(a)
        out[2] = loose ? from + 0.03 * t : t * 0.9999
      },
    }
  })
}

export function lockAtlas(): Mips {
  const data = new Uint8Array(WIDE * ATLAS_COLUMNS * TALL * 4)
  const random = createRng(1, 'hair.atlas')
  bake(data, Column.full, lock(random, 58, 0.011, 0.72, 0.012))
  bake(data, Column.lock, lock(random, 34, 0.011, 0.55, 0.014))
  bake(data, Column.thin, lock(random, 20, 0.011, 0.35, 0.018))
  bake(data, Column.wisp, lock(random, 9, 0.01, 0.35, 0.03))
  bake(data, Column.hair, [{ samples: TALL * SY, half: 0.42, shade: 0.5, at: (t, out) => ((out[0] = 0.5), (out[1] = 0.8), (out[2] = t)) }])
  bake(data, Column.coil, coils(random, 18, 0.45))
  bake(data, Column.frizz, coils(random, 6, 0.45))
  bake(data, Column.clipped, clipped(random, 46))
  bake(data, Column.stubble, stubble(random, 80))
  bake(data, Column.sparse, stubble(random, 24))
  bake(data, Column.braid, braid(random, 90))
  bake(data, Column.loc, loc(random, 170))
  bake(data, Column.twist, twist(random, 130))
  bake(data, Column.curl, curl(random, 40))
  bake(data, Column.ringlet, ringlet(random, 95, 1))
  bake(data, Column.mirrored, ringlet(random, 95, -1))
  bake(data, Column.fringe, fringe(random, 24))
  bake(data, Column.whisker, whiskers(random, 42))
  return mips(WIDE * ATLAS_COLUMNS, TALL, data)
}
