/** A crowd in a three.js scene: one draw call for each of two nets, however many people there are, with WebGPU and with WebGL 2 (docs/crowd.md). */
import * as THREE from 'three/webgpu'
import { attribute, attributeArray, float, Fn, instanceIndex, int, ivec2, normalize, textureLoad, transformNormalToView, uint, varying, vec3, vec4, vertexIndex } from 'three/tsl'
import { NORMAL, POINT } from './format.ts'
import { CrowdLists, openStreet, type CrowdData, type CrowdNet, type Eye, type JoinOptions, type Move, type PlayOptions, type Someone, type Table } from './lists.ts'

export * from './lists.ts'

export interface CrowdOptions {
  /** The renderer that draws the scene. It must be a WebGPURenderer, which also runs on WebGL 2. */
  renderer: THREE.WebGPURenderer
  /** Whom the crowd is made of: the address of a `street.bin`, or what `openStreet` or `openCrowd` gave. Several crowds may share it. */
  data: string | URL | CrowdData
  /** How many people there is room for. Everything is made for so many at the start, and nothing grows. It is 200 when left out. */
  most?: number
  /** The camera that decides who is far enough for the simple net. Without it, or with an OrthographicCamera, everybody is drawn with the finer one. */
  camera?: THREE.Camera
  /** Whoever of 1.70 m would be fewer pixels of the screen tall than this is drawn with the simple net. It is 54 when left out. */
  swap?: number
}

type Whole = THREE.Node<'uint'>
type Kind = 'uint' | 'uvec2' | 'vec4'
/** A list as the graphics chip has it. */
interface Held {
  at<K extends Kind>(entry: Whole, kind: K): THREE.Node<K>
  /** The list has changed, and only so many numbers of it from the start are in use. */
  changed(numbers: number): void
  dispose(): void
}

/** WebGPU reads a list from a buffer. WebGL 2 has no such buffers and reads it from a texture, line by line. Both take the list itself, without a copy. */
function held({ data, width, height }: Table<Uint32Array | Float32Array>, webgpu: boolean): Held {
  const each = data.length / (width * height), kind: Kind = each === 1 ? 'uint' : each === 2 ? 'uvec2' : 'vec4'
  if (webgpu) {
    // three.js has a type of its own for each kind of list; `kind` says at run time which this is
    const node = attributeArray(data as Uint32Array, kind as 'uint'), buffer = node.value, used = { start: 0, count: 0 }
    return {
      at: (entry) => node.element(entry) as never,
      changed(numbers) {
        used.count = numbers
        // what nobody drew yet is not sent any more
        buffer.clearUpdateRanges()
        buffer.updateRanges.push(used)
        buffer.needsUpdate = true
      },
      dispose: () => buffer.dispose(),
    }
  }
  const map = data instanceof Uint32Array ? new THREE.DataTexture(data, width, height, each === 1 ? THREE.RedIntegerFormat : THREE.RGIntegerFormat, THREE.UnsignedIntType) : new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType)
  map.needsUpdate = true
  return {
    at(entry) {
      const texel = textureLoad(map, ivec2(int(entry.mod(uint(width))), int(entry.div(uint(width)))))
      return (each === 1 ? texel.x : each === 2 ? texel.xy : texel) as never
    },
    changed() { map.needsUpdate = true },
    dispose: () => map.dispose(),
  }
}

/** A whole number of so many bits, which may be below zero, as a number. */
const signed = (v: Whole, bits: number) => { const half = 2 ** (bits - 1); return float(v.add(uint(half)).bitAnd(uint(2 * half - 1))).sub(half) }

