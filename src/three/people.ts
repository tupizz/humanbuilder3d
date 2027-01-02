/** People in a three.js scene: `People` makes and moves them, `Human` is one of them. */
import * as THREE from 'three/webgpu'
import { clothesOf, createCharacter, personOf, readCharacter, type Character, type CharacterClothes, type CharacterMood, type CharacterMove } from '../character/character.ts'
import { checkedClothes } from '../character/check.ts'
import { MOVES } from '../character/lists.ts'
import type { Action, Actions, Doing, Flight, Held, Job, Spot, Target, Vec3 } from '../human/act.ts'
import { changePerson, createPerson, isPerson, type PersonOptions } from '../human/fields.ts'
import { Mind, track, TICK } from '../human/mind.ts'
import type { Shared } from '../motion/moves.ts'
import { liftOf } from '../body/ease.ts'
import { forward } from '../body/pose.ts'
import { inverse, rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { createGaze, type Gaze } from '../head/gaze.ts'
import { MOODS, type MoodName } from '../head/moods.ts'
import type { Person } from '../person/person.ts'
import type { Vec3 as Point } from '../person/vec.ts'
import { orderFor, styleOf } from '../clothes/style.ts'
import { coloursOf, SHOES } from '../clothes/colors.ts'
import { levelAt } from '../render/levels.ts'
import { dye } from '../render/dye.ts'
import { hairSpec } from '../hair/spec.ts'
import { createFeelings, type Bring } from '../viewer/person/feelings.ts'
import { figure, replace, type Figure, type Left } from '../viewer/person/figure.ts'
import type { Near } from '../worker/near.ts'
import { turnHead } from '../viewer/person/presence.ts'
import { compiled, drawn } from './compiled.ts'
import type { WorkshopOptions } from './options.ts'
import type { Hung, Lids } from '../worker/people.ts'
import type { Moves } from '../clothes/moves.ts'
import { HELP, workshop, type Built, type Order, type Workshop } from './workshop.ts'

export interface PeopleOptions extends WorkshopOptions {
  /** The renderer that draws the scene. It must be a WebGPURenderer, which also runs on WebGL 2. */
  renderer: THREE.WebGPURenderer
  /** People look at it now and then, as they do at somebody watching. */
  camera?: THREE.Camera
  /** Told how far the files are. */
  progress?: (progress: Progress) => void
  /** Somebody will be held as soon as they are there: the worker for `people.hold` gets ready while the first person is made, so that the first touch is answered. */
  hold?: boolean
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
/** A complete outfit from a character, with optional color overrides. Omitted clothes come from the seed. */
export interface Clothes { pieces?: CharacterClothes; shirt?: THREE.ColorRepresentation; trousers?: THREE.ColorRepresentation; shoes?: THREE.ColorRepresentation }
const checkedOutfit = (clothes?: Clothes | null): Clothes => clothes?.pieces === undefined ? clothes ?? {} : { ...clothes, pieces: checkedClothes(clothes.pieces) }
/** A complete replacement brings its own colors. A single swatch edits the current outfit. */
const wearing = (before: Clothes, next?: Clothes | null): Clothes => next?.pieces ? { ...next } : { ...before, ...next }
export interface AddOptions extends Spot {
  /** Name to find this human by in `people.humans`. */
  id?: string
  /** Omit this or pass `null` to use the character's outfit or the seed's default. */
  clothes?: Clothes | null
  /** Stops the making of somebody nobody waits for any more. */
  signal?: AbortSignal
}
/** A place, somebody with an `at`, or an object of the scene. */
export type Look = Target | THREE.Object3D
/** What a face can show, from ease to tiredness. */
export type Mood = 'calm' | 'smile' | 'grin' | 'laugh' | 'attention' | 'doubt' | 'worry' | 'tired'
type Args<P> = Record<never, never> extends P ? [how?: P] : [how: P]

/** What somebody was asked to become; `stop` ends the making of it when a newer wish comes. */
interface Wish { person: Person; clothes: Clothes; stop: AbortController }
/** Milliseconds without a new wish after which somebody who follows a finger is made exactly. */
const REST = 140
const HEAD = bone('head'), LONGEST = 5, KEPT = 3

/** What of an order goes on by itself, wherever they are. */
function moveOf(action: Action, how: { to?: unknown }): CharacterMove | undefined {
  if (!Object.hasOwn(MOVES, action) || how.to !== undefined) return undefined
  const name = action as CharacterMove['name'], options = Object.entries(how).filter(([key, value]) => Object.hasOwn(MOVES[name].options, key) && value !== undefined)
  return { name, ...Object.fromEntries(options) }
}

/** What only `People` may do with a human. */
const hidden = new WeakMap<Human, Body>()
interface Body {
  feel(mood: MoodName | null, amount: number): void
  readonly built: Built
  /** whether their clothes know how to move */
  readonly knows: boolean
  /** For the figure that takes the place of this one: every material goes on. */
  handOver(): Left
  /** whether nothing is in their hands */
  readonly free: boolean
  /** whether the body on show is the one of their record, and not about the next one */
  readonly exact: boolean
  /** Does it as soon as nothing is in their hands, or they are gone: whoever has something keeps the body whose hands are on it. It is done in the very tick, before anybody can ask for more.
   *  What nobody waits for any more is forgotten at once. */
  empty<T>(then: () => T, signal: AbortSignal): Promise<T>
  wear(next: Ready): void
  /** what they are called in their character */
  call(name?: string): void
  /** other colors on the clothes they have */
  dye(clothes: Clothes): void
  /** the body they will have, as well as it can be told at once */
  near(near: Near, person: Person): void
  tick(): void; draw(share: number, seconds: number, camera: THREE.Camera | undefined): void
  end(): void
}

let make!: (id: string, first: Ready, spot: Spot, from: Shared, bring: Bring) => Human

/** Somebody in the scene. `people.add` makes them. */
export class Human {
  /** The name they were given, or `human-1`, `human-2` and so on. */
  readonly id: string
  /** Moves with the person. Its own place is where they were put, so read `at` to know where they are. */
  readonly object = new THREE.Group()
  private mind!: Mind
  private worn!: { person: Person; clothes: Clothes }
  private drawn!: Person
  private watched?: () => Vec3
  private removed = false
  private reviewDetail = false
  private taught!: Promise<void>
  private called?: string
  private felt?: CharacterMood
  /** the last order, and what of it a character can hold */
  private going?: { job: Job; move?: CharacterMove }

  /** Humans are made by `people.add`. */
  private constructor(id: string) {
    this.id = id
    this.object.name = id
  }

  static {
    make = (id, first, spot, from, bring) => {
      const human = new Human(id), here = new THREE.Vector3()
      const feelings = createFeelings(bring, (why) => console.error(`"${id}" cannot move their face:`, why))
      let shown: Figure, dressed: Built, gaze: Gaze | undefined, rest: Point[], knows = false, handed = false
      /** the bones they were made on, while others are shown */
      let bones: Point[] | undefined
      /** what waits for empty hands, the oldest first */
      const waits: (() => void)[] = [], free = () => human.removed || human.mind.free, turn = () => { while (waits.length && free()) waits.shift()!() }
      const settle = () => {
        const { at, facing } = human.mind.root
        human.object.position.set(...(at as [number, number, number]))
        human.object.rotation.y = facing
      }
      const body: Body = {
        get built() { return dressed },
        get knows() { return knows },
        get free() { return free() },
        get exact() { return !bones },
        feel: feelings.feel,
        empty: (then, signal) => new Promise((yes, no) => {
          const does = () => {
            signal.removeEventListener('abort', leaves)
            try { yes(then()) } catch (why) { no(why) }
          }
          const leaves = () => {
            const at = waits.indexOf(does)
            if (at >= 0) waits.splice(at, 1)
            no(signal.reason)
          }
          if (signal.aborted) return leaves()
          signal.addEventListener('abort', leaves, { once: true })
          waits.push(does)
          turn()
        }),
        handOver() {
          handed = true
          return shown.handOver()
        },
        wear({ person, clothes, built, figure: next, taught }) {
          const old = shown, was = human.mind, still = was?.person.seed === person.seed, same = handed && still
          // A change of cut keeps the pose. Only a handover also keeps the learned fit.
          if (!same) knows = false
          if (!still) human.called = undefined
          human.taught = knows ? Promise.resolve() : taught
          void taught.then(() => { if (shown === next) knows = true })
          human.worn = { person, clothes }
          human.drawn = person
          human.mind = new Mind(person, built.whole.measures, was ? { at: was.at, facing: was.facing } : spot, from, still ? was : undefined)
          was?.end()
          const { head, measures } = built.whole
          rest = measures.rest as Point[]
          bones = undefined
          if (!still) gaze = createGaze(person.seed, { eyes: [head.eyes[0], head.eyes[1]], pivot: [0, head.origin[1] - 0.01, head.origin[2] - 0.022] }, Math.max(0, person.age - 40) / 40)
          // whoever was prepared was made without knowing what this face does
          if (still && !same) next.goOn(old.face)
          shown = next
          dressed = built
          settle()
          // A hidden tab may never draw the next two pictures that release the old figure.
          if (old && globalThis.document?.hidden) {
            human.object.remove(old.object).add(next.object)
            old.dispose()
          } else replace(human.object, old, next)
          handed = false
          feelings.wear(next, person, built.whole)
          body.draw(1, 0, undefined)
        },
        call(name) { human.called = name },
        dye(clothes) {
          human.worn = { ...human.worn, clothes }
          dye(shown.object, human.person.seed, clothes)
        },
        near(near, person) {
          shown.reshape(near, hairSpec(person).grey)
          human.drawn = person
          bones ??= rest
          rest = near.shape.measures.rest as Point[]
        },
        tick() {
          human.mind.wear(dressed.lap)
          human.mind.tick()
          turn()
        },
        draw(share, seconds, camera) {
          settle()
          const { pose, breath } = human.mind.pose(share), { position, rotation } = forward(rest, pose), from = position[HEAD], back = inverse(rotation[HEAD])
          // the gaze thinks in the space of the resting head
          const seen = (at?: Vec3) => { if (!at) return undefined; const p = human.mind.inside(at); return rotate(back, [p[0] - from[0], p[1] - from[1], p[2] - from[2]]).map((v, k) => v + rest[HEAD][k]) as Point }
          const at = human.mind.pointing ?? human.watched?.(), viewer = camera && (camera.getWorldPosition(here).toArray() as Vec3)
          const look = gaze!.advance(seconds, { viewer: seen(viewer), finger: seen(at) }, feelings.advance(seconds))
          // At the end of a camera move, choose once as for a newly shown portrait.
          // Otherwise the lower detail used at a distance can persist inside the hysteresis band.
          const level = shown.level, review = human.reviewDetail && level.fixed === undefined
          if (review) level.fixed = levelAt(level.pixels, 0)
          human.reviewDetail = false
          shown.pose({ ...pose, rotations: turnHead(pose.rotations, look.head) }, { belly: breath, ribs: breath })
          if (review) level.fixed = undefined
          shown.look(look)
          shown.object.position.y = bones ? liftOf(bones, rest, pose) : 0
        },
        end() {
          human.removed = true
          feelings.end()
          turn()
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
  /** @internal Reconsider detail from the last picture when the builder settles. */
  reconsiderDetail(): void { this.reviewDetail = true }
  /** Whose body is drawn: `person`, or, while they follow a finger after `people.hold`, about who they are asked to become. */
  get shown(): Person { return this.drawn }
  /** The requested outfit, including pieces, patterns and color overrides. Read `human.character.clothes` for the full outfit with seed colors filled in. */
  get clothes(): Clothes { return this.worn.clothes }
  /**
   * All of them as they are now, for a file or a link: their name, body, clothes, what their face shows and what they go on doing. Where they stand, and a walk to some place, belong to the scene.
   * A wave keeps its width. Its hand and walking speed, the turn in a conversation and a pointing target belong to the scene.
   * It throws a `CharacterError` for somebody made from a record with values that no character may have.
   * @example localStorage.setItem('ana', writeCharacter(ana.character))
   */
  get character(): Character {
    const { person, clothes } = this.worn, drawn = coloursOf(person.seed), color = (of: THREE.ColorRepresentation) => ({ color: `#${new THREE.Color(of).getHexString()}` })
    return createCharacter({
      name: this.called, person, mood: this.felt, move: this.going?.job.status === 'running' ? this.going.move : undefined,
      clothes: {
        ...clothes.pieces,
        top: { ...clothes.pieces?.top, ...color(clothes.shirt ?? clothes.pieces?.top.color ?? drawn.shirt) },
        bottom: { ...clothes.pieces?.bottom, ...color(clothes.trousers ?? clothes.pieces?.bottom.color ?? drawn.trousers) },
        shoes: { ...clothes.pieces?.shoes, ...color(clothes.shoes ?? clothes.pieces?.shoes.color ?? SHOES) },
      },
    })
  }
  /** Waits until their clothes and lids move as they will from then on. That is so from the start for whoever was prepared without `sooner`, unless they were asked for before they were ready. */
  get ready(): Promise<void> { return this.taught }
  /** Where they are now, on the floor between their feet, in the space of `people.object`. */
  get at(): Vec3 { return this.mind.at }
  /** Where the body in the picture is, in the same space as `at`, which can be a sixtieth of a second ahead of it. A camera that follows `center` keeps a runner steady. */
  get center(): Vec3 { return this.mind.center }
  /** The way they face, in radians: 0 along +Z, a quarter turn along +X. */
  get facing(): number { return this.mind.facing }
  /** Meters a second. */
  get speed(): number { return this.mind.speed }
  /** What the body does: `'stand'`, `'walk'`, `'run'`, `'crouch'`, or `'up'` and `'down'` on stairs. */
  get doing(): Doing { return this.mind.doing }
  /** Experimental. The flights that `do('stairs')` made, for drawing them. */
  get stairs(): readonly Flight[] { return this.mind.stairs }
  /**
   * What they have, from the moment they go for it until it lies on the floor again. The drawing of it is yours: put it there after every `people.update`, and leave it where it was when this is undefined.
   * @example
   * const crate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.28), new THREE.MeshStandardMaterial({ color: '#b8956a' }))
   * crate.visible = false
   * scene.add(crate)
   * studio.onFrame(() => {
   *   if (!ana.has) return
   *   crate.visible = true
   *   crate.position.set(...ana.has.at)
   *   crate.quaternion.set(...ana.has.turn)
   * })
   * const job = ana.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 8 } })
   * if (await job.done === 'interrupted') console.log(job.error?.message)
   * await ana.do('walk', { to: [0.6, 0, 0.6] }).done
   * await ana.do('put').done
   */
  get has(): Held | undefined { return this.mind.has }

  /**
   * Tells them to do something, in place of what they were doing.
   * @example await ana.do('walk', { to: [2, 0, 3] }).done
   */
  do<A extends Action>(action: A, ...[how]: Args<Actions[A]>): Job {
    const given = (how ?? {}) as Actions[A], job = this.living.do(action, given)
    if (job.status === 'running') this.going = { job, move: moveOf(action, given as { to?: unknown }) }
    return job
  }
  /** Eyes and head follow a target. `null` gives them back to the person. */
  look(at: Look | null): void {
    void this.living
    if (!at) { this.watched = undefined; return }
    const here = new THREE.Vector3()
    this.watched = track(at instanceof THREE.Object3D ? { get at() { return at.getWorldPosition(here).toArray() as Vec3 } } : at, 'look')
  }
  /**
   * Shows on their face how they feel, from there on: `'calm'`, `'smile'`, `'grin'`, `'laugh'`, `'attention'`, `'doubt'`, `'worry'` or `'tired'`, from 0 to 1 strong. `null` gives the face back its rest.
   * Their mouth is fitted for it once they are near, away from the page, which takes about a second, and again when their body changes meanwhile.
   * Whoever is less than 560 pixels of the screen tall rests their face, and takes the feeling up again above 620. That is from head to feet, with what the picture cuts off.
   * @example ana.feel('laugh', 0.8)
   */
  feel(mood: Mood | null, amount = 1): void {
    void this.living
    if (mood !== null && !Object.hasOwn(MOODS, mood)) throw new TypeError(`Nobody can feel "${String(mood)}". There are ${Object.keys(MOODS).join(', ')}, and null.`)
    if (!(amount >= 0 && amount <= 1)) throw new TypeError(`How strong is a number from 0 to 1, and got ${String(amount)}.`)
    this.felt = mood ? { name: mood, strength: amount } : undefined
    hidden.get(this)!.feel(mood, amount)
  }
  /** Puts them somewhere else at once, standing. Not with something in their hands: that has to be put down first. */
  place(spot: Spot): void { this.living.place({ at: spot.at ?? this.at, facing: spot.facing ?? this.facing }) }
  /** Stops walking and stands. */
  stop(): Job { return this.do('stop') }
}
interface Prepared {
  onto?: { knows: boolean; left(): Left; puts(make: () => Ready): Promise<Ready> }
  expected?: boolean
  sooner?: boolean
  wants?(wanted: Order['wanted']): void
}

/** One listener for all the waits in a request. A scene's signal can outlive many figures. */
function interruptible(signal?: AbortSignal, stop?: () => void) {
  let release = () => {}
  const aborted = signal && new Promise<never>((_, reject) => {
    const leave = () => { stop?.(); reject(signal.reason) }
    if (signal.aborted) return leave()
    signal.addEventListener('abort', leave, { once: true })
    release = () => signal.removeEventListener('abort', leave)
  })
  const wait = <T>(work: Promise<T>) => aborted ? Promise.race([work, aborted]) : work
  return { wait, release }
}

/** `onto` gives what a figure that is there already leaves to this one, once this one can take its place, and `puts` it there when it may. `hung` waits until the clothes hang as they do on who stands, `taught` until lids and clothes move as they will from then on. Whoever is only `expected` comes after all that somebody waits for, and `wants` is told how to say that they are waited for after all, or no more. */
async function prepared(shop: Workshop, person: Person, clothes: Clothes, signal?: AbortSignal, { onto, expected, sooner, wants }: Prepared = {}): Promise<Ready> {
  // what the workers say before there is a figure is kept for it: one that takes the place of another may have to wait for empty hands
  let shown: Figure | undefined, hangs: Hung | undefined, blinks: Lids | undefined, moved: Moves | undefined, learnt = Promise.resolve(), dropped = false, done!: () => void, lie!: () => void
  const taught = new Promise<void>((yes) => (done = yes)), hung = new Promise<void>((yes) => (lie = yes))
  const learns = (on: Figure, lids: Lids) => {
    learnt = new Promise((end) => {
      const steps = on.learning(lids), step = () => (dropped || steps.next().done ? end() : void setTimeout(step))
      step()
    })
  }
  const goes = (moves: Moves) => {
    if (!dropped) shown?.wear(moves)
    void learnt.then(done)
  }
  const order = shop.make(orderFor(person, clothes.pieces), {
    hung(hung) {
      hangs = hung
      if (!dropped) shown?.hang(hung)
      lie()
    },
    lids(lids) {
      blinks = lids
      if (shown) learns(shown, lids)
    },
    moves(moves) {
      moved = moves
      if (shown || dropped) goes(moves)
    },
    untaught() {
      lie()
      done()
    },
  }, { expected, sooner })
  wants?.(order.wanted)
  const { wait, release } = interruptible(signal, order.forget)
  const stopped = () => {
    order.forget()
    lie()
    done()
  }
  try {
    const built = await wait(order.built)
    // clothes that never learnt to move cannot be taken over by the next ones
    if (onto && !onto.knows) await wait(hung)
    const make = (): Ready => {
      signal?.throwIfAborted()
      const made = figure(built, onto?.left()), dispose = made.dispose
      if (hangs) made.hang(hangs)
      made.dispose = () => {
        dropped = true
        stopped()
        dispose()
      }
      dye(made.object, person.seed, clothes)
      shown = made
      if (blinks) learns(made, blinks)
      if (moved) goes(moved)
      return { person, clothes, built, figure: made, hung, taught, stop: stopped }
    }
    return onto ? await wait(onto.puts(make)) : make()
  } finally {
    release()
  }
}

interface Ready { person: Person; clothes: Clothes; built: Built; figure: Figure; hung: Promise<void>; taught: Promise<void>; stop(): void }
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
  /** how to say whether somebody waits for them now */
  private readonly wants = new WeakMap<Promise<Ready>, Order['wanted']>()
  private readonly all = new Map<string, Human>()
  private readonly changes = new WeakMap<Human, Wish>()
  /** who is changed at once, whether the worker has still to be told how they are now, and whether it is answering */
  private held?: Human
  private untold = false
  private trailing = false
  private last?: number
  private owed = 0
  private count = 0
  private ended = false
  private readonly end = new AbortController()

  private constructor(options: PeopleOptions) {
    this.shop = workshop(options, options.progress && ((share) => options.progress!({ part: 'files', share })), () => { if (this.held) void this.trail(this.held) }, options.hold)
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
   * Use `'gesture'` for all three gestures or load `'wave'`, `'talk'` or `'point'` separately.
   * The first order for a movement also loads any data it needs.
   * @example await people.bring('crouch')
   */
  bring(what: 'stairs' | 'crouch' | 'gesture' | 'wave' | 'talk' | 'point'): Promise<void> {
    this.open()
    return this.shop.movement.bring(what)
  }

  /** Everybody here, by `id`. */
  get humans(): ReadonlyMap<string, Human> { return this.all }

  /**
   * Makes somebody and puts them in the scene. Without a `seed` everybody added is somebody else, in the same order every time.
   * A character comes dressed, with their mood on their face, and begins what they do. `clothes` in the options goes before theirs.
   * @example const ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [1, 0, 0] })
   */
  async add(who: PersonOptions | Person | Character = {}, options: AddOptions = {}): Promise<Human> {
    this.open()
    if ('format' in who || 'person' in who) {
      const character = readCharacter(who), human = await this.add(personOf(character), { ...options, clothes: wearing(clothesOf(character), options.clothes) }), { mood, move } = character
      hidden.get(human)!.call(character.name)
      if (mood) human.feel(mood.name, mood.strength)
      if (move) { const { name, ...how } = move; human.do(name, how) }
      return human
    }
    const clothes = checkedOutfit(options.clothes)
    const number = ++this.count, id = options.id ?? `human-${number}`
    if (this.all.has(id)) throw new Error(`There is already a human called "${id}".`)
    const person = isPerson(who) ? who : createPerson({ seed: number, ...who }), next = await this.ready(person, clothes, options.signal)
    if (this.ended || this.all.has(id)) {
      next.figure.dispose()
      this.open()
      throw new Error(`There is already a human called "${id}".`)
    }
    let human: Human
    try {
      human = make(id, next, options, this.shop.movement, this.shop.feel)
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
    clothes = checkedOutfit(clothes)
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
      const joining = !!ready
      const forget = () => { if (this.kept.get(key) === ready) this.kept.delete(key) }
      // asked for again, they are the last to go
      this.kept.delete(key)
      if (!ready) {
        let wanted: Order['wanted'] = () => {}, now!: () => void
        // whoever is asked for meanwhile learns while they are shown, as somebody new does
        const asked = new Promise<void>((yes) => (now = yes))
        ready = this.finish(prepared(this.shop, person, clothes, until, { expected: true, sooner, wants: (own) => void (wanted = own) }), scene, asked, until, (part, share) => tell(key, part, share))
        // A second selection can ask for this cut again before the canceled promise rejects.
        until.addEventListener('abort', forget, { once: true })
        // One caller leaving must not lower the priority for the others.
        let waiting = 0
        this.wants.set(ready, (yes) => {
          waiting += yes ? 1 : -1
          wanted(waiting > 0)
          if (yes) now()
        })
      }
      this.kept.set(key, ready)
      // Every explicit sooner request has the priority of add/change, even for a prepared roll.
      const wants = this.wants.get(ready)!
      if (sooner) wants(true)
      for (const [old, one] of this.kept) {
        if (this.kept.size <= Math.max(KEPT, wanted.size)) break
        this.kept.delete(old)
        one.then(({ figure }) => figure.dispose(), () => {})
      }
      // Only the original caller owns the work. Others may stop waiting independently.
      const shared = joining && interruptible(until, () => { if (sooner) wants(false) })
      try {
        await (shared ? shared.wait(ready) : ready)
        until.throwIfAborted()
      } catch (why) {
        if (!shared) forget()
        throw why
      } finally {
        if (shared) shared.release()
        else until.removeEventListener('abort', forget)
      }
      // where a finger is followed, whoever comes next will be too
      if (this.held) this.shop.fit(orderFor(person, clothes.pieces))
      tell(key, 'upload', 1)
    }))
  }

  /**
   * Gets one human ready to follow a finger: from then on `change` shows about how they will look within a few hundredths of a second, and the exact body once the finger rests.
   * Hair, skin and clothes only go along until then. It takes a worker of its own, which needs about half a second to open its files unless `People.create` was told `hold`, and one human at a time.
   * @example people.hold(ana); addEventListener('pointermove', (e) => people.change(ana, { weight: 55 + e.clientX / 40 }))
   */
  hold(human: Human): void {
    this.open()
    if (this.all.get(human.id) !== human) throw new Error(`"${human.id}" is not one of these people.`)
    this.held = human
    this.untold = true
    this.inform()
  }
  /** Tells the worker who will be changed. */
  private inform(): void {
    if (!this.untold || !this.held || this.ended) return
    this.untold = false
    this.shop.hold(hidden.get(this.held)!.built)
  }

  /**
   * Changes what you name about a human and keeps the rest, in the same place. The old body stays until the new one is made, and then what they were doing ends.
   * Whoever has something in their hands keeps the old body until it is on the floor, and only then does the promise end.
   * Where only colors change the body stays: the next picture shows them, and whatever they do goes on.
   * Omit `clothes` or pass `null` to keep the current outfit.
   * When only the cut changes, pass the scene to compile the new materials before the swap.
   * Give a whole `Person` and somebody else stands there. Of several changes asked for in a row only the last one shows, with all of them in it.
   * @example await people.change(ana, { weight: 72, hair: { style: 'bob' } }, { shirt: '#7a2e2e' })
   */
  async change(human: Human, what: Omit<PersonOptions, 'seed'> | Person, clothes: Clothes | null = {}, scene?: THREE.Scene): Promise<void> {
    this.open()
    if (this.all.get(human.id) !== human) throw new Error(`"${human.id}" is not one of these people.`)
    const had = this.changes.get(human), from = had ?? human, wish: Wish = { person: isPerson(what) ? what : changePerson(from.person, what), clothes: wearing(from.clothes, checkedOutfit(clothes)), stop: new AbortController() }
    const body = hidden.get(human)!
    // Colors and the weave can change in place. A different cut needs its own fit and learned movements.
    const sameCut = JSON.stringify(styleOf(wish.clothes.pieces)) === JSON.stringify(styleOf(human.clothes.pieces))
    const samePerson = keyOf(wish.person, {}) === keyOf(human.person, {})
    if (sameCut && body.exact && samePerson) {
      this.changes.delete(human)
      had?.stop.abort()
      return body.dye(wish.clothes)
    }
    this.changes.set(human, wish)
    had?.stop.abort()
    const current = () => this.changes.get(human) === wish && this.all.get(human.id) === human
    const wear = (next: Ready) => {
      if (!current()) return next.figure.dispose()
      this.changes.delete(human)
      body.wear(next)
      if (this.held !== human) return
      this.untold = true
      // once the picture is out, or before the first question about it
      setTimeout(() => this.inform())
    }
    try {
      // Register the wish before preparing its clothes so even an undo cancels the previous change immediately.
      if (scene && samePerson && !sameCut) {
        await this.prepare([wish.person], { clothes: wish.clothes, scene, sooner: true, signal: wish.stop.signal })
        if (!current()) return
      }
      const refit = wish.person.seed === human.person.seed && !this.kept.has(keyOf(wish.person, wish.clothes))
      // Follow the finger in the current clothes, even while a different cut is on the way.
      if (refit && this.held === human && this.shop.follows) {
        void this.trail(human)
        await new Promise((rest) => setTimeout(rest, REST))
        if (!current()) return
      }
      if (refit && sameCut) {
        const puts = (make: () => Ready) => body.empty(() => {
          const next = make()
          wear(next)
          return next
        }, wish.stop.signal)
        await prepared(this.shop, wish.person, wish.clothes, wish.stop.signal, { onto: { knows: body.knows, left: () => body.handOver(), puts } })
      } else {
        const next = await this.ready(wish.person, wish.clothes, wish.stop.signal)
        await body.empty(() => wear(next), wish.stop.signal).catch((why) => {
          if (!current()) next.figure.dispose()
          throw why
        })
      }
    } catch (why) {
      // a newer wish took the place of this one, or they were removed
      if (!current()) return
      this.changes.delete(human)
      throw why
    }
  }
  /** Shows about how somebody will look, one answer after the other, until they are made. */
  private async trail(human: Human): Promise<void> {
    if (this.trailing) return
    this.trailing = true
    try {
      for (let wish = this.changes.get(human), shown: Wish | undefined; wish && wish !== shown && wish.person.seed === human.person.seed; wish = this.changes.get(human)) {
        this.inform()
        const body = hidden.get(human)!, built = body.built
        const near = await this.shop.near(wish.person)
        if (!near || !this.changes.has(human) || this.held !== human || !body.free) return
        // Each build owns its cut and vertex order. Ask again for the new
        // figure even if the finger moved on while this answer was in flight.
        if (body.built !== built) continue
        body.near(near, wish.person)
        shown = near.more ? undefined : wish
      }
    } finally {
      this.trailing = false
    }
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

  /**
   * Moves everybody on by some seconds, for games that keep their own time. Use this or `update`, not both.
   * Whoever is in no picture goes on like the others, and costs little: their skin, clothes and lids wait for the first picture that shows them or their shadow.
   */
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
    this.changes.get(human)?.stop.abort()
    if (this.held === human) this.held = undefined
    hidden.get(human)!.end()
  }

  /** Removes everybody and ends the workers. */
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
    if (kept) {
      const wants = this.wants.get(kept)
      wants?.(true)
      // whoever nobody waits for any more goes back to where they were, behind those who are waited for
      const { wait, release } = interruptible(signal, () => { this.kept.set(key, kept); wants?.(false) })
      try {
        const next = await wait(kept)
        signal?.throwIfAborted()
        return next
      } finally {
        release()
      }
    }
    const next = await prepared(this.shop, person, clothes, signal)
    await next.hung
    if (signal?.aborted) {
      next.figure.dispose()
      throw signal.reason
    }
    return next
  }

  /** Waits until nothing about them is left to do when they are shown. From `sooner` on what they learn is left. */
  private async finish(making: Promise<Ready>, scene: THREE.Scene | undefined, sooner: Promise<void>, signal: AbortSignal, tell: (part: Progress['part'], share: number) => void): Promise<Ready> {
    const ready = await making, { object } = ready.figure
    signal.addEventListener('abort', ready.stop, { once: true })
    try {
      signal.throwIfAborted()
      tell('person', 0.4)
      await Promise.race([ready.taught, sooner])
      signal.throwIfAborted()
      tell('person', 0.6)
      // the clothes find how they hang while the materials are compiled
      if (scene) await compiled(this.renderer, object, this.camera ?? new THREE.PerspectiveCamera(), scene, (share) => tell('materials', 0.6 + 0.3 * share))
      await ready.hung
      signal.throwIfAborted()
      if (!scene) return ready
      tell('upload', 0.9)
      await drawn(this.renderer)
      signal.throwIfAborted()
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
