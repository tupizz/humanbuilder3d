/**
 * The one person of a tab while an expression is chosen, by the way of the button "another person": the page asks the actor for somebody else. The figures and their mouths are real;
 * the stage, the clock and the worker that makes people are not.
 */
import * as THREE from 'three/webgpu'
import { expect, it, vi } from 'vitest'
import { createPerson, type Person } from '../../person/person.ts'
import type { Stage } from '../../render/stage.ts'
import type { Built, Feeling } from '../../three/workshop.ts'
import type { Figure } from './figure.ts'
import { built, mouth, points } from './testing.ts'

vi.mock('./builder.ts', async () => {
  const { figure } = await import('./figure.ts')
  return {
    feel: (person: Person) => ({ feeling: new Promise((came) => setTimeout(() => came(mouths.get(person.seed)), 20)), forget() {} }),
    wholeBuilder: ({ ready }: { ready(built: Built, ms: number, stood: Figure): void }) => ({ ask(person: Person) { const made = built(person); ready(made, 0, figure(made)) }, stop() {} }),
  }
})
const [ana, bia] = [101, 102].map((seed) => createPerson(seed)), mouths = new Map<number, Feeling>([ana, bia].map((person) => [person.seed, mouth(person)]))
const middle = (at: ArrayLike<number>) => { let sum = 0; for (let i = 1; i < at.length; i += 3) sum += at[i]; return sum / (at.length / 3) }

/** What a visitor sees: a picture after the other, each a sixtieth of a second later. */
async function page(address: string) {
  globalThis.location = { search: address } as Location
  globalThis.requestAnimationFrame ??= (then) => Number(setTimeout(then, 4))
  let frame = (_time: number, _passed: number) => {}, time = 0
  const camera = new THREE.PerspectiveCamera(), { createActor } = await import('./actor.ts')
  camera.position.set(0, 1.6, 1.2)
  const actor = createActor({ stage: { scene: new THREE.Scene(), camera, controls: { touches: {} }, renderer: { domElement: new EventTarget() }, stats: {}, onFrame: (each: typeof frame) => ((frame = each), () => {}) } as unknown as Stage, command: { action: 'stop' }, enter() {}, failed() {} })
  /** how far the teeth stand apart, millimetres, and which way the head is held; nobody sees teeth behind lips that are shut */
  const sees = () => {
    const { figure, person } = actor.report as unknown as { figure: Figure; person: Person }, { parts } = mouths.get(person.seed)!.mouth
    const open = figure.object.getObjectByName('lower')!.visible ? 1000 * (middle(points(figure, 'upper')) - middle(points(figure, 'lower')) - middle(parts.upper.positions) + middle(parts.lower.positions)) : 0
    return { open, head: figure.object.getObjectByName('head')!.quaternion.clone() }
  }
  const pictures = async (many: number) => {
    const all: ReturnType<typeof sees>[] = []
    for (let i = 0; i < many; i++) {
      frame((time += 1 / 60), 1 / 60)
      all.push(sees())
      await new Promise((next) => setTimeout(next, 1))
    }
    return { all, jaw: Math.max(...all.slice(1).map(({ open }, i) => Math.abs(open - all[i].open))), head: (Math.max(...all.slice(1).map(({ head }, i) => head.angleTo(all[i].head))) * 180) / Math.PI, open: all.at(-1)!.open }
  }
  return { actor, pictures }
}

it('somebody new begins at rest and comes to laugh by themselves while a laugh is chosen', async () => {
  const { actor, pictures } = await page('')
  actor.ask(ana)
  await pictures(10)
  actor.feel('laugh', 1)
  const first = await pictures(200)
  actor.ask(bia)
  const next = await pictures(200)
  for (const { all, jaw, head, open } of [first, next]) {
    expect(all[0].open).toBe(0)
    expect(open).toBeGreaterThan(4)
    expect(jaw, 'millimetres from one picture to the next').toBeLessThan(1.5)
    expect(head, 'degrees').toBeLessThan(1.5)
  }
  actor.dispose()
}, 60_000)

it('is there at once for a picture that stands still', async () => {
  const { actor, pictures } = await page('?t=0&mood=laugh')
  actor.ask(ana)
  expect((await pictures(40)).open).toBeGreaterThan(4)
  actor.dispose()
}, 60_000)