/** Draws whoever the lists name for net `k`. All of it happens in the vertex shader, once for each point. */
function drawing({ first, normals, carried, indices }: CrowdNet, k: number, { data: { file }, who, bones, paints }: { data: CrowdData; who: Table<Uint32Array>; bones: Table<Float32Array>; paints: Table<Float32Array> }, read: { rows: Held; who: Held; bones: Held; paints: Held }) {
  const geometry = new THREE.InstancedBufferGeometry(), material = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, side: THREE.DoubleSide })
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  // three.js asks for a place
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(carried.length * 3), 3))
  geometry.setAttribute('carried', new THREE.BufferAttribute(carried, 1))
  geometry.instanceCount = 0

  const own = read.who.at(instanceIndex.add(uint(k * who.width)), 'uvec2'), row = own.y.mul(uint(file.row / 4)), carry = attribute<'uint'>('carried', 'uint')
  const word = (at: number) => read.rows.at(row.add(uint(first + at)).add(vertexIndex.mul(uint(POINT / 4))), 'uint'), byte = (v: Whole, at: number) => v.shiftRight(uint(at * 8)).bitAnd(uint(255)), low = (v: Whole) => v.bitAnd(uint(65535))
  const share = float(byte(carry, 2)).div(255)
  const taken = (v: THREE.Node<'vec4'>) => {
    const by = (bone: number) => { const at = own.x.mul(uint(bones.width)).add(byte(carry, bone).mul(uint(3))), line = (r: number) => read.bones.at(at.add(uint(r)), 'vec4').dot(v); return vec3(line(0), line(1), line(2)) }
    return by(0).mul(share).add(by(1).mul(share.oneMinus()))
  }
  const place = Fn(() => { const a = word(0), b = word(1); return taken(vec4(vec3(signed(low(a), 16), signed(a.shiftRight(uint(16)), 16), signed(low(b), 16)).div(4096), 1)) })
  const facing = Fn(() => {
    const at = uint(normals).add(vertexIndex.mul(uint(NORMAL))), pair = read.rows.at(row.add(at.shiftRight(uint(2))), 'uint').shiftRight(at.bitAnd(uint(2)).mul(uint(8)))
    const x = signed(byte(pair, 0), 8).div(127), y = signed(byte(pair, 1), 8).div(127), z = float(1).sub(x.abs()).sub(y.abs()), t = z.negate().max(0)
    return normalize(taken(vec4(vec3(x.sub(t.mul(x.greaterThanEqual(0).select(1, -1))), y.sub(t.mul(y.greaterThanEqual(0).select(1, -1))), z), 0)))
  })
  material.positionNode = place()
  // the way the surface faces is that of the person seen from close by, on both sides of a triangle
  material.normalNode = normalize(varying(transformNormalToView(facing())))
  material.colorNode = varying(read.paints.at(own.y.mul(uint(paints.width)).add(byte(carry, 3)), 'vec4').xyz.mul(float(byte(word(1), 2)).div(128)))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = `crowd-${k}`
  // where its points are is known to the graphics chip alone
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** Many people far away, who walk, stand and do what their clips have, drawn in two calls. */
export class Crowd {
  /** Everybody. Add it to your scene. */
  readonly object = new THREE.Group()
  private readonly lists: CrowdLists
  private readonly renderer: THREE.WebGPURenderer
  private readonly camera?: THREE.Camera
  private readonly read: { rows: Held; who: Held; bones: Held; paints: Held }
  private readonly nets: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardNodeMaterial>[]
  private readonly eye: Eye = { x: 0, y: 0, z: 0, pixels: 0 }

  private constructor(data: CrowdData, { renderer, camera, most = 200, swap }: CrowdOptions) {
    const { isWebGPUBackend = false, device, gl } = renderer.backend as unknown as { isWebGPUBackend?: boolean; device?: GPUDevice; gl?: WebGL2RenderingContext }
    const room = device ? Math.floor(device.limits.maxStorageBufferBindingSize / (data.file.bones.length * 48)) : (gl?.getParameter(gl.MAX_TEXTURE_SIZE) as number | undefined)
    if (most > (room ?? Infinity)) throw new RangeError(`This graphics card has room for ${room} people in a crowd, not ${most}.`)
    const lists = new CrowdLists(data, { most, swap }), { who, bones } = lists, { rows, paints } = data
    this.lists = lists
    this.renderer = renderer
    this.camera = camera
    this.read = { rows: held(rows, isWebGPUBackend), who: held(who, isWebGPUBackend), bones: held(bones, isWebGPUBackend), paints: held(paints, isWebGPUBackend) }
    this.nets = data.nets.map((net, k) => drawing(net, k, { data, who, bones, paints }, this.read))
    this.object.name = 'crowd'
    this.object.add(...this.nets)
  }

