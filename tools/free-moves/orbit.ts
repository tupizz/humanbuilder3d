/**
 * Run the same sweep on each checkout with node tools/free-moves/orbit.ts.
 * Optional arguments select a zero-based shard and the number of shards.
 * Concatenate the shards for each revision. To compare them in seconds:
 * node tools/free-moves/orbit.ts compare base.csv before.csv now.csv > out/pr/orbit.csv
 * Count 60 Hz ticks with either wrist above 70% of standing height.
 */
import { readFileSync } from 'node:fs'
import { forward } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { Mind, TICK } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg } from '../../src/motion/real/legs.ts'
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

function* trials() {
  for (const p of bodies) for (const sign of [-1, 1]) {
    for (const start of [60, 90, 120, 150, 180]) for (const d of [15, 25, 35]) for (const dir of [-1, 1]) for (const r of [2, 3]) {
      const angle = start * sign, speed = d * dir
      yield { id: [p.seed, 'orbit', angle, speed, r].join(','), run: () => raised(p, t => target(angle + speed * t, r)) }
    }
    const x = sign * 1.5
    yield { id: [p.seed, 'pass', '', '', x].join(','), run: () => raised(p, t => [x, 1.42, -3 + 1.3 * t]) }
    // The exact walking speed and path used for the side-by-side pictures.
    yield { id: [p.seed, 'orbit', sign * 180, sign * 1.3 / (3 * deg), 3].join(','),
      run: () => raised(p, t => target(sign * (180 + t * 1.3 / (3 * deg)))) }
  }
}

function compare(files: string[]) {
  const tables = files.map(path => {
    const rows = new Map<string, number>()
    for (const row of readFileSync(path, 'utf8').trim().split('\n')) {
      const end = row.lastIndexOf(','), id = row.slice(0, end), ticks = Number(row.slice(end + 1))
      if (rows.has(id) || !Number.isInteger(ticks) || ticks < 0 || ticks > 1800) throw Error('Invalid row ' + row)
      rows.set(id, ticks)
    }
    return rows
  })
  console.log('seed,path,start_deg,angular_speed_deg_s,radius_or_pass_x_m,e521db9e_s,49b057f9_s,now_s,delta_vs_e521db9e_s')
  for (const { id } of trials()) {
    const [base, before, now] = tables.map(rows => rows.get(id))
    if (base === undefined || before === undefined || now === undefined) throw Error('Missing trial ' + id)
    console.log([id, ...[base, before, now, now - base].map(t => (t * TICK).toFixed(4))].join(','))
    if (base - now > 30) process.exitCode = 1
  }
}

if (import.meta.main) {
  if (process.argv[2] === 'compare') compare(process.argv.slice(3))
  else {
    const shard = Number(process.argv[2] ?? 0), count = Number(process.argv[3] ?? 1)
    let row = 0
    for (const { id, run } of trials()) if (row++ % count === shard) console.log(id + ',' + run())
  }
}
