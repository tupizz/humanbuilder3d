/** What goes wrong where hair parts, measured on one person as they are drawn: `partings.ts` counts it over many, and `partings.test.ts` keeps it from coming back. */
import { readFileSync } from 'node:fs'
import { readSkin } from '../../src/body/skin.ts'
import { middleCut } from '../../src/clothes/middle.ts'
import { outfit, type Outfit } from '../../src/clothes/outfit.ts'
import { buildHair, type HairData } from '../../src/hair/build.ts'
import { placesOf } from '../../src/hair/places.ts'
import { scalpOf, type Scalp } from '../../src/hair/scalp.ts'
import { paintRoots } from '../../src/hair/skin.ts'
import { isRope } from '../../src/hair/strand.ts'
import { STYLES, STYLE_NAMES, type Style, type StyleName } from '../../src/hair/styles.ts'
import { prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import type { Head } from '../../src/head/head.ts'
import { add, clamp, cross, distance, dot, scale, sub, type V3 } from '../../src/head/math.ts'
import { refineNeck } from '../../src/person/band.ts'
import { planNeck } from '../../src/person/join.ts'
import { vertexNormals } from '../../src/person/part.ts'
import type { Person } from '../../src/person/person.ts'
import { shapeWhole, underHair } from '../../src/person/whole.ts'
import { LENS, skullOf } from '../../src/render/light.ts'
import { paintSkin, type SkinPaint } from '../../src/skin/paint.ts'
import { picture } from '../hair-render.ts'

/** a patch is so much darker, L*, than whatever lies round it, on so many mm2 */
export const DARK = 7, WIDE = 12
/** and the front end of a parting lies open when it is so much lighter than the hair on both sides */
export const OPEN = 12
/** and a place on it is a cold stain when it is so many units of b* less yellow than hair and skin */
export const COLD = 4
/** and a line is a spot when so many mm across it look more like skin than like hair */
export const SPOT = 6.5
/** degrees that a rope turns within a centimetre and a half: from here on it looks broken */
export const HOOK = 60
/** mm at the sides: hair shorter than that leaves its parting open up to the forehead */
const SHORT = 62

export interface Found {
  style: StyleName; curl: string; shade: string
  /** mm2 of the parting that are darker by `DARK` than all that surrounds them, and by how much at most */
  patch?: number; deep?: number
  /** its middle: mm beside the parting and behind its front end */
  at?: [number, number]
  /** how much lighter, L*, the front end of the parting is than the hair beside it: skin that shows where the line should have closed; only of cuts whose parting closes */
  open?: number
  /** units of b* that a place on the line is less yellow than hair and skin */
  cold?: number
  /** the widest place of the line behind its closed front, mm across that look more like skin than like hair; nothing where the hair is as light as the skin */
  wide?: number
  /** ropes that come out through the shirt or vanish below it, by the skull where they start */
  through?: string[]
  /** the sharpest turn of each rope, degrees, the sharpest first */
  bends?: number[]
}

export const PARTED = STYLE_NAMES.filter((name) => { const s: Style = STYLES[name]; return s.way === 'parted' && s.parting }), ROPES = PARTED.filter((name) => ['braids', 'locs'].includes(STYLES[name].cut)), LOOSE = PARTED.filter((name) => !ROPES.includes(name))

/** mm to each side of the parting and along it that are looked at; the first row lies `AHEAD` before its front end */
const SIDE = 22, ALONG = 60, AHEAD = 6
const PIXELS = 140, SPAN = 0.1, UP = Math.PI / 3

/** How much each of red, green and blue adds to what the eye sees as light, and to the blue of a colour. */
const LIGHT = [0.2126, 0.7152, 0.0722], BLUE = [0.0178, 0.1095, 0.8727]

/** L* of a square picture round a point of it, over a disc of so many pixels: hairs are finer than what they leave open. */
export function lightness(rgb: ArrayLike<number>, pixels: number, share = LIGHT): (x: number, y: number, radius: number) => number {
  const linear = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4), light = Float32Array.from({ length: pixels * pixels }, (_, i) => share[0] * linear(rgb[i * 3]) + share[1] * linear(rgb[i * 3 + 1]) + share[2] * linear(rgb[i * 3 + 2]))
  return (px, py, radius) => {
    const x = Math.floor(px), y = Math.floor(py)
    let sum = 0, n = 0
    for (let a = -radius; a <= radius; a++) for (let b = -radius; b <= radius; b++) if (a * a + b * b < radius * radius + 1 && x + a >= 0 && x + a < pixels && y + b >= 0 && y + b < pixels) (sum += light[(y + b) * pixels + x + a]), n++
    const l = sum / n
    return l > 0.008856 ? 116 * Math.cbrt(l) - 16 : 903.3 * l
  }
}

