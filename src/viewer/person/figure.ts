/** A whole person on the stage: body, head, and all that hangs on the bone of the head. */
import * as THREE from 'three/webgpu'
import type { Pose } from '../../body/pose.ts'
import { LID_REACH, LIDS, type Expression, type Lid } from '../../head/base/face.ts'
import { restJoints } from '../../body/rig.ts'
import { bone } from '../../body/skeleton.ts'
import { MARK } from '../../body/skin.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Lines } from '../../head/acting.ts'
import type { Look } from '../../head/gaze.ts'
import { LID_WAY, lidFall } from '../../head/moods.ts'
import type { LidMoves, Roots } from '../../person/whole.ts'
import { folding, skinMesh, type SkinMesh } from '../../render/bodyMesh.ts'
import { coloursOf } from '../../clothes/colors.ts'
import { clothe, type Clothed, type Tailored } from '../../render/cloth.ts'
import { hairObject, pictureHeight, type HairDye } from '../../render/hair.ts'
import { GROWN, levelAt, patience, sighting, type Level } from '../../render/levels.ts'
import { headMesh } from '../../render/headMesh.ts'
import { lidded, lidMesh, type Lidded } from '../../render/lidded.ts'
import { rooted } from '../../render/rooted.ts'
import { skullOf } from '../../render/light.ts'
import { isShadow, pixelsPerMeter, tallOf } from '../../render/seen.ts'
import { sighted } from '../../render/sighted.ts'
import { compiled } from '../../three/compiled.ts'
import { skinAttributes } from '../../skin/paint.ts'
import { createLook } from '../face/look.ts'
import { feels, type Felt, type Head } from './feels.ts'
import { tintRoots } from '../hair/wear.ts'
import type { Built, Feeling } from '../../three/workshop.ts'
import type { Near } from '../../worker/near.ts'
import type { Hung, Lids } from '../../worker/people.ts'

/** Lids that learn while somebody looks stay as they are, and go over to what they learnt while the eyes turn this many degrees away, or in the next blink. */
const LEAVES = 8
const INSIDE = ['upper', 'lower', 'gums', 'tongue'], THIN = ['tear', 'caruncle', 'hair-lashes']
const names = Object.keys(LIDS) as Lid[], DEG = Math.PI / 180, HEAD = bone('head'), HIPS = bone('pelvis')

export interface Figure {
  object: THREE.Group
  /** which of the three versions is drawn; without `fixed` it goes by the height of the person in the last picture */
  level: { now: Level; pixels: number; fixed?: Level }
  body: SkinMesh
  /** hair of the head, brows, lashes and beard, bending with the skeleton */
  hair: THREE.Group
  /** hangs in the bone of the head, in the coordinates of the person at rest */
  skull: THREE.Group
  /** `weights` are those of the breath. The bones move at once. Skin, clothes and what lies on them wait for a picture that shows this person, or a shadow of theirs. */
  pose(pose: Pose, weights?: Record<string, number>): void
  /** where the eyes point and how far the lids are shut; the turn of the head belongs to the pose */
  look(look: Look): void
  /** from here on the lids move with the eyes and blink */
  learn(lids: Lids): void
  /** the same a little at a time: they move once the last piece is done */
  learning(lids: Lids): Generator<void, void>
  /** From here on the face can move, once the last piece is done: what grows on the skin has to find where it stands, and that would hold up one picture. `express` tells how much of each muscle, how far the lids come down for it, 1 to the middle of the pupil, and how deep the skin folds; it shows with the next `look`. A piece that gives a promise is best gone on from once that is kept. */
  feeling(feeling: Feeling): Generator<Promise<void> | void, void>
  express(moves: Expression, lids?: number, lines?: Lines): void
  /** whether an expression would show, as far as the last picture tells: somebody sees them, and from close by */
  readonly near: boolean
  /** what the face does now, for another figure of the same person */
  readonly face: Face
  /** The face of a figure of the same person that knew nothing of this one goes on here. */
  goOn(face: Face): void
  /** makes the first squat or turn as cheap as the later ones, at the price of a moment now */
  prepare(): void
  /** The same between the pictures. */
  prepared(): Promise<void>
  /** how the clothes hang in the first pose, until they know how they move */
  hang(hung: Hung): void
  /** from here on the clothes go with the pose at next to no cost */
  wear(moves: Moves): void
  /** The same person in another shape, at once: hair and clothes only go along. It shows with the next pose. */
  reshape(near: Near, grey: number): void
  /** For the figure that takes the place of this one. `dispose` then leaves what is handed over, and comes once the new one was drawn. */
  handOver(): Left
  dispose(): void
}
/** what an expression asks of the face */
interface Wanted { moves: Expression; lids: number }
interface Face { felt?: Felt; wanted: Wanted }
/** What outlives a figure: every material, how the clothes move and how the lids do. */
export interface Left { look: ReturnType<typeof createLook>; materials: THREE.Material[]; clothes?: Tailored; hair: HairDye; lids?: Lids; face: Face }