  /**
   * Gets the data of the people, and is ready to add them.
   * @example
   * const crowd = await Crowd.create({ renderer, camera, data: '/street.bin', most: 200 })
   * scene.add(crowd.object)
   */
  static async create(options: CrowdOptions): Promise<Crowd> {
    const { renderer, data } = options ?? {}
    if (!renderer) throw new TypeError('Crowd.create needs your renderer: Crowd.create({ renderer, data }).')
    if (!(renderer as { isWebGPURenderer?: boolean }).isWebGPURenderer) throw new TypeError("Crowd needs WebGPURenderer from 'three/webgpu', and got another renderer. It also runs where only WebGL 2 is there. For WebGLRenderer take the lists of humanbuilder3d/crowd/lists: https://github.com/tupizz/humanbuilder3d/blob/main/docs/crowd.md")
    if (!data) throw new TypeError("Crowd.create needs people: the address of a street.bin as `data`, or what openStreet or openCrowd gave.")
    const [opened] = await Promise.all([typeof data === 'string' || data instanceof URL ? fetched(data) : data, renderer.init()])
    return new Crowd(opened, options)
  }

  /** Everybody who is in the crowd. */
  get people(): readonly Someone[] { return this.lists.people }

  /**
   * Lets somebody in, from the next `step` on. Without a `person` everybody is the next one of the data.
   * @example const one = crowd.add({ at: [2, 0, -20], facing: Math.PI / 2, moves: ['walk'], since: 0.4 })
   */
  add(options?: JoinOptions): Someone { return this.lists.add(options) }

  /** Lets somebody go, from the next `step` on. Their place is free for somebody else. */
  remove(someone: Someone): void { this.lists.remove(someone) }

  /**
   * Tells somebody what to do next: clips by name, one after the other. The last one goes on for as long as it can.
   * They end the turn of the clip that they are in, and go on from where they are then.
   * @example crowd.play(one, ['stop', { clip: 'stand', turns: 2 }, 'start-left', 'walk'])
   */
  play(someone: Someone, moves: readonly Move[], options?: PlayOptions): void { this.lists.play(someone, moves, options) }

  /** Moves everybody on by some seconds. Call it once a picture, before rendering. Whoever came or went shows after it, also after `step(0)`. */
  step(seconds: number): void {
    const { lists, read, nets } = this
    lists.step(seconds, this.seen())
    read.bones.changed(lists.people.length * lists.bones.width * 4)
    read.who.changed(lists.who.data.length)
    for (let k = 0; k < nets.length; k++) nets[k].geometry.instanceCount = lists.counts[k]
  }

  /** Frees what the crowd used, and takes it out of the scene. */
  dispose(): void {
    this.object.removeFromParent()
    for (const { geometry, material } of this.nets) {
      geometry.dispose()
      material.dispose()
    }
    for (const list of Object.values(this.read)) list.dispose()
  }

  /** The camera in the space of the crowd, wherever both of them hang. */
  private seen(): Eye | undefined {
    const { camera, eye, object, renderer } = this
    if (!(camera as THREE.PerspectiveCamera | undefined)?.isPerspectiveCamera) return undefined
    object.worldToLocal(camera!.getWorldPosition(spot))
    eye.x = spot.x
    eye.y = spot.y
    eye.z = spot.z
    eye.pixels = (renderer.getDrawingBufferSize(size).y * camera!.projectionMatrix.elements[5]) / 2
    return eye
  }
}
const spot = new THREE.Vector3(), size = new THREE.Vector2()

async function fetched(from: string | URL): Promise<CrowdData> {
  const answer = await fetch(from)
  if (!answer.ok) throw new Error(`${from} could not be loaded: ${answer.status} ${answer.statusText}`.trim())
  return openStreet(await answer.arrayBuffer())
}
