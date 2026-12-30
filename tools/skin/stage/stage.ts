/** The page that shows and measures how light goes over into shade on skin, under the studio of the library. Driven by tools/skin/shade.ts. */
import * as THREE from 'three/webgpu'
import type { PersonOptions } from '../../../src/human/fields.ts'
import { KEY } from '../../../src/render/light.ts'
import type { Level } from '../../../src/render/levels.ts'
import { createStage } from '../../../src/render/stage.ts'
import { People, type Human } from '../../../src/three/people.ts'
import type { OnStage } from '../../../src/viewer/person/figure.ts'

const asked = new URLSearchParams(location.search), RAD = Math.PI / 180, canvas = document.querySelector('canvas')!
const { renderer, scene, camera, controls, look, reframe, rig } = await createStage(canvas, { forceWebGL: asked.has('gl') })
// pictures are drawn one by one
renderer.setAnimationLoop(null)
controls.minDistance = 0.01
const lamps = scene.children.filter((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight), key = lamps.find((l) => l.castShadow)!, rim = lamps.find((l) => !l.castShadow)!, full = { rim: rim.intensity, room: scene.environmentIntensity }

const people = await People.create({ renderer, camera }), onStage = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE, humans = new Map<string, One>()
scene.add(people.object)

/** Two people may come from one seed, so what is drawn of each is kept from the start. */
type One = { human: Human } & OnStage[number]

export interface Scene {
  who: PersonOptions
  /** a landmark of the face, or a bone; `off` is how far from it in metres, in the axes of the head or the bone at rest */
  at: string
  off?: [number, number, number]
  /** height of the world in the picture, metres */
  tall: number
  /** degrees round the person, and above the horizon */
  azimuth?: number
  above?: number
  /** degrees from the way the person faces to the key, to the right of who looks at them, and above the horizon; without it as high as the key of the studio */
  turn?: number
  up?: number
  /** the key alone: neither room nor lamp from behind */
  hard?: boolean
  /** which of the three versions */
  level?: Level
  /** turns of bones of the first pose, three angles each in degrees about the axes of the world */
  bent?: Record<string, [number, number, number]>
  bald?: boolean
  /** the skin black and without light, so that all that is left to see is what stands on it and around it */
  others?: boolean
  /** the shadow of the key on skin without its colour */
  grey?: boolean
  /** the whole scene and the camera turned by so many degrees and moved */
  carried?: [number, [number, number, number]]
}
const next = () => new Promise((done) => requestAnimationFrame(done))

/** The person of a scene, alone, on their feet. */
async function take({ who, level, bent, bald }: Scene): Promise<One> {
  const name = JSON.stringify(who)
  if (!humans.has(name)) {
    // the four of most sheets stay, and whoever came first makes room for more
    if (humans.size > 3) { const [old, one] = humans.entries().next().value!; people.remove(one.human); humans.delete(old) }
    const human = await people.add(who)
    await human.ready
    humans.set(name, { human, ...onStage[human.person.seed] })
  }
  for (const [one, { human }] of humans) human.object.visible = one === name
  const one = humans.get(name)!, { human, body, level: drawn } = one
  drawn.fixed = level ?? 0
  people.step(0)
  const bones = Object.fromEntries(body.mesh.skeleton.bones.map((b) => [b.name, b]))
  human.object.updateMatrixWorld(true)
  for (const [bone, [x, y, z]] of Object.entries(bent ?? {})) {
    const up = bones[bone].parent!.getWorldQuaternion(new THREE.Quaternion()), turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD))
    bones[bone].quaternion.premultiply(up.clone().invert().multiply(turn).multiply(up))
    bones[bone].updateMatrixWorld(true)
  }
  human.object.traverse((o) => { if (o.name === 'hair-head') o.visible = !bald })
  return one
}

/** Where a place of the person at rest is now, and the bone that carries it there. */
function placeOf({ built, body: { mesh: { skeleton } } }: One, at: string, off: number[] = [0, 0, 0]) {
  const mark = built.whole.head.landmarks[at] as number[] | undefined, i = skeleton.bones.findIndex((b) => b.name === (mark ? 'head' : at))
  const carry = new THREE.Matrix4().multiplyMatrices(skeleton.bones[i].matrixWorld, skeleton.boneInverses[i]), rest = new THREE.Vector3(...(mark ?? new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[i].clone().invert()).toArray()) as [number, number, number]).add(new THREE.Vector3(...off as [number, number, number]))
  return { rest, carry, now: rest.clone().applyMatrix4(carry) }
}
const around = (turn: number, up: number) => new THREE.Vector3(Math.sin(turn * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), Math.cos(turn * RAD) * Math.cos(up * RAD))

