/** The living person of the start, made with the library as anybody would: only its public names are used. */
import { changePerson, clothesOf, createStudio, describe, People, personOf, weigh, weightLimits, type Clothes, type Human, type Studio } from 'humanbuilder3d/three'
import { programFrom } from '../code.ts'
import { drawn, pixelsOf, restOutOfSight } from '../ease.ts'
import { paint } from '../paint.ts'
import { createBackdrop } from './backdrop.ts'
import { CAST, linkOf, type Said } from './cast.ts'
import { createGaze } from './gaze.ts'
import { moveByKeys } from './keys.ts'
import { steady, type Part } from './making.ts'
import { nameOf } from './name.ts'
import { createStretch } from './stretch.ts'

type Progress = (step: { part: Part; share: number }) => void
/**
 * How somebody is framed on the first screen: how much of them the picture shows from top to bottom, how far down it their crown is, both as shares, from which side they are seen, and how many meters before their feet the middle of them is: arms hang before the body, so whoever is seen from the side would stand beside the middle of the picture.
 * site/media.ts draws the pictures of the cast through the same window, a little larger on all sides, as `.figure` in home.css says.
 */
export const FRAME = { shows: 0.8, crown: 0.14, side: 20, middle: 0.06 }
/** What the pictures of the cast show of that window: from this share of it above its top, and this many times its height. */
export const PICTURE = { above: 0.035, tall: 1.5 }
/** How wide somebody is from hand to hand, for the root of their weight in kilos over their height in meters: measured on the eight of the cast, 0.079 to 0.089. And the pixels that a narrow screen keeps free on both sides. */
const BROAD = { each: 0.085, free: 26 }
/** A full step seen from the side, in body heights, including the distance to the aim in front of the feet. */
const STRIDE = 0.82
/** Below the first screen: meters that stand between the bar and the feet, so that a tall person is seen to be taller, and the pixels kept free above and below. */
const WHOLE = { meters: 2.04, above: 60, below: 34 }

/** Milliseconds in which the picture has gone most of the way after somebody who shifts their weight. */
const AFTER = 250

/** Eyes and head to the camera, in the half second in which nobody blinks yet. The pictures of the cast are taken right after it too. */
export function meet(human: Human, people: People, { camera }: Studio): void {
  human.look({ at: camera.position.toArray() })
  people.step(0.5)
}

