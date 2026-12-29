/** People in a three.js scene: `People` makes and moves them, `Human` is one of them. */
import * as THREE from 'three/webgpu'
import { vec3 } from 'three/tsl'
import type { Action, Actions, Doing, Flight, Job, Spot, Target, Vec3 } from '../human/act.ts'
import { changePerson, createPerson, type PersonOptions } from '../human/fields.ts'
import { Mind, placeOf, TICK } from '../human/mind.ts'
import type { Shared } from '../motion/moves.ts'
import { forward } from '../body/pose.ts'
import { inverse, rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { createGaze, type Gaze } from '../head/gaze.ts'
import type { Person } from '../person/person.ts'
import type { Vec3 as Point } from '../person/vec.ts'
import { coloursOf } from '../render/cloth.ts'
import { figure, type Figure } from '../viewer/person/figure.ts'
import { turnHead } from '../viewer/person/presence.ts'
import { compiled, drawn } from './compiled.ts'
import type { WorkshopOptions } from './options.ts'
import { HELP, workshop, type Built, type Workshop } from './workshop.ts'

export interface PeopleOptions extends WorkshopOptions {
  /** The renderer that draws the scene. It must be a WebGPURenderer, which also runs on WebGL 2. */
  renderer: THREE.WebGPURenderer
  /** People look at it now and then, as they do at somebody watching. */
  camera?: THREE.Camera
  /** Told how far the files are. */
  progress?: (progress: Progress) => void
}
/** How far something is that takes a while. */
export interface Progress {
  /** What is being done now: the files come, somebody is made, their materials are compiled, or the graphics card takes them in. */
  part: 'files' | 'person' | 'materials' | 'upload'
  /** Share of the whole call that is done, from 0 to 1. It never goes back. */
  share: number
}
export interface PrepareOptions {
  /** The scene they will stand in, with its lights: materials are compiled for these and for the camera that `People.create` was given. Without it they are only made. */
  scene?: THREE.Scene
  /** The clothes they will be added with. */
  clothes?: Clothes
  progress?: (progress: Progress) => void
  /**
   * Has them ready as soon as they can stand there, about a second sooner. How their clothes and lids move is learnt while they are shown: until `human.ready` they breathe and look round, but do not blink, and walking costs pictures.
   */
  sooner?: boolean
  /** Stops it, and drops whoever was not ready yet. */
  signal?: AbortSignal
}
/** Colors of the clothes. What you leave out is drawn from the seed. */
export interface Clothes { shirt?: THREE.ColorRepresentation; trousers?: THREE.ColorRepresentation }
export interface AddOptions extends Spot {
  /** Name to find this human by in `people.humans`. */
  id?: string
  clothes?: Clothes
  /** Stops the making of somebody nobody waits for any more. */
  signal?: AbortSignal
}
/** A place, somebody with an `at`, or an object of the scene. */
export type Look = Target | THREE.Object3D
type Args<P> = Record<never, never> extends P ? [how?: P] : [how: P]

const HEAD = bone('head'), LONGEST = 5, KEPT = 3, isPerson = (who: PersonOptions | Person): who is Person => 'proportions' in who && 'origins' in who && 'eyes' in who && 'face' in who

/** What only `People` may do with a human. */
const hidden = new WeakMap<Human, Body>()
interface Body { wear(next: Awaited<ReturnType<typeof prepared>>): void; tick(): void; draw(share: number, seconds: number, camera: THREE.Camera | undefined): void; end(): void }

let make!: (id: string, first: Awaited<ReturnType<typeof prepared>>, spot: Spot, from: Shared) => Human

/** Somebody in the scene. `people.add` makes them. */
export class Human {
  /** The name they were given, or `human-1`, `human-2` and so on. */
  readonly id: string
  /** Moves with the person. Its own place is where they were put, so read `at` to know where they are. */
  readonly object = new THREE.Group()
  private mind!: Mind
  private worn!: { person: Person; clothes: Clothes }
  private watched?: Look
  private removed = false
  private taught!: Promise<void>

  /** Humans are made by `people.add`. */
  private constructor(id: string) {
    this.id = id
    this.object.name = id
  }

  static {
    make = (id, first, spot, from) => {
      const human = new Human(id), here = new THREE.Vector3()
      let shown: Figure, dressed: Built, gaze: Gaze | undefined, rest: Point[]
      const settle = () => {
        const { at, facing } = human.mind.root
        human.object.position.set(...(at as [number, number, number]))
        human.object.rotation.y = facing
      }
      const body: Body = {
        wear({ person, clothes, built, figure: next, taught }) {
          human.taught = taught
          const old = shown, was = human.mind
          human.worn = { person, clothes }
          human.mind = new Mind(person, built.whole.measures, was ? { at: was.at, facing: was.facing } : spot, from)
          was?.end()
          const { head, measures } = built.whole
          rest = measures.rest as Point[]
          gaze = createGaze(person.seed, { eyes: [head.eyes[0], head.eyes[1]], pivot: [0, head.origin[1] - 0.01, head.origin[2] - 0.022] }, Math.max(0, person.age - 40) / 40)
          shown = next
          dressed = built
          settle()
          if (old) {
            human.object.remove(old.object)
            old.dispose()
          }
          human.object.add(next.object)
          body.draw(1, 0, undefined)
        },
        tick() {
          human.mind.wear(dressed.lap)
          human.mind.tick()
        },
        draw(share, seconds, camera) {
          settle()
          const { pose, breath } = human.mind.pose(share), { position, rotation } = forward(rest, pose), from = position[HEAD], back = inverse(rotation[HEAD])
          // the gaze thinks in the space of the resting head
          const seen = (at?: Vec3) => { if (!at) return undefined; const p = human.mind.inside(at); return rotate(back, [p[0] - from[0], p[1] - from[1], p[2] - from[2]]).map((v, k) => v + rest[HEAD][k]) as Point }
          const target = human.watched, at = target && (target instanceof THREE.Object3D ? (target.getWorldPosition(here).toArray() as Vec3) : placeOf(target)), viewer = camera && (camera.getWorldPosition(here).toArray() as Vec3)
          const look = gaze!.advance(seconds, { viewer: seen(viewer), finger: seen(at) })
          shown.pose({ ...pose, rotations: turnHead(pose.rotations, look.head) }, { belly: breath, ribs: breath })
          shown.look(look)
        },
        end() {
          human.removed = true
          human.mind.end()
          human.object.removeFromParent()
          human.object.clear()
          shown.dispose()
        },
      }
      hidden.set(human, body)
      body.wear(first)
      return human
    }
  }

  private get living(): Mind {
    if (this.removed) throw new Error(`"${this.id}" was removed. Add them again with people.add.`)
    return this.mind
  }

  /** The whole record of this person. Pass it to `people.add` or `toQuery` to have them again. */
  get person(): Person { return this.worn.person }
  /** The colors that were asked for. */
  get clothes(): Clothes { return this.worn.clothes }
  /** Waits until their clothes and lids move as they will from then on. That is so from the start for whoever was prepared without `sooner`. */
  get ready(): Promise<void> { return this.taught }
  /** Where they are now, on the floor between their feet, in the space of `people.object`. */
  get at(): Vec3 { return this.mind.at }
  /** The way they face, in radians: 0 along +Z, a quarter turn along +X. */
  get facing(): number { return this.mind.facing }
  /** Meters a second. */
  get speed(): number { return this.mind.speed }
  /** What the body does: `'stand'`, `'walk'`, `'run'`, `'crouch'`, or `'up'` and `'down'` on stairs. */
  get doing(): Doing { return this.mind.doing }
  /** Experimental. The flights that `do('stairs')` made, for drawing them. */
  get stairs(): readonly Flight[] { return this.mind.stairs }

  /**
   * Tells them to do something, in place of what they were doing.
   * @example await ana.do('walk', { to: [2, 0, 3] }).done
   */
  do<A extends Action>(action: A, ...[how]: Args<Actions[A]>): Job { return this.living.do(action, (how ?? {}) as Actions[A]) }
  /** Eyes and head follow a target. `null` gives them back to the person. */
  look(at: Look | null): void {
    void this.living
    if (at && !(at instanceof THREE.Object3D)) {
      const place = placeOf(at)
      if (!Array.isArray(place) || place.length !== 3 || !place.every(Number.isFinite)) throw new TypeError('look needs [x, y, z] in meters, somebody with an `at`, an Object3D, or null.')
    }
    this.watched = at ?? undefined
  }
  /** Puts them somewhere else at once, standing. */
  place(spot: Spot): void { this.living.place({ at: spot.at ?? this.at, facing: spot.facing ?? this.facing }) }
  /** Stops walking and stands. */
  stop(): Job { return this.do('stop') }
}
/** Colors the cloth: what the material already does to its own color, thread and shade, stays. */
function dye({ object }: Figure, person: Person, { shirt, trousers }: Clothes): void {
  const cloth = object.children.filter((o): o is THREE.SkinnedMesh => o instanceof THREE.SkinnedMesh && o.geometry.hasAttribute('rest') && o.geometry.hasAttribute('cut')), had = coloursOf(person.seed)
  for (const [mesh, wanted, was] of [[cloth[0], shirt, had.shirt], [cloth[1], trousers, had.trousers]] as const) {
    if (wanted === undefined || !mesh) continue
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial, to = new THREE.Color(wanted), from = new THREE.Color(was)
    material.colorNode = (material.colorNode as THREE.Node<'vec3'>).mul(vec3(to.r / from.r, to.g / from.g, to.b / from.b))
    material.sheenColor.copy(to).lerp(new THREE.Color(0xffffff), 0.35)
  }
}

/** `hung` waits until the clothes hang as they do on who stands, `taught` until lids and clothes move as they will from then on. */
async function prepared(shop: Workshop, person: Person, clothes: Clothes, signal?: AbortSignal) {
  let shown: Figure | undefined, learnt = Promise.resolve(), dropped = false, done!: () => void, lie!: () => void
  const taught = new Promise<void>((yes) => (done = yes)), hung = new Promise<void>((yes) => (lie = yes))
  const order = shop.make(person, {
    hung(hung) {
      if (!dropped) shown?.hang(hung)
      lie()
    },
    lids(lids) {
      learnt = new Promise((end) => {
        const steps = shown?.learning(lids), step = () => (dropped || !steps || steps.next().done ? end() : void setTimeout(step))
        step()
      })
    },
    moves(moves) {
      if (!dropped) shown?.wear(moves)
      void learnt.then(done)
    },
    untaught() {
      lie()
      done()
    },
  })
  const stop = () => order.forget(), stopped = () => {
    order.forget()
    lie()
    done()
  }
  signal?.addEventListener('abort', stop, { once: true })
  try {
    const built = await Promise.race([order.built, ...(signal ? [new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true }))] : [])])
    signal?.throwIfAborted()
    const made = figure(built), dispose = made.dispose
    made.dispose = () => {
      dropped = true
      stopped()
      dispose()
    }
    dye(made, person, clothes)
    shown = made
    return { person, clothes, built, figure: made, hung, taught, stop: stopped }
  } finally {
    signal?.removeEventListener('abort', stop)
  }
}

