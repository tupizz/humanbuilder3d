/** The page that draws people with whatever joints and weights their meshes have, and says what lies on the graphics card. Driven by tools/bones/card.ts, which also puts it into older commits. */
import * as THREE from 'three/webgpu'
import { grounded, POSES } from '../../../src/body/poses.ts'
import type { Angles } from '../../../src/body/joints.ts'
import { bone } from '../../../src/body/skeleton.ts'
import { createPerson } from '../../../src/human/fields.ts'
import { rigTurn } from '../../../src/render/light.ts'
import { People, type Human } from '../../../src/three/people.ts'
import { createStudio } from '../../../src/three/studio.ts'
import { figure, type OnStage } from '../../../src/viewer/person/figure.ts'

/** What the browser was asked for, counted by the driver before three.js is there. */
interface Asked { shaders: number; pipelines: number; bones: Record<string, number>; buffers: number }
const { ASKED } = globalThis as unknown as { ASKED: Asked }, ANA = { seed: 7, sex: 'female', height: 1.68, weight: 64 } as const, CLOTHES = { shirt: '#54677f', trousers: '#6e6252' }

// The pictures of the studio are taken by hand, so that the page knows which was the first.
let loop: ((ms: number) => void) | null = null
THREE.WebGPURenderer.prototype.setAnimationLoop = async function (next) { loop = next as typeof loop }
const studio = await createStudio(document.querySelector('canvas')!, { forceWebGL: new URLSearchParams(location.search).has('gl') }), { renderer, scene, camera } = studio
renderer.setPixelRatio(1)
const backend = renderer.backend as unknown as { isWebGPUBackend?: boolean; gl?: WebGL2RenderingContext; get(of: unknown): { buffer?: GPUBuffer; bufferGPU?: WebGLBuffer } }
const people = await People.create({ renderer, camera }), draw = () => renderer.render(scene, camera), onStage = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE

scene.add(people.object)

const count = () => ({ programs: renderer.info.memory.programs, shaders: ASKED.shaders, pipelines: ASKED.pipelines })
/** bytes of the buffer that a list of numbers got on the card, or none while nothing has drawn it */
function onCard(of: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number | undefined {
  const { buffer, bufferGPU } = backend.get(of instanceof THREE.InterleavedBufferAttribute ? of.data : of), { gl } = backend
  if (buffer) return buffer.size
  if (!gl || !bufferGPU) return undefined
  gl.bindBuffer(gl.ARRAY_BUFFER, bufferGPU)
  const size = gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) as number
  gl.bindBuffer(gl.ARRAY_BUFFER, null)
  return size
}
/** joints, weights and all that the points of each skinned mesh take on the card */
function bytes(of: THREE.Object3D) {
  const rows: Record<string, { points: number; joints?: number; weights?: number; all: number; buffers: number }> = {}
  of.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return
    const { attributes: a } = o.geometry as THREE.BufferGeometry<Record<string, THREE.BufferAttribute>>, name = o.name || (a.cut ? (rows.shirt ? 'trousers' : 'shirt') : Array.isArray(o.material) ? 'skin' : 'head'), all = new Map(Object.values(a).map((one) => [(one as unknown as THREE.InterleavedBufferAttribute).data ?? one, onCard(one) ?? 0]))
    if (!onCard(a.position)) throw new Error(`${name} was never drawn`)
    rows[name] = { points: a.position.count, joints: onCard(a.skinIndex), weights: onCard(a.skinWeight), all: [...all.values()].reduce((sum, n) => sum + n, 0), buffers: all.size }
  })
  return rows
}

const board = document.createElement('canvas'), brush = board.getContext('2d', { willReadFrequently: true })!
async function shot(): Promise<{ width: number; height: number; rgba: string }> {
  draw()
  const picture = new Image()
  // a canvas of WebGPU copied straight onto another one is black where there is no graphics card
  picture.src = renderer.domElement.toDataURL()
  await picture.decode()
  Object.assign(board, { width: picture.width, height: picture.height })
  brush.drawImage(picture, 0, 0)
  const { data } = brush.getImageData(0, 0, picture.width, picture.height)
  let text = ''
  for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768))
  return { width: picture.width, height: picture.height, rgba: btoa(text) }
}
/** everybody as they lie once clothes and lids have learnt; the same number of ticks every time, so the same picture */
async function settled(who: Human[]) {
  await Promise.all(who.map((human) => human.ready))
  for (let i = 0; i < 3; i++) {
    people.step(1 / 60)
    draw()
    await new Promise((next) => setTimeout(next, 400))
  }
  people.step(1 / 60)
}
const d = Math.PI / 180, arm = (abd: number, flex = 0) => ({ arm: { abd: abd * d, flex: flex * d, elbow: 12 * d } })
/** what is bent, how, and where the camera is: a place to look at, metres that fit into the picture, degrees round */
const VIEWS: Record<string, { angles: Angles; at: [number, number, number]; span: number; round: number }> = {
  'shoulder up': { angles: { ...POSES.armsSide }, at: [0.17, 1.42, 0], span: 0.42, round: 20 },
  'shoulder back': { angles: { l: arm(80, -20), r: arm(20) }, at: [0.17, 1.38, 0], span: 0.42, round: 160 },
  'hip crouch': { angles: POSES.squat, at: [0.1, 0.42, 0.1], span: 0.62, round: 60 },
  'hip knee up': { angles: POSES.kneeUp, at: [0.06, 0.95, 0.05], span: 0.62, round: 35 },
  'neck turned': { angles: { l: arm(8), r: arm(8), neck: { twist: 34 * d, flex: 8 * d }, head: { twist: 34 * d } }, at: [0, 1.43, 0], span: 0.32, round: 15 },
  'neck back': { angles: { l: arm(8), r: arm(8), neck: { flex: -26 * d, side: 14 * d }, head: { flex: -26 * d } }, at: [0, 1.43, 0], span: 0.32, round: 40 },
}

