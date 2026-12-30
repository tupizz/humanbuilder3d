/** The real renderer of three.js, in Node, on a graphics card that takes everything and draws nothing: who looks, who draws what and in which order is all as in a browser. Only the pictures are missing. */
import * as THREE from 'three/webgpu'

const page = globalThis as unknown as Record<string, unknown>
page.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }
page.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 }
page.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 }
page.GPUMapMode ??= { READ: 1, WRITE: 2 }
page.GPUColorWrite ??= { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8, ALL: 15 }
page.GPURenderBundleEncoder ??= class {}

type Any = Record<string | symbol, unknown>
/** Something of the card. Whatever is asked of it that is not in `own` is a function: those that make something give another such thing, and the others nothing. */
const part = (own: Any = {}): Any => new Proxy(own, { get: (to, key) => (key in to || key === 'then' || typeof key === 'symbol' ? to[key] : (to[key] = () => (/^(create|get|begin|finish)/.test(key) ? part() : undefined))) })
const device = () => part({
  features: { has: (name: string) => name === 'core-features-and-limits' }, limits: new Proxy({}, { get: (_, name) => (name === 'maxVertexBuffers' ? 8 : 65536) }), lost: new Promise(() => {}),
  queue: part(), popErrorScope: async () => null,
  createBuffer: ({ size, usage }: { size: number; usage: number }) => part({ size, usage, getMappedRange: () => new ArrayBuffer(size), mapAsync: async () => {} }),
  createTexture: (what: { size: { width: number; height: number } }) => part({ ...what, ...what.size }),
  createShaderModule: () => part({ getCompilationInfo: async () => ({ messages: [] }) }),
})

export interface Blank {
  renderer: THREE.WebGPURenderer
  /** Told of everything that is drawn, just before it goes to the card. `map` says that it goes into the map of a lamp. */
  drew?: (object: THREE.Object3D, camera: THREE.Camera, map: boolean) => void
}
export async function blank(width: number, height: number): Promise<Blank> {
  // three.js asks it again when it draws
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', hardwareConcurrency: 4, gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } } })
  page.self ??= globalThis
  const canvas = { width, height, clientWidth: width, clientHeight: height, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => part({ getCurrentTexture: () => part({ width, height, format: 'bgra8unorm' }) }), ownerDocument: { defaultView: globalThis } }
  const renderer = new THREE.WebGPURenderer({ canvas: canvas as never, device: device() as never })
  renderer.shadowMap.enabled = true
  await renderer.init()
  const card: Blank = { renderer }, backend = renderer.backend as unknown as { draw(what: { object: THREE.Object3D; camera: THREE.Camera; scene: THREE.Scene }, info: unknown): void }, draw = backend.draw.bind(backend)
  backend.draw = (what, info) => {
    card.drew?.(what.object, what.camera, !!(what.scene.overrideMaterial as { isShadowPassMaterial?: boolean } | null)?.isShadowPassMaterial)
    draw(what, info)
  }
  return card
}
