// The bench of the hair session: one person standing, any camera and light, driven by tools/hair-shots.ts.
import * as THREE from 'three/webgpu'
import { buildBody } from '../../body/build.ts'
import { restJoints } from '../../body/rig.ts'
import { BONES } from '../../body/skeleton.ts'
import { buildHeadScene } from '../../head/scene.ts'
import { joinPerson } from '../../person/join.ts'
import { measure } from '../../person/measure.ts'
import { fromQuery } from '../../person/url.ts'
import { bodyMesh } from '../../render/bodyMesh.ts'
import { hairObject, pictureHeight, type HairObject } from '../../render/hair.ts'
import { bounceLight } from '../../render/skin.ts'
import { createStage, stageOptionsFromUrl } from '../../render/stage.ts'
import { buildHair } from '../../hair/build.ts'
import { paintRoots } from '../../hair/skin.ts'
import { paintPerson, skinMarks } from '../../skin/paint.ts'
import { fibres, shells } from './methods.ts'
import { createLook } from '../face/look.ts'

export interface Shot {
  azimuth?: number
  elevation?: number
  /** head, bust, person, hairline, parting, tip, brow, eye, mouth, crown, nape */
  focus?: string
  light?: 'studio' | 'side' | 'back'
}

const stage = await createStage(document.querySelector('canvas')!, stageOptionsFromUrl(location.search))
const look = createLook()
stage.scene.add(bounceLight())
stage.controls.enabled = false
stage.controls.enableDamping = false
stage.controls.minDistance = 0.01
const key = stage.scene.children.find((c): c is THREE.DirectionalLight => c instanceof THREE.DirectionalLight)!

let shown: { root: THREE.Object3D; hair?: HairObject; dispose(): void } | undefined
let anchors: Record<string, [number, number, number]> = {}

function person(query: string, options: { bald?: boolean; fibres?: [number, number]; shells?: [number, number] } = {}) {
  const started = performance.now()
  const p = fromQuery(query)
  const body = buildBody(p)
  const { head, parts } = buildHeadScene(p)
  const joined = joinPerson(body, head)
  const built = performance.now()
  const hair = options.bald ? undefined : buildHair(p, head, joined, options.fibres ? (l) => fibres(l, ...options.fibres!) : options.shells ? () => [] : undefined)
  const grown = performance.now()
  const paint = paintPerson(joined, head, p)
  if (options.bald) paint.stubble.fill(0)
  else paintRoots(paint, head, p, joined.headVertex)

  const measures = measure(p)
  const mesh = bodyMesh(joined, body.cloth, measures)
  const surface = mesh.object.children.find((c): c is THREE.SkinnedMesh => c instanceof THREE.SkinnedMesh)!
  surface.geometry.setAttribute('color', new THREE.BufferAttribute(paint.color, 3))
  surface.geometry.setAttribute('marks', new THREE.BufferAttribute(skinMarks(paint), 4))
  surface.geometry.deleteAttribute('uv')
  surface.material = [look.skin.material, (surface.material as THREE.Material[])[1]]
  const face = new THREE.Group()
  face.position.fromArray(restJoints(measures)[BONES.indexOf('head')]).negate()
  look.dress(face, head, parts, p)
  mesh.object.getObjectByName('head')!.add(face)

  shown?.dispose()
  if (shown) stage.scene.remove(shown.root)
  stage.scene.add(mesh.object)
  mesh.object.updateMatrixWorld(true)
  const object = hair && hairObject(hair, { skeleton: surface.skeleton, bindMatrix: surface.bindMatrix })
  if (object) mesh.object.add(object.object)
  const layered = options.shells && hair && shells(head, hair.spec, p.seed, ...options.shells)
  if (layered) mesh.object.add(layered.mesh)
  if (hair) look.skin.hair.value.setRGB(...(hair.colors.head.map((c, k) => c + (hair.colors.white[k] - c) * hair.spec.grey) as [number, number, number]))
  shown = { root: mesh.object, hair: object, dispose: () => (mesh.dispose(), object?.dispose()) }

  const l = head.landmarks, o = head.origin
  const [ex, ey] = [l.ex[0], l.en[1]]
  anchors = {
    head: [0, o[1] + 0.012, o[2]],
    bust: [0, o[1] - 0.12, o[2]],
    person: [0, p.height * 0.52, 0],
    hairline: [0.025, l.tr[1] - 0.004, l.tr[2]],
    parting: [(hair?.spec.parting ?? 0) / 1000, o[1] + 0.125, o[2] + 0.01],
    temple: [0.07, o[1] + 0.03, o[2] + 0.02],
    tip: [0.06, o[1] - (hair && hair.spec.top > 200 ? 0.2 : 0.01), o[2]],
    brow: [ex * 0.7, ey + 0.014, l.en[2]],
    eye: [ex * 0.72, ey, l.en[2]],
    mouth: [0, l.sto[1] - 0.01, l.sto[2]],
    crown: [0, o[1] + 0.12, o[2] - 0.04],
  }
  const spec = hair?.spec
  return {
    height: p.height, sex: p.sex, age: p.age,
    spec: spec && { curl: spec.curl, cut: spec.cut, shade: spec.shade, beard: spec.beard, grey: spec.grey, top: spec.top },
    triangles: (object?.triangles ?? 0) + (layered ? layered.triangles : 0), megabytes: ((object?.bytes ?? 0) + (layered ? layered.bytes : 0)) / 1e6,
    bodyMs: built - started, hairMs: grown - built,
  }
}

const SPANS: Record<string, number> = { head: 0.36, bust: 0.66, person: 2.0, hairline: 0.085, parting: 0.085, temple: 0.1, tip: 0.1, brow: 0.07, eye: 0.05, mouth: 0.09, crown: 0.2 }

function aim({ azimuth = 0, elevation = 0, focus = 'head', light = 'studio' }: Shot) {
  const camera = stage.camera
  const target = anchors[focus]
  const half = Math.tan((camera.fov * Math.PI) / 360)
  const distance = Math.max(SPANS[focus], (SPANS[focus] * 0.78) / camera.aspect) / (2 * half)
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180
  camera.near = Math.max(0.01, distance - 1.5)
  camera.updateProjectionMatrix()
  stage.controls.target.set(...target)
  camera.position.set(target[0] + distance * Math.sin(a) * Math.cos(e), target[1] + distance * Math.sin(e), target[2] + distance * Math.cos(a) * Math.cos(e))
  camera.lookAt(...target)
  // studio from the front left, hard from one side, or from behind for the light through the edges
  const from = { studio: [-2.2, 3.0, 2.8], side: [-3.2, 0.9, 0.4], back: [1.2, 2.0, -3] }[light]
  key.position.set(from[0], target[1] + from[1] - 0.6, from[2])
  key.target.position.set(0, target[1], 0)
  key.intensity = light === 'side' ? 3.4 : light === 'back' ? 4 : 2.4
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

Object.assign(window, {
  LAB: {
    gpu,
    person, aim, frames,
    pictureHeight: (h: number) => (pictureHeight.value = h),
    stats: () => stage.stats,
    backend: (stage.renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
  },
})