type Ready = Awaited<ReturnType<typeof prepared>>
const keyOf = (person: Person, clothes: Clothes) => JSON.stringify([person, clothes])

/** The people of one scene, and the worker that makes them. */
export class People {
  /** Everybody. Add it to your scene. */
  readonly object = new THREE.Group()
  private readonly shop: Workshop
  private readonly renderer: THREE.WebGPURenderer
  private readonly camera?: THREE.Camera
  /** Who was prepared and not yet used, the oldest first. */
  private readonly kept = new Map<string, Promise<Ready>>()
  private readonly all = new Map<string, Human>()
  private readonly changes = new WeakMap<Human, { person: Person; clothes: Clothes }>()
  private last?: number
  private owed = 0
  private count = 0
  private ended = false
  private readonly end = new AbortController()

  private constructor(options: PeopleOptions) {
    this.shop = workshop(options, options.progress && ((share) => options.progress!({ part: 'files', share })))
    this.renderer = options.renderer
    this.camera = options.camera
    this.object.name = 'people'
  }

  /**
   * Opens the data files, about 6 MB, and is ready to add people.
   * @example const people = await People.create({ renderer, camera }); scene.add(people.object)
   */
  static async create(options: PeopleOptions): Promise<People> {
    const renderer = options?.renderer as (THREE.WebGPURenderer & { isWebGLRenderer?: boolean; isWebGPURenderer?: boolean }) | undefined
    if (!renderer) throw new TypeError('People.create needs your renderer: People.create({ renderer }).')
    if (!renderer.isWebGPURenderer) throw new TypeError("humanbuilder3d needs WebGPURenderer from 'three/webgpu', and got another renderer. It also runs where only WebGL 2 is there. See https://github.com/tupizz/humanbuilder3d/blob/main/docs/webgl-renderer.md")
    const people = new People(options)
    const { ready, movement } = people.shop
    try {
      await Promise.all([ready, movement.bring('walk').catch((why: Error) => { throw new Error(`${why.message}.${HELP}`, { cause: why }) })])
    } catch (why) {
      people.dispose()
      throw why
    }
    return people
  }