/** A ball beside the face, for the shadow on something that is neither person nor floor, and what skin turns into where only the rest counts. */
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 48, 32), new THREE.MeshStandardNodeMaterial({ color: 0xb9b2a6 })), black = new THREE.MeshBasicNodeMaterial({ color: 0 }), dressed = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
ball.receiveShadow = ball.castShadow = true
const greyed = new Map<THREE.Material, number>()
const skins = (of: THREE.Object3D) => { const found: THREE.SkinnedMesh[] = []; of.traverse((o) => { if (o instanceof THREE.SkinnedMesh && o.geometry?.hasAttribute('marks')) found.push(o) }); return found }

async function put(s: Scene) {
  scene.position.set(0, 0, 0)
  scene.rotation.set(0, 0, 0)
  scene.updateMatrixWorld(true)
  for (const [mesh, material] of dressed) mesh.material = material
  dressed.clear()
  const one = await take(s), { now } = placeOf(one, s.at, s.off), azimuth = s.azimuth ?? 0, turn = s.turn ?? azimuth + KEY.turn
  reframe()
  look(now.toArray() as [number, number, number], s.tall, azimuth)
  rig.lock(false)
  rig.face(turn - KEY.turn - azimuth)
  rig.lock(true)
  if (s.up !== undefined) key.position.copy(key.target.position).addScaledVector(around(turn, s.up), 6)
  if (s.above) {
    const away = camera.position.distanceTo(now)
    camera.position.copy(now).addScaledVector(around(azimuth, s.above), away)
    camera.lookAt(now)
  }
  rim.intensity = s.hard ? 0 : full.rim
  scene.environmentIntensity = s.hard ? 0 : full.room
  if (s.others) {
    for (const mesh of skins(one.human.object)) { dressed.set(mesh, mesh.material); mesh.material = black }
    ball.position.copy(now).add(around(turn + 180, 0).multiplyScalar(0.17))
    scene.add(ball)
  } else ball.removeFromParent()
  for (const { material } of skins(one.human.object) as { material: THREE.Material & { under?: number } }[]) if (s.grey ? material.under : greyed.has(material)) {
    if (s.grey) greyed.set(material, material.under!)
    material.under = s.grey ? 0 : greyed.get(material)
    if (!s.grey) greyed.delete(material)
    material.needsUpdate = true
  }
  if (s.carried) {
    scene.rotation.y = s.carried[0] * RAD
    scene.position.set(...s.carried[1])
    scene.updateMatrix()
    camera.updateMatrix()
    camera.applyMatrix4(scene.matrix)
  }
  scene.updateMatrixWorld(true)
  return one
}

/** The surface of the head at rest, in the place `at` and around: where a line of sight meets it and how the smooth skin faces there. */
function surface({ built: { whole: { worn: { positions, normals } }, plan: { indices } } }: One) {
  const [a, b, c, u, v, n, h, q] = Array.from({ length: 8 }, () => new THREE.Vector3())
  return (from: THREE.Vector3, way: THREE.Vector3) => {
    let best = Infinity, normal: THREE.Vector3 | undefined
    for (let t = 0; t < indices.length; t += 3) {
      a.fromArray(positions, indices[t] * 3)
      b.fromArray(positions, indices[t + 1] * 3)
      c.fromArray(positions, indices[t + 2] * 3)
      h.crossVectors(way, v.subVectors(c, a))
      const det = u.subVectors(b, a).dot(h)
      if (Math.abs(det) < 1e-14) continue
      const s = n.subVectors(from, a).dot(h) / det
      if (s < 0 || s > 1) continue
      const r = way.dot(q.crossVectors(n, u)) / det
      if (r < 0 || s + r > 1) continue
      const far = v.dot(q) / det
      if (far > 0 && far < best) {
        best = far
        normal = [1 - s - r, s, r].reduce((sum, w, k) => sum.addScaledVector(new THREE.Vector3().fromArray(normals, indices[t + k] * 3), w), new THREE.Vector3()).normalize()
      }
    }
    return normal && { at: from.clone().addScaledVector(way, best), normal }
  }
}
const half = (h: number) => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)) }

/**
 * Light across the edge of the shade: a line over the skin through a place, `wide` metres long, with the lamp so that it just grazes the skin in that place.
 * Every point tells millimetres along the skin, degrees past the edge, and in red, green and blue how much light the skin gives back, 1 where the lamp is straight ahead.
 * What it is divided by is the same skin with the lamp straight before it, so the colour of the skin, moles and pores fall out.
 */
