/** The page that films and times a crowd: two draw calls, one for each net, whoever is in it. Driven by tools/crowd/film.ts. */
import * as THREE from 'three/webgpu'
import { attributeArray, Fn, float, instanceIndex, normalize, transformNormalToView, uint, varying, vec3, vec4, vertexIndex } from 'three/tsl'
import { NORMAL, POINT, netBytes, readNets, readPerson, type CrowdFile } from '../../../src/crowd/format.ts'
import { clipsOf, Player, type Part } from '../../../src/crowd/play.ts'

const asked = new URLSearchParams(location.search), get = (n: string, or: string) => asked.get(n) ?? or
const load = async (name: string) => (await fetch(`/${get('folder', '')}/${name}`)).arrayBuffer()
const file = JSON.parse(new TextDecoder().decode(await load('crowd.json'))) as CrowdFile, people = await load('people.bin'), moves = new Int16Array(await load('moves.bin')), nets = readNets(file, await load('net.bin'))
const scene = get('scene', 'street'), COUNT = +get('count', '200'), BONES = file.bones.length, CARRY = file.carry
/** pixels of somebody of 1.70 m where the simple net takes over */
const SWAP = +get('swap', '54')

const renderer = new THREE.WebGPURenderer({ antialias: true, trackTimestamp: true } as never)
await renderer.init()
renderer.setPixelRatio(1)
renderer.setSize(+get('width', '780'), +get('height', '1688'))
document.body.append(renderer.domElement)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
const { width, height } = renderer.domElement
const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 400)
world.background = new THREE.Color(0xb9cbd6)
world.add(new THREE.HemisphereLight(0xdfeaf2, 0x8d8272, 1.9))
const sun = new THREE.DirectionalLight(0xfff0dc, 3.2)
sun.castShadow = true
sun.shadow.mapSize.set(4096, 4096)
sun.shadow.bias = -0.0008
world.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 500), new THREE.MeshStandardNodeMaterial({ color: 0x9b978f, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
world.add(ground)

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

// who does what, when: everybody has a time and a number of strides of their own
let state = 7
const chance = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }
const players: { player: Player; person: number }[] = [], LONG = 24
const add = (person: number, x: number, z: number, yaw: number, plan: (clips: ReturnType<typeof clipsOf>) => Part[]) => players.push({ person, player: new Player(moves, read[person].joints, plan(clipsOf(file, person)), { x, z, yaw }) })
if (scene === 'acts') {
  camera.position.set(0, 2.1, 9.4)
  camera.lookAt(0, 0.78, 0)
  for (let i = 0; i < Math.min(COUNT, 8); i++) add((+get('from', '0') + i) % file.people.length, ((i % 2) - 0.5) * 1.5 + (i % 4 > 1 ? 0.25 : 0), 2.6 - Math.floor(i / 2) * 2.2, 0.35 * (i % 2 ? -1 : 1), (c) => {
    const one = (name: string, turns = 1) => ({ clip: c.get(name)!, turns }), low = [one('crouch-down'), one('crouch'), one('crouch-up')], box = [one('lift'), one('put-down')]
    return i % 2 ? [...low, one('stand'), ...box, one('stand', 4)] : [...box, one('stand'), ...low, one('stand', 4)]
  })
} else {
  const EYE = 9
  camera.position.set(0, EYE, 0)
  camera.lookAt(0, -5.5, -60)
  const near = +get('near', '22'), spread = Math.tan((20 * Math.PI) / 180) * camera.aspect
  // rows of lanes one behind the other, each lane with room for a walk of its own
  for (let z = near, i = 0; players.length < COUNT; z += 5.2, i++) {
    const wide = Math.min(38, 2 * z * spread * 0.92), lanes = Math.max(3, Math.floor(wide / 1.25))
    for (let k = 0; k < lanes && players.length < COUNT; k++) add(players.length % file.people.length, (k + 0.5 - lanes / 2) * (wide / lanes) + (chance() - 0.5) * 0.3, -z + (chance() - 0.5) * 2, chance() < 0.55 ? 0 : Math.PI, (c) => {
      const one = (name: string, turns = 1) => ({ clip: c.get(name)!, turns }), list: Part[] = [], total = () => list.reduce((s, p) => s + p.clip.seconds * p.turns, 0), kind = chance()
      // the loop goes on to its end, so waits are whole turns; who begins in the middle of a walk was walking already
      if (kind < 0.4) list.push(one('walk', 2 + Math.floor(chance() * 4)), one('stop'))
      while (total() < LONG) {
        list.push(chance() < 0.35 && c.has('to-other') ? one('to-other') : one('stand', 1))
        if (list.at(-1)!.clip.name === 'to-other') list.push(one('stand-other'), one('from-other'))
        const gait = chance()
        list.push(one(chance() < 0.5 ? 'start-left' : 'start-right'), one('walk', 1 + Math.floor(chance() * 3)))
        if (gait < 0.25) list.push(one('walk-fast', 2), one('walk', 1))
        else if (gait < 0.45) list.push(one('walk-slow', 2), one('walk', 1))
        list.push(one('stop'))
      }
      // everybody at a moment of their own
      return list
    })
  }
}
const shift = players.map(() => (scene === 'acts' ? 0 : chance() * 5)), boxes = players.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ color: 0xa9804f, roughness: 0.9 })); m.castShadow = m.receiveShadow = true; m.visible = false; if (scene === 'acts') world.add(m); return m })
if (scene === 'acts') { sun.position.set(-6, 12, 9); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }) }
else { sun.position.set(-50, 90, -30); sun.target.position.set(0, 0, -75); Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 10, far: 220 }) }