/** Puts one figure in the place of another in one picture. The old one goes once the new one was drawn, or the shaders they share would be compiled again. */
export function replace(parent: THREE.Object3D, old: Figure | undefined, next: Figure): void {
  if (old) parent.remove(old.object)
  parent.add(next.object)
  if (old) requestAnimationFrame(() => requestAnimationFrame(old.dispose))
}

/** Who is on the stage, by seed, for the tools that measure the page. */
export type OnStage = Record<number, { built: Built; body: SkinMesh; level: Figure['level'] }>
const onStage = ((globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE ??= {})

/** `before` comes from the figure of the same person that this one replaces. */
export function figure(built: Built, before?: Left): Figure {
  const { whole, person, breaths, plan, mark, folds, levels, hair, roots, atlas, outfit } = built, covered = outfit ? outfit.hidden.map((h, t) => h | plan.hidden[t]) : plan.hidden, look = before?.look ?? createLook(), skin = before ? look.skin.material : folding(look.skin.material), bare = skinMesh(whole.body, outfit ? mark.map((k) => (k === MARK.shirt || k === MARK.shorts ? MARK.body : k)) : mark, whole.measures, folds, whole.scale, { ...breaths }, levels.map((l) => l.body), [...plan.cut, ...plan.neck.flatMap((n) => Array.from(n.ids))], covered)
  // a copy, because whoever moves this person still goes by the first ones
  const measures = { ...whole.measures }
  const dressed: Clothed | undefined = outfit && clothe(bare, { ...outfit, hidden: covered }, whole.body, measures, coloursOf(person.seed), before?.clothes, levels), body = dressed ?? bare
  const materials = body.mesh.material as THREE.Material[]
  for (const [i, own] of (before?.materials ?? [skin]).entries()) {
    materials[i].dispose()
    materials[i] = own
  }
  for (const [name, [values, size]] of Object.entries(skinAttributes(whole.paint.body))) body.mesh.geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  // WebGPU allows eight vertex buffers, and nothing here reads this one.
  body.mesh.geometry.deleteAttribute('uv')
  const head = headMesh(whole, plan, body, skin, skinAttributes(whole.paint.head), outfit?.hidden, levels.map((l) => l.head))
  body.object.add(head.mesh)
  const level: Figure['level'] = { now: 0, pixels: Infinity }
  onStage[person.seed] = { built, body, level }

  const skull = new THREE.Group(), neck = body.object.getObjectByName('head')!
  body.object.updateMatrixWorld(true)
  skull.position.setFromMatrixPosition(neck.matrixWorld).negate()
  neck.add(skull)
  look.dress(skull, whole.head, whole.parts, person, whole.moles, whole.irisPlane, whole.size)
  for (const part of skull.children) part.frustumCulled = false
  look.skin.hold(restJoints(whole.measures))
  const grown = hairObject({ ...hair, atlas }, { skeleton: body.mesh.skeleton, bindMatrix: body.mesh.bindMatrix }, skullOf(whole.head), before?.hair)
  body.object.add(grown.object)
  const lying = (part: 'beard' | 'head', on: Roots | undefined, offset: Float32Array | undefined) => {
    const mesh = grown.object.getObjectByName(`hair-${part}`) as THREE.Mesh | undefined
    return mesh && on && offset ? rooted(mesh, on, offset) : undefined
  }
  const bends: { beard?: ReturnType<typeof rooted>; head?: ReturnType<typeof rooted>; brows?: ReturnType<typeof rooted> } = { beard: lying('beard', roots.beard, head.offset), head: lying('head', roots.head, dressed?.moved) }
  tintRoots(look, hair)
  look.skin.material.haired.value = hair.spec.top > 6 ? 1 : 0
  const balls = skull.children.filter((part) => part.name.startsWith('eye')).map((ball) => ({ ball, z: ball.position.z }))
  // what lies on the lids is written to with every blink, and `built` keeps its own
  const onLids = [...skull.children.filter((part) => !part.name.startsWith('eye')), grown.object.getObjectByName('hair-lashes')].filter((part) => part !== undefined) as THREE.Mesh[]
  for (const { geometry } of onLids) for (const name of ['position', 'normal']) geometry.setAttribute(name, (geometry.getAttribute(name) as THREE.BufferAttribute).clone())
  const moving = new Map<THREE.Mesh, ReturnType<typeof lidMesh>>()
  let shutBy: number[] | undefined, stirred = false
  const blink = (weights: number[]) => {
    shutBy = weights
    stirred = true
    head.shut(weights)
    for (const part of moving.values()) part.show(weights)
  }
  /** millimetres of the upper lid over the middle of the pupil: open, and as it is now without what the face does */
  let openLid = look.eyes.lid.value, lidNow = openLid, size = whole.size
  const movesOf = ({ position, normal }: LidMoves) => names.map((lid) => ({ position: position[lid], normal: normal[lid] }))
  let taught: Lids | undefined, kept = false
  const seen = new THREE.Vector3(), held = sighting()
  // what lies in a closed mouth is drawn once the lips part, and what is thinner than a pixel around the eyes goes first
  const small = [...skull.children, ...grown.object.children].map((mesh) => ({ mesh, gone: INSIDE.includes(mesh.name) ? 1 : THIN.includes(mesh.name) ? 2 : 3 })), inner = small.filter(({ gone }) => gone === 1).map(({ mesh }) => mesh)
  for (const mesh of inner) mesh.visible = false
  const slack = patience(person.height)
  /** what they did last, for a picture that is taken before they move on, and how tall they were when folds and clothes were worked out */
  let face: ReturnType<typeof feels> | undefined, wanted: Wanted = { moves: {}, lids: 0 }
  /** the head as it was built, and as a finger has made it since; and a face that is on its way to move */
  let first: Head = whole, now: Head = whole, brows = hair.parts.brows, coming: ReturnType<typeof feels> | undefined
  let doing: { pose: Pose; weights?: Record<string, number> } | undefined, gazed: Pick<Look, 'eyes' | 'shut'> | undefined, worked = Infinity, renderer: THREE.WebGPURenderer | undefined, seenBy: { scene: THREE.Scene; camera: THREE.Camera } | undefined
  const see = (camera: THREE.Camera) => {
    if (camera instanceof THREE.PerspectiveCamera) level.pixels = held(person.height * pixelsPerMeter(seen.setFromMatrixPosition(neck.matrixWorld), neck.matrixWorld, camera, pictureHeight.value || tallOf(renderer!)))
  }
  const choose = () => {
    const next = level.fixed ?? levelAt(level.pixels, level.now)
    if (next === level.now) return
    level.now = next
    body.show(next)
    head.show(next)
    for (const part of small) if (part.gone > 1) part.mesh.visible = next < part.gone
  }
  const sight = sighted(body.mesh.skeleton.bones[HIPS], () => measures.stature)
  /** whether somebody sees them, so that what changes is worked out at once, and what has waited since nobody did */
  let shown = true, waits = { shape: false, lids: false, face: false }
  /** Whoever put them away, or the group they are in, does not see them either. */
  const hidden = () => { for (let o: THREE.Object3D | null = body.object; o; o = o.parent) if (!o.visible) return true; return false }
  /** `work` is told how far skin and clothes may be off, and says whether it did anything */
  const shape = (work: (slack: number) => boolean) => {
    worked = level.now ? level.pixels : Infinity
    if (!work(slack(level.now, level.pixels))) return
    head.follow()
    bends.beard?.follow()
    bends.head?.follow()
  }
  /** They are worked out for the pose they are in, which says nothing of whether anybody sees them. Their bones and eyes stay as they are: whoever has the scene may have turned one since. */
  const catchUp = () => {
    const { shape: skin, lids, face: moved } = waits
    waits = { shape: false, lids: false, face: false }
    if (skin && doing) { const { pose, weights } = doing; shape((slack) => body.refine(pose, weights, slack)) }
    if (lids && gazed) lidsAt(gazed, true)
    if (moved) faceAt()
  }
  /** Somebody is about to see them. */
  const appear = () => {
    shown = true
    catchUp()
  }
  // Three.js asks this first of all, each time a camera looks through the scene: the version is right in that very picture, also after a cut and while nobody moves.
  const watch = new THREE.LOD()
  watch.name = 'watch'
  // every camera asks, also one that draws nothing of them: their shadow may be in its picture
  watch.layers.test = () => true
  const parts: THREE.Mesh[] = []
  body.object.traverse((part) => { if (part instanceof THREE.Mesh) parts.push(part) })
  watch.update = (camera) => {
    let scene: THREE.Object3D = watch, recorded = false
    while (scene.parent) {
      scene = scene.parent
      recorded ||= !!(scene as THREE.BundleGroup).isBundleGroup
    }
    if (isShadow(scene)) return
    // Without a scene around them they are drawn alone, or only compiled, which is no reason for another version. Whoever is recorded in a bundle is drawn by every camera from then on, without being asked again.
    const alone = !(scene as THREE.Scene).isScene, drawn = parts.some(({ layers }) => layers.test(camera.layers)), seen = sight.looks(camera, drawn, alone || recorded)
    if (renderer && drawn && !alone) {
      see(camera)
      const was = level.now
      choose()
      if (level.now < was || level.pixels >= worked * GROWN) waits.shape = true
      if (level.now < was && was === 2) waits.lids = true
    }
    if (seen) appear()
  }
  body.object.add(watch)
  body.object.children.unshift(body.object.children.pop()!)
  // a lamp does not ask: it draws whoever throws a shadow, one mesh after the other, and the first has to bring all of them up to date
  // The camera that draws comes third. The fourth is that of the lamp, which SunLight does not use, and of which a map in tiles has several.
  for (const part of parts) part.onBeforeShadow = (_by, _part, lamp) => { if (sight.shades(lamp)) appear() }
  // which renderer it is only a mesh is told
  head.mesh.onBeforeRender = (by, scene, camera) => {
    if (isShadow(scene)) return
    renderer = by as unknown as THREE.WebGPURenderer
    if ((scene as THREE.Scene).isScene) seenBy = { scene: scene as THREE.Scene, camera }
    see(camera)
  }
  /** where the eyes looked when the lids learnt, what the lids would have done there, and how much of that is still left out */
  let stared: { yaw: number; pitch: number } | undefined, late: { yaw: number; pitch: number; weights?: Record<Lid, number>; share: number; blinks: boolean } | undefined
  function* learning(lids: Lids): Generator<void, void> {
    const skin = lidded(movesOf(lids.skin)), parts: [THREE.Mesh, Lidded][] = []
    yield
    for (const [name, moves] of Object.entries(lids.parts)) {
      parts.push([skull.children.find((part) => part.name === name) as THREE.Mesh, lidded(movesOf(moves))])
      yield
    }
    const lashes = grown.blink(lids.lashes)
    yield
    if (lashes) parts.push([lashes.mesh, lidded(lashes.moves)])
    yield
    if (taught) blink(names.map(() => 0))
    else if (stared) late = { ...stared, share: 1, blinks: false }
    taught = lids
    // they start from where the lids were before the face carried them
    face?.release([...moving.keys()].map(({ name }) => name))
    head.learn(skin)
    for (const [mesh, moves] of parts) moving.set(mesh, lidMesh(mesh, moves))
    // the face that is on its way may have looked for them already
    for (const [mesh] of parts) for (const to of [face, coming]) onLid(mesh, to)
    shutBy = undefined
  }
  /** Brows, beard, lashes and what lies on the lids are held by the skin of the face. */
  const onLid = (mesh: THREE.Mesh, to = face) => to?.carry(mesh.name, mesh.name === 'hair-lashes' ? hair.parts.lashes : { positions: whole.parts[mesh.name].positions }, moving.get(mesh)!)
  function* hang(to: ReturnType<typeof feels>): Generator<void, void> {
    if (!bends.brows) {
      const mesh = grown.object.getObjectByName('hair-brows') as THREE.Mesh | undefined, count = hair.parts.brows.positions.length / 3
      if (mesh) bends.brows = rooted(mesh, { on: new Uint16Array(count), share: new Float32Array(count) }, head.offset)
    }
    for (const part of ['brows', 'beard'] as const) if (bends[part]) {
      to.carry(part, part === 'brows' ? brows : hair.parts.beard, bends[part])
      yield
    }
    for (const mesh of moving.keys()) onLid(mesh, to)
  }
  /** a blink on top of what the expression has let the lids down, which goes by how wide this person's eyes are */
  const down = (blinks: number) => blinks + lidFall(wanted.lids, openLid, face?.lids) * (1 - blinks)
  const faceAt = () => {
    const changes = face?.show(wanted.moves, down(gazed?.shut ?? 0), stirred)
    stirred = false
    if (!face || !changes) return
    for (const mesh of inner) mesh.visible = face.open()
  }
  const gaze = ({ eyes: turns, shut: asked }: Look) => {
    // a blink that has begun without lids is left out
    if (late && !asked) late.blinks = true
    const shut = taught && late?.blinks !== false ? asked : 0
    balls.forEach(({ ball, z }, i) => {
      ball.rotation.set(-turns[i % 2].pitch * DEG, turns[i % 2].yaw * DEG, 0, 'YXZ')
      // A blink draws the eyeball back a little, which also keeps the dome behind the lid when the eye looks aside.
      ball.position.z = z - 0.0016 * size * shut
    })
    gazed = { eyes: turns, shut }
    // light falls on the skin where lids and face have taken it together
    lidsAt(gazed)
    if (shown) faceAt()
    else waits.face = true
    if (taught && level.now < 2) look.eyes.lid.value = lidNow + (face?.raised() ?? 0)
  }
  const lidsAt = ({ eyes: turns, shut: blinks }: Pick<Look, 'eyes' | 'shut'>, atOnce = shown) => {
    const shut = face ? down(blinks) : blinks
    const yaw = (turns[0].yaw + turns[1].yaw) / 2, pitch = (turns[0].pitch + turns[1].pitch) / 2, open = 1 - shut
    if (!taught) return void (stared = { yaw, pitch })
    // from far away a blink moves less than a pixel
    if (level.now === 2) return
    const reach = (angle: number, way: keyof typeof LID_REACH) => Math.min(1.2, Math.max(0, angle / LID_REACH[way])) * open
    // Half-way through a blink the lid still rides on the globe instead of cutting through it.
    const weights: Record<Lid, number> = { shut, half: 4 * shut * open, up: reach(pitch, 'up'), down: reach(-pitch, 'down'), left: reach(yaw, 'left'), right: reach(-yaw, 'right') }
    if (late) {
      late.weights ??= { ...weights }
      late.share = Math.min(late.share, open, 1 - THREE.MathUtils.smoothstep(Math.hypot(yaw - late.yaw, pitch - late.pitch), 0, LEAVES))
      for (const lid of names) weights[lid] = Math.max(0, weights[lid] - late.share * late.weights[lid])
      if (!late.share) late = undefined
    }
    const next = names.map((lid) => weights[lid])
    if (next.some((weight, i) => weight !== shutBy?.[i])) atOnce ? blink(next) : (waits.lids = true)
    lidNow = openLid + 3.5 * weights.up - 4.1 * weights.down - LID_WAY * shut
  }
  const learn = (lids: Lids) => void [...learning(lids)]
  // the lids go on as they did until the new ones are known
  if (before?.lids) learn(before.lids)
  /** What the mouth is drawn with is made while the lips are shut, or it would hold up the first picture that shows it. */
  const warm = (): Promise<void> | undefined => {
    if (!renderer || !seenBy) return
    const { scene, camera } = seenBy, by = renderer, made = inner.map((mesh) => {
      const was = mesh.visible
      mesh.visible = true
      try { return compiled(by, mesh, camera, scene) } finally { mesh.visible = was }
    })
    return Promise.all(made).then(() => {}, () => {})
  }
  function* feeling(feeling: Feeling): Generator<Promise<void> | void, void> {
    const next = (coming = feels(feeling, { indices: plan.indices, whole: first, now, skull, lips: look.lips, wear: head.face, lidded: head.lidded }))
    yield
    yield* hang(next)
    yield warm()
    // until here the face went on with what it had
    if (coming !== next) return
    coming = undefined
    face?.release()
    next.begin()
    face = next
  }
  // the same person goes on in the same picture
  const goOn = (from: Face) => {
    wanted = from.wanted
    if (from.felt) for (const _ of feeling(from.felt.at(whole)));
  }
  if (before) goOn(before.face)
  return {
    object: body.object, level, body, skull, hair: grown.object,
    pose(pose, weights) {
      choose()
      doing = { pose, weights }
      body.move(pose, 0)
      waits.shape = true
      shown = sight.seen() && !hidden()
      if (shown || dressed?.passes(pose)) catchUp()
    },
    look: gaze,
    learn, learning,
    feeling, goOn,
    get near() { return shown && (level.fixed ?? levelAt(level.pixels, level.now)) === 0 },
    get face() { return { felt: face?.handOver(), wanted } },
    express(moves, lids = 0, lines) {
      wanted = { moves, lids }
      if (lines) look.skin.folds.value.set(lines.forehead, lines.frown, lines.eyes, lines.cheeks)
    },
    prepare: () => dressed?.prepare(),
    prepared: async () => dressed?.prepared(),
    hang: (hung) => dressed?.hang(hung),
    wear(moves) {
      // they go over to what they learnt from how they lie now
      catchUp()
      dressed?.learn(moves)
    },
    reshape({ shape, hair: places, clothes, trousers }, grey) {
      if (taught) blink(names.map(() => 0))
      Object.assign(measures, shape.measures)
      // skin and brows take the new places into the memory of the old ones, by which the face finds what hangs on it
      if (first === whole) brows = { ...brows, positions: brows.positions.slice() }, first = { head: whole.head, size: whole.size, worn: { ...whole.worn, positions: whole.worn.positions.slice() } }
      now = shape
      body.reshape(shape.body, shape.measures, shape.scale)
      head.reshape(shape.worn)
      const rest = restJoints(shape.measures), at = rest[HEAD]
      skull.position.set(-at[0], -at[1], -at[2])
      look.reshape(skull, shape.head, shape.parts, shape.size)
      look.skin.hold(rest)
      balls.forEach((one, i) => (one.z = shape.head.eyes[i % 2][2]))
      openLid = look.eyes.lid.value
      size = shape.size
      const others = { ...places }
      for (const part of ['beard', 'head', 'brows'] as const) if (bends[part] && places[part]) bends[part].reshape(places[part]), delete others[part]
      grown.reshape(others, grey)
      for (const part of moving.values()) part.rest()
      face?.reshape(shape)
      coming?.reshape(shape)
      shutBy = undefined
      tintRoots(look, { colors: hair.colors, spec: { ...hair.spec, grey } })
      if (clothes) dressed?.carry(clothes, trousers)
    },
    handOver() {
      // the next one goes on from how the clothes of this one lie now
      catchUp()
      kept = true
      return { look, materials: materials.splice(0), clothes: dressed?.handOver(), hair: grown.handOver(), lids: taught, face: this.face }
    },
    dispose() {
      if (onStage[person.seed]?.body === body) delete onStage[person.seed]
      for (const part of skull.children as THREE.Mesh[]) part.geometry.dispose()
      // their material is everybody's, and would hold on to them
      for (const mesh of inner) mesh.dispatchEvent({ type: 'dispose' } as never)
      head.mesh.geometry.dispose()
      grown.dispose()
      body.dispose()
      if (!kept) look.dispose()
    },
  }
}
