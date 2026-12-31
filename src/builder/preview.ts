import { clothesOf, createStudio, People, personOf, type Character, type Human, type Progress, type Studio } from '../three/index.ts'
import { styleOf } from '../clothes/style.ts'
import { dice } from './dice.ts'
import type { Part } from './edit.ts'
import type { BuilderOptions } from './index.ts'

const close = (part: Part) => part === 'face' || part === 'hair' || part === 'mood'
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

type PreviewOptions = Pick<BuilderOptions, 'forceWebGL' | 'onReady' | 'onProgress'> & { parts: Part[] }

/** One studio and one worker pair per mount. The editor can already change while they start. */
export function preview(canvas: HTMLCanvasElement, first: Character, initial: Part, { parts, forceWebGL, onReady: ready, onProgress }: PreviewOptions, error: (why: unknown) => void) {
  let studio: Studio | undefined, people: People | undefined, human: Human | undefined
  let part = initial, current = first, pending = true, frames = 0
  let editing: AbortController | undefined
  const stop = new AbortController()
  const roll = dice(parts, async (next, signal) => {
    if (!people || !studio || (same(next.person, current.person) && same(next.clothes, current.clothes))) return
    await people.prepare([personOf(next)], { clothes: clothesOf(next), scene: studio.scene, signal })
  })
  function settled() {
    canvas.parentElement?.classList.add('seen')
    canvas.setAttribute('aria-busy', 'false')
    roll.idle(current)
  }
  const busy = () => { canvas.setAttribute('aria-busy', 'true'); frames = 0 }
  busy()

  function frame() {
    if (!studio || !human || !people) return
    const h = human.shown.height
    // The head bone follows a crouch too. Center the preview on it without changing the character's pose.
    people.object.position.set(0, 0, 0)
    const [x, , z] = human.at
    if (close(part)) {
      const head = human.object.getObjectByName('head')
      if (head) {
        const point = head.getWorldPosition(head.position.clone())
        people.object.position.set(-point.x, h - 0.15 - point.y, -point.z)
      }
    } else people.object.position.set(-x, 0, -z)
  }

  let framed: { height: number; seed: number; distance: number; aspect: number } | undefined
  function look(reset = false) {
    if (!studio || !human) return
    const { height: h, seed } = human.shown, { camera, controls } = studio
    const aspect = canvas.clientWidth / canvas.clientHeight
    const keep = !reset && framed?.seed === seed ? framed : undefined
    if (keep && keep.height === h) return
    // The stage also scales full-length portraits on a narrow resize, without a new look.
    const fit = (aspect: number) => Math.max(1, 0.5 / aspect)
    const direction = camera.position.clone().sub(controls.target)
    const zoom = keep ? direction.length() / keep.distance * fit(keep.aspect) / fit(aspect) : 1
    if (close(part)) {
      const wide = part === 'hair'
      const height = Math.max(wide ? 0.56 : 0.4, (wide ? 0.48 : 0.32) / aspect)
      studio.look([0, h - (wide ? 0.1 : 0.13), 0.035], height, wide ? 24 : 3)
    } else studio.look([0, h * 0.535, 0], h * 1.24, part === 'move' ? 52 : 35)
    const distance = controls.getDistance()
    framed = { height: h, seed, distance, aspect }
    if (keep) {
      camera.position.copy(controls.target).add(direction.setLength(distance * zoom))
      controls.update()
    }
  }

  let resizing = 0
  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    if (starting) { starting = false; void start().catch(failed) }
    else if (human && close(part)) {
      // Let the stage update the projection first.
      cancelAnimationFrame(resizing)
      resizing = requestAnimationFrame(() => {
        if (close(part) && canvas.clientWidth && canvas.clientHeight) look(true)
      })
    }
  })
  let starting = true
  resize.observe(canvas)

  function release() {
    editing?.abort()
    roll.clear()
    people?.dispose()
    studio?.dispose()
    human = people = studio = undefined
  }
  function failed(why: unknown) {
    if (stop.signal.aborted) return
    release()
    error(why)
  }

  async function start() {
    const room = await createStudio(canvas, { forceWebGL })
    if (stop.signal.aborted) return room.dispose()
    studio = room
    // Reserve the final tenth for adding the prepared model and drawing its first pictures.
    const progress = (part: Progress['part'], share: number) => {
      if (!stop.signal.aborted) onProgress?.({ part, share })
    }
    progress('files', 0)
    const group = await People.create({ renderer: room.renderer, camera: room.camera, hold: true,
      progress: ({ share }) => progress('files', share * 0.3),
    })
    if (stop.signal.aborted) return group.dispose()
    people = group
    room.scene.add(group.object)
    const first = current
    if (onProgress) {
      await group.prepare([personOf(first)], {
        scene: room.scene, clothes: clothesOf(first), sooner: true, signal: stop.signal,
        progress: ({ part, share }) => progress(part, 0.3 + share * 0.6),
      })
      if (stop.signal.aborted) return
    }
    const person = await group.add(first, { signal: stop.signal })
    if (stop.signal.aborted) return
    progress('upload', 0.9)
    human = person
    group.hold(person)
    look()
    let shown = person.shown, waiting = !!ready, opening = true
    room.onFrame((ms) => {
      if (waiting) group.step(0)
      else group.update(ms)
      if (shown !== person.shown) { shown = person.shown; look() }
      frame()
      if (!pending && ++frames === 3) {
        if (opening) { opening = false; progress('upload', 1) }
        const reveal = ready
        ready = undefined
        if (reveal) {
          void Promise.resolve(reveal(room)).then(() => {
            waiting = false
            if (!stop.signal.aborted && !pending && frames >= 3) settled()
          }).catch(failed)
        } else if (!waiting) settled()
      }
    })
    pending = false
    if (first !== current) change(first, current)
  }

  function act(character: Character, previous: Character['move']) {
    if (!human) return
    if (!character.move) { human.stop(); return }
    const { name, ...how } = character.move
    // The sheet describes a standing wave. Changing its width keeps the same stroke.
    if (name === 'wave' && previous?.name !== 'wave') human.stop()
    human.do(name, how)
  }
  async function change(previous: Character, next: Character) {
    roll.clear()
    current = next
    if (!people || !human || !studio) return
    if (!same(previous.mood, next.mood)) human.feel(next.mood?.name ?? null, next.mood?.strength)
    if (!same(previous.move, next.move)) act(next, previous.move)
    busy()
    const samePerson = same(previous.person, next.person)
    if (samePerson && same(previous.clothes, next.clothes)) return
    editing?.abort()
    editing = new AbortController()
    const { signal } = editing
    pending = true
    try {
      // Compare with the cut on screen. The previous selection may still be in the workshop.
      const person = personOf(next), clothes = clothesOf(next)
      if (samePerson && !same(styleOf(human.clothes.pieces), styleOf(clothes.pieces))) {
        await people.prepare([person], { clothes, scene: studio.scene, sooner: true, signal })
        if (signal.aborted) return
      }
      await people.change(human, person, clothes)
      if (signal.aborted) return
      const shown = human.character.move
      if (!same(shown, current.move)) act(current, shown)
    } catch (why) {
      if (!signal.aborted) error(why)
    } finally {
      if (!signal.aborted) {
        pending = false
        editing = undefined
      }
    }
  }
  return {
    change,
    roll: () => roll.take(current),
    focus(next: Part) {
      if (part === next) return
      const reset = close(next) || close(part) || part === 'move' || next === 'move'
      part = next
      busy()
      if (reset) look(true)
    },
    dispose() { cancelAnimationFrame(resizing); resize.disconnect(); stop.abort(); release() },
  }
}
