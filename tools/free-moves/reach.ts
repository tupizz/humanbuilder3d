/** Compare the planned hand heights and elbow bends with the poses sent to the skin. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { bone } from '../../src/body/skeleton.ts'
import { directions } from './sight.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { deg, SIDES } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'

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
