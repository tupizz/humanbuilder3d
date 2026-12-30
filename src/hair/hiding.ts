// Which locks keep the skin under short and medium hair hidden while only the start of the list is drawn.
import { lerp, smoothstep, type V3 } from '../head/math.ts'
import { Column, COVER, isFlat, isRope, type Strand } from './strand.ts'

/** radians: a cell of the head as it is seen from its middle, some 4 mm of skin */
const SPOT = 0.045
const AROUND = Math.ceil((2 * Math.PI) / SPOT), DOWN = Math.ceil(Math.PI / SPOT)
/** metres from one place on a lock to the next at which it is asked what lies behind */
const STEP = 0.0022
/** how much wider than it is a lock stands while a third of them are drawn */
const STANDS = 1.6
/** how much firmer than its picture a lock is drawn */
const FIRM = 1.25
/** cells of skin for each triangle: once no lock hides more than that, the others come as they are */
const ENOUGH = 0.03
/** share of the triangles that go to locks as they come: they keep the outline and the look of the whole, and the others close what they leave open */
const EVEN = 0.3

/** The cells of the head that a lock lies over, and the share of each that it hides. */
function behind({ points: P, width, column, tip }: Strand, middle: V3): { cells: number[]; shares: number[] } {
  const over = new Map<number, number>(), straight = column <= Column.wisp
  let whole = 0
  for (let k = 3; k < P.length; k += 3) whole += Math.hypot(P[k] - P[k - 3], P[k + 1] - P[k - 2], P[k + 2] - P[k - 1])
  for (let k = 3, gone = 0; k < P.length; k += 3) {
    const ax = P[k - 3] - middle[0], ay = P[k - 2] - middle[1], az = P[k - 1] - middle[2], bx = P[k] - P[k - 3], by = P[k + 1] - P[k - 2], bz = P[k + 2] - P[k - 1], long = Math.hypot(bx, by, bz)
    // across the lock, as somebody sees it who looks at the middle of the head
    const sx = by * az - bz * ay, sy = bz * ax - bx * az, sz = bx * ay - by * ax, l = Math.hypot(sx, sy, sz) || 1, steps = Math.ceil(long / STEP)
    for (let t = 0; t < steps; t++) {
      const f = (t + 0.5) / steps, along = (gone + f * long) / whole
      // Where its hairs begin and end it is narrow, and lets more through.
      const wide = lerp(STANDS, 1 / STANDS, straight ? smoothstep(0.35, 0.9, along) : 0), root = straight ? Math.min(1, 0.25 + (0.75 * along * whole) / 0.009) : 1
      const half = width * wide * root * (1 - (1 - tip) * Math.max(0, 2 * along - 1) ** 1.5), places = Math.max(1, Math.ceil((2 * half) / STEP))
      for (let a = 0; a < places; a++) {
        const aside = (((a + 0.5) / places - 0.5) * 2 * half) / l, x = ax + bx * f + sx * aside, y = ay + by * f + sy * aside, z = az + bz * f + sz * aside, far = Math.hypot(x, y, z)
        // Rows from the crown down, each with as many cells as it has room for.
        const row = Math.floor(Math.acos(y / far) / SPOT), count = Math.max(1, Math.round(AROUND * Math.sin((row + 0.5) * SPOT))), cell = row * AROUND + (Math.floor((Math.atan2(x, z) / (2 * Math.PI) + 0.5) * count) % count)
        over.set(cell, (over.get(cell) ?? 0) + ((long / steps) * 2 * half) / places / (far * SPOT) ** 2)
      }
    }
    gone += long
  }
  const solid = Math.min(0.9, FIRM * COVER[column])
  return { cells: [...over.keys()], shares: Array.from(over.values(), (area) => Math.min(1, area) * solid) }
}

/**
 * When the turn of each lock comes, 0..1, by its place in `strands`: ropes, stubble and single hairs have none.
 * A share of them come by chance, and between those always the one that hides most of the skin that still shows, for the triangles it takes.
 * All by chance, the fifth that is drawn of somebody who stands a few metres away left dark slits as long as a finger, mostly where the hair runs apart; none by chance, it was a smooth cap.
 * `cost` is the number of triangles a lock takes.
 */
export function hiding(strands: Strand[], cost: (i: number) => number, middle: V3): Map<number, number> {
  const locks = strands.flatMap((s, i) => (s.column === Column.hair || s.column === Column.fringe || isFlat(s.column) || isRope(s.column) ? [] : [{ i, cost: cost(i), chance: (i * 0.6180339887) % 1, ...behind(s, middle) }]))
  type Lock = (typeof locks)[number]
  /** the share of each cell that still shows */
  const open = new Float32Array(AROUND * DOWN).fill(1), turns = new Map<number, number>()
  const worth = ({ cells, shares, cost }: Lock) => { let sum = 0; for (let n = 0; n < cells.length; n++) sum += open[cells[n]] * shares[n]; return sum / cost }
  let all = 0, even = 0
  const take = (lock: Lock) => {
    lock.cells.forEach((cell, n) => (open[cell] *= 1 - lock.shares[n]))
    turns.set(lock.i, turns.size / locks.length)
    all += lock.cost
  }
  // The best comes last. What a lock hides only gets less, so one that is still ahead of the next when it is counted again is the best.
  const line = locks.map((lock) => ({ lock, worth: worth(lock) })).sort((a, b) => a.worth - b.worth)
  for (const next of [...locks].sort((a, b) => a.chance - b.chance)) {
    while (even >= EVEN * all && line.length && line[line.length - 1].worth > ENOUGH) {
      const best = line.pop()!
      if (turns.has(best.lock.i)) continue
      best.worth = worth(best.lock)
      let low = 0, high = line.length
      while (low < high) { const m = (low + high) >> 1; if (line[m].worth <= best.worth) low = m + 1; else high = m }
      if (low === line.length) take(best.lock)
      else line.splice(low, 0, best)
    }
    if (turns.has(next.i)) continue
    take(next)
    even += next.cost
  }
  return turns
}