/** Every kind of hair, each on somebody whose seed is that of its place here, in lots that may be drawn at once. */
const HAIR: Record<string, Record<string, Parameters<People['add']>[0]>> = {
  locks: {
    straight: { seed: 35, sex: 'female', age: 30, hair: { type: 'straight', style: 'long' } },
    // a spring winds through its picture 26 times here, more than on anybody else
    curls: { seed: 142, sex: 'female', age: 27, hair: { type: 'curly', style: 'long' } },
    short: { seed: 3, sex: 'male', age: 30, hair: { type: 'straight', style: 'brushed', beard: 'stubble' } },
  },
  coils: {
    coils: { seed: 5, sex: 'female', age: 25, hair: { type: 'coily', style: 'coils' } },
    braids: { seed: 14, sex: 'female', age: 24, hair: { type: 'coily', style: 'boxbraids' } },
    locs: { seed: 21, sex: 'male', age: 34, hair: { type: 'coily', style: 'locs', beard: 'short' } },
  },
  faces: {
    tied: { seed: 120, sex: 'female', age: 33, hair: { type: 'curly', style: 'hightail' } },
    bald: { seed: 112, sex: 'male', age: 61, hair: { length: 'bald', beard: 'full' } },
    grey: { seed: 106, sex: 'male', age: 74, hair: { type: 'straight', style: 'sidepart', beard: 'mustache' } },
  },
}
/** The lamps, the windows and the room behind whoever is looked at, until the camera is put elsewhere. */
function behind() {
  rigTurn.value += Math.PI
  scene.environmentRotation.y += Math.PI
  for (const lamp of scene.children) if (lamp instanceof THREE.DirectionalLight) lamp.position.set(2 * lamp.target.position.x - lamp.position.x, lamp.position.y, 2 * lamp.target.position.z - lamp.position.z)
}
/** One lot of hair: from far and near, with the light behind it, over the shoulder, the brow with its lashes, and the lids shut. */
async function grown(lot: keyof typeof HAIR): Promise<Told> {
  const pictures: Told['pictures'] = {}, lies: Told['bytes'] = {}, counts: Told['counts'] = {}
  studio.controls.minDistance = 0.01
  for (const [name, options] of Object.entries(HAIR[lot])) {
    const human = await people.add(options)
    await settled([human])
    const lashes = human.object.getObjectByName('hair-lashes') as THREE.SkinnedMesh, { landmarks: l, origin: o } = onStage[human.person.seed].built.whole.head, HEAD = bone('head')
    /** a place on the head at rest, where the bones have it now */
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(lashes.skeleton.boneInverses[HEAD]).applyMatrix4(lashes.skeleton.bones[HEAD].matrixWorld).toArray()
    const take = async (view: string, place: [number, number, number], span: number, round: number, back = false) => {
      studio.look(place, span, round)
      if (back) behind()
      pictures[`${name} ${view}`] = await shot()
    }
    const head = at(0, o[1] + 0.02, o[2]), brow = at(l.ex[0] * 0.7, l.en[1] + 0.012, l.en[2])
    await take('far', [0, 0.9, 0], 2.05, 20)
    await take('near', head, 0.34, 25)
    await take('light behind', head, 0.34, 25, true)
    await take('shoulder', at(0.08, o[1] - 0.17, o[2]), 0.3, 40)
    await take('mouth', at(0, l.sto[1] - 0.01, l.sto[2]), 0.1, 25)
    await take('brow', brow, 0.07, 15)
    for (const [mesh, b] of Object.entries(bytes(human.object))) if (mesh.startsWith('hair-')) lies[`${name} ${mesh}`] = b
    // time goes on until the lids come down; the lashes tell, for they are written to
    const place = lashes.geometry.getAttribute('position').array as Float32Array, open = Float32Array.from(place), down = () => place.reduce((most, v, i) => Math.max(most, open[i] - v), 0)
    for (let i = 0; i < 900 && down() < 0.005; i++) people.step(1 / 60)
    if (down() < 0.005) throw new Error(`${name} never shut their eyes`)
    await take('blink', brow, 0.07, 15)
    counts[name] = count()
    people.remove(human)
  }
  return { pictures, bytes: lies, counts }
}

