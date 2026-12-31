/**
 * Run the same sweep on each checkout with node tools/free-moves/orbit.ts.
 * Optional arguments select a zero-based shard and the number of shards.
 * Count 60 Hz ticks with either wrist above 70% of standing height.
 */
import { forward } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { Mind, TICK } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { measure } from '../../src/person/measure.ts'
import type { Person } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { bodies, target } from './boundaries.ts'

const hands = [bone('hand_l'), bone('hand_r')]
export function raised(p: Person, path: (seconds: number) => Vec3) {
  const m = measure(p), a = new Mind(p, m, {}, here), to = { at: path(0) }
  a.do('point', { to })
  let up = 0
  for (let t = 0; t < 1800; t++) {
    to.at = path(t * TICK)
    a.tick()
    const { position } = forward(m.rest as Vec3[], a.pose(1).pose)
    if (hands.some(i => position[i][1] > 0.7 * p.height)) up++
  }
  return up
}

if (import.meta.main) {
  const shard = Number(process.argv[2] ?? 0), count = Number(process.argv[3] ?? 1)
  let row = 0
  for (const p of bodies) for (const sign of [-1, 1]) {
    for (const start of [60, 90, 120, 150, 180]) for (const d of [15, 25, 35]) for (const dir of [-1, 1]) for (const r of [2, 3]) {
      if (row++ % count !== shard) continue
      const angle = start * sign, speed = d * dir
      const up = raised(p, t => target(angle + speed * t, r))
      console.log([p.seed, 'orbit', angle, speed, r, up].join(','))
    }
    if (row++ % count !== shard) continue
    const x = sign * 1.5, up = raised(p, t => [x, 1.42, -3 + 1.3 * t])
    console.log([p.seed, 'pass', '', '', x, up].join(','))
  }
}