  /**
   * Gets the data of a movement before the first order for it. Walking and running are here from the start.
   * Without this the first `do('crouch')` or `do('stairs')` gets it, and the person stands until it is here.
   * @example await people.bring('crouch')
   */
  bring(what: 'stairs' | 'crouch'): Promise<void> {
    this.open()
    return this.shop.movement.bring(what)
  }

  /** Everybody here, by `id`. */
  get humans(): ReadonlyMap<string, Human> { return this.all }

  /**
   * Makes somebody and puts them in the scene. Without a `seed` everybody added is somebody else, in the same order every time.
   * @example const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [1, 0, 0] })
   */
  async add(who: PersonOptions | Person = {}, options: AddOptions = {}): Promise<Human> {
    this.open()
    const number = ++this.count, id = options.id ?? `human-${number}`
    if (this.all.has(id)) throw new Error(`There is already a human called "${id}".`)
    const person = isPerson(who) ? who : createPerson({ seed: number, ...who }), next = await this.ready(person, options.clothes ?? {}, options.signal)
    if (this.ended || this.all.has(id)) {
      next.figure.dispose()
      this.open()
      throw new Error(`There is already a human called "${id}".`)
    }
    let human: Human
    try {
      human = make(id, next, options, this.shop.movement)
    } catch (error) {
      next.figure.dispose()
      throw error
    }
    this.all.set(id, human)
    this.object.add(human.object)
    return human
  }

