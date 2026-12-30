/** The page that films and times a crowd, drawn by the `Crowd` of the package: with WebGPU, or with WebGL 2 when `gl` is asked for. Driven by tools/crowd/film.ts and tools/crowd/drawn.ts. */
import * as THREE from 'three/webgpu'
import { Crowd, openCrowd, openStreet } from '../../../src/crowd/crowd.ts'
import type { CrowdFile } from '../../../src/crowd/format.ts'
import { acts, boxOf, lines, played, street } from './plan.ts'
import { set } from './set.ts'

const asked = new URLSearchParams(location.search), get = (n: string, or: string) => asked.get(n) ?? or
const load = async (name: string) => (await fetch(`/${get('folder', '')}/${name}`)).arrayBuffer()
/** the package of a street, or a folder of build.ts */
const data = asked.has('street') ? openStreet(await load('street.bin')) : openCrowd(JSON.parse(new TextDecoder().decode(await load('crowd.json'))) as CrowdFile, await load('net.bin'), await load('people.bin'), await load('moves.bin'))
const scene = get('scene', 'street'), COUNT = +get('count', '200'), from = +get('from', '0')

const renderer = new THREE.WebGPURenderer({ antialias: !asked.has('hard'), forceWebGL: asked.has('gl') })
await renderer.init()
renderer.setPixelRatio(1)
const width = +get('width', '780'), height = +get('height', '1688')
renderer.setSize(width, height)
document.body.append(renderer.domElement)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
const { view, actors, pairs } = scene === 'acts' ? acts(data, COUNT, from) : scene === 'lines' ? lines(data, COUNT, height, +get('tall', '140'), from) : street(data, COUNT, width / height), { world, camera } = set(THREE, scene, view, width / height, +get('shadow', '4096'))

const crowd = await Crowd.create({ renderer, camera, data, most: actors.length, swap: +get('swap', '54') }), nets = crowd.object.children as THREE.Mesh<THREE.InstancedBufferGeometry>[]
world.add(crowd.object)
const boxes = pairs.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ color: 0xa9804f, roughness: 0.9 })); m.castShadow = m.receiveShadow = true; world.add(m); return m })

const { people, to } = played(crowd, actors, (seconds) => crowd.step(seconds))
/** One moment of the scene. Gives back how long the processor took over the movement, in ms. */
function pose(seconds: number): number {
  const begun = performance.now()
  to(seconds)
  pairs.forEach(([a, b], i) => { const { size, at: [x, y, z], yaw } = boxOf(people[a], people[b]), box = boxes[i]; box.scale.set(size[0], size[1], size[2]); box.position.set(x, y, z); box.rotation.y = yaw })
  return performance.now() - begun
}
const stage = {
  // tools/crowd/drawn.ts plays with these
  ready: true, crowd, renderer, world, camera, data, create: Crowd.create,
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
    return { people: people.length, near: nets[0].geometry.instanceCount, far: nets[1].geometry.instanceCount, triangles, calls, move: of(out.move), cpu: of(out.cpu), gpu: of(out.gpu), between: of(out.between), backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }
  },
}
declare global { interface Window { stage: typeof stage } }
window.stage = stage
