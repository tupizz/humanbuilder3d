// A proof, not a feature: one person as a GLB file, with a skeleton and a walk that loops. It reads insides of the library that are not public.
import * as THREE from 'three/webgpu'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { createStudio, People, type PersonOptions } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!, { forceWebGL: true })
const people = await People.create({ renderer: studio.renderer })
const WHO: PersonOptions = { seed: 7, sex: 'female', height: 1.68, weight: 64, age: 34 }, CLOTHES = { shirt: 0x8a5b50, trousers: 0x38445a }
const human = await people.add(WHO, { clothes: CLOTHES })
studio.scene.add(people.object)
for (let i = 0; i < 60; i++) people.step(1 / 60)
const built = (globalThis as any).ONSTAGE[human.person.seed].built, COLUMNS = 13
await new Promise((r) => setTimeout(r, 8000)) // lids and cloth moves are learnt later

const out = new THREE.Group(), from = human.object.children[0] as THREE.Group
out.name = 'person'
const plain = (color: THREE.ColorRepresentation, roughness: number, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more })
const bones = new Map<THREE.Object3D, THREE.Bone>()
const copyBone = (b: THREE.Object3D): THREE.Bone => { const c = new THREE.Bone(); c.name = b.name; c.position.copy(b.position); bones.set(b, c); for (const k of b.children) if ((k as THREE.Bone).isBone) c.add(copyBone(k)); return c }
const body = from.children.find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh, root = copyBone(body.skeleton.bones[0])
out.add(root)
const skeleton = new THREE.Skeleton(body.skeleton.bones.map((b) => bones.get(b)!), body.skeleton.boneInverses.map((m) => m.clone()))
/** Only what glTF knows, and only the triangles of one group, with no vertex nobody uses. */
function cut(g: THREE.BufferGeometry, start: number, count: number, coloured: boolean, edit?: (g: THREE.BufferGeometry) => void) {
  const index = g.index!.array.slice(start, start + count), used = [...new Set(index)], at = new Map(used.map((v, i) => [v, i])), next = new THREE.BufferGeometry()
  const take = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n = a.itemSize) => { const array = a.normalized ? new Float32Array(used.length * n) : new (a.array.constructor as any)(used.length * n); used.forEach((v, i) => { for (let k = 0; k < n; k++) array[i * n + k] = a.getComponent(v, k) }); return new THREE.BufferAttribute(array, n) }
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight', ...(coloured ? ['color'] : []), 'uv']) if (g.attributes[name]) next.setAttribute(name, take(g.attributes[name] as THREE.BufferAttribute, name === 'color' ? 3 : undefined))
  // glTF takes the numbers of the joints in 8 or 16 bits, whatever the library draws with
  if (next.attributes.skinIndex) next.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(next.attributes.skinIndex.array), 4))
  next.setIndex(new THREE.BufferAttribute(Uint32Array.from(index, (v) => at.get(v)!), 1))
  for (const [name, list] of Object.entries(g.morphAttributes)) if (name === 'position') next.morphAttributes.position = list.map((a) => take(a as THREE.BufferAttribute))
  next.morphTargetsRelative = g.morphTargetsRelative
  edit?.(next)
  return next
}
const LIDS = ['shut', 'half', 'up', 'down', 'left', 'right']
function wear(name: string, g: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.SkinnedMesh(g, material)
  mesh.name = name
  if (g.morphAttributes.position) { mesh.updateMorphTargets(); mesh.morphTargetDictionary = Object.fromEntries(LIDS.map((n, i) => [n, i])) }
  mesh.normalizeSkinWeights()
  out.add(mesh)
  mesh.bind(skeleton, new THREE.Matrix4())
}
const drawing = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; return t }