/** The light of the picture on each square millimetre round the front of the parting, as if the skin were laid flat, and how yellow it is, as b*. */
function flat(head: Head, paint: Pick<SkinPaint, 'color' | 'stubble' | 'cavity'>, hair: HairData | undefined, scalp: Scalp): { light: Float32Array; yellow: Float32Array } {
  const wide = 2 * SIDE + 1, first = scalp.runs[0] + AHEAD, P = head.positions, I = head.indices, high = new Float32Array(wide * ALONG).fill(-1)
  const at = Array.from({ length: P.length / 3 }, (_, v) => { const q = scalp.local([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]); return [scalp.across(q) + SIDE, q[1], first - q[2]] })
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [at[I[t]], at[I[t + 1]], at[I[t + 2]]], area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
    if (Math.min(a[1], b[1], c[1]) < 60 || Math.abs(area) < 1e-9) continue
    const from = (k: number) => Math.max(0, Math.ceil(Math.min(a[k], b[k], c[k]))), to = (k: number, most: number) => Math.min(most - 1, Math.floor(Math.max(a[k], b[k], c[k])))
    for (let j = from(2); j <= to(2, ALONG); j++) for (let i = from(0); i <= to(0, wide); i++) {
      const u = ((i - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (j - a[2])) / area, v = ((b[0] - a[0]) * (j - a[2]) - (i - a[0]) * (b[2] - a[2])) / area
      if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) high[j * wide + i] = Math.max(high[j * wide + i], a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))
    }
  }
  const world = (i: number, j: number): V3 => { const y = high[j * wide + i], z = first - j; return scalp.world([i - SIDE - scalp.across([0, y, z]), y, z]) }
  const target = world(SIDE, AHEAD + 20), far = SPAN / (2 * Math.tan((LENS.face * Math.PI) / 360))
  const { rgb } = picture([{ positions: P, normals: vertexNormals(P, I), indices: I, colors: paint.color, stubble: paint.stubble, cavity: paint.cavity }], hair, { target, span: SPAN, azimuth: 0, elevation: (UP * 180) / Math.PI, light: 'studio', skull: skullOf(head) }, PIXELS, PIXELS, 1)
  const lightAt = lightness(rgb, PIXELS), blueAt = lightness(rgb, PIXELS, BLUE), light = new Float32Array(wide * ALONG).fill(NaN), yellow = light.slice()
  for (let j = 0; j < ALONG; j++) for (let i = 0; i < wide; i++) {
    if (high[j * wide + i] < 0) continue
    const d = world(i, j).map((v, k) => v - target[k]), size = (PIXELS / SPAN) * (far / (far - d[1] * Math.sin(UP) - d[2] * Math.cos(UP)))
    const x = PIXELS / 2 + d[0] * size, y = PIXELS / 2 - (d[1] * Math.cos(UP) - d[2] * Math.sin(UP)) * size, l = lightAt(x, y, 3)
    light[j * wide + i] = l
    yellow[j * wide + i] = (200 / 116) * (l - blueAt(x, y, 3))
  }
  return { light, yellow }
}

/**
 * A dark place with something lighter all round it, as water would stand in it: what runs out into the dark hair at the sides is none.
 * It has to be darker than the bare skin, which is dark itself in white hair.
 */
function patchOf(seen: Float32Array, bare: Float32Array): Pick<Found, 'patch' | 'deep' | 'at'> {
  const light = seen.map((l, i) => Math.min(l, bare[i]))
  const wide = 2 * SIDE + 1, level = new Float32Array(light.length).fill(Infinity), open: [number, number][] = []
  light.forEach((l, i) => { const x = i % wide, y = Math.floor(i / wide); if (!Number.isFinite(l)) level[i] = -Infinity; else if (!x || !y || x === wide - 1 || y === ALONG - 1) open.push([(level[i] = l), i]) })
  while (open.length) {
    let k = 0
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i
    const [from, i] = open[k]
    open[k] = open[open.length - 1]
    open.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (i % wide) + dx, y = Math.floor(i / wide) + dy, to = y * wide + x
      if (x < 0 || y < 0 || x >= wide || y >= ALONG || level[to] !== Infinity) continue
      open.push([(level[to] = Math.max(from, light[to])), to])
    }
  }
  let patch = 0, deep = 0, side = 0, back = 0
  light.forEach((l, i) => {
    const x = Math.abs((i % wide) - SIDE), below = level[i] - l
    if (!Number.isFinite(l) || x > 9) return
    if (below > DARK) patch++, (side += (i % wide) - SIDE), (back += Math.floor(i / wide) - AHEAD)
    deep = Math.max(deep, below)
  })
  return { patch, deep: Math.round(deep), at: patch ? [Math.round(side / patch), Math.round(back / patch)] : undefined }
}

