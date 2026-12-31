import { clothesOf, createStudio, People, type Character, type Human } from '../src/three/index.ts'
import type { Answer } from '../src/worker/people.ts'

export type View = 'face' | 'body' | 'back' | 'pose'
export interface Shot { character: Character; view: View; seconds: number }
declare global {
  interface Window { take(shot: Shot): Promise<void> }
}

const canvas = document.querySelector('canvas')!
const studio = await createStudio(canvas, { forceWebGL: true })
const { renderer, camera, scene } = studio
// Keep the studio's lighting and contact shadows. Draw only on demand.
const draw = renderer.getAnimationLoop()!
await renderer.setAnimationLoop(null)
// A change of pixel density clears the backing buffer even when the canvas
// keeps the same CSS size. The studio is idle between shots, so repaint it.
new MutationObserver(() => draw(performance.now())).observe(canvas, { attributeFilter: ['width', 'height'] })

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

let human: Human | undefined, last: Character | undefined, elapsed = 0
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
window.take = async ({ character, view, seconds }) => {
  const { move, ...standing } = character
  if (!human || !same(last?.person, character.person) || !same(last?.mood, character.mood)) {
    if (human) people.remove(human)
    last = undefined
    people.object.position.set(0, 0, 0)
    human = await people.add(standing)
    await human.ready
    if (character.mood) {
      const mouth = new Promise<void>((resolve) => { fitted = resolve })
      // Settle the expression before starting the movement clock. These
      // zero-time steps fit the brow, beard and lids before the first draw.
      for (let i = 0; i < 4; i++) people.step(0)
      await mouth
      fitted = undefined
      for (let i = 0; i < 6; i++) people.step(0)
      people.step(1.25)
    }
  } else if (!same(last?.clothes, character.clothes)) {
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
  const height = human.person.height
  const [x, , z] = human.at
  people.object.position.set(-x, 0, -z)
  if (view === 'face') studio.look([0, height - 0.145, 0.04], 0.48, -24)
  else studio.look([0, height * 0.51, 0], height * 1.18, view === 'back' ? 161 : view === 'pose' ? 64 : 10)
  draw(performance.now())
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}
