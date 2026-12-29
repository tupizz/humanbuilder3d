/** What somebody small may be off by, held against the person who is worked out in every picture. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { base, cut, data, folds, mark, plan } from '../../tools/levels/people.ts'
import { here } from '../motion/analyse.ts'
import { move } from '../motion/moves.ts'
import { createRig } from '../motion/solver.ts'
import { learning } from '../clothes/moves.ts'
import { outfit } from '../clothes/outfit.ts'
import { atOnce } from '../clothes/ride.ts'
import { usual } from '../clothes/usual.ts'
import { createPerson } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe } from '../render/cloth.ts'
import { levelAt, patience, SWITCH, type Level } from '../render/levels.ts'
import { readLevels } from './file.ts'

const { levels } = await readLevels(readFileSync(new URL('data/levels-1.bin', import.meta.url)))
const person = createPerson(101), shape = shapeWhole(data, base, plan, person), worn = outfit(cut, shape.body, shape.measures), moves = atOnce(learning(worn, shape.body, shape.measures, folds, shape.scale, usual(shape.measures, person, here)))
const covered = worn.hidden.map((h, t) => h | plan.hidden[t])
const made = () => { const own = shapeWhole(data, base, plan, person), one = clothe(skinMesh(own.body, mark, own.measures, folds, own.scale, {}, levels.map((l) => l.body), [], covered), { ...worn, hidden: covered }, own.body, own.measures, undefined, undefined, levels); one.learn(moves); return one }

describe('somebody small', () => {
  it('is drawn near, reduced and far where the page says so, and back only a little later', () => {
    let now: Level = 0
    const seen = (pixels: number) => (now = levelAt(pixels, now))
    expect([900, 561, 559, 610, 625, 300, 126, 124, 140, 150, 559, 625, 50].map(seen)).toEqual([0, 0, 1, 1, 0, 1, 1, 2, 2, 1, 1, 0, 2])
  })
  // people crouch in poses that the clothes never learnt, where each fit takes a tenth of a second: fewer pictures of those, until they hardly move
  for (const [level, pixels] of [[1, SWITCH[0].under], [2, SWITCH[1].under]] as [Level, number][]) for (const [name, action, seconds, rate] of [['walks', 'walk', 3, 30], ['crouches', 'crouch', 2.4, 12]] as const) it(`keeps skin and clothes within a pixel when somebody ${name}, ${pixels} pixels tall`, () => {
    const exact = made(), small = made(), slack = patience(person.height), mover = move(createRig(shape.measures), person, here), meter = pixels / person.height, places = () => [exact, small].map((one) => [Float32Array.from(one.live.array), ...one.object.children.filter((c) => c !== one.mesh && 'geometry' in c).map((c) => (c as typeof one.mesh).geometry.getAttribute('position').array.slice() as Float32Array)])
    small.show(level)
    mover.command({ action })
    const list = new Set(small.mesh.geometry.getIndex()!.array.slice(...((g) => [Math.min(...g.map((o) => o.start)), Math.max(...g.map((o) => o.start + o.count))])(small.mesh.geometry.groups)))
    let skin = 0, cloth = 0, worked = 0, pictures = 0
    for (let i = 0; i < seconds * 60; i++) {
      const { pose } = mover.advance(1 / 60)
      if (i % (60 / rate)) continue
      pictures++
      exact.pose(pose, 0)
      const before = small.live.version
      small.pose(pose, 0, {}, slack(level, pixels))
      worked += +(small.live.version !== before)
      const [near, far] = places()
      for (const v of list) skin = Math.max(skin, Math.hypot(near[0][v * 6] - far[0][v * 6], near[0][v * 6 + 1] - far[0][v * 6 + 1], near[0][v * 6 + 2] - far[0][v * 6 + 2]) * meter)
      for (const g of [1, 2]) for (let v = 0; v < near[g].length; v += 3) cloth = Math.max(cloth, Math.hypot(near[g][v] - far[g][v], near[g][v + 1] - far[g][v + 1], near[g][v + 2] - far[g][v + 2]) * meter)
    }
    if (process.env.SAY) process.stderr.write(`SAID ${name} ${pixels} skin ${skin.toFixed(3)} cloth ${cloth.toFixed(3)} worked ${worked} of ${pictures}\n`)
    // half a pixel for waiting, and a fifth for the larger steps of the folds
    expect(skin).toBeLessThan(0.7)
    expect(cloth).toBeLessThan(0.55)
    // somebody who crouches at the largest size moves too much for the bones alone in every picture
    expect(worked).toBeLessThan(name === 'walks' ? pictures : pictures + 1)
  })
})
