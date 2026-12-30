/** The page that films and times a crowd: two draw calls, one for each net, whoever is in it. Driven by tools/crowd/film.ts. */
import * as THREE from 'three/webgpu'
import { attributeArray, Fn, float, instanceIndex, normalize, transformNormalToView, uint, varying, vec3, vec4, vertexIndex } from 'three/tsl'
import { NORMAL, POINT, netBytes, readNets, readPerson, type CrowdFile } from '../../../src/crowd/format.ts'
import { acts, cast, lines, street } from './plan.ts'
import { directed, set } from './set.ts'

const asked = new URLSearchParams(location.search), get = (n: string, or: string) => asked.get(n) ?? or
const load = async (name: string) => (await fetch(`/${get('folder', '')}/${name}`)).arrayBuffer()
const file = JSON.parse(new TextDecoder().decode(await load('crowd.json'))) as CrowdFile, people = await load('people.bin'), moves = new Int16Array(await load('moves.bin')), nets = readNets(file, await load('net.bin'))
const scene = get('scene', 'street'), COUNT = +get('count', '200'), BONES = file.bones.length, CARRY = file.carry
/** pixels of somebody of 1.70 m where the simple net takes over */
const SWAP = +get('swap', '54')

const renderer = new THREE.WebGPURenderer({ antialias: true })
await renderer.init()
renderer.setPixelRatio(1)
const width = +get('width', '780'), height = +get('height', '1688')
renderer.setSize(width, height)
document.body.append(renderer.domElement)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
const everybody = cast(file, moves, file.people.map((_, i) => readPerson(file, people, i).joints)), from = +get('from', '0')
const { eye, actors: players, boxes: left } = scene === 'acts' ? acts(everybody, COUNT, from) : scene === 'lines' ? lines(everybody, COUNT, height, +get('tall', '140'), from) : street(everybody, COUNT, width / height), { world, camera } = set(THREE, scene, eye, width / height)

// what the graphics chip reads: the rows as they are in the file, the paints, the bones of everybody in this frame, and who is drawn with which net
const rows = attributeArray(new Uint32Array(people), 'uint'), bones = attributeArray(new Float32Array(COUNT * BONES * 12), 'vec4')
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
const read = file.people.map((_, i) => readPerson(file, people, i)), PAINT = file.zones.map((z) => file.paints.indexOf(z === 'forearm' ? 'skin' : z === 'shin' ? 'trousers' : z))
const paints = attributeArray(Float32Array.from(read.flatMap((p) => PAINT.flatMap((c) => [...[0, 1, 2].map((k) => linear(p.colors[c * 3 + k])), 1]))), 'vec4')
let start = 0
const meshes = nets.map((net) => {
  const n = net.zone.length, first = start, who = attributeArray(new Uint32Array(COUNT * 2), 'uvec2')
  start += netBytes(n)
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(new THREE.BufferAttribute(net.indices, 1))
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  const carried = attributeArray(Uint32Array.from({ length: n }, (_, v) => net.bone[v * CARRY] | (net.bone[v * CARRY + 1] << 8) | (net.share[v * CARRY] << 16) | (net.zone[v] << 24)), 'uint')
  const own = who.element(instanceIndex), row = own.y.mul(uint(file.row / 4)), carry = carried.element(vertexIndex)
  const word = (at: number, each: number) => rows.element(row.add(uint((first + at) / 4)).add(vertexIndex.mul(uint(each / 4))))
  const signed = (v: THREE.Node<'uint'>, bits: number) => { const half = 2 ** (bits - 1); return float(v.add(uint(half)).bitAnd(uint(2 * half - 1))).sub(half) }
  const bone = (k: number) => own.x.mul(uint(BONES * 3)).add(carry.shiftRight(uint(k * 8)).bitAnd(uint(255)).mul(uint(3)))
  const share = float(carry.shiftRight(uint(16)).bitAnd(uint(255))).div(255)
  const taken = (v: ReturnType<typeof vec4>) => { const by = (k: number) => { const b = bone(k); return vec3(bones.element(b).dot(v), bones.element(b.add(uint(1))).dot(v), bones.element(b.add(uint(2))).dot(v)) }; return by(0).mul(share).add(by(1).mul(share.oneMinus())) }
  const place = Fn(() => { const a = word(0, POINT), b = word(4, POINT); return taken(vec4(vec3(signed(a.bitAnd(uint(65535)), 16), signed(a.shiftRight(uint(16)), 16), signed(b.bitAnd(uint(65535)), 16)).div(4096), 1)) })
  const facing = Fn(() => {
    const at = uint(first + n * POINT).add(vertexIndex.mul(uint(NORMAL))), pair = rows.element(row.add(at.shiftRight(uint(2)))).shiftRight(at.bitAnd(uint(2)).mul(uint(8)))
    const x = signed(pair.bitAnd(uint(255)), 8).div(127), y = signed(pair.shiftRight(uint(8)).bitAnd(uint(255)), 8).div(127), z = float(1).sub(x.abs()).sub(y.abs()), t = z.negate().max(0)
    return normalize(taken(vec4(vec3(x.sub(t.mul(x.greaterThanEqual(0).select(1, -1))), y.sub(t.mul(y.greaterThanEqual(0).select(1, -1))), z), 0)))
  })
  const tone = float(word(4, POINT).shiftRight(uint(16)).bitAnd(uint(255))).div(128)
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, side: THREE.DoubleSide })
  material.positionNode = place()
  material.normalNode = normalize(varying(transformNormalToView(facing())))
  material.colorNode = varying(paints.element(own.y.mul(uint(PAINT.length)).add(carry.shiftRight(uint(24)))).xyz.mul(tone))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  mesh.count = 0
  world.add(mesh)
  return { mesh, who }
})

