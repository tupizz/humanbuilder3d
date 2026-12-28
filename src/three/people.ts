/** People in a three.js scene: `People` makes and moves them, `Human` is one of them. */
import * as THREE from 'three/webgpu'
import { vec3 } from 'three/tsl'
import type { Action, Actions, Doing, Flight, Job, Spot, Target, Vec3 } from '../human/act.ts'
import { changePerson, createPerson, type PersonOptions } from '../human/fields.ts'
import { Mind, placeOf, TICK } from '../human/mind.ts'
import { forward } from '../body/pose.ts'
import { inverse, rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { createGaze, type Gaze } from '../head/gaze.ts'
import type { Person } from '../person/person.ts'
import type { Vec3 as Point } from '../person/vec.ts'
import { coloursOf } from '../render/cloth.ts'
import { figure, type Figure } from '../viewer/person/figure.ts'
import { turnHead } from '../viewer/person/presence.ts'
import type { WorkshopOptions } from './options.ts'
import { workshop, type Workshop } from './workshop.ts'

export interface PeopleOptions extends WorkshopOptions {
  /** The renderer that draws the scene. It must be a WebGPURenderer, which also runs on WebGL 2. */
  renderer: THREE.WebGPURenderer
  /** People look at it now and then, as they do at somebody watching. */
  camera?: THREE.Camera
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

const HEAD = bone('head'), LONGEST = 5, isPerson = (who: PersonOptions | Person): who is Person => 'proportions' in who && 'origins' in who && 'eyes' in who && 'face' in who

/** What only `People` may do with a human. */
const hidden = new WeakMap<Human, Body>()
interface Body { wear(next: Awaited<ReturnType<typeof prepared>>): void; tick(): void; draw(share: number, seconds: number, camera: THREE.Camera | undefined): void; end(): void }

let make!: (id: string, first: Awaited<ReturnType<typeof prepared>>, spot: Spot) => Human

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

  /** Humans are made by `people.add`. */
  private constructor(id: string) {
    this.id = id
    this.object.name = id
  }

  static {
    make = (id, first, spot) => {
      const human = new Human(id), here = new THREE.Vector3()
      let shown: Figure, gaze: Gaze | undefined, rest: Point[]
      const settle = () => {
        const { at, facing } = human.mind.root
        human.object.position.set(...(at as [number, number, number]))
        human.object.rotation.y = facing
      }
      const body: Body = {
        wear({ person, clothes, built, figure: next }) {
          const old = shown, was = human.mind
          human.worn = { person, clothes }
          human.mind = new Mind(person, built.whole.measures, was ? { at: was.at, facing: was.facing } : spot)
          was?.end()
          const { head, measures } = built.whole
          rest = measures.rest as Point[]
          gaze = createGaze(person.seed, { eyes: [head.eyes[0], head.eyes[1]], pivot: [0, head.origin[1] - 0.01, head.origin[2] - 0.022] }, Math.max(0, person.age - 40) / 40)
          shown = next
          settle()
          if (old) {
            human.object.remove(old.object)
            old.dispose()
          }
          human.object.add(next.object)
          body.draw(1, 0, undefined)
        },
        tick: () => human.mind.tick(),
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

async function prepared(shop: Workshop, person: Person, clothes: Clothes, signal?: AbortSignal) {
  let shown: Figure | undefined, dropped = false
  const order = shop.make(person, { lids: (lids) => void (dropped || shown?.learn(lids)), moves: (moves) => void (dropped || shown?.wear(moves)) })
  const stop = () => order.forget()
  signal?.addEventListener('abort', stop, { once: true })
  try {
    const built = await Promise.race([order.built, ...(signal ? [new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true }))] : [])])
    signal?.throwIfAborted()
    const made = figure(built), dispose = made.dispose
    made.dispose = () => {
      dropped = true
      order.forget()
      dispose()
    }
    dye(made, person, clothes)
    shown = made
    return { person, clothes, built, figure: made }
  } finally {
    signal?.removeEventListener('abort', stop)
  }
}

/** The people of one scene, and the worker that makes them. */
export class People {
  /** Everybody. Add it to your scene. */
  readonly object = new THREE.Group()
  private readonly shop: Workshop
  private readonly camera?: THREE.Camera
  private readonly all = new Map<string, Human>()
  private readonly changes = new WeakMap<Human, { person: Person; clothes: Clothes }>()
  private last?: number
  private owed = 0
  private count = 0
  private ended = false

  private constructor(options: PeopleOptions) {
    this.shop = workshop(options)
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
    await people.shop.ready
    return people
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
    const person = isPerson(who) ? who : createPerson({ seed: number, ...who }), next = await prepared(this.shop, person, options.clothes ?? {}, options.signal)
    if (this.ended || this.all.has(id)) {
      next.figure.dispose()
      this.open()
      throw new Error(`There is already a human called "${id}".`)
    }
    let human: Human
    try {
      human = make(id, next, options)
    } catch (error) {
      next.figure.dispose()
      throw error
    }
    this.all.set(id, human)
    this.object.add(human.object)
    return human
  }

  /**
   * Changes what you name about a human and keeps the rest, in the same place. The old body stays until the new one is made, and then what they were doing ends.
   * Of several changes asked for in a row only the last one shows, with all of them in it.
   * @example await people.change(ana, { weight: 72, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
   */
  async change(human: Human, what: Omit<PersonOptions, 'seed'>, clothes: Clothes = {}): Promise<void> {
    this.open()
    if (this.all.get(human.id) !== human) throw new Error(`"${human.id}" is not one of these people.`)
    const from = this.changes.get(human) ?? human, wish = { person: changePerson(from.person, what), clothes: { ...from.clothes, ...clothes } }
    this.changes.set(human, wish)
    const next = await prepared(this.shop, wish.person, wish.clothes)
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
    for (const human of [...this.all.values()]) this.remove(human)
    this.object.removeFromParent()
    this.shop.dispose()
  }

  private open(): void {
    if (this.ended) throw new Error('These people were disposed. Call People.create again.')
  }
}
