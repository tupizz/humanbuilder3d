/** The living person of the start, made with the library as anybody would: only its public names are used. */
import { createPerson, createStudio, describe, People, weigh, weightLimits, type Human, type Person, type PersonOptions } from 'humanbuilder3d/three'
import { program } from '../code.ts'
import { paint } from '../paint.ts'
import { FIRST, NEXT } from './first.ts'
import { drawn, fewerPixels, restOutOfSight } from '../ease.ts'
import { moveByKeys } from './keys.ts'
import { steady, type Part } from './making.ts'
import { nameOf } from './name.ts'
import { createStretch } from './stretch.ts'

type Progress = (step: { part: Part; share: number }) => void
/** How the picture of the first person was framed: site/media.ts uses the same numbers. */
export const FRAME = { at: 0.66, shows: 1.52, side: 24 }

const next = (seed: number) => (Math.imul(seed, 1664525) + 1013904223) >>> 0
const portuguese = document.documentElement.lang === 'pt-BR'

export async function open(hero: HTMLElement, progress: Progress): Promise<() => void> {
  const canvas = hero.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: location.search.includes('gl=1') }), { renderer, camera, scene, controls } = studio
  // for whoever measures the page, as in the demo
  Object.assign(window, { PERSONVIEW: { stage: studio } })
  controls.enableZoom = false
  // a finger that goes up or down over the person moves the page, and one that goes aside turns them
  canvas.style.touchAction = 'pan-y'
  const people = await People.create({ renderer, camera, hold: true, progress: ({ share }) => progress({ part: 'files', share }) })
  scene.add(people.object)

  let options: PersonOptions = { ...FIRST }, person = createPerson(options), walks = false
  /** How many have been asked for, and who comes after `count` of them. */
  let count = 0
  const after = (count: number, seed: number): PersonOptions => NEXT[count] ?? { seed: next(seed) }
  const upcoming = (from: Person) => { const a = createPerson(after(count, from.seed)); return [a, createPerson(after(count + 1, a.seed))] }
  await people.prepare([person], { scene, sooner: true, progress: ({ share }) => progress({ part: 'people', share }) })
  const human: Human = await people.add(person)
  // a finger may come as soon as the picture of the wait is gone
  people.hold(human)
  const frame = () => studio.look([0, FRAME.at * person.height, 0], FRAME.shows * person.height, FRAME.side)
  frame()

  /** Who is on the screen, and what the scene was last told that they do. */
  let shown = person, doing = human.doing
  /** How tall whoever is on the screen shall be, meters. */
  let tall = person.height
  const stretch = createStretch(people.object, human)
  /** Written when it changes, and not with every picture. */
  const name = () => {
    doing = human.doing
    const now = nameOf(shown, doing !== 'stand', portuguese ? 'pt' : 'en')
    if (canvas.getAttribute('aria-label') !== now) canvas.setAttribute('aria-label', now)
  }

  const framed = moveByKeys(canvas, studio, () => tall)

  // The person stands still until they are seen, so that they are in the pose of the picture.
  let live = false, spot = [human.at[0], human.at[2]]
  studio.onFrame((ms) => {
    if (!live) return people.step(0)
    people.update(ms)
    if (human.doing !== doing) name()
    // for whoever measures the page: when the first step came
    if (!canvas.dataset.walked && human.speed > 0.05) canvas.dataset.walked = String(performance.now())
    // whoever walks stays before the camera, and whoever stands keeps their feet on the ground
    const [x, , z] = human.at, { position, scale } = people.object
    if (!walks && human.speed <= 0.05) spot = [x * scale.x + position.x, z * scale.z + position.z]
    // somebody else who is on their way does not pull at the one who is still here
    if (person.seed === human.shown.seed) tall = person.height
    stretch(tall)
    position.set(spot[0] - x * scale.x, 0, spot[1] - z * scale.z)
  })

  await steady(progress)
  // the picture of the wait goes only when the person has been drawn behind it
  await drawn(studio)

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
  /** Whoever is asked to walk before their clothes know how to stands until then; the button says that it was heard. */
  const say = async () => {
    if (walks) await human.ready
    walks ? human.do('walk', { heading: 0 }) : human.stop()
  }
  const mark = () => {
    name()
    // for whoever films the page
    canvas.dataset.shown = `${shown.seed} ${Math.round(weigh(shown))}`
  }
  mark()
  const follow = async () => {
    const next = person
    await people.change(human, next)
    // a newer wish came first
    if (person !== next) return
    shown = next
    mark()
    if (walks) void say()
  }
  /** One after the other, so that the next one is ready soonest. */
  let preparing = new AbortController(), calm = 0
  const ahead = async () => {
    preparing.abort()
    const { signal } = (preparing = new AbortController())
    try {
      for (const one of upcoming(person)) await people.prepare([one], { scene, signal })
    } catch { /* they are made when they are asked for */ }
  }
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
    // the body under the finger goes before anybody who may come later
    preparing.abort()
    clearTimeout(calm)
    calm = window.setTimeout(() => void ahead(), 1200)
    void follow()
  }
  height.addEventListener('input', () => change({ height: Number(height.value) }))
  weight.addEventListener('input', () => change({ weight: Number(weight.value) }))
  age.addEventListener('input', () => change({ age: Number(age.value) }))
  walk.addEventListener('click', () => {
    walks = !walks
    walk.setAttribute('aria-pressed', String(walks))
    walk.textContent = walks ? walk.dataset.on! : walk.dataset.off!
    tell()
    void say()
  })
  hero.querySelector('#another')!.addEventListener('click', async () => {
    clearTimeout(calm)
    options = after(count++, person.seed)
    person = createPerson(options)
    const mine = person
    tell()
    await follow()
    if (mine !== person) return
    frame()
    framed()
    void ahead()
  })
  return () => {
    live = true
    canvas.tabIndex = 0
    restOutOfSight(canvas, studio)
    fewerPixels(studio)
    tell()
    // the page is in use by now; whoever is asked for before they are ready comes a little later, and the one here stays until then,
    // but the one here learns to move first
    void human.ready.then(() => void ahead())
  }
}
