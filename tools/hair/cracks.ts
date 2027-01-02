/**
 * node tools/hair/cracks.ts [--query "s=13&a=31"]... [--seeds 64] [--from 7001] [--styles crop,coils] [--workers 4] [--all] [--whole] [--out out/hair/cracks.json]
 * Cracks in short and medium hair, counted on people nobody chose: long slits darker than the hair around them, in pictures of the size a person has on a page.
 * With --whole every lock is drawn at the same size, which tells the slits that come from leaving out locks from all others.
 * Each cut goes round every kind of hair and age that wears it, on men and on women. Looked at from both sides, from three quarters, from behind and from above.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { readSkin } from '../../src/body/skin.ts'
import { buildHair, type HairData } from '../../src/hair/build.ts'
import { placesOf } from '../../src/hair/places.ts'
import { scalpOf, type Scalp } from '../../src/hair/scalp.ts'
import { paintRoots } from '../../src/hair/skin.ts'
import { CURLS, hairSpec, type Curl } from '../../src/hair/spec.ts'
import { STYLES, STYLE_NAMES, type Style, type StyleName } from '../../src/hair/styles.ts'
import { prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import type { Head } from '../../src/head/head.ts'
import { cross, dot, sub, type V3 } from '../../src/head/math.ts'
import { refineNeck } from '../../src/person/band.ts'
import { planNeck } from '../../src/person/join.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'
import { fromQuery, toQuery } from '../../src/person/url.ts'
import { shapeWhole, underHair } from '../../src/person/whole.ts'
import { LENS, skullOf } from '../../src/render/light.ts'
import { paintSkin } from '../../src/skin/paint.ts'
import { picture, type Solid, type View } from '../hair-render.ts'

/** metres a pixel spans where people are looked at whole: standing close, and at the start of the site */
export const PIXELS = [0.0022, 0.0032]
/** degrees round the head and above it */
export const FROM = { left: [90, 0], right: [-90, 0], 'half left': [50, 0], 'half right': [-50, 0], behind: [180, 0], above: [180, 55] } as const
/** a crack has lost such a share of the lightness, L*, of the hair within so many metres around it, and so many L* at least: less is lost in dark hair */
const LOST = 0.33, DARK = 4, AROUND = 0.014
/** and it is skin: hair fills less than this share of its pixels. A dark lock between others is no crack */
const FILLED = 0.5
/** and it is so many mm long and covers so many mm2: smaller ones look like the hair around them */
const LONG = 20, AREA = 100
/** metres across a picture, and how far its middle lies above the ears */
export const SPAN = 0.3, UP = 0.04

export interface Crack { from: string; pixel: number; /** mm and mm2 */ long: number; area: number; /** L* below the hair around it, the mean */ dark: number; /** its middle in the picture, from the left and from the top, 0..1 */ at: [number, number] }

const lightness = (rgb: ArrayLike<number>, i: number) => { const [r, g, b] = [0, 1, 2].map((k) => { const v = rgb[i * 3 + k] / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }), y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y }

