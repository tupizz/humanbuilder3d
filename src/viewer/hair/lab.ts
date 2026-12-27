// The bench of the hair session: one person standing, any camera and light, driven by tools/hair-shots.ts.
// It shows the head from real people, so it needs out/base/head.bin (docs/face-base.md).
import * as THREE from 'three/webgpu'
import { buildBody } from '../../body/build.ts'
import { buildBaseHead, prepareBase } from '../../head/base/face.ts'
import { unpack } from '../../head/base/file.ts'
import { measure } from '../../person/measure.ts'
import { vertexNormals } from '../../person/part.ts'
import type { Person } from '../../person/person.ts'
import { fromQuery } from '../../person/url.ts'
import { bodyMesh } from '../../render/bodyMesh.ts'
import { hairObject, pictureHeight, type HairObject } from '../../render/hair.ts'
import { LENS, skullOf } from '../../render/light.ts'
import { createStage, stageOptionsFromUrl } from '../../render/stage.ts'
import * as ours from '../../hair/build.ts'
import * as ourSkin from '../../hair/skin.ts'
import { placesOf } from '../../hair/places.ts'
import { bodyShift, fitted, withBody } from '../../hair/under.ts'
import { paintSkin, skinAttributes } from '../../skin/paint.ts'
import { zoneColor } from '../../skin/tone/tone.ts'
import { createLook, geometry } from '../face/look.ts'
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

const base = prepareBase(unpack(await (await fetch('/out/base/head.bin')).arrayBuffer()))
const headOf = (p: Person, blink = 0) => buildBaseHead(base, p, { eyes_closed_l: blink, eyes_closed_r: blink })

let shown: { root: THREE.Object3D; hair?: HairObject; dispose(): void } | undefined
let anchors: Record<string, [number, number, number]> = {}

/** `from` is the address of another copy of src/hair, to see two versions on the same head. */
async function person(query: string, options: { bald?: boolean; blink?: number; from?: string } = {}) {
  const [{ buildHair }, { paintRoots }]: [typeof ours, typeof ourSkin] = options.from ? await Promise.all([import(/* @vite-ignore */ `${options.from}/build.ts`), import(/* @vite-ignore */ `${options.from}/skin.ts`)]) : [ours, ourSkin]
  const started = performance.now()
  const p = fromQuery(query)
  const body = buildBody(p)
  const { head, parts, irisPlane } = headOf(p, options.blink)
  const at = placesOf(head), under = withBody(p, at, body), shift = bodyShift(p, at)
  const built = performance.now()
  const hair = options.bald ? undefined : buildHair(p, head, under)
  const grown = performance.now()
  const paint = paintSkin(head, p)
  if (options.bald) paint.stubble.fill(0)
  else paintRoots(paint, head, p, undefined)

  const mesh = bodyMesh({ ...body, normals: vertexNormals(body.positions, body.indices), headVertex: new Uint32Array() }, body.cloth, measure(p))
  const surface = mesh.object.children.find((c): c is THREE.SkinnedMesh => c instanceof THREE.SkinnedMesh)!
  ;(surface.material as THREE.MeshStandardMaterial[])[0].color.setRGB(...zoneColor(p.skin, 'neck'))
  // The head stands where the head of this body would.
  const face = new THREE.Group()
  face.position.set(-shift[0], -shift[1], -shift[2])
  const skin = new THREE.Mesh(geometry(fitted(p, at), skinAttributes(paint)), look.skin.material)
  skin.castShadow = skin.receiveShadow = true
  face.add(skin)
  look.dress(face, head, parts, p, irisPlane)
  mesh.object.add(face)

  shown?.dispose()
  if (shown) stage.scene.remove(shown.root)
  stage.scene.add(mesh.object)
  const object = hair && hairObject(hair, undefined, skullOf(head))
  look.skin.material.skull.wear(skullOf(head))
  look.skin.material.haired.value = hair && hair.spec.top > 6 ? 1 : 0
  if (object) face.add(object.object)
  if (hair) tintRoots(look, hair)
  shown = { root: mesh.object, hair: object, dispose: () => (mesh.dispose(), object?.dispose(), face.children.forEach((c) => c instanceof THREE.Mesh && c.geometry.dispose())) }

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
  for (const a of Object.values(anchors)) a.forEach((v, k) => (a[k] = v - shift[k]))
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
  const { head } = headOf(p), body = buildBody(p)
  const ms = Array.from({ length: times }, () => {
    const start = performance.now()
    ours.buildHair(p, head, withBody(p, placesOf(head), body))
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