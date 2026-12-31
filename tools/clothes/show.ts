import { BACKDROP } from '../../src/render/light.ts'
import type { Character } from '../../src/character/character.ts'
import { People } from '../../src/three/people.ts'
import { createStudio } from '../../src/three/studio.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'

export interface Shot { who: Character[]; aim: [number, number, number]; wide: number; angle?: number; level?: 0 | 1 | 2; space?: number }
BACKDROP.middle = '#e7eaed'
BACKDROP.corner = '#b7c3cc'
const canvas = document.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: location.search === '?gl' })
const { renderer, scene } = studio, draw = renderer.getAnimationLoop()!
await renderer.setAnimationLoop(null)
scene.environmentIntensity *= 1.65
const people = await People.create({ renderer })
scene.add(people.object)
const stage = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE
let last = ''
async function show({ who, aim, wide, angle = 8, level, space = 0.74 }: Shot) {
  if (last !== JSON.stringify(who)) {
    for (const human of people.humans.values()) people.remove(human)
    for (const [i, c] of who.entries()) {
      const human = await people.add(c, { at: [space * (i - (who.length - 1) / 2), 0, 0] })
      await human.ready
    }
    last = JSON.stringify(who)
    people.step(1 / 60)
  }
  for (const c of who) stage[c.person.seed].level.fixed = level
  studio.look(aim, wide, angle)
  draw(performance.now())
  draw(performance.now() + 16)
  return { levels: who.map((c) => stage[c.person.seed].level.now), image: canvas.toDataURL() }
}
declare global { interface Window { show: typeof show } }
window.show = show
