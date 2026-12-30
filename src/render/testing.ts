/**
 * A page and a WebGPU card in Node, for tests of the stage. Import it before anything of three.js.
 * The real three.js draws on it. Nothing is seen: it keeps what every draw was given, and refuses the numbers that a browser refuses.
 */
interface Bound { binding: number; resource: { buffer?: { data: ArrayBuffer } } }
/** `page` says that it went to the canvas and not into a texture. */
export interface Draw { count: number; copies: number; page: boolean; vertex: string; groups: Bound[][] }
/** every draw since a test last emptied it */
export const draws: Draw[] = []

/** What WebIDL calls [EnforceRange] unsigned long. */
const whole = (value: number, what: string) => {
  if (!Number.isFinite(value) || value < 0 || value > 0xffffffff) throw new TypeError(`Failed to execute '${what}' on 'GPURenderPassEncoder': Value is outside the 'unsigned long' value range.`)
}
/** Something of the card that has these parts, and for the rest does nothing when it is called. */
const thing = (parts: Record<string, unknown> = {}): any => new Proxy(parts as any, { get: (own, key) => (key in own || typeof key === 'symbol' || key === 'then' ? own[key] : (own[key] = () => thing())) })

const pass = ({ colorAttachments }: { colorAttachments?: { view: { page?: boolean }; resolveTarget?: { page?: boolean } }[] }) => {
  let vertex = ''
  const page = !!colorAttachments?.some(({ view, resolveTarget }) => (resolveTarget ?? view).page)
  const groups: Bound[][] = [], draw = (what: string) => (count: number, copies = 1) => {
    whole(count, what)
    whole(copies, what)
    draws.push({ count, copies, page, vertex, groups: [...groups] })
  }
  return thing({ setPipeline: (pipeline: { code: string }) => (vertex = pipeline.code), setBindGroup: (i: number, group: { entries: Bound[] }) => (groups[i] = group.entries), draw: draw('draw'), drawIndexed: draw('drawIndexed') })
}
const pipeline = ({ vertex }: { vertex: { module: { code: string } } }) => thing({ code: vertex.module.code })
const texture = ({ size, page, ...rest }: any) => {
  const [width, height = 1, depthOrArrayLayers = 1] = Array.isArray(size) ? size : [size.width, size.height, size.depthOrArrayLayers]
  return thing({ mipLevelCount: 1, sampleCount: 1, ...rest, width, height, depthOrArrayLayers, createView: () => thing({ page }) })
}
const limits = new Proxy({}, { get: () => 65536 }), features = new Set(['core-features-and-limits', 'float32-filterable'])
const device = thing({
  features, limits, lost: new Promise(() => {}),
  queue: thing({
    writeBuffer(to: { data: ArrayBuffer }, at: number, from: ArrayBuffer | (ArrayBufferView & { BYTES_PER_ELEMENT?: number }), first = 0, many?: number) {
      const view = ArrayBuffer.isView(from) ? from : new Uint8Array(from), unit = view.BYTES_PER_ELEMENT ?? 1
      new Uint8Array(to.data).set(new Uint8Array(view.buffer, view.byteOffset + first * unit, many === undefined ? view.byteLength - first * unit : many * unit), at)
    },
  }),
  createBuffer({ size, usage }: { size: number; usage: number }) {
    const data = new ArrayBuffer(Math.ceil(size / 4) * 4)
    return thing({ size, usage, data, getMappedRange: () => data, mapAsync: async () => {} })
  },
  createTexture: texture,
  createShaderModule: ({ code }: { code: string }) => thing({ code }),
  // three.js fills the same list again for the next one
  createBindGroup: ({ entries }: { entries: Bound[] }) => thing({ entries: entries.map(({ binding, resource }) => ({ binding, resource: resource.buffer ? { ...resource } : resource })) }),
  createRenderPipeline: pipeline,
  createRenderPipelineAsync: async (told: any) => pipeline(told),
  createCommandEncoder: () => thing({ beginRenderPass: pass }),
  popErrorScope: async () => null,
})

const quiet = { addEventListener() {}, removeEventListener() {} }
/** A canvas of 800 by 600 pixels on the page. */
export const canvas = (): HTMLCanvasElement => {
  const own: any = { ...quiet, style: {}, width: 800, height: 600, clientWidth: 800, clientHeight: 600, ownerDocument: document, setAttribute() {}, getRootNode: () => document }
  own.getContext = (what: string) => (what === 'webgpu' ? thing({ getCurrentTexture: () => texture({ size: [own.width, own.height], format: 'bgra8unorm', page: true }) }) : null)
  return own
}
const waiting = new Map<number, FrameRequestCallback>()
let asked = 0
/** The browser shows a picture, so many milliseconds after the page was opened: whatever an animation frame throws comes out here. */
export function picture(now: number): void {
  const all = [...waiting.values()]
  waiting.clear()
  for (const then of all) then(now)
}

const flags = (...names: string[]) => Object.fromEntries(names.map((name, i) => [name, 1 << i]))
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Chrome', gpu: { requestAdapter: async () => ({ features, limits, info: {}, requestDevice: async () => device }), getPreferredCanvasFormat: () => 'bgra8unorm', wgslLanguageFeatures: new Set() } } })
Object.assign(globalThis, {
  ...quiet, window: globalThis, self: globalThis, devicePixelRatio: 1,
  document: { ...quiet, hidden: false, createElement: () => canvas(), createElementNS: () => canvas() },
  HTMLCanvasElement: class { static [Symbol.hasInstance](o: { getContext?: unknown } | undefined) { return !!o?.getContext } },
  ResizeObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: (then: FrameRequestCallback) => (waiting.set(++asked, then), asked),
  cancelAnimationFrame: (id: number) => waiting.delete(id),
  ...Object.fromEntries(['ImageBitmap', 'ImageData', 'VideoFrame', 'HTMLImageElement', 'HTMLVideoElement', 'OffscreenCanvas', 'GPURenderBundleEncoder', 'GPURenderPassEncoder'].map((name) => [name, class {}])),
  GPUBufferUsage: flags('MAP_READ', 'MAP_WRITE', 'COPY_SRC', 'COPY_DST', 'INDEX', 'VERTEX', 'UNIFORM', 'STORAGE', 'INDIRECT', 'QUERY_RESOLVE'),
  GPUTextureUsage: flags('COPY_SRC', 'COPY_DST', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'RENDER_ATTACHMENT'),
  GPUShaderStage: flags('VERTEX', 'FRAGMENT', 'COMPUTE'), GPUMapMode: flags('READ', 'WRITE'), GPUColorWrite: { ...flags('RED', 'GREEN', 'BLUE', 'ALPHA'), ALL: 15 },
})