async function profile(s: Scene, wide: number, shadow: number) {
  const one = await put({ ...s, hard: true, bald: true }), { rest, carry } = placeOf(one, s.at, s.off), meet = surface(one), W = 720, H = 96
  // the point of the skin nearest to that place, seen from outside
  const out = rest.clone().sub(new THREE.Vector3(...one.built.whole.head.origin)).setY(0).normalize(), first = meet(rest.clone().addScaledVector(out, 0.1), out.clone().negate())!, ahead = first.normal
  // towards the middle of the face and never up or down: that way the light comes from
  const way = new THREE.Vector3(-Math.sign(first.at.x), 0, 0).addScaledVector(ahead, Math.sign(first.at.x) * ahead.x).setY(0).normalize(), side = way.clone().addScaledVector(ahead, -way.dot(ahead)).normalize()
  const down = new THREE.Vector3().crossVectors(side, ahead), seen = new THREE.PerspectiveCamera(2 * Math.atan((wide * H) / W / 2) / RAD, W / H, 0.5, 2)
  const turned = new THREE.Matrix4().extractRotation(carry), to = (v: THREE.Vector3) => v.clone().applyMatrix4(turned)
  const target = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType })
  const row = async (light: THREE.Vector3) => {
    // three.js draws the map of a lamp once a frame for each camera
    await next()
    key.shadow.intensity = shadow
    key.target.position.copy(first.at).applyMatrix4(carry)
    key.position.copy(key.target.position).addScaledVector(to(light), 6)
    seen.position.copy(first.at).addScaledVector(ahead, 1).applyMatrix4(carry)
    seen.up.copy(to(down).negate())
    seen.lookAt(first.at.clone().applyMatrix4(carry))
    seen.updateMatrixWorld(true)
    scene.updateMatrixWorld(true)
    renderer.setRenderTarget(target)
    renderer.render(scene, seen)
    renderer.setRenderTarget(null)
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H) as Uint16Array, sum = new Float64Array(W * 3), stride = pixels.length / H
    for (let y = H / 2 - 24; y < H / 2 + 24; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) sum[x * 3 + k] += half(pixels[y * stride + x * 4 + k]) / 48
    return sum
  }
  await row(ahead)
  const front = await row(ahead), lit = await row(side)
  key.shadow.intensity = 1
  target.dispose()
  const right = new THREE.Vector3().crossVectors(ahead, down.clone().negate()).negate(), eye = first.at.clone().addScaledVector(ahead, 1), points: { mm: number; past: number; light: [number, number, number] }[] = []
  let before: THREE.Vector3 | undefined, along = 0, zero = 0
  for (let x = 4; x < W; x += 4) {
    const aim = first.at.clone().addScaledVector(right, ((x + 0.5) / W - 0.5) * wide), hit = meet(eye, aim.sub(eye).normalize())
    if (!hit) continue
    if (before) along += before.distanceTo(hit.at)
    before = hit.at
    const facing = hit.normal.dot(side), mean = (list: Float64Array, k: number) => { let sum = 0; for (let i = x - 2; i < x + 2; i++) sum += list[i * 3 + k]; return sum / 4 }
    if (Math.abs(x + 0.5 - W / 2) < 3) zero = along
    points.push({ mm: along * 1000, past: Math.acos(Math.max(-1, Math.min(1, facing))) / RAD - 90, light: [0, 1, 2].map((k) => (mean(lit, k) / mean(front, k)) * hit.normal.dot(ahead)) as [number, number, number] })
  }
  for (const p of points) p.mm -= zero * 1000
  return points
}

const stage = {
  ready: true, THREE, canvas, camera, look, renderer, scene, people, humans, put, profile,
  backend: () => ((renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'),
  programs: () => (renderer.info.memory as unknown as { programs: number }).programs,
  /** after the page has changed its size */
  settled: async () => { for (let i = 0; i < 4; i++) await next() },
  /** One picture as a data address, drawn twice when the shaders may be new. */
  async shot(s: Scene): Promise<string> {
    await put(s)
    await next()
    renderer.render(scene, camera)
    return canvas.toDataURL()
  },
  /** vertex buffers of every skin on the stage */
  buffers: () => skins(people.object).map((mesh) => new Set(Object.values(mesh.geometry.attributes as Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>).map((a) => ('data' in a ? a.data : a))).size),
  /** the middle of a picture: its mean colour, the same before the curve of the screen, and how far it is from that of another picture, on average and at most, all from 0 to 255 */
  async middle(picture: string, other = picture, share = 0.4) {
    const [a, b] = await Promise.all([picture, other].map(async (address) => {
      const image = await createImageBitmap(await (await fetch(address)).blob()), w = Math.round(image.width * share), h = Math.round(image.height * share), flat = new OffscreenCanvas(w, h).getContext('2d')!
      flat.drawImage(image, -(image.width - w) / 2, -(image.height - h) / 2)
      return flat.getImageData(0, 0, w, h).data
    }))
    const sum = [0, 0, 0], light = [0, 0, 0]
    let mean = 0, most = 0
    for (let i = 0; i < a.length; i++) if (i % 4 < 3) {
      const d = Math.abs(a[i] - b[i])
      sum[i % 4] += a[i] / (a.length / 4)
      light[i % 4] += (a[i] <= 10 ? a[i] / 3294.6 : ((a[i] / 255 + 0.055) / 1.055) ** 2.4) / (a.length / 4)
      mean += d / (a.length * 0.75)
      most = Math.max(most, d)
    }
    return { colour: sum.map((v) => +v.toFixed(2)), light: light.map((v) => +v.toFixed(5)), mean: +mean.toFixed(3), most }
  },
}
declare global { interface Window { skin: typeof stage } }
window.skin = stage
