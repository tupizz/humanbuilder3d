/** The points of hair as the graphics card gets them: 56 bytes each, where 32 bits for every number take 100. `ribboned` writes them and `read` reads them; nobody else knows how they lie. */
import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import type { Ribbons } from '../hair/geometry.ts'
import { boned } from './boned.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>
type V4 = THREE.Node<'vec4'>
type Four = [number, number, number, number]
/** What 1 stands for in each of the four places of a list. */
export interface Spans<T = Four> { hair: T; depth: T }

/** The largest whole number of 16 bits with a sign. */
const ONE = 32767
/** Columns are whole numbers, and in steps of 1 / 1024 they stay whole. */
const COLUMNS = ONE / 1024
const UNIT: Four = [1, 1, 1, 1]

/** The largest number in one place of a list. Half a hair is a tenth of a millimetre wide on a brow and ten on a braid, so each mesh has its own. */
function most(values: Float32Array, size: number, place: number): number {
  let far = 0
  for (let i = place; i < values.length; i += size) far = Math.max(far, Math.abs(values[i]))
  return far || 1
}

/** The nearest whole number: V8 takes five times as long over `Math.round`, and one head has a million of them. */
const whole = (v: number) => Math.floor(v + 0.5)

/**
 * Numbers in whole steps of `span / ONE`, four for each point: WebGPU knows no three of 16 bits. What is not nothing stays at least a step away from it,
 * or the end of a lock that has nearly closed would lose the side it lies on.
 */
function inSteps(values: Float32Array, size: 3 | 4, spans: Four = UNIT): Int16Array {
  const out = new Int16Array((values.length / size) * 4)
  for (let k = 0; k < size; k++) {
    const by = ONE / spans[k]
    for (let i = k, to = k; i < values.length; i += size, to += 4) {
      const n = whole(values[i] * by)
      out[to] = n > ONE ? ONE : n < -ONE ? -ONE : n || Math.sign(values[i])
    }
  }
  return out
}

/** `written` leaves the way the hair points in full numbers, for the lashes: the CPU turns them with every blink. The lists of `r` stay as they are. */
export function ribboned(r: Ribbons, written = false): { geometry: THREE.BufferGeometry; spans: Spans } {
  const geometry = new THREE.BufferGeometry(), spans: Spans = { hair: [most(r.hair, 4, 0), COLUMNS, most(r.hair, 4, 2), 1], depth: [most(r.depth, 3, 0), most(r.depth, 3, 1), 1, 1 / ONE] }
  const mass = inSteps(r.mass, 4), depth = inSteps(r.depth, 3, spans.depth)
  // A hair draws its lots from the last digits of its random number, so what rounding leaves of that lies in the place that `depth` has free. Without it one hair in 1400 draws another.
  for (let i = 3; i < mass.length; i += 4) depth[i] = whole((r.mass[i] * ONE - mass[i]) * ONE)
  const put = (name: string, steps: Int16Array) => geometry.setAttribute(name, new THREE.BufferAttribute(steps, 4, true))
  geometry.setAttribute('position', new THREE.BufferAttribute(r.positions, 3))
  // Three wide in either case, or lashes and beard would need a vertex shader each; read four apart, because a point has to begin at a whole four bytes.
  geometry.setAttribute('normal', written ? new THREE.BufferAttribute(r.tangents, 3) : new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(inSteps(r.tangents, 3), 4), 3, 0, true))
  put('tangent', mass)
  put('hair', inSteps(r.hair, 4, spans.hair))
  put('depth', depth)
  boned(geometry, r.skinIndex, r.skinWeight)
  geometry.setIndex(new THREE.BufferAttribute(r.indices, 1))
  return { geometry, spans }
}

/** What a shader reads of a point: the `hair` and `depth` of `Ribbons`, and `own`, the random number of its hair. `normal` and `tangent` need no help. */
export function read(spans: Spans<V4>): { hair: V4; depth: V3; own: F } {
  const hair = attribute<'vec4'>('hair', 'vec4').mul(spans.hair), depth = attribute<'vec4'>('depth', 'vec4').mul(spans.depth)
  return { hair, depth: depth.xyz, own: attribute<'vec4'>('tangent', 'vec4').w.add(depth.w) }
}
