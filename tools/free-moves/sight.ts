/** Check the pointing line on the deformed skin, after the viewer turns the head.
 * node tools/free-moves/sight.ts before|after */
import { writeFileSync } from 'node:fs'
import { forward, type Pose } from '../../src/body/pose.ts'
import { inverse, mul, rotate, rx, ry } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createGaze } from '../../src/head/gaze.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { deg, type Side } from '../../src/motion/real/legs.ts'
import { createRig } from '../../src/motion/solver.ts'
import { add, distance, dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { turnHead } from '../../src/viewer/person/presence.ts'
import { figure, type Figure } from '../preview/subjects/learned.ts'
import { sample } from './check.ts'
import { quantile } from './pointing.ts'

const at = (p: Float32Array, v: number) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]] as Vec3
const head = bone('head')
export const angle = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, dot(normalize(a), normalize(b)))) / deg

/** The most distant vertex owned by the distal phalanx, as in body/learned.test.ts. */
export function fingertip({ joined, rest }: Figure, side: Side) {
  const k = bone('index_03_' + side)
  let vertex = -1, length = 0
  for (let v = 0; v < joined.positions.length / 3; v++) {
    if (joined.skinIndex[v * 4] !== k || joined.skinWeight[v * 4] < 0.9) continue
    const d = distance(at(joined.positions, v), rest[k])
    if (d > length) { length = d; vertex = v }
  }
  if (vertex < 0) throw Error('No fingertip')
  return (positions: Float32Array) => at(positions, vertex)
}

export function viewer({ rest, person }: Pick<Figure, 'rest' | 'person'>) {
  const pivot = rest[head]
  const gaze = createGaze(person.seed, { pivot, eyes: [rest[bone('eye_l')], rest[bone('eye_r')]] }, Math.max(0, person.age - 40) / 40)
  return (pose: Pose, to?: Vec3) => {
    const { position, rotation } = forward(rest, pose)
    const finger = to && add(pivot, rotate(inverse(rotation[head]), sub(to, position[head])))
    const look = gaze.advance(1 / 60, { finger })
    const rotations = turnHead(pose.rotations, look.head)
    for (const [j, e] of look.eyes.entries()) rotations[bone(j ? 'eye_r' : 'eye_l')] = mul(ry(e.yaw * deg), rx(-e.pitch * deg))
    return { rotations, translation: pose.translation }
  }
}

export function pointing(f: Figure, side: Side, target: Vec3) {
  const p = f.person, one = move(createRig(f.measures), p, here), see = viewer(f), read = fingertip(f, side)
  one.command({ action: 'point', to: () => target })
  return (ticks: number) => {
    let pose: Pose
    for (let i = 0; i < ticks; i++) pose = see(one.advance(1 / 60).pose, target)
    const { positions, world } = f.pose(pose!)
    const joint = (name: string) => world.position[bone(name + '_' + side)]
    const tip = read(positions), eye = joint('eye'), before = one.current.world.position[bone('eye_' + side)]
    const arm = one.current.angles[side]!.arm!
    return {
      seed: p.seed, x: target[0], y: target[1], z: target[2],
      angle: angle(sub(tip, eye), sub(target, eye)), raw: angle(sub(tip, before), sub(target, before)),
      axis: angle(sub(joint('index_03'), joint('index_01')), sub(target, tip)),
      room: distance(target, eye) - distance(tip, eye), elbow: arm.elbow! / deg,
      wrist: (arm.wrist ?? 0) / deg, deviation: (arm.deviation ?? 0) / deg, pronation: (arm.pronation ?? 0) / deg,
    }
  }
}

export function directions() {
  return sample.flatMap(person => {
    const f = figure(person)
    return [-2.3, 2.3].flatMap(x => [0.6, 1.5, 2.4].map(y => pointing(f, x < 0 ? 'r' : 'l', [x, y, 4])(90)))
  })
}

export const scenes: [number, Vec3][] = [[0, [-1.5, 1.4, 4]], [11, [2.3, 2.4, 4]], [14, [-3.8, 0.6, 3]], [23, [2.3, 1.55, 4]]]
function record(index: number, target: Vec3) {
  const p = sample[index], f = figure(p), see = viewer(f), mind = new Mind(p, f.measures, {}, here)
  return Array.from({ length: 240 }, (_, i) => {
    if (i === 24) mind.do('point', { to: target })
    if (i === 162) mind.do('stop', {})
    mind.tick()
    return structuredClone(see(mind.pose(1).pose, mind.pointing ? mind.inside(target) : undefined))
  })
}

if (import.meta.main) {
  const tag = process.argv[2] ?? 'trial'
  if (tag !== 'trial') scenes.forEach(([i, target]) => writeFileSync('out/' + tag + i + '.json', JSON.stringify(record(i, target))))
  const rows = directions()
  writeFileSync('out/pr/' + tag + '.json', JSON.stringify(rows))
  for (const key of ['angle', 'raw', 'axis', 'elbow', 'wrist', 'deviation', 'pronation'] as const)
    console.log(key, [0, 0.1, 0.5, 0.9, 1].map(q => +quantile(rows.map(r => r[key]), q).toFixed(3)))
  console.log(rows.reduce((a, b) => a.angle > b.angle ? a : b))
}
