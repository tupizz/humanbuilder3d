// The textures of hair, drawn from our own strands when first needed: the lock atlas of the ribbons
// and the tiling grain of coils and stubble. Each comes with its own mip levels.
import { createRng, type Rng } from '../person/rng.ts'

export interface Mips { width: number; height: number; levels: { width: number; height: number; data: Uint8Array }[] }

function mips(width: number, height: number, data: Uint8Array): Mips {
  const levels = [{ width, height, data }]
  for (let w = width, h = height, from = data; w > 1 || h > 1; ) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1)
    const out = new Uint8Array(nw * nh * 4)
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        const at = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => (Math.min(h - 1, y * 2 + dy) * w + Math.min(w - 1, x * 2 + dx)) * 4)
        for (let k = 0; k < 4; k++) out[(y * nw + x) * 4 + k] = (at.reduce((s, i) => s + from[i + k], 0) + 2) >> 2
      }
    }
    levels.push({ width: nw, height: nh, data: out })
    ;[w, h, from] = [nw, nh, out]
  }
  return { width, height, levels }
}

export const ATLAS_COLUMNS = 8
const WIDE = 64, TALL = 1024

/** One column per kind of lock. Red is how much is covered, green how near the front, blue the strand's shade. */
export function lockAtlas(): Mips {
  const width = WIDE * ATLAS_COLUMNS
  const data = new Uint8Array(width * TALL * 4)
  const depth = new Float32Array(width * TALL)
  const random = createRng(1, 'hair.atlas')
  const paint = (column: number, row: number, x: number, half: number, z: number, shade: number) => {
    const from = Math.max(1, x - half), to = Math.min(WIDE - 1, x + half)
    for (let px = Math.floor(from); px < to; px++) {
      const cover = Math.min(to, px + 1) - Math.max(from, px)
      if (cover <= 0) continue
      const i = row * width + column * WIDE + px
      const before = data[i * 4] / 255
      if (z >= depth[i] || before < 0.5) {
        depth[i] = z
        data[i * 4 + 1] = z * 255
        data[i * 4 + 2] = shade * 255
      }
      data[i * 4] = Math.min(255, (before + cover * (1 - before)) * 255)
    }
  }
  const strand = (column: number, x0: number, x1: number, end: number, start: number, wave: number, turns: number, half: number) => {
    const z = random.next(), shade = random.next(), phase = random.range(0, 6.283)
    for (let row = Math.floor(start * TALL); row < end * TALL; row++) {
      const v = row / TALL
      const x = x0 + (x1 - x0) * v * v + wave * Math.sin(v * turns * 6.283 + phase)
      const taper = Math.min(1, (end - v) / 0.18)
      paint(column, row, x, half * (0.35 + 0.65 * taper), z, shade)
    }
  }
  // Straight locks: full, medium, thin and a few loose hairs. Strands close towards the tip in small bunches.
  const locks: [number, number, number, number][] = [[46, 0.82, 1.0, 1.3], [30, 0.68, 1.1, 1.5], [17, 0.55, 1.1, 1.2], [8, 0.4, 1.8, 0.9]]
  locks.forEach(([count, shortest, wave, half], column) => {
    const bunches = Array.from({ length: 5 }, () => random.range(10, 54))
    for (let i = 0; i < count; i++) {
      const x0 = 6 + random.next() * 52
      const bunch = bunches.reduce((a, b) => (Math.abs(b - x0) < Math.abs(a - x0) ? b : a))
      strand(column, x0, x0 + (bunch - x0) * random.next() * 0.9 + random.normal() * 2, shortest + (1 - shortest) * random.next(), 0, wave * (0.6 + random.next()), 1 + random.next() * 2, half)
    }
  })
  // One hair: solid across, soft at the edges.
  for (let row = 0; row < TALL; row++) paint(4, row, 32, 27, 0.8, 0.5)
  // A bundle of coils: each strand is a tight helix, seen from the side.
  for (const [column, count, spread, loop, half] of [[5, 15, 18, 9, 1.9], [6, 6, 20, 13, 1.3]]) {
    for (let i = 0; i < count; i++) {
      const centre = 32 + (random.next() - 0.5) * 2 * spread
      const r = loop * (0.6 + random.next() * 0.7), pitch = r * (2.2 + random.next()) * 4
      const end = 0.6 + 0.4 * random.next(), phase = random.range(0, 6.283), z = random.next(), shade = random.next()
      for (let step = 0; step < end * TALL * 3; step++) {
        const v = step / (TALL * 3)
        const a = (v * TALL * 6.283) / pitch + phase
        const row = Math.round(v * TALL + r * 3.2 * Math.cos(a))
        if (row >= 0 && row < TALL) paint(column, row, centre + r * Math.sin(a) + 5 * Math.sin(v * 9 + phase), half, z * 0.6 + 0.4 * (0.5 + 0.5 * Math.cos(a)), shade)
      }
    }
  }
  // A braid or loc: a closed core with a knotted surface and fuzz round it.
  for (let row = 0; row < TALL; row++) {
    const knot = Math.sin((row / TALL) * 6.283 * 38)
    paint(7, row, 32 + knot * 2, 22 + Math.abs(knot) * 3, 0.4, 0.5)
  }
  for (let i = 0; i < 260; i++) {
    const row = random.next() * (TALL - 60), x = 8 + random.next() * 48, lean = (random.next() < 0.5 ? -1 : 1) * (0.25 + random.next() * 0.4), z = 0.45 + random.next() * 0.55, shade = random.next()
    for (let k = 0; k < 50; k++) paint(7, Math.floor(row + k), x + lean * k * 0.7, 1.1, z, shade)
  }
  return mips(width, TALL, data)
}