const matrices = bones.value.array as Float32Array, at = new THREE.Vector3(), simple = players.map(() => false)
/** One moment of the scene. Gives back how long the processor took over the movement, in ms. */
function pose(seconds: number): number {
  const begun = performance.now(), lists: number[][] = [[], []]
  players.forEach(({ player, person }, i) => {
    const { clip, share } = player.write(seconds + shift[i], matrices, i * BONES * 12)
    at.set(matrices[i * BONES * 12 + 3 + 12], 0.9, matrices[i * BONES * 12 + 11 + 12])
    const pixels = (1.7 * height) / (2 * Math.tan(Math.PI / 9) * at.distanceTo(camera.position))
    // a little further out than in, so that nobody flickers between the two
    simple[i] = pixels < SWAP * (simple[i] ? 1.06 : 1)
    lists[+simple[i]].push(i, person)
    if (scene !== 'acts') return
    const box = boxes[i], held = clip.box
    box.visible = !!held
    if (held) { const f = Math.round(share * clip.frames), [x, y, z] = held.places[Math.min(clip.frames - 1, f)], { yaw, x: X, z: Z } = player.spot; box.scale.set(held.size[0], held.size[1], held.size[2]); box.position.set(x * Math.cos(yaw) + z * Math.sin(yaw) + X, y, z * Math.cos(yaw) - x * Math.sin(yaw) + Z); box.rotation.y = yaw }
  })
  bones.value.needsUpdate = true
  meshes.forEach(({ mesh, who }, k) => { (who.value.array as Uint32Array).set(lists[k]); who.value.needsUpdate = true; mesh.count = lists[k].length / 2; mesh.visible = mesh.count > 0 })
  return performance.now() - begun
}
const stage = {
  ready: true, seconds: LONG - 5,
  async draw(seconds: number) { pose(seconds); await renderer.renderAsync?.(world, camera) ?? renderer.render(world, camera) },
  /** Frames as fast as the screen asks for them: ms of the processor for the movement and for all of a frame, of the graphics chip, and between two frames. */
  async time(frames: number) {
    const gpu = new (THREE as unknown as { GPUTimer: new (r: unknown) => { begin(): void; end(): Promise<{ delta: number } | null> } }).GPUTimer(renderer), out = { move: [] as number[], cpu: [] as number[], gpu: [] as number[], between: [] as number[] }
    let last = 0
    for (let i = 0; i < frames + 30; i++) {
      const now = await new Promise<number>(requestAnimationFrame), begun = performance.now()
      gpu.begin()
      const move = pose((i / 60) % 18)
      renderer.render(world, camera)
      const cpu = performance.now() - begun, took = await gpu.end()
      // the first ones make the programs of the chip
      if (i >= 30) { out.move.push(move); out.cpu.push(cpu); if (took) out.gpu.push(took.delta); out.between.push(now - last) }
      last = now
    }
    const of = (a: number[]) => { const s = [...a].sort((x, y) => x - y), pick = (q: number) => (s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2) : null); return { half: pick(0.5), most95: pick(0.95) } }
    return { people: players.length, near: meshes[0].mesh.count, far: meshes[1].mesh.count, triangles: renderer.info.render.triangles, calls: renderer.info.render.drawCalls, move: of(out.move), cpu: of(out.cpu), gpu: of(out.gpu), between: of(out.between), backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }
  },
}
declare global { interface Window { stage: typeof stage } }
window.stage = stage