type Told = { counts?: Record<string, ReturnType<typeof count>>; bytes?: ReturnType<typeof bytes>; pictures: Record<string, Awaited<ReturnType<typeof shot>>>; share?: { least: number; most: number; sum: number } }
const cases: Record<string, () => Promise<Told>> = {
  /** Nobody, one, the same one again, somebody else, two lighter versions, and somebody who changes: what each makes the browser compile. */
  async people() {
    const counts: Told['counts'] = {}, pictures: Told['pictures'] = {}, tell = (name: string) => { people.step(1 / 60); draw(); counts[name] = count() }
    studio.look([0, 0.9, 0], 2.05, 20)
    draw()
    counts.nobody = count()
    const one = await people.add(ANA, { clothes: CLOTHES })
    tell('one')
    const lies = bytes(one.object)
    const two = await people.add(ANA, { at: [0.6, 0, -0.4], clothes: CLOTHES })
    tell('the same again')
    // their own colors, or the cloth would need programs of its own for those
    const other = await people.add({ seed: 12, sex: 'male', height: 1.8, weight: 82 }, { at: [-0.6, 0, -0.4] })
    tell('somebody else')
    await settled([one, two, other])
    pictures.close = await shot()
    const { level } = onStage[other.person.seed]
    for (const [name, now] of [['lighter', 1], ['far', 2], ['close again', 0]] as const) {
      level.fixed = now
      tell(name)
      if (now) pictures[name] = await shot()
    }
    counts['before the change'] = count()
    await people.change(one, { weight: 78 })
    for (let i = 0; i < 3; i++) { tell('changed'); await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))) }
    await settled([one])
    pictures.changed = await shot()
    // what the next owner of this function would hand it
    const { parts } = (onStage[one.person.seed].built.hair as unknown as { parts: Record<string, { skinWeight: Float32Array }> }), share = { least: 0, most: 0, sum: 0 }
    for (const { skinWeight: w } of Object.values(parts)) for (let v = 0; v < w.length; v += 4) { for (let k = v; k < v + 4; k++) (share.least = Math.min(share.least, w[k])), (share.most = Math.max(share.most, w[k])); share.sum = Math.max(share.sum, Math.abs(1 - w[v] - w[v + 1] - w[v + 2] - w[v + 3])) }
    return { counts, bytes: lies, pictures, share }
  },
  /** From near by, bent as far as people bend there. */
  async near() {
    const human = await people.add(ANA), pictures: Told['pictures'] = {}, { built } = onStage[human.person.seed]
    people.remove(human)
    const one = figure(built), m = built.whole.measures
    scene.add(one.object)
    for (const [name, { angles, at, span, round }] of Object.entries(VIEWS)) {
      one.pose(grounded(m, angles), {})
      one.look({ head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut: 0 })
      studio.look(at, span, round)
      pictures[name] = await shot()
    }
    return { pictures }
  },
  /** A page that draws before the first picture of the studio, one whose scene is turned and moved, and one with a hidden mesh that has no skeleton. */
  async studio() {
    const one = await people.add(ANA, { clothes: CLOTHES }), pictures: Told['pictures'] = {}, counts: Told['counts'] = {}
    studio.look([0, 0.9, 0], 2.05, 20)
    people.step(1 / 60)
    pictures['before the studio'] = await shot()
    loop!(0)
    loop!(16)
    counts['the studio itself'] = count()
    await settled([one])
    pictures['after the studio'] = await shot()
    scene.rotation.y = 0.7
    scene.position.set(0.25, 0.1, -0.2)
    pictures['scene turned'] = await shot()
    scene.rotation.y = 0
    scene.position.set(0, 0, 0)
    const lost = new THREE.SkinnedMesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardNodeMaterial())
    lost.visible = false
    lost.castShadow = true
    scene.add(lost)
    people.step(1 / 60)
    pictures['hidden mesh'] = await shot()
    counts['hidden mesh'] = count()
    return { counts, pictures }
  },
  /** Eleven people, and one of them becomes somebody else. */
  async crowd() {
    const all: Human[] = [], pictures: Told['pictures'] = {}, counts: Told['counts'] = {}
    studio.look([0, 0.9, 0], 3.2, 0)
    for (let i = 0; i < 11; i++) all.push(await people.add({ seed: i + 1 }, { at: [((i % 6) - 2.5) * 0.5, 0, i < 6 ? 0.4 : -0.6] }))
    await settled(all)
    pictures.eleven = await shot()
    counts.eleven = count()
    await people.change(all[3], createPerson({ seed: 40, sex: 'male', height: 1.9, weight: 95 }))
    await settled(all)
    pictures['one is another'] = await shot()
    counts['one is another'] = count()
    return { counts, pictures }
  },
  locks: () => grown('locks'),
  coils: () => grown('coils'),
  faces: () => grown('faces'),
}
const page = { ready: true, backend: backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2', run: (name: string) => cases[name](), asked: () => ASKED }
export type { Told }
declare global { interface Window { card: typeof page } }
window.card = page