/** Which pixels of the picture show a full head of hair: not its edge, a thin crown or a parting. */
function covered({ head, scalp }: Pick<Grown, 'head' | 'scalp'>, view: View, size: number): Uint8Array {
  const a = (view.azimuth * Math.PI) / 180, e = ((view.elevation ?? 0) * Math.PI) / 180, to: V3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], right: V3 = [Math.cos(a), 0, -Math.sin(a)], up = cross(to, right)
  const far = view.span / (2 * Math.tan((LENS.face * Math.PI) / 360)), P = head.positions, count = P.length / 3, X = new Float32Array(count), Y = new Float32Array(count), Z = new Float32Array(count), full = new Float32Array(count)
  for (let v = 0; v < count; v++) {
    const at: V3 = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], p = sub(at, view.target), z = far - dot(p, to), k = ((size / view.span) * far) / z, q = scalp.local(at)
    ;(X[v] = size / 2 + dot(p, right) * k), (Y[v] = size / 2 - dot(p, up) * k), (Z[v] = z), (full[v] = Number(scalp.inside(q) > 12 && scalp.density(q) > 0.8 && !(Math.abs(scalp.parting(q)) < 9)))
  }
  const near = new Float32Array(size * size).fill(Infinity), out = new Uint8Array(size * size)
  for (let t = 0; t < head.indices.length; t += 3) {
    const [i, j, k] = head.indices.subarray(t, t + 3), area = (X[j] - X[i]) * (Y[k] - Y[i]) - (X[k] - X[i]) * (Y[j] - Y[i])
    if (!area) continue
    for (let y = Math.max(0, Math.ceil(Math.min(Y[i], Y[j], Y[k]) - 0.5)); y <= Math.min(size - 1, Math.max(Y[i], Y[j], Y[k]) - 0.5); y++) for (let x = Math.max(0, Math.ceil(Math.min(X[i], X[j], X[k]) - 0.5)); x <= Math.min(size - 1, Math.max(X[i], X[j], X[k]) - 0.5); x++) {
      const u = ((X[k] - x - 0.5) * (Y[i] - y - 0.5) - (X[i] - x - 0.5) * (Y[k] - y - 0.5)) / area, v = ((X[i] - x - 0.5) * (Y[j] - y - 0.5) - (X[j] - x - 0.5) * (Y[i] - y - 0.5)) / area
      if (u < 0 || v < 0 || u + v > 1) continue
      const z = Z[i] + (Z[j] - Z[i]) * u + (Z[k] - Z[i]) * v
      if (z < near[y * size + x]) (near[y * size + x] = z), (out[y * size + x] = Number(full[i] + full[j] + full[k] === 3))
    }
  }
  return out
}

/** Every dark slit in the hair of one person. */
export function cracks(one: Grown, whole = false): Crack[] {
  const found: Crack[] = [], o = one.head.origin, skull = skullOf(one.head)
  for (const [from, [azimuth, elevation]] of Object.entries(FROM)) for (const pixel of PIXELS) {
    const size = Math.round(SPAN / pixel), view: View = { target: [0, o[1] + UP, o[2]], span: SPAN, azimuth, elevation, skull, map: 400, ...(whole && { pixel: 0.0005 }) }, { rgb, filled } = picture(one.solids, one.hair, view, size, size, 2), hair = covered(one, view, size)
    const L = Float32Array.from({ length: size * size }, (_, i) => (hair[i] ? lightness(rgb, i) : 0)), reach = Math.round(AROUND / pixel), below = new Float32Array(size * size)
    for (let i = 0; i < L.length; i++) if (hair[i]) {
      const x = i % size, y = (i / size) | 0
      let sum = 0, all = 0
      for (let b = Math.max(0, y - reach); b <= Math.min(size - 1, y + reach); b++) for (let a = Math.max(0, x - reach); a <= Math.min(size - 1, x + reach); a++) { const k = b * size + a; if (hair[k]) (sum += L[k]), all++ }
      const lost = sum / all - L[i]
      below[i] = filled[i] < FILLED && lost > Math.max(DARK, (LOST * sum) / all) ? lost : 0
    }
    const mm = pixel * 1000, open = below.map((v) => Number(v > 0))
    for (let i = 0; i < open.length; i++) if (open[i]) {
      const all = [i]
      open[i] = 0
      for (let k = 0; k < all.length; k++) for (const by of [1, -1, size, -size, size + 1, size - 1, -size + 1, -size - 1]) if (open[all[k] + by]) (open[all[k] + by] = 0), all.push(all[k] + by)
      const long = mm * Math.max(...[0, 30, 60, 90, 120, 150].map((d) => { const c = Math.cos((d * Math.PI) / 180), s = Math.sin((d * Math.PI) / 180), along = all.map((k) => (k % size) * c + ((k / size) | 0) * s); return Math.max(...along) - Math.min(...along) + 1 })), area = all.length * mm * mm
      if (long >= LONG && area >= AREA) found.push({ from, pixel, long: Math.round(long), area: Math.round(area), dark: Math.round(all.reduce((sum, k) => sum + below[k], 0) / all.length), at: [all.reduce((sum, k) => sum + (k % size), 0) / all.length / size, all.reduce((sum, k) => sum + ((k / size) | 0), 0) / all.length / size] })
    }
  }
  return found
}

