import { Box3, Vector3, type Object3D } from 'three/webgpu'
import { PIECES, type Place } from '../src/character/lists.ts'
import { clothesOf, createStudio, People, type Character, type Human } from '../src/three/index.ts'
import type { Answer } from '../src/worker/people.ts'

export type View = 'face' | 'body' | 'back' | 'pose'
export interface Shot { character: Character; view: View; seconds: number; waitForEyes: boolean }
declare global {
  interface Window { take(shot: Shot): Promise<void> }
}

const canvas = document.querySelector('canvas')!
const studio = await createStudio(canvas, { forceWebGL: true })
const { renderer, camera, scene } = studio
// Keep the studio's lighting and contact shadows. Draw only on demand.
const draw = renderer.getAnimationLoop()!
await renderer.setAnimationLoop(null)
// Resizing clears the canvas. Repaint a finished shot, but never show a
// half-fitted figure to the previous camera. It could put the face to sleep.
let human: Human | undefined, last: Character | undefined, elapsed = 0
new MutationObserver(() => {
  if (last) draw(performance.now())
}).observe(canvas, { attributeFilter: ['width', 'height'] })

// Human.ready covers clothes and lids. The mouth arrives separately, on
// demand. Wait for that worker message before posing an expressive face.
let fitted: (() => void) | undefined
const people = await People.create({
  renderer, camera,
  worker() {
    const worker = new Worker(new URL('../src/worker/people.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
      if ('mouth' in data && fitted) setTimeout(fitted, 0)
    })
    return worker
  },
})
scene.add(people.object)
await people.bring('crouch')

const slots = Object.keys(PIECES) as Place[]
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
function sameFigure(before: Character, after: Character) {
  return same(before.person, after.person) && same(before.mood, after.mood)
    && slots.every((slot) => before.clothes[slot]?.piece === after.clothes[slot]?.piece)
}

function frame(human: Human, view: View) {
  const height = human.person.height
  const [x, , z] = human.at
  people.object.position.set(-x, 0, -z)
  if (view !== 'face') {
    studio.look([0, height * 0.51, 0], height * 1.18, view === 'back' ? 161 : view === 'pose' ? 64 : 10)
    return
  }
  // Follow the head even when the neck leans forward. Measure the hair in
  // this pose and leave room above the crown and on both sides.
  human.object.updateWorldMatrix(true, true)
  const at = human.object.getObjectByName('head')!.getWorldPosition(new Vector3())
  at.y += 0.035
  let span = 0.48
  const hair = human.object.getObjectByName('hair-head')
  if (hair) {
    const { min, max } = new Box3().setFromObject(hair, true)
    span = Math.max(span, (max.x - min.x) / (camera.aspect * 0.86))
    at.y = Math.max(at.y, max.y - span * 0.4)
  }
  studio.look(at.toArray(), span, -24)
}

// Both eyes recede together. Allow for two slow blinks in a row.
let eye: Object3D, openZ: number
function finishBlink() {
  let steps = 0
  while (steps < 60 && eye.position.z < openZ) {
    people.step(1 / 30)
    steps++
  }
  return steps / 30
}

window.take = async ({ character, view, seconds, waitForEyes }) => {
  const { move, ...standing } = character
  if (!human || !last || !sameFigure(last, character)) {
    if (human) people.remove(human)
    last = undefined
    people.object.position.set(0, 0, 0)
    human = await people.add(standing)
    await human.ready
    eye = human.object.getObjectByName('eye0')!
    openZ = eye.position.z
    if (character.mood) {
      frame(human, view)
      const mouth = new Promise<void>((resolve) => { fitted = resolve })
      // Settle the expression before starting the movement clock. These
      // zero-time steps fit the brow, beard and lids before the first draw.
      for (let i = 0; i < 4; i++) people.step(0)
      await mouth
      fitted = undefined
      for (let i = 0; i < 6; i++) people.step(0)
      people.step(1.25)
      if (move) finishBlink()
    }
  } else if (!same(last.clothes, character.clothes)) {
    await people.change(human, human.person, clothesOf(character))
  }
  // A new camera angle, dye or movement can use the fitted body already here.
  if (!last || seconds < elapsed || !same(last.move, move)) {
    if (last?.move) human.place({ at: [0, 0, 0], facing: 0 })
    if (move) {
      const { name, ...how } = move
      human.do(name, how)
    }
    elapsed = 0
  }
  last = character
  people.step(seconds - elapsed)
  elapsed = seconds
  if (waitForEyes) elapsed += finishBlink()
  frame(human, view)
  draw(performance.now())
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}
