// The control cage of one head: fixed topology, positions from the person's landmarks.
import { add, clamp, lerp, mix, normalize, scale, smoothstep, sub, type V3 } from './math.ts'
import { formOf } from './form.ts'
import { landmarks } from './landmarks.ts'
import type { Shape } from './shape.ts'
import { COLUMNS, FRONT, SIDE, backPoint, crown, front, sidePoint } from './sculpt.ts'

export const Region = { skin: 0, scalp: 1, lip: 2, lid: 3, ear: 4, nostril: 5, mouth: 6 } as const

export const EYE_RADIUS = 12.0
const CORNEA_FORWARD = 5.3
const CORNEA_RADIUS = 7.8

export type Eye = { centre: V3 }

// Depth of the eyeball surface (sclera and cornea) plus a clearance, at (x, y); null beside the globe.
export function eyeSurface(eye: Eye, x: number, y: number, clearance: number): number | null {
  const dx = x - eye.centre[0], dy = y - eye.centre[1]
  const at = (z: number, r: number) => {
    const s = (r + clearance) ** 2 - dx * dx - dy * dy
    return s > 0 ? z + Math.sqrt(s) : null
  }
  const sclera = at(eye.centre[2], EYE_RADIUS), cornea = at(eye.centre[2] + CORNEA_FORWARD, CORNEA_RADIUS)
  return sclera === null ? cornea : cornea === null ? sclera : Math.max(sclera, cornea)
}

export function insideEye(eye: Eye, p: V3, clearance: number): V3 {
  let out = p
  for (const [dz, r] of [[0, EYE_RADIUS], [CORNEA_FORWARD, CORNEA_RADIUS]]) {
    const c: V3 = [eye.centre[0], eye.centre[1], eye.centre[2] + dz]
    const d = sub(out, c), l = Math.hypot(...d)
    if (l < r + clearance) out = add(c, scale(d, (r + clearance) / l))
  }
  return out
}

export type Cage = {
  points: V3[]
  region: number[]
  plain: boolean[] // low on the vault, where the surface is nearly flat and can stay a level coarser
  jaw: number[] // share of the jaw bone, 0..1
  faces: number[][]
  named: Record<string, number>
  targets: Record<string, V3>
  eye: Eye
  lashes: number[][]
}

