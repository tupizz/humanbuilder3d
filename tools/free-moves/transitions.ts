/** node tools/free-moves/transitions.ts > out/tracking.json
 * Adjacent 60 Hz samples of the pose shown by the viewer, including its head controller.
 * Wrist translation in cm, world neck/head and local phalanx rotation in degrees. */
import { copied, forward } from '../../src/body/pose.ts'
import type { Quat } from '../../src/body/quat.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import { Mind, TICK } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'
import { distance, type Vec3 } from '../../src/person/vec.ts'
import { viewer } from './sight.ts'

export const seeds = [3, 7, 11, 19]
export const digits = BONES.flatMap((n, i) => /^(thumb|index|middle|ring|pinky)_/.test(n) ? [i] : [])
export const angle = (a: Quat, b: Quat) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, x, j) => s + x * b[j], 0)))) / deg
export const arc = (a: number, r = 3): Vec3 => [r * Math.sin(a), 1.42, r * Math.cos(a)]
const lengths = { orbit: 840, pass: 480, reverse: 480, walk: 540, box: 420, switch: 420, crouch: 420 }
export type Scene = keyof typeof lengths
export const box = { size: [0.32, 0.24, 0.28], mass: 3 } as const
export function scene(name: Scene, seed: number, gap = 0.8) {
  const person = createPerson(seed), m = measure(person), rest = m.rest as Vec3[], mind = new Mind(person, m, {}, here)
  const see = viewer({ rest, person }), to = { at: arc(0) }
  const tick = (i: number, passer?: Vec3) => {
    if (name === 'orbit' || name === 'pass' || name === 'reverse') {
      if (name === 'orbit') to.at = arc(Math.min(1, Math.max(0, (i - 90) / 600)) * 2 * Math.PI)
      if (name === 'pass') to.at = passer ?? [gap, 1.42, 3 - 1.3 * Math.max(0, i - 60) * TICK]
      if (name === 'reverse') to.at = arc((i < 32 ? 149 : i < 125 ? -124 : 21) * deg)
      if (!i) mind.do('point', { to })
    } else if (name === 'switch') {
      if (!i) mind.do('point', { to: [-1, 1.5, 3] })
      if (i === 119) mind.do('wave', { speed: 1.35 })
      if (i === 233) mind.do('talk', {})
    } else if (name === 'crouch') {
      if (!i) mind.do('crouch', {})
      if (i === 195) mind.do('wave', {})
    } else {
      if (!i) mind.do('walk', name === 'walk' ? { to: [0, 0, 4] } : { speed: 1.35 })
      if (i === 105 && name === 'box') mind.do('take', { thing: box })
      if (i === 115) mind.do('wave', {})
    }
    mind.tick()
    const pose = see(copied(mind.pose(1).pose), mind.pointing && mind.inside(to.at))
    return { pose, target: to.at, world: forward(rest, pose) }
  }
  return { tick, mind, count: lengths[name] }
}
export function measureScene(name: Scene, seed: number, gap?: number) {
  const { tick, mind, count } = scene(name, seed, gap)
  let last: ReturnType<typeof tick> | undefined, facing = 0, turn = 0, hand = 0, neck = 0, head = 0, finger = 0, high = 0
  let lowest = Infinity, held = false
  for (let i = 0; i < count; i++) {
    const now = tick(i), { position, rotation } = now.world
    if (last) {
      for (const k of ['hand_r', 'hand_l'].map(bone)) hand = Math.max(hand, distance(position[k], last.world.position[k]) * 100)
      for (const k of ['neck_01', 'neck_02'].map(bone)) neck = Math.max(neck, angle(rotation[k], last.world.rotation[k]))
      head = Math.max(head, angle(rotation[bone('head')], last.world.rotation[bone('head')]))
      for (const k of digits) finger = Math.max(finger, angle(now.pose.rotations[k], last.pose.rotations[k]))
    }
    if (i > count - 90) high = Math.max(high, position[bone('hand_l')][1], position[bone('hand_r')][1])
    lowest = Math.min(lowest, position[bone('pelvis')][1])
    held ||= !!mind.has
    turn += wrap(mind.facing - facing)
    facing = mind.facing
    last = now
  }
  return { name, seed, gap, hand, neck, head, finger, turn: turn / deg, high: high / mind.person.height, lowest, held, z: mind.at[2], speed: mind.speed }
}
export function series(name: Scene) {
  return seeds.flatMap(seed => (name === 'pass' ? [0.6, -0.9, 1.25] : [undefined]).map(gap => measureScene(name, seed, gap)))
}
if (import.meta.main) console.log(JSON.stringify((Object.keys(lengths) as Scene[]).flatMap(series)))