// ---- skin, shoes, clothes
const cloth = [['shirt', CLOTHES.shirt], ['trousers', CLOTHES.trousers]] as const
let sheet = 0
for (const mesh of from.children as THREE.SkinnedMesh[]) {
  if (!mesh.isSkinnedMesh) continue
  const g = mesh.geometry
  if (g.hasAttribute('cut')) {
    const [name, color] = cloth[sheet++], rest = g.clone()
    rest.deleteAttribute('normal'); rest.computeVertexNormals()
    wear(name, cut(rest, 0, rest.index!.count, false), plain(color, 0.92, { side: THREE.DoubleSide }))
  } else if (Array.isArray(mesh.material)) {
    for (const group of g.groups) { const m = mesh.material[group.materialIndex!] as THREE.MeshStandardMaterial; group.materialIndex === 0 ? wear('skin', cut(g, group.start, group.count, true), plain(0xffffff, 0.55, { vertexColors: true })) : wear(`worn-${group.materialIndex}`, cut(g, group.start, group.count, false), plain(m.color, m.roughness)) }
  } else wear('head', cut(g, 0, g.index!.count, true), plain(0xffffff, 0.55, { vertexColors: true }))
}
// ---- hair: ribbons that no longer turn to the camera, so each lies on the head
const { width, height, levels } = built.atlas ?? (built.hair.atlas as any), ink = drawing(width, height, (c) => {
  const image = c.createImageData(width, height), a = levels[0].data
  for (let i = 0; i < width * height; i++) { const v = Math.max(0, Math.min(1, (a[i * 4] / 255) * 1.45 - 0.17)); image.data.set([255, 255, 255, 255 * v], i * 4) }
  c.putImageData(image, 0, 0)
})
ink.wrapT = THREE.RepeatWrapping
for (const [name, r] of Object.entries(built.hair.parts) as [string, any][]) {
  if (!r.indices.length) continue
  const g = new THREE.BufferGeometry(), n = r.positions.length / 3, position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), P = new THREE.Vector3(), T = new THREE.Vector3(), O = new THREE.Vector3()
  for (let v = 0; v < n; v++) {
    P.fromArray(r.positions, v * 3); T.fromArray(r.tangents, v * 3).normalize(); O.fromArray(r.mass, v * 4).normalize()
    const [x, column, along] = [r.hair[v * 4], r.hair[v * 4 + 1], r.hair[v * 4 + 2]]
    P.addScaledVector(T.clone().cross(O).normalize(), x).toArray(position, v * 3); O.toArray(normal, v * 3)
    uv.set([(column + Math.sign(x) * 0.49 + 0.5) / COLUMNS, along], v * 2)
  }
  g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(r.skinIndex, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(r.skinWeight, 4)); g.setIndex(new THREE.BufferAttribute(r.indices, 1))
  wear(`hair-${name}`, cut(g, 0, r.indices.length, false), plain(new THREE.Color().setRGB(...(built.hair.colors[name] as [number, number, number])), 0.5, { map: ink, alphaTest: 0.35, side: THREE.DoubleSide }))
}
// ---- eyes, teeth, gums and tongue hang on the bone of the head
const head = body.skeleton.bones.find((b) => b.name === 'head')!, skull = head.children.find((o) => !(o as THREE.Bone).isBone)!, hung = new THREE.Group()
hung.name = 'in-the-head'; hung.position.copy(skull.position); bones.get(head)!.add(hung)
const iris = drawing(512, 512, (c) => {
  const mm = 512 / 26, disc = (r: number, colour: string) => { c.fillStyle = colour; c.beginPath(); c.arc(256, 256, r * mm, 0, 7); c.fill() }
  c.fillStyle = '#b5aca2'; c.fillRect(0, 0, 512, 512); disc(5.9, '#2a1c14'); disc(5.2, '#4d3020'); disc(3.2, '#5e3d28'); disc(1.8, '#050505')
})
// what is in the mouth has its colours only in the shader (src/render/mouth.ts)
const INSIDE: Record<string, number> = { upper: 0xd4cbba, lower: 0xd4cbba, gums: 0xaa6761, tongue: 0xa2655f }
for (const part of skull.children as THREE.Mesh[]) {
  const g = part.geometry.clone(), eye = part.name.startsWith('eye'), m = part.material as THREE.MeshPhysicalMaterial
  if (part.name === 'tear') continue
  if (eye) { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let v = 0; v < p.count; v++) uv.set([0.5 + (p.getX(v) * 1000) / 26, 0.5 - (p.getY(v) * 1000) / 26], v * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)) }
  const white = eye && !(p => { p.computeBoundingBox(); return p.boundingBox!.min.z > -0.002 })(g)
  const mesh = new THREE.Mesh(cut(g, 0, g.index!.count, false), eye ? plain(0xffffff, 0.12, { map: iris }) : plain(INSIDE[part.name] ?? m.color, part.name in INSIDE ? 0.4 : m.roughness, { transparent: m.transparent, opacity: m.opacity }))
  mesh.name = `${part.name}${white ? '-white' : ''}`; mesh.position.copy(part.position); mesh.scale.copy(part.scale); hung.add(mesh)
}
// ---- the walk: played by the library, read bone by bone, and cut where one double step meets the next
const RATE = 60, list = body.skeleton.bones, frames: { q: THREE.Quaternion[]; p: THREE.Vector3; at: readonly number[] }[] = []
human.do('walk')
for (let i = 0; i < RATE * 7; i++) { people.step(1 / RATE); frames.push({ q: list.map((b) => b.quaternion.clone()), p: list[0].position.clone(), at: human.at }) }
const start = RATE * 4, legs = list.flatMap((b, i) => (/thigh|hip|knee|shin|calf|foot|ankle|upperarm|shoulder/i.test(b.name) ? [i] : [])), apart = (a: number, b: number) => (legs.length ? legs : list.map((_, i) => i)).reduce((s, i) => s + frames[a].q[i].angleTo(frames[b].q[i]), 0)
let period = 40
for (let n = 40; n < 110; n++) if (apart(start, start + n) < apart(start, start + period)) period = n
const times = Array.from({ length: period + 1 }, (_, i) => i / RATE), blend = (i: number) => Math.max(0, (i - period + 8) / 8), q = new THREE.Quaternion()
const tracks: THREE.KeyframeTrack[] = list.map((b, k) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, times.flatMap((_, i) => q.copy(frames[start + i].q[k]).slerp(frames[start].q[k], blend(i) ** 2).toArray())))
tracks.push(new THREE.VectorKeyframeTrack(`${list[0].name}.position`, times, times.flatMap((_, i) => frames[start + i].p.clone().lerp(frames[start].p, blend(i) ** 2).toArray())))
const metres = Math.hypot(frames[start + period].at[0] - frames[start].at[0], frames[start + period].at[2] - frames[start].at[2])
const walk = new THREE.AnimationClip('walk', period / RATE, tracks)
out.userData = { walkMetres: +metres.toFixed(3), made: 'humanbuilder3d; contains data from MHR (Meta) and GNM Head (Google), Apache 2.0, changed' }
out.updateMatrixWorld(true)
const file = (await new GLTFExporter().parseAsync(out as never, { binary: true, animations: [walk] as never, onlyVisible: false })) as ArrayBuffer
let triangles = 0; out.traverse((o) => { if ((o as THREE.Mesh).isMesh) triangles += (o as THREE.Mesh).geometry.index!.count / 3 })
Object.assign(window, { GLB: { bytes: Array.from({ length: Math.ceil(file.byteLength / 3e5) }, (_, i) => btoa(String.fromCharCode(...[]) + Array.from(new Uint8Array(file, i * 3e5, Math.min(3e5, file.byteLength - i * 3e5)), (b) => String.fromCharCode(b)).join(''))), size: file.byteLength, triangles, period: period / RATE, metres, loop: apart(start, start + period), bones: list.length } })
