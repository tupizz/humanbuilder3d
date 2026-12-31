import { grounded, POSES } from '../../src/body/poses.ts'
import type { Pose } from '../../src/body/pose.ts'
import { BACKDROP } from '../../src/render/light.ts'
import type { Character } from '../../src/character/character.ts'
import { People } from '../../src/three/people.ts'
import { createStudio } from '../../src/three/studio.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'

export interface Shot { reverse?: number; who: Character[]; aim: [number, number, number]; wide: number; angle?: number; level?: 0 | 1 | 2; space?: number; distance?: number; pose?: Pose | Pose[] | 'nod' | 'turn' }
BACKDROP.middle = '#e7eaed'
BACKDROP.corner = '#b7c3cc'
const canvas = document.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: location.search === '?gl' })
const { renderer, scene } = studio, draw = renderer.getAnimationLoop()!
await renderer.setAnimationLoop(null)
scene.environmentIntensity *= 1.65
const people = await People.create({ renderer })
scene.add(people.object)
const stage = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE
let last = '', posed = false
async function show({ reverse, who, aim, wide, angle = 8, level, space = 0.74, pose, distance }: Shot) {
  const key = JSON.stringify([who, space])
  if (last !== key || (posed && !pose)) {
    for (const human of people.humans.values()) people.remove(human)
    for (const [i, c] of who.entries()) {
      const human = await people.add(c, { at: [space * (i - (who.length - 1) / 2), 0, 0] })
      await human.ready
    }
    last = key
    people.step(1 / 60)
  }
  for (const c of who) stage[c.person.seed].level.fixed = level
  if (pose) {
    for (const [i, actor] of [...people.humans.values()].entries()) {
      const person = stage[actor.character.person.seed]
      const rotations = typeof pose === 'string' ? grounded(person.built.whole.measures, {
        ...POSES.stand, neck: { flex: pose === 'nod' ? 0.35 : 0, twist: 0.28 }, head: { flex: pose === 'nod' ? 0.25 : 0, twist: 0.31 },
      }) : Array.isArray(pose) ? pose[i] : pose
      const mind = (actor as unknown as { mind: { pose: () => unknown } }).mind
      mind.pose = () => ({ pose: rotations, breath: 0 })
    }
    people.step(1 / 60)
  }
  if (reverse) for (const [i, actor] of [...people.humans.values()].entries()) actor.object.rotation.y = i < reverse ? 0 : Math.PI
  posed = !!pose
  studio.look(aim, wide, angle)
  const { camera, controls } = studio
  if (distance) {
    camera.position.sub(controls.target).setLength(distance).add(controls.target)
    if (distance < 1) { camera.fov = Math.atan(wide / (2 * distance)) * 360 / Math.PI; camera.updateProjectionMatrix() }
  }
  draw(performance.now())
  if (!reverse) {
    renderer.updateFrame()
    draw(performance.now() + 16)
  }
  return { distance: camera.position.distanceTo(controls.target), levels: who.map((c) => stage[c.person.seed].level.now), image: canvas.toDataURL() }
}
declare global { interface Window { show: typeof show } }
window.show = show