const boxes = left.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ color: 0xa9804f, roughness: 0.9 })); m.castShadow = m.receiveShadow = true; world.add(m); return m })

const choose = directed(players, eye, height, SWAP, bones.value.array as Float32Array, BONES * 12)
/** One moment of the scene. Gives back how long the processor took over the movement, in ms. */
function pose(seconds: number): number {
  const begun = performance.now(), lists = choose(seconds)
  left.forEach((where, i) => { const { size, at: [x, y, z], yaw } = where(seconds), box = boxes[i]; box.scale.set(size[0], size[1], size[2]); box.position.set(x, y, z); box.rotation.y = yaw })
  bones.value.needsUpdate = true
  meshes.forEach(({ mesh, who }, k) => { (who.value.array as Uint32Array).set(lists[k]); who.value.needsUpdate = true; mesh.count = lists[k].length / 2; mesh.visible = mesh.count > 0 })
  return performance.now() - begun
}
const stage = {
  ready: true,
  draw(seconds: number) { pose(seconds); renderer.render(world, camera) },
  /** Frames as fast as the screen asks for them: ms of the processor for the movement and for all of a frame, of the graphics chip, and between two frames. */
  async time(frames: number) {
    const gpu = new (THREE as unknown as { GPUTimer: new (r: unknown) => { begin(): void; end(): Promise<{ delta: number } | null> } }).GPUTimer(renderer), out = { move: [] as number[], cpu: [] as number[], gpu: [] as number[], between: [] as number[] }
    let last = 0, triangles = 0, calls = 0
    for (let i = 0; i < frames + 30; i++) {
      await new Promise(requestAnimationFrame)
      const begun = performance.now()
      gpu.begin()
      const move = pose((i / 60) % 18)
      renderer.render(world, camera)
      // counted before the next frame sets them back to nothing
      ;({ triangles, drawCalls: calls } = renderer.info.render)
      const cpu = performance.now() - begun, took = await gpu.end()
      // the first ones make the programs of the chip
      if (i >= 30) { out.move.push(move); out.cpu.push(cpu); if (took) out.gpu.push(took.delta) }
    }
    // once more without asking the chip for its time, which holds every frame up
    for (let i = 0; i < frames; i++) {
      const now = await new Promise<number>(requestAnimationFrame)
      pose((i / 60) % 18)
      renderer.render(world, camera)
      if (i > 1) out.between.push(now - last)
      last = now
    }
    const of = (a: number[]) => { const s = [...a].sort((x, y) => x - y), pick = (q: number) => (s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2) : null); return { half: pick(0.5), most95: pick(0.95) } }
    return { people: players.length, near: meshes[0].mesh.count, far: meshes[1].mesh.count, triangles, calls, move: of(out.move), cpu: of(out.cpu), gpu: of(out.gpu), between: of(out.between), backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }
  },
}
declare global { interface Window { stage: typeof stage } }
window.stage = stage