/** How much lighter the last centimetre of the parting is than the hair on the side of it that is lighter. */
function openAt(light: Float32Array): number {
  const wide = 2 * SIDE + 1, mean = (from: number, to: number) => { let sum = 0, n = 0; for (let j = AHEAD + 1; j < AHEAD + 9; j++) for (let x = from; x <= to; x++) { const l = light[j * wide + SIDE + x]; if (Number.isFinite(l)) (sum += l), n++ } return sum / n }
  return Math.round(mean(-2, 2) - Math.max(mean(-16, -9), mean(9, 16)))
}

/** How much less yellow a place on the line is than both the hair beside it and the skin: over a few units it is a cold stain on brown hair. */
function coldOf(seen: Float32Array, bare: Float32Array): number {
  const wide = 2 * SIDE + 1, mean = (of: Float32Array, j: number, from: number, to: number) => { let sum = 0, n = 0; for (let k = j - 2; k <= j + 2; k++) for (let x = from; x <= to; x++) { const b = of[k * wide + SIDE + x]; if (Number.isFinite(b)) (sum += b), n++ } return sum / n }
  let most = -Infinity
  for (let j = AHEAD + 4; j < AHEAD + 34; j++) most = Math.max(most, Math.min(mean(seen, j, -16, -9), mean(seen, j, 9, 16), mean(bare, j, -2, 2)) - mean(seen, j, -2, 2))
  return Math.round(most)
}

/** How wide the line looks behind the three centimetres that close. From the front one sees a short piece of it, and a wide one there is a bald spot. */
function widthOf(seen: Float32Array, bare: Float32Array): number | undefined {
  const wide = 2 * SIDE + 1, mean = (of: Float32Array, j: number, from: number, to: number) => { let sum = 0, n = 0; for (let k = j - 2; k <= j + 2; k++) for (let x = from; x <= to; x++) { const l = of[k * wide + SIDE + x]; if (Number.isFinite(l)) (sum += l), n++ } return sum / n }
  let most: number | undefined
  for (let j = AHEAD + 20; j < ALONG - 2; j++) {
    const hair = Math.max(mean(seen, j, -18, -11), mean(seen, j, 11, 18)), skin = mean(bare, j, -3, 3)
    if (!(skin - hair > DARK)) continue
    let across = 0
    for (let x = -10; x <= 10; x++) if (mean(seen, j, x, x) - hair > 0.4 * (skin - hair)) across++
    most = Math.max(most ?? 0, across)
  }
  return most
}

/** The middle of each rope as it is drawn. */
function* ropes({ positions: P, hair, indices }: HairData['parts']['head']) {
  const pairs = P.length / 6, tied = new Uint8Array(pairs)
  for (let t = 0; t < indices.length; t += 6) tied[Math.min(indices[t], indices[t + 1], indices[t + 2]) >> 1] = 1
  for (let p = 0; p < pairs; p++) {
    if (!isRope(hair[p * 8 + 1])) continue
    const path: V3[] = []
    for (; ; p++) { path.push([0, 1, 2].map((k) => (P[p * 6 + k] + P[p * 6 + 3 + k]) / 2) as V3); if (!tied[p]) break }
    yield path
  }
}

/** mm between the places of a rope that are looked at, how far below the cloth it is gone from sight, and how much of it has to be gone */
const STEP = 2, GONE = 0.3, LENGTH = 6

/**
 * Ropes that go through the shirt. A rope is drawn as a flat ribbon, so it is gone as soon as its middle is below the cloth.
 * One that falls in through the collar and ends there is as it should be. One that is seen again after it was gone has come out through the cloth, and one that was gone without the collar went in through it.
 */
