// The bench of the hair session: one person standing, any camera and light, driven by tools/hair-shots.ts.
import * as THREE from 'three/webgpu'
import { readFolds } from '../../body/folds.ts'
import { restJoints } from '../../body/rig.ts'
import { readSkin } from '../../body/skin.ts'
import { LIDS, prepareBase, type Lid } from '../../head/base/face.ts'
import { unpack } from '../../head/base/file.ts'
import { refineNeck } from '../../person/band.ts'
import { planNeck } from '../../person/join.ts'
import { fromQuery } from '../../person/url.ts'
import { lidMoves, painted, shapeWhole, underHair } from '../../person/whole.ts'
import { folding, skinMesh } from '../../render/bodyMesh.ts'
import { hairObject, pictureHeight, type HairObject } from '../../render/hair.ts'
import { headMesh } from '../../render/headMesh.ts'
import { LENS, skullOf } from '../../render/light.ts'
import { createStage, stageOptionsFromUrl } from '../../render/stage.ts'
import * as ours from '../../hair/build.ts'
import * as ourSkin from '../../hair/skin.ts'
import { skinAttributes } from '../../skin/paint.ts'
import { bytes } from '../body/bytes.ts'
import { createLook } from '../face/look.ts'
import { tintRoots } from './wear.ts'

export interface Shot {
  azimuth?: number
  elevation?: number
  /** head, bust, person, floor, hairline, parting, tip, brow, brows, eye, mouth, crown, nape */
  focus?: string
  light?: 'studio' | 'side' | 'back'
}

const stage = await createStage(document.querySelector('canvas')!, stageOptionsFromUrl(location.search))
const look = createLook()
stage.controls.enabled = false
stage.controls.enableDamping = false
stage.controls.minDistance = 0.01
stage.rig.lock(true)

// written with +: Vite turns a template here into a list of modules, and the data are none
const file = (path: string) => bytes(new URL('../../' + path, import.meta.url))
const [skin, folds, neck, base] = await Promise.all([file('body/data/person-2.bin').then(readSkin), file('body/data/folds-2.bin').then(readFolds), file('person/data/neck-1.bin').then(unpack), file('head/data/head-2.bin').then(unpack).then(prepareBase)])
const plan = refineNeck(planNeck(neck, base.surfaces.skin, skin), skin), LID = Object.keys(LIDS) as Lid[]
folding(look.skin.material)

let shown: { root: THREE.Object3D; hair?: HairObject; dispose(): void } | undefined
let anchors: Record<string, [number, number, number]> = {}

