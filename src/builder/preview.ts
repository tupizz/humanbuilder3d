import { clothesOf, createStudio, People, personOf, type Character, type Human, type Progress, type Studio } from '../three/index.ts'
import { framing } from './framing.ts'
import { dice } from './dice.ts'
import type { Part } from './edit.ts'
import type { BuilderOptions } from './index.ts'

const close = (part: Part) => part === 'face' || part === 'hair' || part === 'mood'
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

type PreviewOptions = Pick<BuilderOptions, 'forceWebGL' | 'onReady' | 'onProgress'> & { parts: Part[] }

/** One studio and one worker pair per mount. The editor can already change while they start. */
export function preview(canvas: HTMLCanvasElement, first: Character, initial: Part, { parts, forceWebGL, onReady: ready, onProgress }: PreviewOptions, error: (why: unknown) => void) {
  let studio: Studio | undefined, people: People | undefined, human: Human | undefined
  let part = initial, current = first, frames = 0
  let pending: Promise<void> | undefined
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
    const [x, , z] = human.center
    if (close(part)) {
      const head = human.object.getObjectByName('head')
      if (head) {
        const point = head.getWorldPosition(head.position.clone())
        people.object.position.set(-point.x, h - 0.15 - point.y, -point.z)
      }
    } else people.object.position.set(-x, 0, -z)
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let portrait: ReturnType<typeof framing>, seed: number | undefined
  function look(reset = false) {
    if (!studio || !human) return
    const who = human.shown, h = who.height
    const cut = reset || who.seed !== seed
    if (who.seed !== seed) portrait = framing(current.move, who)
    seed = who.seed
    if (close(part)) {
      // The stage keeps its last proportions while a page hides the canvas, so the camera is in place when it is shown again.
      const { camera: { aspect }, controls } = studio
      const hair = part === 'hair', wide = hair ? 0.48 : 0.32
      const tall = Math.max(hair ? 0.56 : 0.4, wide / aspect)
      // Seen from the side, long or tied hair reaches twice as far back as the nose does forward. A window under half as wide as tall has no room beside them, so there the middle moves back by up to 3 cm as the visitor turns. From the front it stays.
      const back = hair ? 0 : Math.min(0.03, Math.max(0, 0.08 / aspect - 0.16)) * Math.sin(controls.getAzimuthalAngle()) ** 2
      const at = [0, h - (hair ? 0.1 : 0.13), 0.035 - back] as const
      if (cut) studio.look(at, tall, hair ? 24 : 3, wide)
      else studio.follow(at, tall, wide)
    } else {
      const { x, y, z, wide, tall } = portrait.frame
      const at = [h * x, h * y, h * z] as const
      if (cut) studio.look(at, h * tall, part === 'move' ? 52 : 35, h * wide)
      else studio.follow(at, h * tall, h * wide, portrait.moving)
      if (!portrait.moving) human.reconsiderDetail()
    }
  }

  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    resize.disconnect()
    void start().catch(failed)
  })
  resize.observe(canvas)

  function release() {
    pending = undefined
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
    let shown = person.shown, waiting = !!ready, opening = true, last: number | undefined
    room.onFrame((ms) => {
      const width = canvas.clientWidth, height = canvas.clientHeight
      const seconds = Math.min(Math.max(0, ms - (last ?? ms)) / 1000, 5 / 60)
      last = waiting ? undefined : ms
      group.step(seconds)
      if (shown !== person.shown) {
        shown = person.shown
        portrait.resize(shown)
        look()
      }
      const moved = portrait.step(seconds, person.speed, width, height, reduced.matches)
      // A head has to fit the proportions of the window and the side it is seen from. Following keeps the side and the zoom of the visitor.
      if (close(part) || moved) look()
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
    if (!same(previous.move, next.move)) {
      portrait.change(previous.move, next.move, human.shown)
      act(next, previous.move)
    }
    busy()
    if (same(previous.person, next.person) && same(previous.clothes, next.clothes)) return
    const request = people.change(human, personOf(next), clothesOf(next), studio.scene)
    pending = request
    try {
      await request
      if (pending !== request) return
      const shown = human.character.move
      if (!same(shown, current.move)) act(current, shown)
    } catch (why) {
      if (pending === request) error(why)
    } finally {
      if (pending === request) pending = undefined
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
    dispose() { resize.disconnect(); stop.abort(); release() },
  }
}