function through(hair: HairData, { positions: P, indices: I, outer, band }: Outfit['shirt'], scalp: Scalp): string[] {
  // What is seen of the shirt: the band lies over the cloth of the collar, and the cloth that is turned in at the hems is never beside hair.
  const seen = (v: number[]) => v.every((i) => (i < outer ? true : band[i] === 1)) && !v.every((i) => i < outer && band[i] === 1), count = P.length / 3
  const size = 0.012, cells = new Map<number, number[]>(), at = (v: number) => Math.floor(v / size) + 512, key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z
  const N = vertexNormals(P, I), of = (from: Float32Array, v: number) => [from[v * 3], from[v * 3 + 1], from[v * 3 + 2]] as V3, edges = new Map<number, number>(), edge = (a: number, b: number) => Math.min(a, b) * count + Math.max(a, b)
  let top = -Infinity
  for (let t = 0; t < I.length; t += 3) {
    if (!seen([I[t], I[t + 1], I[t + 2]])) continue
    const box = [0, 1, 2].map((k) => [0, 1, 2].map((j) => P[I[t + j] * 3 + k])), [lo, hi] = [Math.min, Math.max].map((f) => box.map((v) => at(f(...v))))
    top = Math.max(top, ...box[1])
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z); cells.get(k)?.push(t) ?? cells.set(k, [t]) }
    for (let k = 0; k < 3; k++) { const e = edge(I[t + k], I[t + ((k + 1) % 3)]); edges.set(e, (edges.get(e) ?? 0) + 1) }
  }
  /** mm over the cloth beside a point, negative below it; nothing where there is none within a centimetre, or only its edge */
  const over = (p: V3): number | 'edge' | undefined => {
    let least = size - 0.002, side: number | 'edge' | undefined
    const tried = new Set<number>()
    for (let n = 0; n < 27; n++) for (const t of cells.get(key(at(p[0]) + (n % 3) - 1, at(p[1]) + (((n / 3) | 0) % 3) - 1, at(p[2]) + ((n / 9) | 0) - 1)) ?? []) {
      if (tried.has(t)) continue
      tried.add(t)
      const v = [I[t], I[t + 1], I[t + 2]], [A, B, C] = v.map((i) => of(P, i)), e = sub(B, A), f = sub(C, A), d = sub(p, A), ee = dot(e, e), ef = dot(e, f), ff = dot(f, f), de = dot(d, e), df = dot(d, f), all = ee * ff - ef * ef
      let share = [0, (ff * de - ef * df) / all, (ee * df - ef * de) / all], on: number | undefined
      share[0] = 1 - share[1] - share[2]
      if (Math.min(...share) < 0) {
        let near = Infinity
        for (let k = 0; k < 3; k++) { const j = (k + 1) % 3, a = of(P, v[k]), way = sub(of(P, v[j]), a), w = clamp(dot(sub(p, a), way) / dot(way, way), 0, 1), far = distance(p, add(a, scale(way, w))); if (far < near) (near = far), (on = edge(v[k], v[j])), (share = [0, 0, 0]), (share[k] = 1 - w), (share[j] = w) }
      }
      const mix = (from: Float32Array) => v.reduce<V3>((sum, i, k) => add(sum, scale(of(from, i), share[k])), [0, 0, 0]), q = mix(P), far = distance(p, q)
      if (far < least) (least = far), (side = on !== undefined && edges.get(on) === 1 ? 'edge' : 1000 * far * Math.sign(dot(sub(p, q), mix(N))))
    }
    return side
  }
  /** Does the way from one place to the next lead through the cloth, and not past its edge? */
  const pierced = (a: V3, b: V3) => {
    const d = sub(b, a), [x, y, z] = [0, 1, 2].map((k) => at((a[k] + b[k]) / 2))
    for (let n = 0; n < 27; n++) for (const t of cells.get(key(x + (n % 3) - 1, y + (((n / 3) | 0) % 3) - 1, z + ((n / 9) | 0) - 1)) ?? []) {
      const A = of(P, I[t]), e = sub(of(P, I[t + 1]), A), f = sub(of(P, I[t + 2]), A), s = sub(a, A), h = cross(d, f), g = cross(s, e), det = dot(e, h), u = dot(s, h) / det, v = dot(d, g) / det, w = dot(f, g) / det
      if (u >= 0 && v >= 0 && u + v <= 1 && w >= 0 && w <= 1) return true
    }
    return false
  }
  const bad: string[] = []
  for (const path of ropes(hair.parts.head)) {
    let gone = 0, open = false, last = path[0], below = path[0], why = ''
    for (let i = 1; i < path.length && !why; i++) {
      if (Math.min(path[i - 1][1], path[i][1]) > top + 0.02) continue
      const steps = Math.max(1, Math.ceil((1000 * distance(path[i - 1], path[i])) / STEP))
      for (let k = 1; k <= steps && !why; k++) {
        const p = add(path[i - 1], scale(sub(path[i], path[i - 1]), k / steps)), now = over(p), hidden = typeof now === 'number' && now < -GONE
        if (hidden) (gone += STEP), gone === STEP && (open = !pierced(last, p))
        // Between neck and collar it may hang free of both, still out of sight.
        else if (typeof now === 'number' || now === 'edge') { if (gone >= LENGTH && typeof now === 'number' && pierced(below, p)) why = 'comes out of the shirt'; else gone = 0 }
        if (hidden && !open && gone >= LENGTH) why = 'goes in through the shirt'
        if (!gone) last = p
        below = p
      }
    }
    if (why) bad.push(`${scalp.local(path[0]).map(Math.round)}: ${why}, ends at ${scalp.local(path[path.length - 1]).map(Math.round)}`)
  }
  return bad
}