/** `from` is the address of another copy of src/hair, to see two versions on the same head. */
async function person(query: string, options: { bald?: boolean; blink?: number; from?: string } = {}) {
  const [{ buildHair }, { paintRoots }]: [typeof ours, typeof ourSkin] = options.from ? await Promise.all([import(/* @vite-ignore */ `${options.from}/build.ts`), import(/* @vite-ignore */ `${options.from}/skin.ts`)]) : [ours, ourSkin]
  const started = performance.now()
  const p = fromQuery(query)
  const shape = shapeWhole(skin, base, plan, p), { head, parts } = shape
  const built = performance.now()
  const hair = options.bald ? undefined : buildHair(p, head, underHair(plan, shape))
  const grown = performance.now(), whole = painted(skin, plan, p, shape, hair?.strands.head ?? [], options.bald ? () => {} : paintRoots)
  if (options.bald) whole.paint.head.stubble.fill(0)
  if (options.blink) {
    const moves = lidMoves(base, plan, p, whole), add = (to: Float32Array, by: Float32Array) => by.forEach((v, i) => (to[i] += options.blink! * v))
    add(whole.worn.positions, moves.skin.position.shut)
    add(whole.worn.normals, moves.skin.normal.shut)
    for (const [name, { position }] of Object.entries(moves.parts)) add(parts[name].positions, position.shut)
    if (hair) hair.parts.lashes = moves.lashes[LID.indexOf('shut')]
  }

  const mesh = skinMesh(whole.body, skin.mark, whole.measures, folds, whole.scale), materials = mesh.mesh.material as THREE.Material[], [plain] = materials
  mesh.hide(plan.hidden)
  materials[0] = look.skin.material
  for (const [name, [values, size]] of Object.entries(skinAttributes(whole.paint.body))) mesh.mesh.geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  // WebGPU allows eight vertex buffers, and nothing here reads this one.
  mesh.mesh.geometry.deleteAttribute('uv')
  const face = new THREE.Group()
  face.add(headMesh(whole, plan, mesh, look.skin.material, skinAttributes(whole.paint.head)).mesh)
  look.dress(face, head, parts, p, whole.moles, whole.irisPlane, whole.size)
  look.skin.hold(restJoints(whole.measures))
  mesh.object.add(face)

  shown?.dispose()
  if (shown) stage.scene.remove(shown.root)
  stage.scene.add(mesh.object)
  const object = hair && hairObject(hair, undefined, skullOf(head))
  look.skin.material.skull.wear(skullOf(head))
  look.skin.material.haired.value = hair && hair.spec.top > 6 ? 1 : 0
  if (object) face.add(object.object)
  if (hair) tintRoots(look, hair)
  shown = { root: mesh.object, hair: object, dispose: () => ((materials[0] = plain), mesh.dispose(), object?.dispose(), face.children.forEach((c) => c instanceof THREE.Mesh && c.geometry.dispose())) }

  const l = head.landmarks, o = head.origin
  const [ex, ey] = [l.ex[0], l.en[1]]
  anchors = {
    head: [0, o[1] + 0.02, o[2]],
    bust: [0, o[1] - 0.12, o[2]],
    hairline: [0.025, l.tr[1] - 0.004, l.tr[2]],
    parting: [(hair?.spec.parting ?? 0) / 1000, o[1] + 0.125, o[2] + 0.01],
    temple: [0.07, o[1] + 0.03, o[2] + 0.02],
    tip: [0.06, o[1] - (hair && hair.spec.top > 200 ? 0.2 : 0.01), o[2]],
    brow: [ex * 0.7, ey + 0.014, l.en[2]],
    eye: [ex * 0.72, ey, l.en[2]],
    brows: [0, ey + 0.012, l.en[2]],
    mouth: [0, l.sto[1] - 0.01, l.sto[2]],
    crown: [0, o[1] + 0.12, o[2] - 0.04],
  }
  anchors.person = [0, p.height * 0.52, 0]
  // where the studio light throws the shadow of the head
  anchors.floor = [p.height * 0.73, 0, -p.height * 0.93]
  const spec = hair?.spec
  return {
    height: p.height, sex: p.sex, age: p.age,
    spec: spec && { curl: spec.curl, cut: spec.cut, shade: spec.shade, beard: spec.beard, grey: spec.grey, top: spec.top },
    triangles: object?.triangles ?? 0, megabytes: (object?.bytes ?? 0) / 1e6,
    bodyMs: built - started, hairMs: grown - built,
  }
}

const SPANS: Record<string, number> = { head: 0.32, bust: 0.66, person: 2.0, floor: 1.3, hairline: 0.085, parting: 0.085, temple: 0.1, tip: 0.1, brow: 0.07, brows: 0.15, eye: 0.05, mouth: 0.09, crown: 0.2 }

/** degrees that the rig is turned from its place beside the camera */
const LIGHTS = { studio: 0, side: -50, back: 180 }

function aim({ azimuth = 0, elevation = 0, focus = 'head', light = 'studio' }: Shot) {
  const { camera, controls } = stage, target = anchors[focus]
  // The stage picks lens and shadow for a picture of this height; only the lab looks from above and below.
  stage.reframe()
  stage.look(target, SPANS[focus], azimuth)
  controls.target.set(...target)
  const half = Math.tan((LENS.face * Math.PI) / 360)
  const distance = Math.max(SPANS[focus], (SPANS[focus] * 0.78) / camera.aspect) / (2 * half)
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180
  camera.fov = LENS.face
  camera.near = Math.max(0.01, distance - 1.5)
  camera.updateProjectionMatrix()
  camera.position.set(target[0] + distance * Math.sin(a) * Math.cos(e), target[1] + distance * Math.sin(e), target[2] + distance * Math.cos(a) * Math.cos(e))
  camera.lookAt(...target)
  stage.rig.lock(false)
  stage.rig.face(LIGHTS[light])
  stage.rig.lock(true)
}

const frames = (n: number) => new Promise<void>((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  requestAnimationFrame(step)
})

