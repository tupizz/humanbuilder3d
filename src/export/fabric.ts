import type { Garment } from '../character/character.ts'
import { PATTERNS } from '../character/lists.ts'
import { smooth } from '../clothes/drape.ts'
import { clothCoordinates, followSkin, footAxis } from '../clothes/fabric.ts'
import type { Layer } from '../clothes/footwear.ts'
import { layerLevels } from '../clothes/levels.ts'
import { fabricPrint } from '../clothes/print.ts'
import { vertexNormals } from '../person/part.ts'
import { atlas, type Sample } from './atlas.ts'
import type { Document, Surface } from './glb.ts'
import { linear } from './paint.ts'

// Sample the dye before screen filtering. The viewer filters the resulting texture.
const dye = fabricPrint<number, number[]>({
  value: x => x, add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b,
  abs: Math.abs, sign: Math.sign, max: Math.max, min: Math.min, atan: Math.atan2,
  clamp: (a, l, h) => Math.min(h, Math.max(l, a)), smooth, step: (e, x) => +(x >= e),
  oneMinus: x => 1 - x, mix: (a, b, t) => a + (b - a) * t,
  stripe: (x, repeat, width) => +(Math.abs(x / repeat - Math.round(x / repeat)) < width / 2),
  is: (s, i) => +(s === i), printed: s => +(s > 0), rgb: (r, g, b) => [r, g, b],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  plus: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a, b) => [a[0] * b, a[1] * b, a[2] * b],
  blend: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
})
const ink = ({ color, pattern }: Garment) => dye(linear(color), pattern ? PATTERNS.indexOf(pattern) + 1 : 0)
// Texels per meter, from close to far. Socks and shoes have finer trim.
export const clothDensity = [1260, 900, 450]
const layerDensity = [2100, 1500, 750]
// Only the far texels are wider than the thinnest lines of a print.
export const thinLines = (piece: Garment, level: number) => level === 2 && piece.pattern !== undefined
const axis = (p: Float32Array, original: boolean) => footAxis(p.length / 3, i => p[i * 3], original)

function point(p: Float32Array, a: number, b: number, c: number, u: number, v: number) {
  const w = 1 - u - v
  return {
    x: w * p[3 * a] + u * p[3 * b] + v * p[3 * c],
    y: w * p[3 * a + 1] + u * p[3 * b + 1] + v * p[3 * c + 1],
    z: w * p[3 * a + 2] + u * p[3 * b + 2] + v * p[3 * c + 2],
  }
}
function four(p: Float32Array, a: number, b: number, c: number, u: number, v: number) {
  const w = 1 - u - v
  return {
    x: w * p[4 * a] + u * p[4 * b] + v * p[4 * c],
    y: w * p[4 * a + 1] + u * p[4 * b + 1] + v * p[4 * c + 1],
    z: w * p[4 * a + 2] + u * p[4 * b + 2] + v * p[4 * c + 2],
    w: w * p[4 * a + 3] + u * p[4 * b + 3] + v * p[4 * c + 3],
  }
}

export function onCloth(piece: Garment, rest: Float32Array, posed: Float32Array, { grain, course, cut }: ReturnType<typeof clothCoordinates>, legs: boolean, turned: boolean): Sample {
  const { woven } = ink(piece)
  return (a, b, c, u, v) => {
    const p = point(posed, a, b, c, u, v), plane = four(course.planes, a, b, c, u, v)
    const along = plane.x * p.x + plane.y * p.y + plane.z * p.z + plane.w
    return woven(point(rest, a, b, c, u, v), point(cut, a, b, c, u, v), four(grain, a, b, c, u, v), along, 1, legs, turned)
  }
}

export async function leather(doc: Document, surface: Omit<Surface, 'material'>, rest: Float32Array, piece: Garment, level: number) {
  if (!piece.pattern) return { ...surface, material: doc.material('Shoes', 0.7, linear(piece.color)) }
  const { leather } = ink(piece), center = axis(rest, true)
  const { mesh, image } = await atlas(surface, rest, (...args) => leather(point(rest, ...args), center), layerDensity[level], thinLines(piece, level))
  return { ...mesh, material: doc.material('Shoes', 0.7, undefined, doc.texture('Leather', image)) }
}

export async function addLayer(doc: Document, l: Layer, piece: Garment, body: Float32Array, offset: Float32Array, level: number) {
  const { slot, trim, positions: rest } = l, sock = slot === 'socks'
  const positions = new Float32Array(rest.length)
  followSkin(l, positions, offset, body)
  const surface = { ...l, positions, normals: vertexNormals(positions, l.lists[0]), indices: layerLevels(l)[level] }
  const { layer } = ink(piece), center = axis(rest, false)
  const sample: Sample = (...args) => layer(point(rest, ...args), point(trim, ...args), center, sock)
  const { mesh, image } = await atlas(surface, rest, sample, layerDensity[level], thinLines(piece, level))
  const material = doc.material(slot, sock ? 0.92 : 0.88, undefined, doc.texture(slot, image), { doubleSided: true, specular: sock ? 0.36 : 0.18 })
  doc.mesh(slot, [{ ...mesh, material }])
}