  /**
   * Makes people ahead of time, with their materials compiled and everything on the graphics card, so that `add` or `change` with the same person and clothes shows them at once.
   * Each of them is used once. The last three are kept, or as many as you ask for in one call. Options need a `seed` here.
   * @example await people.prepare([{ seed: 7 }, { seed: 8 }], { scene, progress: ({ share }) => console.log(share) })
   */
  async prepare(who: readonly (PersonOptions | Person)[], { scene, clothes = {}, sooner = false, progress, signal }: PrepareOptions = {}): Promise<void> {
    this.open()
    signal?.throwIfAborted()
    const wanted = new Map(who.map((one) => {
      if (one.seed === undefined) throw new TypeError('people.prepare needs a seed for everybody: without one nobody can tell who they will be.')
      const person = isPerson(one) ? one : createPerson(one)
      return [keyOf(person, clothes), person] as const
    }))
    const shares = new Map<string, number>(), until = AbortSignal.any([this.end.signal, ...(signal ? [signal] : [])])
    let last = 0
    const tell = (key: string, part: Progress['part'], share: number) => {
      shares.set(key, share)
      last = Math.max(last, [...shares.values()].reduce((sum, one) => sum + one, 0) / wanted.size)
      progress?.({ part, share: last })
    }
    await Promise.all([...wanted].map(async ([key, person]) => {
      let ready = this.kept.get(key)
      // asked for again, they are the last to go
      this.kept.delete(key)
      ready ??= this.finish(prepared(this.shop, person, clothes, until), scene, sooner, until, (part, share) => tell(key, part, share))
      this.kept.set(key, ready)
      ready.catch(() => this.kept.get(key) === ready && this.kept.delete(key))
      for (const [old, one] of this.kept) {
        if (this.kept.size <= Math.max(KEPT, wanted.size)) break
        this.kept.delete(old)
        one.then(({ figure }) => figure.dispose(), () => {})
      }
      await ready
      tell(key, 'upload', 1)
    }))
  }

