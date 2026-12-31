/** Compare the planned hand heights and elbow bends with the poses sent to the skin. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { bone } from '../../src/body/skeleton.ts'
import { dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { deg, SIDES } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'

export function directions() {
  const points = []
  for (const p of sample) {
    const rig = createRig(measure(p))
    for (const x of [-2.3, 2.3]) for (const y of [0.6, 1.5, 2.4]) {
      const to: Vec3 = [x, y, 4], one = move(rig, p, here), side = x < 0 ? 'r' : 'l'
      one.command({ action: 'point', to: () => to })
      for (let i = 0; i < 90; i++) one.advance(1 / 60)
      const at = one.current.world.position
      const tip = at[bone('index_03_' + side)], knuckle = at[bone('index_01_' + side)]
      const angle = Math.acos(Math.min(1, dot(normalize(sub(tip, knuckle)), normalize(sub(to, tip))))) / deg
      if (!Number.isFinite(angle)) throw new Error('Undefined finger direction')
      points.push({ seed: p.seed, x, y, angle, elbow: one.current.angles[side]!.arm!.elbow! / deg })
    }
  }
  return points
}

if (import.meta.main) {
  const points = directions(), hands = []
  for (const p of sample) for (const name of ['small', 'broad', 'talk']) {
    const one = move(createRig(measure(p)), p, here)
    one.command(name === 'talk' ? { action: 'talk' } : { action: 'wave', width: name === 'small' ? 0 : 1 })
    let top = 0, peak = 0, tick = 0, elbow = 0
    for (let i = 1; i <= 246; i++) {
      const f = one.advance(1 / 60)
      for (const side of SIDES) {
        if (name !== 'talk' && side === 'l') continue
        const raised = f.world.position[bone('hand_' + side)][1] / p.height, bend = f.angles[side]!.arm!.elbow! / deg
        if (raised > top) { top = raised; tick = i; elbow = bend }
        peak = Math.max(peak, bend)
      }
    }
    hands.push({ seed: p.seed, name, top, tick, peak, elbow })
  }
  mkdirSync('out/pr', { recursive: true })
  writeFileSync('out/pr/reach.json', JSON.stringify({ hands, points }))
}
