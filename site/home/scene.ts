/** The living person of the start, made with the library as anybody would: only its public names are used. */
import { createPerson, createStudio, describe, People, weigh, weightLimits, type Human, type Person, type PersonOptions } from 'humanbuilder3d/three'
import { program } from '../code.ts'
import { paint } from '../paint.ts'
import { FIRST } from './first.ts'
import type { Part } from './making.ts'

type Progress = (step: { part: Part; share: number }) => void
/** How the picture of the first person was framed: site/media.ts uses the same numbers. */
export const FRAME = { at: 0.66, shows: 1.52, side: 24 }
const GOOD = 30, SLOW = 1000 / 45, LONGEST = 4000

const next = (seed: number) => (Math.imul(seed, 1664525) + 1013904223) >>> 0
const portuguese = document.documentElement.lang === 'pt-BR'

export async function open(hero: HTMLElement, progress: Progress): Promise<() => void> {
  const canvas = hero.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: location.search.includes('gl=1') }), { renderer, camera, scene, controls } = studio
  controls.enableZoom = false
  const people = await People.create({ renderer, camera, progress: ({ share }) => progress({ part: 'files', share }) })
  scene.add(people.object)

  let options: PersonOptions = { ...FIRST }, person = createPerson(options), walks = false
  const upcoming = (from: Person) => { const a = next(from.seed); return [createPerson({ seed: a }), createPerson({ seed: next(a) })] }
  await people.prepare([person, ...upcoming(person)], { scene, progress: ({ share }) => progress({ part: 'people', share }) })
  const human: Human = await people.add(person)
  const frame = () => studio.look([0, FRAME.at * person.height, 0], FRAME.shows * person.height, FRAME.side)
  frame()

  // The person stands still until they are seen, so that they are in the pose of the picture.
  let live = false, visible = true
  studio.onFrame((ms) => {
    if (!live) return people.step(0)
    if (!visible) return
    people.update(ms)
    // whoever walks stays before the camera
    const [x, , z] = human.at
    people.object.position.set(-x, 0, -z)
  })
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(canvas)

  /** Thirty pictures in a row in time, behind the picture that is still there; a slow machine is not kept waiting for them. */
  await new Promise<void>((done) => {
    const began = performance.now()
    let good = 0, last = began
    const count = (now: number) => {
      good = now - last < SLOW ? good + 1 : 0
      last = now
      progress({ part: 'frames', share: Math.min(1, good / GOOD) })
      if (good >= GOOD || now - began > LONGEST) done()
      else requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
  })

  // ---- the controls
  const field = (id: string) => hero.querySelector<HTMLInputElement>(`#${id}`)!, height = field('height'), weight = field('weight'), age = field('age'), walk = hero.querySelector<HTMLButtonElement>('#walk')!
  const code = hero.querySelector('#made code')!, ranges = describe().person.find((f) => f.name === 'height')!, locale = portuguese ? 'pt-BR' : 'en-US'
  const put = (input: HTMLInputElement, value: number, text: string) => {
    input.value = String(value)
    input.setAttribute('aria-valuetext', text)
    input.nextElementSibling!.textContent = text
  }
  const tell = () => {
    const [least, most] = (person.sex < 0.5 ? ranges.female : ranges.male)!, [light, heavy] = weightLimits(person)
    Object.assign(height, { min: least, max: most })
    Object.assign(weight, { min: Math.ceil(light), max: Math.floor(heavy) })
    put(height, person.height, `${person.height.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`)
    put(weight, Math.round(weigh(person)), `${Math.round(weigh(person))} kg`)
    put(age, person.age, `${Math.round(person.age)} ${portuguese ? 'anos' : 'years'}`)
    code.innerHTML = paint(program(person, options, walks), 'ts')
  }
  const say = () => void (walks ? human.do('walk', { heading: 0 }) : human.stop())
  const change = (what: Omit<PersonOptions, 'seed'>) => {
    // height moves the weight that is possible, so what was chosen before is held inside it
    const wish: PersonOptions = { ...options, ...what }
    try {
      person = createPerson(wish)
    } catch {
      const { weight: _, ...rest } = wish
      const [light, heavy] = weightLimits(createPerson(rest))
      wish.weight = Math.min(Math.floor(heavy), Math.max(Math.ceil(light), wish.weight ?? 0))
      person = createPerson(wish)
    }
    options = wish
    tell()
    void people.change(human, person).then(() => walks && say())
  }
  height.addEventListener('input', () => change({ height: Number(height.value) }))
  weight.addEventListener('input', () => change({ weight: Number(weight.value) }))
  age.addEventListener('input', () => change({ age: Number(age.value) }))
  walk.addEventListener('click', () => {
    walks = !walks
    walk.setAttribute('aria-pressed', String(walks))
    walk.textContent = walks ? walk.dataset.on! : walk.dataset.off!
    tell()
    say()
  })
  hero.querySelector('#another')!.addEventListener('click', async () => {
    options = { seed: next(person.seed) }
    person = createPerson(options)
    const mine = person
    tell()
    await people.change(human, person)
    if (mine !== person) return
    frame()
    if (walks) say()
    void people.prepare(upcoming(person), { scene })
  })
  return () => {
    live = true
    tell()
  }
}