/** Milliseconds the GPU needs for one picture as it is aimed now: many in a row, waited for together. */
async function gpu(times = 40) {
  const backend = stage.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext }
  const settle = async () => (backend.device ? backend.device.queue.onSubmittedWorkDone() : void backend.gl!.readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)))
  await settle()
  const start = performance.now()
  for (let i = 0; i < times; i++) stage.renderer.render(stage.scene, stage.camera)
  await settle()
  return (performance.now() - start) / times
}

/** Brightness of the picture as it is aimed now, brought down to w by h. */
const paper = new OffscreenCanvas(1, 1)
function read(w: number, h: number): Float32Array {
  stage.renderer.render(stage.scene, stage.camera)
  paper.width = w
  paper.height = h
  const ink = paper.getContext('2d', { willReadFrequently: true })!
  ink.imageSmoothingQuality = 'high'
  ink.drawImage(stage.renderer.domElement, 0, 0, w, h)
  const { data } = ink.getImageData(0, 0, w, h)
  return Float32Array.from({ length: w * h }, (_, i) => (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255)
}

/**
 * Turns the camera a little each frame and compares every frame with a picture of itself drawn `fine` times larger and
 * brought down. What flickers is the part of the error that changes from one frame to the next. In shares of full white,
 * over the pixels that hair covers in the finer picture.
 */
async function flicker(shot: Shot, count = 60, turn = 0.5, fine = 3) {
  const { renderer } = stage, size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio()
  const w = Math.round(size.x * ratio), h = Math.round(size.y * ratio)
  pictureHeight.value = h
  let before: { error: Float32Array; ref: Float32Array } | undefined
  let still = 0, error = 0, change = 0, motion = 0, jumps = 0, seen = 0, worst = 0
  for (let f = 0; f < count; f++) {
    aim({ ...shot, azimuth: (shot.azimuth ?? 0) + f * turn })
    renderer.setPixelRatio(ratio)
    const frame = read(w, h)
    renderer.setPixelRatio(ratio * fine)
    const ref = read(w, h)
    shown!.hair!.object.visible = false
    const bare = read(w, h)
    shown!.hair!.object.visible = true
    const e = frame.map((v, i) => v - ref[i])
    let here = 0, changeHere = 0
    for (let i = 0; i < e.length; i++) {
      if (Math.abs(ref[i] - bare[i]) < 0.02) continue
      still++
      error += Math.abs(e[i])
      if (!before) continue
      const d = Math.abs(e[i] - before.error[i])
      here++
      changeHere += d
      motion += Math.abs(ref[i] - before.ref[i])
      if (d > 0.15) jumps++
    }
    change += changeHere
    seen += here
    worst = Math.max(worst, here ? changeHere / here : 0)
    before = { error: e, ref }
    if (f % 10 === 9) await frames(1)
  }
  renderer.setPixelRatio(ratio)
  pictureHeight.value = 0
  return { error: error / still, flicker: change / seen, worstFrame: worst, motion: motion / seen, jumpingPixels: jumps / seen }
}

/** L* of the pixels that hair fills as the picture is aimed now: tenth, half and nine tenths of them, and the share under 6. */
function lightness() {
  const { x, y } = stage.renderer.getSize(new THREE.Vector2()), hair = shown!.hair!.object, w = x | 0, h = y | 0
  hair.visible = false
  const bare = read(w, h)
  hair.visible = true
  const l = [...read(w, h)].filter((v, i) => Math.abs(v - bare[i]) > 0.02).map((v) => {
    const lit = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    return lit > 0.008856 ? 116 * Math.cbrt(lit) - 16 : 903.3 * lit
  }).sort((a, b) => a - b)
  const at = (share: number) => l[Math.floor(l.length * share)]
  return { low: at(0.1), median: at(0.5), high: at(0.9), under6: l.filter((v) => v < 6).length / l.length }
}

/** Milliseconds to grow the hair of one person, several times over. */
function grow(query: string, times = 9) {
  const p = fromQuery(query)
  const whole = shapeWhole(skin, base, plan, p)
  const ms = Array.from({ length: times }, () => {
    const start = performance.now()
    ours.buildHair(p, whole.head, underHair(plan, whole))
    return performance.now() - start
  })
  return { first: ms[0], median: ms.slice(1).sort((a, b) => a - b)[(times - 1) >> 1], least: Math.min(...ms) }
}

Object.assign(window, {
  LAB: {
    gpu, flicker, grow, lightness,
    person, aim, frames,
    pictureHeight: (h: number) => (pictureHeight.value = h),
    stats: () => stage.stats,
    backend: (stage.renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
  },
})