const TILE = 256

function dot(data: Uint8Array, channel: number, x: number, y: number, r: number) {
  for (let py = Math.floor(y - r - 1); py <= y + r + 1; py++) {
    for (let px = Math.floor(x - r - 1); px <= x + r + 1; px++) {
      const cover = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(px + 0.5 - x, py + 0.5 - y)))
      const i = (((py % TILE) + TILE) % TILE) * TILE * 4 + (((px % TILE) + TILE) % TILE) * 4 + channel
      data[i] = Math.max(data[i], cover * 255)
    }
  }
}

function curlLoop(data: Uint8Array, random: Rng, size: number, thick: number, heights: number) {
  let x = random.next() * TILE, y = random.next() * TILE
  let angle = random.range(0, 6.283)
  const turn = (random.next() < 0.5 ? -1 : 1) / size
  const drift = random.range(0, 6.283)
  const length = size * 6.283 * (0.8 + random.next() * 1.4)
  for (let s = 0; s < length; s++) {
    angle += turn * (1 + 0.5 * Math.sin(s * 0.11))
    x += Math.cos(angle) + Math.cos(drift) * 0.35
    y += Math.sin(angle) + Math.sin(drift) * 0.35
    for (let k = 0; k < 4; k++) if (k < heights) dot(data, k, x, y, thick)
  }
}

/** A square of coils seen from above: channel k is what still stands at a quarter k of the height. */
export function coilGrain(): Mips {
  const data = new Uint8Array(TILE * TILE * 4)
  const random = createRng(2, 'hair.coil')
  for (let i = 0; i < 1500; i++) curlLoop(data, random, 5 + random.next() * 6, 1.05, 1 + Math.floor(random.next() ** 1.6 * 4))
  return mips(TILE, TILE, data)
}

/** Cut hair seen from above: short dashes, the higher channels sparser. */
export function stubbleGrain(): Mips {
  const data = new Uint8Array(TILE * TILE * 4)
  const random = createRng(3, 'hair.stubble')
  for (let i = 0; i < 2600; i++) {
    const x = random.next() * TILE, y = random.next() * TILE, a = 1.57 + random.normal() * 0.5, heights = 1 + Math.floor(random.next() * 4)
    for (let s = 0; s < 9; s++) for (let k = 0; k < heights; k++) dot(data, k, x + Math.cos(a) * s, y + Math.sin(a) * s, 1.15 - s * 0.07)
  }
  return mips(TILE, TILE, data)
}