/** The sharpest turn of a rope between the 8 mm before a place and the 8 mm after it; where it leaves the scalp it may turn as it likes. */
function bend(path: V3[]): number {
  const places: V3[] = [path[0]], reach = 4
  let left = 0.002
  for (let i = 1; i < path.length; i++) for (let a = path[i - 1], far = distance(a, path[i]); far > 0; far = distance(a, path[i])) {
    if (far < left) { left -= far; break }
    places.push((a = add(a, scale(sub(path[i], a), left / far))))
    left = 0.002
  }
  let most = 0
  for (let i = 10 + reach; i + reach < places.length; i++) {
    const a = sub(places[i], places[i - reach]), b = sub(places[i + reach], places[i])
    most = Math.max(most, (Math.acos(clamp(dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b)), -1, 1)) * 180) / Math.PI)
  }
  return Math.round(most)
}

/** Dresses people and grows their hair. Those who come one after the other with the same `body` share it, for hair changes neither body nor clothes. */
export async function dresser() {
  const file = (path: string) => new Uint8Array(readFileSync(path))
  const body = await readSkin(file('src/body/data/person-2.bin')), base = prepareBase(await unpack(file('src/head/data/head-2.bin'))), plan = refineNeck(planNeck(await unpack(file('src/person/data/neck-1.bin')), base.surfaces.skin, body), body), cut = middleCut(body)
  const made = (person: Person) => { const shape = shapeWhole(body, base, plan, person), worn = outfit(cut, shape.body, shape.measures); return { head: shape.head, worn, under: underHair(plan, shape, worn), bare: paintSkin(shape.head, person) } }
  let last: { of: string | undefined } & ReturnType<typeof made> | undefined
  return (person: Person, of?: string) => {
    if (!last || !of || last.of !== of) last = { of, ...made(person) }
    const { head, worn, under, bare } = last, hair = buildHair(person, head, under), paint = { color: bare.color.slice(), stubble: bare.stubble.slice(), cavity: bare.cavity.slice(), oil: bare.oil.slice() }
    paintRoots(paint, head, person, undefined, hair.strands.head)
    return { head, worn, hair, scalp: scalpOf(placesOf(head), hair.spec, person.seed), bare, paint }
  }
}

export async function measurer(): Promise<(person: Person, body?: string) => Found> {
  const dress = await dresser()
  return (person, of) => {
    const { head, worn, hair, scalp, bare, paint } = dress(person, of), { style, curl, shade, side } = hair.spec, one = { style: style!, curl, shade }
    if (ROPES.includes(style!)) return { ...one, through: through(hair, worn.shirt, scalp), bends: [...ropes(hair.parts.head)].map(bend).sort((a, b) => b - a) }
    const { light, yellow } = flat(head, paint, hair, scalp), skin = flat(head, bare, undefined, scalp)
    return { ...one, ...patchOf(light, skin.light), open: side < SHORT || curl === 'coily' ? undefined : openAt(light), cold: coldOf(yellow, skin.yellow), wide: side < SHORT || curl === 'coily' ? undefined : widthOf(light, skin.light) }
  }
}
