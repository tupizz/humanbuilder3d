/** Measure the rays from both eyes including the gaze overlay used by the viewer. */
import { writeFileSync } from 'node:fs'
import { forward } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { inverse, rotate } from '../../src/body/quat.ts'
import { createGaze, turned } from '../../src/head/gaze.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { add, dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { turnHead } from '../../src/viewer/person/presence.ts'
import { sample } from './check.ts'

/** First sample different from an idle control, at 60 Hz. Frame zero is the first tick of the order. */
export function onsets() {
  return sample.map(p => {
    const rig = createRig(measure(p)), { rest } = rig, pivot = rest[bone('head')]
    const face = { eyes: [rest[bone('eye_l')], rest[bone('eye_r')]] as const, pivot }
    const make = () => createGaze(p.seed, face, Math.max(0, p.age - 40) / 40)
    const gaze = make(), restGaze = make(), one = move(rig, p, here), still = move(rig, p, here)
    one.command({ action: 'point', to: () => [3, pivot[1], 4] })
    let eye = Infinity, head = Infinity, arm = Infinity
    for (let i = 0; i < 42; i++) {
      const a = gaze.advance(1 / 60, { finger: [3, pivot[1], 4] }), b = restGaze.advance(1 / 60, {})
      if (Math.abs(a.eyes[0].yaw - b.eyes[0].yaw) > 0.5) eye = Math.min(eye, i)
      if (Math.abs(a.head.yaw - b.head.yaw) > 0.2) head = Math.min(head, i)
      const delta = one.advance(1 / 60).angles.l!.arm!.flex! - still.advance(1 / 60).angles.l!.arm!.flex!
      if (Math.abs(delta) > 0.003) arm = Math.min(arm, i)
    }
    return { seed: p.seed, eye, head, arm }
  })
}

export function tracking() {
  const results = []
  const head = bone('head'), eyes = [bone('eye_l'), bone('eye_r')]
  for (const p of sample) for (const sign of [-1, 1]) {
    const rig = createRig(measure(p)), { rest } = rig, pivot = rest[head]
    const gaze = createGaze(p.seed, { pivot, eyes: [rest[eyes[0]], rest[eyes[1]]] }, Math.max(0, p.age - 40) / 40)
    const one = move(rig, p, here), to: Vec3 = [sign * 2.6, 1.6, 4]
    one.command({ action: 'point', to: () => to })
    let error = 0, tick = 0, turn = 0, advance = 0
    for (let i = 0; i < 240; i++) {
      if (i > 95 && i < 180) to[1] -= 0.01
      const { pose, world, angles } = one.advance(1 / 60)
      const finger = add(pivot, rotate(inverse(world.rotation[head]), sub(to, world.position[head])))
      const look = gaze.advance(1 / 60, { finger })
      if (i < 72) continue
      const shown = forward(rest, { ...pose, rotations: turnHead(pose.rotations, look.head) })
      for (const [j, k] of eyes.entries()) {
        const ray = rotate(shown.rotation[head], turned([0, 0, 1], look.eyes[j]))
        const angle = Math.acos(Math.min(1, dot(ray, normalize(sub(to, shown.position[k]))))) / deg
        if (!Number.isFinite(angle)) throw new Error('Invalid gaze direction')
        if (angle > error) { error = angle; tick = i }
      }
      if (i === 90) {
        turn = angles.spine!.twist! / deg
        const s = sign === 1 ? 'l' : 'r', from = bone('clavicle_' + s), joint = bone('upperarm_' + s)
        advance = (rotate(inverse(world.rotation[bone('spine_03')]), sub(world.position[joint], world.position[from]))[2] - (rest[joint][2] - rest[from][2])) * 1000
      }
    }
    results.push({ seed: p.seed, sign, error, tick, turn, advance })
  }
  return results
}
if (import.meta.main) {
  const result = tracking()
  writeFileSync('out/pr/onsets.json', JSON.stringify(onsets()))
  writeFileSync('out/pr/tracking.json', JSON.stringify(result))
  console.log('Maximum eye error', Math.max(...result.map(r => r.error)))
}