const portuguese = document.documentElement.lang === 'pt-BR'
const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** `fail` hears of what ends the scene later than this promise does. Once `end` is aborted nothing here works any more, whatever it was in the middle of. */
export async function open(hero: HTMLElement, { progress, fail, end }: { progress: Progress; fail: (why: unknown) => void; end: AbortSignal }): Promise<() => void> {
  const canvas = hero.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: location.search.includes('gl=1') }), { renderer, camera, scene, controls } = studio
  let people: People | undefined
  const close = () => { people?.dispose(); studio.dispose() }
  if (end.aborted) close()
  end.throwIfAborted()
  end.addEventListener('abort', close, { once: true })
  // a browser may take the graphics card away, from a page that lay open for long or because of another one
  const lost = renderer.onDeviceLost
  renderer.onDeviceLost = (info) => {
    lost.call(renderer, info)
    fail(new Error(`The graphics card was taken away: ${info.message}`))
  }
  // for whoever measures the page, as in the demo
  Object.assign(window, { PERSONVIEW: { stage: studio } })
  controls.enableZoom = false
  // dark hair before a light word shows points of it with one pixel to one
  const pixels = pixelsOf(canvas, studio, 2)
  end.addEventListener('abort', pixels.end, { once: true })
  // a finger that goes up or down over the person moves the page, and one that goes aside turns them
  canvas.style.touchAction = 'pan-y'
  people = await People.create({ renderer, camera, hold: true, progress: ({ share }) => progress({ part: 'files', share }) })
  if (end.aborted) people.dispose()
  end.throwIfAborted()
  scene.add(people.object)

  // whoever was chosen while the page loaded is the one who comes
  const chosen = () => CAST.find(({ id }) => id === hero.querySelector<HTMLInputElement>('.cast :checked')!.value)!
  let star = chosen(), said: Said = {}, clothes: Clothes = clothesOf(star.character), person = personOf(star.character), walks = false
  // from here on the color and the name in the scene are those of the page, whoever is chosen and whoever stands there
  hero.querySelector('.cast')!.addEventListener('change', createBackdrop(canvas, studio), { signal: end })
  await people.prepare([person], { scene, clothes, sooner: true, progress: ({ share }) => progress({ part: 'people', share }) })
  const human: Human = await people.add(person, { clothes })
  // a finger may come as soon as the picture of the wait is gone
  people.hold(human)

  // ---- the camera
  /** The height of whoever the first screen is framed for. */
  let base = person.height, broad = 0, seen = '', stride = 0, remaining = 0
  /** How much broader than in their picture whoever is asked for shall be, for their height. */
  let stout = 1
  const girth = (who: typeof person) => Math.sqrt(weigh(who) / who.height)
  const measure = () => {
    base = person.height
    broad = BROAD.each * girth(person)
    const usual = personOf(star.character)
    stout = Math.sqrt((girth(person) / base) / (girth(usual) / usual.height))
  }
  measure()
  const root = document.documentElement, panel = hero.querySelector<HTMLElement>('.panel')!, picture = hero.querySelector<HTMLElement>('.figure')!
  /** From the first screen to the whole person, as far as the page has been scrolled. */
  const frame = (stepping = false) => {
    const { clientWidth: wide, clientHeight: tall } = canvas, gone = Math.max(0, -hero.getBoundingClientRect().top), covered = panel.offsetHeight, now = [wide, tall, covered, gone, base, broad, stout].join()
    const same = now === seen
    if (!tall || (same && !stepping)) return
    seen = now
    const way = calm.matches ? Number(gone > covered / 2) : Math.min(1, gone / (covered + innerHeight * 0.2)), share = way * way * (3 - 2 * way)
    // the buttons over the legs make room for the whole person, and the panel has the first of them
    root.classList.toggle('low', way > 0.15)
    const { above, below } = WHOLE
    /** pixels of a meter, and how far down the picture the floor is */
    const most = tall / (FRAME.shows * base), near = Math.min(most, (wide - 2 * BROAD.free) / broad), far = Math.max(1, tall - covered - below - above) / WHOLE.meters
    const usual = near * (far / near) ** share
    // Keep the crown under the title while the hands and feet make room for a step.
    const fit = (scale: number) => stride ? scale * Math.min(1, wide / (STRIDE * base * scale)) ** stride : scale
    const pixels = fit(usual), floor = (FRAME.crown * tall + base * fit(near)) * (1 - share) + (tall - covered - below) * share
    const at = [0, (floor - tall / 2) / pixels, FRAME.middle] as const
    const width = pixels < usual ? wide / pixels : undefined
    if (same) studio.follow(at, tall / usual, width, stride > 0 && stride < 1)
    else {
      studio.look(at, tall / usual, FRAME.side, width)
      framed()
    }
    // the picture that stands in for somebody who is on their way goes along, and answers the finger as well as a picture can
    const size = pixels / most, crown = floor - base * pixels
    picture.style.transform = share || near < most || stout !== 1 ? `translate(-50%, ${crown + PICTURE.above * tall - (FRAME.crown + PICTURE.above) * tall * size}px) scale(${size * stout}, ${size})` : ''
  }

  /** Who is on the screen, and what the scene was last told that they do. */
  let shown = person, doing = human.doing
  /** How tall whoever is on the screen shall be, meters. */
  let tall = person.height
  const stretch = createStretch(people.object, human)
  /** Written when it changes, and not with every picture. */
  const name = () => {
    doing = human.doing
    const now = `${star.character.name}. ${nameOf(shown, doing !== 'stand', portuguese ? 'pt' : 'en')}`
    if (canvas.getAttribute('aria-label') !== now) canvas.setAttribute('aria-label', now)
  }

  // the keys go back to where the first screen has the camera
  let framed = () => {}
  frame()
  framed = moveByKeys(canvas, studio, () => tall)

  // The person looks at whoever opened the page, and stands still until they are seen, so that they are in the pose of the picture.
  meet(human, people, studio)
  let live = false, body = human.object.children[0]
  /** Where the weight of whoever is here lies on the floor, and where it lay when they came. */
  let spot = [human.at[0], human.at[2]]
  const home = spot
  let last = 0
  studio.onFrame((ms) => {
    const elapsed = Math.max(0, ms - last), before = stride
    const step = calm.matches ? 1 : Math.min(1 / 18, elapsed / 300)
    // The last swing of an arm can outlast the feet. Count the same capped time as People.update.
    remaining = walks ? 1650 : Math.max(0, remaining - Math.min(5000 / 60, elapsed))
    const walking = remaining > 0 || (human.shown.seed === person.seed && human.speed > 0.05)
    stride = walking ? Math.min(1, stride + step) : Math.max(0, stride - step)
    frame(before !== stride)
    if (!live) return void (last = ms, people.step(0))
    people.update(ms)
    if (human.doing !== doing) name()
    // for whoever measures the page: when the first step came
    if (!canvas.dataset.walked && human.speed > 0.05) canvas.dataset.walked = String(performance.now())
    // Whoever walks stays before the camera. Whoever stands shifts their weight from leg to leg, and the picture goes after them slowly, so that a phone has as much room on their left as on their right.
    // A body that comes in begins where the weight of the last one was, a little before its feet: it is taken back, or the twentieth person would stand at the edge
    const [x, , z] = human.at, { position, scale } = people.object
    if (!walks && human.speed <= 0.05 && body === human.object.children[0]) spot = [x * scale.x + position.x, z * scale.z + position.z]
    body = human.object.children[0]
    const stays = Math.exp((last - ms) / AFTER)
    last = ms
    spot = spot.map((v, i) => home[i] + (v - home[i]) * stays)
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
  const code = document.querySelector('#made code')!, ranges = describe().person.find((f) => f.name === 'height')!, locale = portuguese ? 'pt-BR' : 'en-US'
  const put = (input: HTMLInputElement, value: number, text: string) => {
    input.value = String(value)
    input.setAttribute('aria-valuetext', text)
    input.previousElementSibling!.textContent = text
  }
  const tell = () => {
    const [least, most] = (person.sex < 0.5 ? ranges.female : ranges.male)!, [light, heavy] = weightLimits(person)
    Object.assign(height, { min: least, max: most })
    Object.assign(weight, { min: Math.ceil(light), max: Math.floor(heavy) })
    put(height, person.height, `${person.height.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`)
    put(weight, Math.round(weigh(person)), `${Math.round(weigh(person))} kg`)
    put(age, person.age, `${Math.round(person.age)} ${portuguese ? 'anos' : 'years'}`)
    code.innerHTML = paint(programFrom(star, said, walks), 'ts')
    for (const link of hero.querySelectorAll<HTMLAnchorElement>(`.create.of-${star.id}, .panel a`)) link.href = linkOf(star.character, portuguese ? 'pt' : 'en', person)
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
  /** How often somebody else was asked for, and whether the last of them is still on the way. */
  let asked = 0, coming = false
  const follow = async () => {
    const next = person
    try {
      await people.change(human, next, clothes)
    } catch (why) {
      return fail(why)
    }
    // a newer wish came first
    if (person !== next) return
    shown = next
    mark()
    if (walks) void say()
  }
  /** Those beside whoever is here in the cast, one after the other, so that the next one is ready soonest. */
  let preparing = new AbortController(), soon = 0
  const ahead = async () => {
    preparing.abort()
    const { signal } = (preparing = new AbortController()), at = CAST.indexOf(star)
    try {
      for (const { character } of [CAST[(at + 1) % CAST.length], CAST.at(at - 1)!]) await people.prepare([personOf(character)], { scene, clothes: clothesOf(character), signal })
    } catch { /* they are made when they are asked for */ }
  }
  const change = (what: Said) => {
    // height moves the weight that is possible, so what was chosen before is held inside it
    const wish: Said = { ...said, ...what }, from = personOf(star.character)
    try {
      person = changePerson(from, wish)
    } catch {
      const { weight: _, ...rest } = wish
      const [light, heavy] = weightLimits(changePerson(from, rest))
      wish.weight = Math.min(Math.floor(heavy), Math.max(Math.ceil(light), wish.weight ?? 0))
      person = changePerson(from, wish)
    }
    said = wish
    // back on the first screen they are framed for the height they have now
    measure()
    tell()
    // whoever is on their way comes first as they are, and then goes after the finger: begun anew with every step of it, they would never be there. They may be the one who is made ahead, so that goes on too
    if (coming) return
    // the body under the finger goes before anybody who may come later
    preparing.abort()
    clearTimeout(soon)
    soon = window.setTimeout(() => void ahead(), 1200)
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
  /** Once they know how to move: the inside of a mouth is made by the same worker, and a tap on walking would wait for it. */
  const settle = () => {
    const mine = star
    void human.ready.then(() => {
      if (mine !== star) return
      human.feel(star.character.mood?.name ?? null, star.character.mood?.strength)
      void ahead()
    })
  }
  /** Somebody else: the page shows their name, color and picture with the tap, and they come in where the picture stands. */
  const pick = async () => {
    clearTimeout(soon)
    root.classList.add('changing')
    // whoever comes begins with the face of their picture
    human.feel(null)
    star = chosen()
    said = {}
    clothes = clothesOf(star.character)
    person = personOf(star.character)
    stride = remaining = 0
    seen = ''
    measure()
    if (walks) walk.click()
    else tell()
    const mine = ++asked, first = person
    coming = true
    try {
      await people.change(human, first, clothes)
    } catch (why) {
      // the one before them is still there, under the name of another
      return fail(why)
    }
    if (mine !== asked) return
    shown = first
    mark()
    coming = false
    if (person !== first) {
      // the finger was on them before they came: their picture goes when their body is as it was asked for, or nearly
      preparing.abort()
      void follow()
      for (const until = performance.now() + 500; human.shown === first && mine === asked && performance.now() < until; ) await new Promise(requestAnimationFrame)
    }
    await drawn(studio)
    await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)))
    if (mine !== asked) return
    root.classList.remove('changing')
    if (walks) void say()
    settle()
  }
  hero.querySelector('.cast')!.addEventListener('change', () => void pick(), { signal: end })
  end.addEventListener('abort', () => { asked++; canvas.removeAttribute('tabindex') }, { once: true })
  // somebody else was chosen while this one was made: their picture stays, and this one is never seen
  if (star !== chosen()) root.classList.add('changing')
  return () => {
    live = true
    canvas.tabIndex = 0
    end.addEventListener('abort', restOutOfSight(canvas, studio), { once: true })
    pixels.ease()
    tell()
    human.look(null)
    createGaze(hero, canvas, studio, human, () => tall)
    if (star !== chosen()) return void pick()
    // the page is in use by now; whoever is asked for before they are ready comes a little later, and the one here stays until then,
    // but the one here learns to move first
    settle()
  }
}