  /**
   * Changes what you name about a human and keeps the rest, in the same place. The old body stays until the new one is made, and then what they were doing ends.
   * Give a whole `Person` and somebody else stands there. Of several changes asked for in a row only the last one shows, with all of them in it.
   * @example await people.change(ana, { weight: 72, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
   */
  async change(human: Human, what: Omit<PersonOptions, 'seed'> | Person, clothes: Clothes = {}): Promise<void> {
    this.open()
    if (this.all.get(human.id) !== human) throw new Error(`"${human.id}" is not one of these people.`)
    const from = this.changes.get(human) ?? human, wish = { person: isPerson(what) ? what : changePerson(from.person, what), clothes: { ...from.clothes, ...clothes } }
    this.changes.set(human, wish)
    const next = await this.ready(wish.person, wish.clothes)
    if (this.changes.get(human) !== wish || this.all.get(human.id) !== human) return next.figure.dispose()
    this.changes.delete(human)
    hidden.get(human)!.wear(next)
  }

  /**
   * Moves everybody to this moment. Call it once a picture, before rendering, with the milliseconds that `setAnimationLoop` gives.
   * After a long pause they go on from where they were.
   */
  update(ms: number): void {
    if (!Number.isFinite(ms)) throw new TypeError(`people.update needs the time in milliseconds, not ${ms}. renderer.setAnimationLoop((ms) => people.update(ms)) gives it.`)
    const seconds = Math.min(Math.max(0, ms - (this.last ?? ms)) / 1000, LONGEST * TICK)
    this.last = ms
    this.step(seconds)
  }

  /** Moves everybody on by some seconds, for games that keep their own time. Use this or `update`, not both. */
  step(seconds: number): void {
    this.owed += seconds
    let ticks = Math.floor(this.owed / TICK + 1e-6)
    this.owed = Math.max(0, this.owed - ticks * TICK)
    while (ticks-- > 0) for (const human of this.all.values()) hidden.get(human)!.tick()
    for (const human of this.all.values()) hidden.get(human)!.draw(this.owed / TICK, seconds, this.camera)
  }

  /** Takes somebody out of the scene and frees what they used. */
  remove(human: Human): void {
    if (this.all.get(human.id) !== human) return
    this.all.delete(human.id)
    hidden.get(human)!.end()
  }

  /** Removes everybody and ends the worker. */
  dispose(): void {
    if (this.ended) return
    this.ended = true
    this.end.abort(new Error('These people were disposed.'))
    for (const human of [...this.all.values()]) this.remove(human)
    for (const one of this.kept.values()) one.then(({ figure }) => figure.dispose(), () => {})
    this.kept.clear()
    this.object.removeFromParent()
    this.shop.dispose()
  }

  /** Whoever was prepared, or somebody made now. */
  private async ready(person: Person, clothes: Clothes, signal?: AbortSignal): Promise<Ready> {
    const key = keyOf(person, clothes), kept = this.kept.get(key)
    this.kept.delete(key)
    if (kept) return kept
    const next = await prepared(this.shop, person, clothes, signal)
    await next.hung
    return next
  }

  /** Waits until nothing about them is left to do when they are shown. */
  private async finish(making: Promise<Ready>, scene: THREE.Scene | undefined, sooner: boolean, signal: AbortSignal, tell: (part: Progress['part'], share: number) => void): Promise<Ready> {
    const ready = await making, { object } = ready.figure
    signal.addEventListener('abort', ready.stop, { once: true })
    try {
      signal.throwIfAborted()
      tell('person', 0.4)
      if (!sooner) await ready.taught
      signal.throwIfAborted()
      tell('person', 0.6)
      // the clothes find how they hang while the materials are compiled
      if (scene) await compiled(this.renderer, object, this.camera ?? new THREE.PerspectiveCamera(), scene, (share) => tell('materials', 0.6 + 0.3 * share))
      await ready.hung
      signal.throwIfAborted()
      if (!scene) return ready
      tell('upload', 0.9)
      await drawn(this.renderer)
      return ready
    } catch (error) {
      ready.figure.dispose()
      throw error
    } finally {
      signal.removeEventListener('abort', ready.stop)
    }
  }

  private open(): void {
    if (this.ended) throw new Error('These people were disposed. Call People.create again.')
  }
}