export function buildCage(shape: Shape, ring: V3[]): Cage {
  const marks = landmarks(shape)
  const form = formOf(shape, marks)

  const points: V3[] = [], region: number[] = [], jaw: number[] = [], faces: number[][] = [], plain: boolean[] = []
  // The jaw carries what is below the mouth line and in front of the hinge.
  const jawAt = (p: V3) => smoothstep(marks.sto[1] + 4, marks.sto[1] - 22, p[1]) * smoothstep(5, 55, p[2]) *
    smoothstep(marks.gn[1] - 22, marks.gn[1] - 2, p[1])
  const named: Record<string, number> = {}
  const vertex = (p: V3, r: number = Region.skin, flat = false) => {
    points.push(p)
    region.push(r)
    plain.push(flat)
    jaw.push(jawAt(p))
    return points.length - 1
  }
  const onMidline = (p: V3) => (Math.abs(p[0]) < 1e-6 ? ([0, p[1], p[2]] as V3) : p)

  const templateAt = (u: number, j: number): V3 =>
    u <= FRONT ? front[j][u] : u <= FRONT + SIDE ? sidePoint(j, u - FRONT) : backPoint(j, u - FRONT - SIDE)
  const grid = new Map<number, number>()
  const at = (u: number, j: number) => {
    const key = j * COLUMNS + u
    let v = grid.get(key)
    if (v === undefined) {
      const p = templateAt(u, j)
      const hair = j === 0 || (u > FRONT + 1 && j <= 2) || (u >= FRONT + SIDE - 1 && j <= 11)
      v = vertex(onMidline(form(p)), hair ? Region.scalp : Region.skin, hair && p[1] < 82)
      grid.set(key, v)
    }
    return v
  }
  const inHole = (u: number, j: number) =>
    (u >= 1 && u < 5 && j >= 3 && j < 5) || (u < 3 && j >= 9 && j < 11) || (u === 1 && j === 7) ||
    (u >= 8 && u < 10 && j >= 3 && j < 8)
  const ROWS = front.length
  for (let j = 0; j < ROWS - 1; j++) {
    for (let u = 0; u < COLUMNS - 1; u++) {
      if (!inHole(u, j)) faces.push([at(u, j), at(u, j + 1), at(u + 1, j + 1), at(u + 1, j)])
    }
  }

  // Top of the skull: a grid between the hairline loop and the sagittal curve.
  const U = COLUMNS - 1
  const rim = (u: number) => templateAt(u, 0)
  const mid = (b: number): V3 => (b === 0 ? rim(0) : b === SIDE ? rim(U) : crown[b - 1])
  const cap: number[][] = []
  for (let a = 0; a <= FRONT; a++) {
    cap[a] = []
    for (let b = 0; b <= SIDE; b++) {
      if (b === 0) cap[a][b] = at(a, 0)
      else if (a === FRONT) cap[a][b] = at(FRONT + b, 0)
      else if (b === SIDE) cap[a][b] = at(U - a, 0)
      else {
        const s = a / FRONT
        let p: V3
        // A round dome from the sagittal curve down to the side: an elliptic arc, a little fuller than round.
        const side = rim(FRONT + b)
        const high = mid(b)
        const angle = (s * Math.PI) / 2
        p = a === 0 ? high : [
          side[0] * Math.sin(angle) ** 0.86,
          side[1] + (high[1] - side[1]) * Math.cos(angle) ** 0.92,
          lerp(high[2], side[2], s * s),
        ]
        cap[a][b] = vertex(onMidline(form(p)), Region.scalp, p[1] < 82)
      }
    }
  }
  for (let a = 0; a < FRONT; a++) {
    for (let b = 0; b < SIDE; b++) faces.push([cap[a][b], cap[a + 1][b], cap[a + 1][b + 1], cap[a][b + 1]])
  }

  // Neck: the lowest rows run from the jaw line, or the base of the skull, into whatever ring the body hands over.
  const centre = ring.reduce((c, p) => add(c, scale(p, 1 / ring.length)), [0, 0, 0] as V3)
  const ringAt = (angle: number): V3 => {
    const half = ring.slice(0, ring.length / 2 + 1)
    const angles = half.map((p, i) => (i === 0 ? 0 : i === half.length - 1 ? Math.PI : Math.atan2(p[0] - centre[0], p[2] - centre[2])))
    let i = 1
    while (i < half.length - 1 && angles[i] < angle) i++
    return mix(half[i - 1], half[i], clamp((angle - angles[i - 1]) / (angles[i] - angles[i - 1] || 1), 0, 1))
  }
  // Row where each column lets go of the sculpt, changing gradually so no crease shows where it does.
  const anchors = [15, 15, 15, 15, 14.8, 14.4, 13.9, 13.3, 12.7, 12.1, 11.5, 11.1, 11, 11, 11, 11, 11, 11]
  for (let u = 0; u < COLUMNS; u++) {
    const anchor = anchors[u]
    const above = mix(points[at(u, Math.floor(anchor))], points[at(u, Math.ceil(anchor))], anchor % 1)
    const angle = u === 0 ? 0 : u === COLUMNS - 1 ? Math.PI : Math.atan2(above[0], above[2] - centre[2])
    // The last row lands just above the ring, so the edge has nothing to fold over.
    const end = add(ringAt(angle), [0, 6, 0])
    for (let row = Math.floor(anchor) + 1; row < ROWS; row++) {
      const t = (row - anchor) / (ROWS - 1 - anchor)
      const p = mix(above, end, t)
      // The nape and the sides of the neck curve inwards on the way down.
      const pinch = 1 - smoothstep(4, 8, u) * 0.07 * Math.sin(Math.PI * t)
      const v = at(u, row)
      points[v] = [u === 0 || u === COLUMNS - 1 ? 0 : p[0] * pinch, p[1], centre[2] + (p[2] - centre[2]) * pinch]
      jaw[v] = 0
    }
  }

  // The vault and the back of the neck carry no features: relax them so no seam of the grid shows.
  const neighbours = points.map(() => new Set<number>())
  for (const f of faces) f.forEach((a, i) => {
    const b = f[(i + 1) % f.length]
    neighbours[a].add(b)
    neighbours[b].add(a)
  })
  const bare = new Set<number>()
  for (const [key, v] of grid) {
    const u = key % COLUMNS, j = Math.floor(key / COLUMNS)
    if (j <= 1 || (j === 2 && u > FRONT) || (j >= 9 && j < ROWS - 1 && u >= FRONT + 3) || (j >= 14 && j < ROWS - 1 && u >= 3) || (j >= 12 && j < ROWS - 1 && u >= 5) || (j >= 15 && j < ROWS - 1)) bare.add(v)
  }
  for (const line of cap) for (const v of line) bare.add(v)
  const onSeam = (v: number) => points[v][0] === 0
  for (let pass = 0; pass < 6; pass++) {
    const step = pass % 2 ? -0.5 : 0.55 // alternate so the surface does not shrink
    const moved = [...bare].map((v): [number, V3] => {
      // A midline vertex sees its mirrored neighbours too.
      const around = [...neighbours[v]].flatMap((n) => (onSeam(v) && !onSeam(n) ? [points[n], [-points[n][0], points[n][1], points[n][2]] as V3] : [points[n]]))
      const mean = around.reduce((c, p) => add(c, scale(p, 1 / around.length)), [0, 0, 0] as V3)
      const p = mix(points[v], mean, step)
      return [v, onSeam(v) ? [0, p[1], p[2]] : p]
    })
    for (const [v, p] of moved) points[v] = p
  }

  // Loft from a hole boundary inwards: quads between consecutive loops.
  const bridge = (outer: number[], inner: number[], closed: boolean) => {
    const n = closed ? outer.length : outer.length - 1
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % outer.length
      faces.push([outer[i], outer[k], inner[k], inner[i]])
    }
  }

  // ---- eyes
  const { en, ex } = marks
  const eye: Eye = { centre: [(en[0] + ex[0]) / 2 + 0.8, (en[1] + ex[1]) / 2 + 1.1, ex[2] - 7] }
  const boundary = [
    at(1, 3), at(1, 4), at(1, 5), at(2, 5), at(3, 5), at(4, 5), at(5, 5), at(5, 4), at(5, 3), at(4, 3), at(3, 3), at(2, 3),
  ]
  // [position along the fissure from the inner corner, upper lid?]
  const along: [number, boolean][] = [
    [0.1, true], [0, true], [0.1, false], [0.29, false], [0.52, false], [0.75, false], [0.91, false], [1, false],
    [0.9, true], [0.72, true], [0.49, true], [0.27, true],
  ]
  const margin = along.map(([t, upper]): V3 => {
    const x = lerp(en[0], ex[0], t)
    const arc = upper ? Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.75) : -Math.pow(Math.sin(Math.PI * Math.pow(t, 1.2)), 0.85)
    const y = lerp(en[1], ex[1], t) + arc * shape.eyeHeight * (upper ? 0.5 : 0.37)
    return [x, y, lerp(en[2], ex[2], t)]
  })
  const corner = along.map(([t]) => t === 0 || t === 1)
  const onEye = (x: number, y: number, clearance: number, floor: number) =>
    Math.max(eyeSurface(eye, x, y, clearance) ?? floor, floor)
  const ringOf = (r: number, build: (i: number, upper: boolean, t: number) => V3, kind: number = Region.skin) =>
    boundary.map((_, i) => vertex(build(i, along[i][1], along[i][0]), r === 0 ? Region.lid : kind))
  // A hooded lid lets the skin above the crease hang over it; an inner fold covers the corner by the nose.
  const hood = clamp(shape.lidHood, 0, 2), inner = clamp(shape.innerFold, 0, 1)
  const hang = (upper: boolean, t: number) => (upper ? hood * Math.sin(Math.PI * clamp(t * 0.85 + 0.15, 0, 1)) : 0)
  const veil = (t: number, upper: boolean) => (upper || t === 0 ? inner * Math.max(0, 1 - t / 0.3) : 0)
  const away = (i: number): V3 => normalize([margin[i][0] - eye.centre[0], (margin[i][1] - eye.centre[1]) * 1.8, 0])
  const crease = (upper: boolean, t: number) =>
    upper ? shape.creaseHeight * (0.55 + 0.45 * Math.sin(Math.PI * t)) : 3.6
  const fissure = (i: number, clearance: number, out: number): V3 => {
    const d = away(i), x = margin[i][0] + d[0] * out, y = margin[i][1] + d[1] * out
    return [x, y, onEye(x, y, clearance, margin[i][2] - (corner[i] ? 0 : 1))]
  }
  const e2 = ringOf(2, (i, upper, t) => {
    const b = points[boundary[i]], s = upper ? 1 : -1
    const up = crease(upper, t) + 3.4 - hang(upper, t) * 0.9
    const x = margin[i][0] + (corner[i] ? away(i)[0] * 4 : 0), y = margin[i][1] + (corner[i] ? 0 : s * up)
    const z = Math.max(onEye(x, y, upper ? 3.6 : 2.6, margin[i][2]), lerp(margin[i][2], b[2], 0.4))
    return [lerp(x, b[0], 0.12), y, Math.min(z, b[2] + 4)]
  })
  const e1 = boundary.map((b, i) => vertex(mix(points[b], points[e2[i]], 0.5)))
  const e3 = ringOf(3, (i, upper, t) => {
    const s = upper ? 1 : -1
    const x = margin[i][0] + (corner[i] ? away(i)[0] * 2.6 : 0)
    const y = margin[i][1] + (corner[i] ? 0 : s * (crease(upper, t) - hang(upper, t) * 1.3))
    const fold = shape.creaseHeight * 0.3
    return [x, y, onEye(x, y, upper ? 2.9 - fold * 0.9 : 1.9, margin[i][2] - 1.5) + hang(upper, t) * 0.8]
  })
  const e4 = ringOf(4, (i, upper, t) => {
    const p = fissure(i, 2.1, upper ? 2.2 : 1.8), v = veil(t, upper)
    return [p[0] + v * 1.6, p[1] - v * 0.6, p[2] + v * 1.1 + hang(upper, t) * 0.9]
  })
  const e5 = ringOf(5, (i, upper, t) => add(fissure(i, 1.7, 0.55), [veil(t, upper) * 1.3, 0, veil(t, upper) * 0.8]), Region.lid)
  const e6 = ringOf(6, (i) => fissure(i, 0.3, 0), Region.lid)
  const e7 = ringOf(7, (i) => {
    const d = away(i), p = fissure(i, 0.2, 0)
    return [p[0] + d[0] * 2.4, p[1] + d[1] * 2.4, p[2] - 2.4]
  }, Region.lid)
  const eyeLoops = [boundary, e1, e2, e3, e4, e5, e6, e7]
  for (let i = 1; i < eyeLoops.length; i++) bridge(eyeLoops[i - 1], eyeLoops[i], true)

  // ---- mouth: open loops from the lower midline round the corner to the upper midline
  const { sto } = marks
  const hw = shape.mouthWidth / 2, phil = shape.philtrumWidth / 2 / hw
  const lipLoop = [at(0, 11), at(1, 11), at(2, 11), at(3, 11), at(3, 10), at(3, 9), at(2, 9), at(1, 9), at(0, 9)]
  const fx = [0, 0.36, 0.68, 0.9, 1, 0.88, 0.6, phil, 0]
  const bow = [1, 0.96, 0.74, 0.34, 0, 0.36, 0.82, 1.16, 1]
  const upperSide = (k: number) => k > 4
  const contact = (k: number): V3 => {
    const f = fx[k]
    const dip = upperSide(k) ? (k === 8 ? -0.7 * shape.cupidBow : 0) : 0
    return [hw * f, sto[1] + (shape.cornerLift - 0.5) * f * f + dip, sto[2] - 13 * Math.pow(f, 2.2) - (k === 4 ? 1 : 0)]
  }
  const border = (k: number): V3 => {
    const c = contact(k)
    const up = upperSide(k)
    const peak = k === 7 ? 1 + 0.16 * shape.cupidBow : k === 8 ? 1.16 - 0.16 * shape.cupidBow : bow[k]
    const height = (up ? shape.upperVermilion : shape.lowerVermilion) * peak
    return [c[0], sto[1] + (shape.cornerLift - 0.5) * fx[k] ** 2 + (up ? height : -height), c[2] + (up ? 0.6 : -0.7) * bow[k]]
  }
  const fullness = (k: number, base: number) => (base + shape.lipProtrusion * 0.18) * Math.sqrt(bow[k] / 1.16)
  const loop = (build: (k: number) => V3, kind: number = Region.skin) =>
    lipLoop.map((_, k) => {
      const p = build(k)
      return vertex(k === 0 || k === 8 ? [0, p[1], p[2]] : p, kind)
    })
  const side = (k: number) => (k === 4 ? 0 : upperSide(k) ? 1 : -1)
  // Philtrum: two ridges beside a shallow groove, strongest near the lip.
  const groove = (k: number) => (k === 8 ? -0.9 : k === 7 ? 0.8 : 0)
  const m2 = loop((k) => {
    const b = border(k)
    return [b[0], b[1] + side(k) * 1.4, b[2] - 0.5 + groove(k) - (k === 4 ? 0.8 : 0)]
  })
  const m1 = loop((k) => {
    const p = mix(points[lipLoop[k]], points[m2[k]], 0.5)
    return [p[0], p[1], p[2] + groove(k) - (k < 3 ? 0.3 : 0)]
  })
  const m3 = loop((k) => add(border(k), [0, 0, 0.1 + groove(k) * 0.4]), Region.lip)
  const m4 = loop((k) => {
    const b = border(k), c = contact(k), up = upperSide(k)
    return [lerp(c[0], b[0], 0.5), lerp(c[1], b[1], up ? 0.5 : 0.56), Math.max(b[2], c[2]) + fullness(k, up ? 0.5 : 0.95)]
  }, Region.lip)
  const m5 = loop((k) => add(contact(k), [0, k === 0 || k === 8 ? 0 : -side(k) * 0.35, k === 4 ? -1.2 : upperSide(k) ? 0.6 : 0.1]), Region.lip)
  const inside = (spread: number, open: number, back: number) => (k: number): V3 => {
    const c = contact(k)
    return [c[0] * spread, c[1] + side(k) * open, c[2] - back]
  }
  const m6 = loop(inside(0.97, 0.15, 4.5), Region.mouth)
  const m7 = loop(inside(1.0, 7, 12), Region.mouth)
  const m8 = loop(inside(0.8, 8, 30), Region.mouth)
  const lipLoops = [lipLoop, m1, m2, m3, m4, m5, m6, m7, m8]
  for (const ringOfLip of lipLoops.slice(3)) ringOfLip.forEach((v, k) => (jaw[v] = k < 4 ? 1 : k === 4 ? 0.5 : 0))
  for (let i = 1; i < lipLoops.length; i++) bridge(lipLoops[i - 1], lipLoops[i], false)
  for (let k = 0; k < 3; k++) faces.push([m8[k], m8[k + 1], m8[7 - k], m8[8 - k]])
  faces.push([m8[3], m8[4], m8[5]])

  // The skin round the lips never stands in front of the lips beside it, or a full muzzle reads as a moustache.
  const lipDepth = (x: number) => sto[2] - 13 * Math.pow(Math.min(1.2, Math.abs(x) / hw), 2.2)
  for (let k = 1; k < lipLoop.length; k++) {
    // Looser further from the lip, so the step into the cheek is soft and not a fold.
    for (const [v, room] of [[lipLoop[k], 2.6], [m1[k], 1.4], [m2[k], 0.3]]) {
      const p = points[v]
      points[v] = [p[0], p[1], Math.min(p[2], lipDepth(p[0]) + room - (upperSide(k) ? 0 : 0.8))]
    }
  }

  // Ease the cheek into the muzzle, or the step between them reads as a deep fold on a young face.
  for (const [u, j] of [[3, 8], [4, 8], [4, 9], [4, 10], [3, 12]]) {
    const around = [at(u - 1, j), at(u + 1, j), at(u, j - 1), at(u, j + 1)].reduce((c, v) => add(c, scale(points[v], 0.25)), [0, 0, 0] as V3)
    points[at(u, j)] = mix(points[at(u, j)], around, 0.55)
  }

  // ---- nostril: a rim and a short tube up into the nose
  const hole = [at(1, 7), at(1, 8), at(2, 8), at(2, 7)]
  const mouthOfNostril = hole.reduce((c, v) => add(c, scale(points[v], 0.25)), [0, 0, 0] as V3)
  let previous = hole
  for (const [shrink, rise, deep] of [[0.14, 0.3, 0], [0.28, 1.4, -0.5], [0.36, 7, -3], [0.55, 12, -7]]) {
    const next = hole.map((v) => {
      const p = mix(points[v], mouthOfNostril, shrink)
      return vertex([p[0], p[1] + rise, p[2] + deep], rise > 0 ? Region.nostril : Region.skin)
    })
    bridge(previous, next, true)
    previous = next
  }
  faces.push([...previous])

  // ---- ears
  const earLoop = [
    at(8, 3), at(8, 4), at(8, 5), at(8, 6), at(8, 7), at(8, 8), at(9, 8), at(10, 8),
    at(10, 7), at(10, 6), at(10, 5), at(10, 4), at(10, 3), at(9, 3),
  ]
  // Outline of a left ear seen from the side: [backwards, up] from the tragion, matching the loop.
  const outline: [number, number][] = [
    [3, 20], [0, 14], [-2.5, 7], [-3, 0], [-2, -9], [1, -19], [6, -30],
    [13, -31], [17, -23], [22, -12], [28, 2], [31, 17], [27, 29], [14, 33],
  ]
  const along_u = shape.earBreadth / 35, along_v = shape.earLength / 64, out = shape.earProtrusion / 21
  const tilt = (shape.earLean * Math.PI) / 180
  const attached = 1 - clamp(shape.earLobe, 0, 1)
  const hub: [number, number] = [11, -1]
  const base = earLoop.reduce((s, v) => s + points[v][0], 0) / earLoop.length
  const rimOut = (u: number) => lerp(3, 17.5, smoothstep(-3, 29, u)) * out
  const earPoint = (u: number, v: number, w: number): V3 => {
    const su = u * along_u, sv = v * along_v
    return [
      base + w,
      sv * Math.cos(tilt) - su * Math.sin(tilt),
      -(su * Math.cos(tilt) + sv * Math.sin(tilt)),
    ]
  }
  const earRings: number[][] = [earLoop]
  const earRing = (size: number, centre: [number, number], w: (i: number, u: number) => number) => {
    const loop = outline.map(([u, v], i) => {
      // An attached lobe ends higher and runs into the cheek; a free one hangs.
      const held = lobe(i) * attached
      const su = centre[0] + (u - hub[0]) * size, sv = centre[1] + (v + held * 6 - hub[1]) * size
      return vertex(earPoint(su, sv, lerp(w(i, u), 2.2, held * 0.8)), Region.ear)
    })
    earRings.push(loop)
  }
  const tragus = (i: number) => (i >= 2 && i <= 4 ? 1 : 0)
  const lobe = (i: number) => (i >= 5 && i <= 7 ? 1 : 0)
  earRing(0.66, hub, (_, u) => 2 + rimOut(u) * 0.3) // neck of the ear
  earRing(0.9, hub, (i, u) => lerp(rimOut(u) - 4.5, 3, tragus(i))) // back of the rim
  earRing(1.0, hub, (i, u) => lerp(rimOut(u), 3.5, tragus(i))) // helix edge
  earRing(0.87, hub, (i, u) => lerp(rimOut(u) + 1.8 - lobe(i) * 1.8, 5.5, tragus(i))) // helix crest
  earRing(0.73, [11.5, -0.5], (i, u) => lerp(rimOut(u) - 4.5 + lobe(i) * 4, 6, tragus(i))) // scapha
  earRing(0.56, [11, 0], (i, u) => lerp(rimOut(u) - 0.8 - lobe(i) * 1.5, 2, tragus(i))) // antihelix
  earRing(0.38, [8, -2], (i, u) => lerp(rimOut(u) * 0.35 - 3, 0, tragus(i))) // wall of the concha
  earRing(0.15, [5, -2], () => -4) // canal
  for (let i = 1; i < earRings.length; i++) bridge(earRings[i - 1], earRings[i], true)
  const canal = earRings[earRings.length - 1]
  for (let k = 0; k < 6; k++) faces.push([canal[k], canal[k + 1], canal[12 - k], canal[13 - k]])

  // Lash lines, inner corner to outer corner.
  const lashes = [true, false].map((upper) =>
    along.map(([t, up], i) => ({ t, up, v: e5[i] })).filter((p) => p.t === 0 || p.t === 1 || p.up === upper)
      .sort((a, b) => a.t - b.t).map((p) => p.v))

  Object.assign(named, {
    n: at(0, 3), g: at(0, 2), prn: at(0, 6), sn: at(0, 8), sl: at(0, 11), pg: at(0, 12), gn: at(0, 13), tr: at(0, 0),
    v: cap[0][2], op: at(U, 2), eu: at(9, 2), ft: at(5, 2), zy: at(7, 5), go: at(7, 11), al: at(2, 7),
    en: e6[1], ex: e6[7], ch: m5[4], sto: m5[8], stoLow: m5[0], ls: m3[8], li: m3[0], cph: m3[7],
    t: earRings[3][3], earTop: earRings[3][13], earBottom: earRings[3][6], earFront: earRings[3][3], earBack: earRings[3][11],
  })
  const targets: Record<string, V3> = {
    n: marks.n, g: marks.g, prn: marks.prn, sn: marks.sn, pg: marks.pg, gn: marks.gn,
    zy: marks.zy, go: marks.go, ft: marks.ft, al: marks.al, op: marks.op, eu: [shape.headBreadth / 2, points[at(9, 2)][1], points[at(9, 2)][2]],
    tr: points[at(0, 0)], sl: marks.sl, v: [0, shape.headHeight - 1.3, points[cap[0][2]][2]], // the vault peaks a little behind this point
    en, ex, ch: contact(4), sto, stoLow: sto, ls: border(8), li: border(0), cph: border(7), t: marks.t,
  }
  return { points, region, plain, jaw, faces, named, targets, eye, lashes }
}