const base = prepareBase(await unpack(readFileSync('src/head/data/head-2.bin'))), skin = await readSkin(new Uint8Array(readFileSync('src/body/data/person-2.bin'))), plan = refineNeck(planNeck(await unpack(readFileSync('src/person/data/neck-1.bin')), base.surfaces.skin, skin), skin)
interface Grown { head: Head; scalp: Scalp; hair: HairData; solids: Solid[] }
export function grown(person: Person): Grown {
  const whole = shapeWhole(skin, base, plan, person), { head } = whole, hair = buildHair(person, head, underHair(plan, whole)), paint = paintSkin(head, person)
  paintRoots(paint, head, person, undefined, hair.strands.head)
  return { head, hair, scalp: scalpOf(placesOf(head), hair.spec, person.seed), solids: [{ positions: head.positions, normals: vertexNormals(head.positions, head.indices), indices: head.indices, colors: paint.color, stubble: paint.stubble, cavity: paint.cavity }] }
}

const CUTS = STYLE_NAMES.filter((name) => ['short', 'medium'].includes(STYLES[name].cut))

/** Seed by seed the next cut on the next kind of hair that wears it; men and women take turns where both do, at every age. */
export function crowd(count: number, from: number, styles: StyleName[] = CUTS): Person[] {
  const pairs = styles.flatMap((style) => { const s: Style = STYLES[style]; return s.curls.flatMap((type: Curl) => [0, 1].filter((sex) => (sex ? s.men : s.women) > 0).map((sex) => ({ style, type, sex }))) }).sort((a, b) => CURLS.indexOf(a.type) - CURLS.indexOf(b.type))
  return Array.from({ length: count }, (_, i) => { const { style, type, sex } = pairs[i % pairs.length], seed = from + i; return createPerson(seed, { sex, age: 18 + ((seed * 37) % 65), hair: { style, type } } as PersonPatch) })
}

if (isMainThread ? import.meta.main : workerData?.cracks) {
  const { values } = parseArgs({ options: { query: { type: 'string', multiple: true }, seeds: { type: 'string', default: '64' }, from: { type: 'string', default: '7001' }, styles: { type: 'string' }, workers: { type: 'string', default: '4' }, all: { type: 'boolean', default: false }, whole: { type: 'boolean', default: false }, out: { type: 'string', default: 'out/hair/cracks.json' } } })
  const people = values.query ? values.query.map(fromQuery) : crowd(Number(values.seeds), Number(values.from), values.styles?.split(',') as StyleName[] | undefined)
  const look = (person: Person) => { const { style, curl, male, crown } = hairSpec(person); return { query: toQuery(person), style, curl, sex: male ? 'man' : 'woman', age: person.age, crown, cracks: cracks(grown(person), values.whole) } }
  if (!isMainThread) for (let i = workerData.from; i < people.length; i += Number(values.workers)) parentPort!.postMessage(look(people[i]))
  else {
    const found: ReturnType<typeof look>[] = [], started = performance.now()
    await Promise.all(Array.from({ length: Math.min(people.length, Number(values.workers)) }, (_, i) => new Promise<void>((done, fail) => new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: { cracks: true, from: i } }).on('message', (m) => found.push(m)).on('error', fail).on('exit', () => done()))))
    found.sort((a, b) => b.cracks.reduce((s, c) => s + c.area, 0) - a.cracks.reduce((s, c) => s + c.area, 0))
    for (const f of found) if (f.cracks.length || values.all) { const worst = [...f.cracks].sort((a, b) => b.area - a.area)[0]; console.log(`${f.query}  ${f.style} ${f.curl} ${f.sex} ${f.age}: ${f.cracks.length}${worst ? `, longest from ${worst.from} at ${(worst.pixel * 1000).toFixed(1)} mm a pixel: ${worst.long} mm, ${worst.area} mm2, darker by ${worst.dark}` : ''}`) }
    const by = PIXELS.map((p) => `${p * 1000} mm: ${found.filter((f) => f.cracks.some((c) => c.pixel === p)).length}`)
    console.log(`${found.filter((f) => f.cracks.length).length} of ${found.length} people have a crack, ${found.reduce((s, f) => s + f.cracks.length, 0)} in all; people by size of a pixel: ${by.join(', ')}; ${((performance.now() - started) / 1000).toFixed(0)} s`)
    mkdirSync(dirname(values.out), { recursive: true })
    writeFileSync(values.out, JSON.stringify(found, null, 1))
  }
}
