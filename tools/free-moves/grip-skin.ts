/** node tools/free-moves/grip-skin.ts capture out/before
 * Repeat on the new revision with out/after, then run with compare out/before out/after.
 * Both runs start facing +Z. Measure the deformed skin against the six faces, in mm.
 * A vertex test cannot detect crossings between vertices or between ticks. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { copied, type Pose } from '../../src/body/pose.ts'
import { inverse, rotate, type Quat } from '../../src/body/quat.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import type { Held } from '../../src/human/act.ts'
import { handFrame, PALM } from '../../src/motion/real/hand.ts'
import { SIDES } from '../../src/motion/real/legs.ts'
import { createRig } from '../../src/motion/solver.ts'
import { add, distance, scale, sub, type Vec3 } from '../../src/person/vec.ts'
import { figure, type Figure } from '../preview/subjects/learned.ts'
import { cycle, loads, order, subjects } from './grip.ts'

// Skin positions are Float32 in metres. Near 2 m a single step along
// one axis is 0.00024 mm. Allow one such step on each of the three axes.
const precision = Math.sqrt(3) * 1000 * 2 ** -22

export interface Sample { phase: string; i: number; pose: Pose; box?: Held }
export function read(dir: string, name: string): Sample[] {
  return JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'))
}

function fingers({ joined: { skinIndex, skinWeight } }: Figure) {
  const groups = new Map<string, number[]>()
  for (let j = 0; j < skinIndex.length; j += 4) {
    let best = j
    for (let i = j + 1; i < j + 4; i++) if (skinWeight[i] > skinWeight[best]) best = i
    const [digit, joint, side] = BONES[skinIndex[best]].split('_')
    if (!['thumb', 'index', 'middle', 'ring', 'pinky'].includes(digit) || joint === 'metacarpal') continue
    const name = digit + '_' + side
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(3 * j / 4)
  }
  if (groups.size !== 10) throw Error('Missing finger skin')
  return groups
}

function inspect(f: Figure, samples: Sample[], holding: string[]) {
  const own = fingers(f), rig = createRig(f.measures)
  const palms = SIDES.map(s => {
    const { d, u, palm } = handFrame(rig, s)
    return { s, k: bone('hand_' + s), offset: scale(sub(scale(d, 0.62), scale(u, PALM)), palm) }
  })
  const depth = Object.fromEntries([...own.keys()].map(k => [k, 0]))
  const arrives: Record<string, number> = {}, leaves: Record<string, number> = {}
  const firm: Vec3[] = []
  const held = samples.findLast(s => s.phase === 'take')!
  const at = (skin: Float32Array, v: number): Vec3 => [skin[v], skin[v + 1], skin[v + 2]]
  for (const frame of samples) {
    const { pose, box, phase, i } = frame
    if (!box) continue
    const { world, positions } = f.pose(pose), { size } = box.thing, back = inverse(box.turn as Quat)
    const gap = (p: Vec3) => {
      const [x, y, z] = rotate(back, sub(p, box.at as Vec3))
      return 1000 * Math.max(Math.abs(x) - size[0] / 2, Math.abs(y) - size[1] / 2, Math.abs(z) - size[2] / 2)
    }
    for (const [name, vertices] of own) {
      for (const v of vertices) depth[name] = Math.max(depth[name], -gap(at(positions, v)))
      if (frame === held && holding.includes(name.at(-1)!)) for (const v of vertices) firm.push(at(positions, v))
    }
    for (const { s, k, offset } of palms) {
      const p = add(world.position[k], rotate(world.rotation[k], offset))
      // Same 12 mm band as the carry checks. A tin is pinched from above.
      if (gap(p) > (size[0] < 0.1 ? 35 : 12)) continue
      if (phase === 'take') arrives[s] ??= i
      if (phase === 'put') leaves[s] = i
    }
  }
  if (!firm.length) throw Error('Missing firm grip')
  return { depth, arrives, leaves, firm }
}

if (import.meta.main) {
  const [, , mode, dir, other] = process.argv
  if (mode === 'capture') mkdirSync(dir, { recursive: true })
  else if (mode !== 'compare') throw Error('Choose capture or compare')
  for (const s of subjects) {
    const f = mode === 'compare' ? figure(s.person) : undefined
    for (const load of [...loads, 'direct'] as const) {
      const name = `${s.person.seed}-${load}`, how = order(s, load)
      if (!f) {
        const samples: Sample[] = []
        cycle(s.person, how, load !== 'direct', (mind, pose, phase, i) => {
          const h = mind.has
          samples.push({ phase, i, pose: copied(pose), box: h && { ...h, at: mind.inside(h.at) } })
        })
        writeFileSync(`${dir}/${name}.json`, JSON.stringify(samples))
        continue
      }
      const holding = how.side ? [how.side[0]] : [...SIDES]
      const reaching = load === 'tin' ? holding : SIDES
      const [before, after] = [dir, other].map(d => inspect(f, read(d, name), holding))
      const mm = Math.max(...before.firm.map((v, i) => 1000 * distance(v, after.firm[i])))
      const { depth, arrives, leaves } = before
      const deeper = Math.max(...Object.keys(depth).map(k => after.depth[k] - depth[k]))
      const ticks = Math.max(...reaching.flatMap(s => [
        Math.abs(arrives[s] - after.arrives[s]), Math.abs(leaves[s] - after.leaves[s]),
      ]))
      if (!(deeper <= precision && mm <= precision && ticks <= 2)) process.exitCode = 1
      console.log(JSON.stringify({ name, mm, deeper, ticks, depth: [depth, after.depth], arrives: [arrives, after.arrives], leaves: [leaves, after.leaves] }))
    }
  }
}
