// Per-vertex skin data of a head: pigment and blood by place, stubble, thinness, hollows, and how its grain lies.
import { createRng } from '../person/rng.ts'
import type { Person } from '../person/person.ts'
import type { Head } from '../head/head.ts'
import type { JoinedPerson, NeckPlan } from '../person/join.ts'
import { regionId } from '../person/part.ts'
import { Region } from '../head/cage.ts'
import { clamp, distance, lerp, smoothstep, vertexNormals, type V3 } from '../head/math.ts'
import { bends } from './bend.ts'
import { skinColor, zoneColor, zoneOffset, type Rgb } from './tone/tone.ts'

export type SkinPaint = {
  color: Float32Array // linear RGB, diffuse albedo
  stubble: Float32Array // share of short hair, 0..1
  thin: Float32Array // light shining through: ears, nose wings
  cavity: Float32Array // 0 open .. 1 deep crease
  lip: Float32Array // 0 skin, 0.5 at the border of the red .. 1 on its wet edge
  pores: Float32Array // 0 none .. 1 open, as on the nose
  lines: Float32Array // the fine net of furrows, 0..1
  oil: Float32Array // 0 dry .. 1 shiny
  uneven: Float32Array // how much the surface undulates, 0..1
  bend: Float32Array // how much the surface curves, one over metres
}

export type HairColor = Rgb

/** Hair goes from black through browns to the odd blond or red; darker skin, darker hair. */
export function hairColor(person: Person): HairColor {
  const random = createRng(person.seed, 'face.hair')
  const draw = random.next() * (1 - 0.75 * person.skin.melanin)
  if (draw > 0.9) return [0.28, 0.17, 0.07]
  if (draw > 0.86) return [0.16, 0.05, 0.02]
  if (draw > 0.55) return [0.07, 0.04, 0.022]
  if (draw > 0.3) return [0.035, 0.021, 0.013]
  return [0.012, 0.01, 0.009]
}

/** Skin colour for a change of melanin and blood, read from a small table: the spectra are too slow for every vertex. */
function palette(person: Person): (melanin: number, blood: number) => Rgb {
  const N = 14, m0 = -0.12, m1 = 0.3, b0 = -0.4, b1 = 0.6
  const base = zoneOffset(person.skin, 'face')
  const table = Array.from({ length: N * N }, (_, i) =>
    skinColor({ melanin: base.melanin + lerp(m0, m1, (i % N) / (N - 1)), blood: base.blood + lerp(b0, b1, Math.floor(i / N) / (N - 1)) }))
  return (melanin, blood) => {
    const u = clamp((melanin - m0) / (m1 - m0), 0, 0.9999) * (N - 1), v = clamp((blood - b0) / (b1 - b0), 0, 0.9999) * (N - 1)
    const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j
    const [a, b, c, d] = [table[j * N + i], table[j * N + i + 1], table[(j + 1) * N + i], table[(j + 1) * N + i + 1]]
    return [0, 1, 2].map((k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (c[k] * (1 - s) + d[k] * s) * t) as Rgb
  }
}

/** Soft patches in space, about `size` metres across, -1..1. */
function patches(seed: number, stream: string, size: number): (p: V3) => number {
  const random = createRng(seed, stream)
  const waves = Array.from({ length: 7 }, () => {
    const d: V3 = [random.normal(), random.normal(), random.normal()], l = Math.hypot(...d) || 1, k = ((0.6 + 0.8 * random.next()) * 2 * Math.PI) / size / l
    return [d[0] * k, d[1] * k, d[2] * k, random.next() * 2 * Math.PI]
  })
  return (p) => waves.reduce((sum, [x, y, z, phase]) => sum + Math.sin(p[0] * x + p[1] * y + p[2] * z + phase), 0) / 3.2
}

export function paintSkin(head: Head, person: Person): SkinPaint {
  const count = head.zone.length, l = head.landmarks, random = createRng(person.seed, 'face.paint')
  const field = () => new Float32Array(count)
  const out: SkinPaint = {
    color: new Float32Array(count * 3), stubble: field(), thin: field(), cavity: field(), lip: field(), pores: field(), lines: field(), oil: field(), uneven: field(), bend: bends(head.positions, vertexNormals(head.positions, head.indices), head.indices),
  }
  const old = head.shape.ageing, young = smoothstep(42, 24, person.age), male = person.sex * smoothstep(16, 24, person.age)
  const colour = palette(person)
  const lipColour = zoneColor(person.skin, 'lip'), neck = zoneOffset({ melanin: 0, blood: 0 }, 'neck')
  const ruddy = 0.6 + 0.8 * random.next(), rings = (0.1 + 0.9 * random.next() ** 1.5) * (0.6 - 0.3 * person.skin.melanin) * (1 - 0.7 * young)
  const redness = patches(person.seed, 'face.redness', 0.034), tan = patches(person.seed, 'face.tan', 0.05), spots = patches(person.seed, 'face.spots', 0.02)

  const near = (p: V3, c: V3, rx: number, ry: number, rz: number) => {
    const dx = (Math.abs(p[0]) - Math.abs(c[0])) / rx, dy = (p[1] - c[1]) / ry, dz = (p[2] - c[2]) / rz
    return Math.exp(-(dx * dx + dy * dy + dz * dz))
  }
  const eye: V3 = [(l.en[0] + l.ex[0]) / 2, (l.en[1] + l.ex[1]) / 2, l.en[2]]
  const cheek: V3 = [0.042, l.sn[1] + 0.011, l.sn[2] - 0.02], wing: V3 = l.al, tip: V3 = [0, l.prn[1], l.prn[2]]
  const around = neighbours(head), { small, wide } = hollows(head, around), fade = lipFade(head, around), inNose = spread(head, around, [Region.nostril], 5), behind = behindLips(head, around)

  for (let i = 0; i < count; i++) {
    const p: V3 = [head.positions[i * 3], head.positions[i * 3 + 1], head.positions[i * 3 + 2]]
    const zone = head.zone[i], y = p[1] - head.origin[1], z = p[2] - head.origin[2], ax = Math.abs(p[0])
    const red = zone === Region.lip, ear = zone === Region.ear, scalp = zone === Region.ear ? 0 : hairline(p, head)
    const onNose = Math.max(near(p, tip, 0.015, 0.014, 0.018), near(p, wing, 0.009, 0.01, 0.014))
    const bridge = near(p, [0, (l.n[1] + l.prn[1]) / 2, l.prn[2] - 0.01], 0.012, 0.022, 0.02)
    const onCheek = near(p, cheek, 0.023, 0.017, 0.03), innerCheek = near(p, [0.026, l.al[1] + 0.006, l.al[2] - 0.006], 0.013, 0.018, 0.02)
    const onLid = near(p, eye, 0.021, 0.011, 0.02), below = near(p, [eye[0] - 0.003, eye[1] - 0.012, eye[2]], 0.016, 0.006, 0.02)
    const forehead = smoothstep(l.g[1] - 0.002, l.g[1] + 0.02, p[1]) * smoothstep(0.03, 0.06, z)
    const chin = near(p, l.pg, 0.02, 0.014, 0.02), mouth = near(p, l.sto, 0.03, 0.019, 0.03)
    // Under the ear and behind the jaw lies a broad open hollow: no dirt gathers there.
    const open = ear ? 1 : 1 - smoothstep(l.go[1] + 0.022, l.go[1], p[1]) * smoothstep(l.go[2] + 0.04, l.go[2] + 0.015, p[2])
    const closed = open * (1 - 0.75 * Math.min(1, onLid + below))
    // Broad hollows are dark only where light is caught: ear, wing of the nose, corner of the eye. A temple or a chin just curves.
    const bowl = wide[i] * closed * (ear ? 1 : Math.min(1, near(p, l.t, 0.012, 0.03, 0.016) + near(p, wing, 0.011, 0.013, 0.016) + near(p, l.en, 0.01, 0.014, 0.014)))
    const throat = smoothstep(l.gn[1] + 0.004, l.gn[1] - 0.03, p[1])

    // Blood shows where skin is thin or the vessels lie close; the forehead and the lip skin look yellower beside it.
    let blood = ruddy * (0.17 * onCheek + 0.2 * onNose + 0.06 * bridge + 0.07 * chin) + 0.2 * (ear ? 1 : 0) + 0.06 * onLid - 0.07 * forehead - 0.05 * mouth
    blood += (0.045 + 0.05 * old) * redness(p) + 0.06 * old * onCheek
    let melanin = 0.03 * onNose + 0.02 * forehead + 0.07 * rings * (onLid + 0.9 * below) + 0.035 * bowl + (0.012 + 0.018 * old) * tan(p) + 0.02 * mouth * male
    // Sun spots of age: a few, with an edge.
    if (old > 0.55) melanin += 0.05 * smoothstep(0.55, 1, old) * smoothstep(0.9, 1.15, spots(p) + 0.35 * tan(p)) * (1 - onLid)
    blood = lerp(blood, neck.blood, throat)
    melanin = lerp(melanin, neck.melanin, throat)
    const c = colour(melanin, blood)
    // The red reaches into the corner. The fold in which the lips end lies in their shade, which no map of shadows is fine enough for: when they part it would stand there as a light point.
    const pit = near(p, [l.ch[0] - Math.sign(l.ch[0]) * 0.0025, l.ch[1], l.ch[2] - 0.0025], 0.003, 0.0022, 0.0022), shade = 1 - 0.9 * pit
    if (fade[i] > 0 || pit > 0.02 || zone === Region.mouth) for (let k = 0; k < 3; k++) c[k] = lerp(c[k], lipColour[k], (zone === Region.mouth ? 0.88 : Math.max(fade[i], 0.8 * pit)) * (1 - (0.1 + 0.15 * person.sex) * old))
    // Into the nose the light dies away slowly, blue before red. Between the lips it does so too, and at once where they come together at a corner.
    const aside = smoothstep(0.2, 0.5, ax / l.ch[0])
    const dark = smoothstep(0.12, 0.95, inNose[i]), within = zone === Region.mouth ? smoothstep(0.0003, lerp(0.007, 0.0016, aside), behind[i]) : 0, wall = zone === Region.mouth ? lerp(0.85, 0.3, aside) : 1
    out.color.set([shade * c[0] * lerp(wall, 0.1, within) * lerp(1, 0.2, dark), shade * c[1] * lerp(wall, 0.05, within) * lerp(1, 0.09, dark), shade * c[2] * lerp(wall, 0.045, within) * lerp(1, 0.06, dark)], i * 3)

    // The join with the body is ruffled by its stitching, which is not a skin crease.
    const face = smoothstep(l.gn[1] - 0.05, l.gn[1] - 0.02, p[1])
    // where the lips meet they turn inwards, and the wet edge would catch the key as a white point
    const corner = 0.7 * near(p, [l.ch[0] - 0.002, l.ch[1], l.ch[2]], 0.005, 0.004, 0.01)
    // the wall of the cheek is wet, but there is no room before it to mirror
    out.cavity[i] = Math.max(0.8 * dark, corner, smoothstep(0, 0.35, within), Math.max(small[i] * closed * (1 - 0.6 * chin), 0.85 * bowl) * face)
    out.thin[i] = ear ? 1 : 0.6 * near(p, wing, 0.007, 0.008, 0.01)
    out.lip[i] = 0.45 * fade[i] + (red ? 0.55 : 0) * near(p, [0, l.sto[1] + (l.ch[1] - l.sto[1]) * Math.min(1, ax / l.ch[0]) ** 2, p[2]], 1, 0.0032, 1)

    // On men the shadow of the beard, on everybody a soft tone where the hair grows.
    const beard = male * smoothstep(l.sn[1] + 0.002, l.sn[1] - 0.008, p[1]) * smoothstep(l.gn[1] - 0.035, l.gn[1] - 0.005, p[1])
      * smoothstep(l.go[2] - 0.01, l.go[2] + 0.03, p[2]) * smoothstep(1, 0.4, onCheek + innerCheek) * (red || zone === Region.mouth ? 0 : 1)
    out.stubble[i] = Math.max(scalp, 0.42 * beard)

    const bald = red || zone === Region.lid || zone === Region.nostril || zone === Region.mouth ? 0 : 1 - onLid
    out.pores[i] = bald * clamp(0.16 + 0.95 * onNose + 0.45 * bridge + 0.75 * innerCheek + 0.35 * onCheek + 0.14 * forehead + 0.35 * chin + 0.2 * old - 0.1 * throat, 0, 1) * (ear || scalp > 0.5 ? 0.25 : 1)
    out.lines[i] = red ? 0 : clamp(0.35 + 0.3 * forehead + 0.45 * onLid + 0.35 * throat + 0.4 * old - 0.5 * onNose, 0, 1) * (ear ? 0.4 : 1) * (1 - 0.45 * young)
    // Behind the ears and below them the skin has none of the oil of the face.
    const nape = smoothstep(l.go[2] - 0.005, l.go[2] - 0.035, p[2]) * smoothstep(l.t[1] + 0.01, l.t[1] - 0.01, p[1])
    // Between nose and mouth the skin is drier: it slopes towards the key and would shine there like sweat.
    const upperLip = Math.min(1, 1.7 * near(p, [0, l.sto[1] + 0.014, p[2]], 0.022, 0.01, 1))
    out.oil[i] = clamp(0.25 + 0.55 * onNose + 0.35 * bridge + 0.35 * forehead * smoothstep(0.055, 0.005, ax) + 0.2 * chin + 0.15 * onCheek - 0.25 * old - 0.2 * throat, 0, 1) * (1 - 0.8 * nape) * (1 - upperLip)
    out.uneven[i] = red ? 0.3 : clamp(0.45 + 0.35 * onCheek + 0.35 * innerCheek + 0.3 * chin + 0.4 * old - 0.3 * onLid, 0, 1) * (1 - 0.5 * young) * smoothstep(1, 0.4, scalp) * (y < -0.2 ? 0 : 1)
  }
  return out
}

/** One step of evening out: every vertex moves to the middle of its neighbours, listed in `near` from `start[i]` on. */
function level(from: Float32Array, to: Float32Array, near: Uint32Array, start: Uint32Array) {
  for (let i = 0; i < start.length - 1; i++) {
    let x = 0, y = 0, z = 0
    for (let e = start[i]; e < start[i + 1]; e++) {
      const at = near[e]
      x += from[at]
      y += from[at + 1]
      z += from[at + 2]
    }
    const n = 1 / (start[i + 1] - start[i] || 1)
    to[i * 3] = x * n
    to[i * 3 + 1] = y * n
    to[i * 3 + 2] = z * n
  }
}

type Around = { near: Uint32Array; start: Uint32Array }

function neighbours({ zone: { length: count }, indices }: Head): Around {
  // Each edge leaves its first corner once per triangle, so on a closed surface every neighbour is listed once.
  const start = new Uint32Array(count + 1), near = new Uint32Array(indices.length)
  for (const v of indices) start[v + 1]++
  for (let i = 0; i < count; i++) start[i + 1] += start[i]
  const next = start.slice()
  for (let t = 0; t < indices.length; t++) near[next[indices[t]]++] = indices[t % 3 === 2 ? t - 2 : t + 1] * 3
  return { near, start }
}

/** 1 inside the zones, 0 far from them, softened over `passes` steps of the mesh. */
function spread(head: Head, { near, start }: Around, zones: number[], passes: number): Float32Array {
  let inside = new Float32Array(head.zone.length * 3), other = new Float32Array(inside.length)
  head.zone.forEach((zone, i) => (inside[i * 3] = zones.includes(zone) ? 1 : 0))
  for (let pass = 0; pass < passes; pass++) {
    level(inside, other, near, start)
    ;[inside, other] = [other, inside]
  }
  return Float32Array.from({ length: head.zone.length }, (_, i) => inside[i * 3])
}

/** How far the way along the skin is from the red of the lips to each point that lines the mouth, metres; the light that comes in between the lips is lost along it. */
function behindLips(head: Head, { near, start }: Around): Float32Array {
  const far = new Float32Array(head.zone.length).fill(1), p = head.positions, line: number[] = []
  head.zone.forEach((zone, i) => { if (zone === Region.lip) (far[i] = 0), line.push(i) })
  for (const i of line) for (let e = start[i]; e < start[i + 1]; e++) {
    const j = near[e] / 3
    if (head.zone[j] !== Region.mouth) continue
    const way = far[i] + Math.hypot(p[j * 3] - p[i * 3], p[j * 3 + 1] - p[i * 3 + 1], p[j * 3 + 2] - p[i * 3 + 2])
    if (way < far[j] - 1e-6) (far[j] = way), line.push(j)
  }
  return far
}

/** The red of the lips, 0..1: it goes over into the skin within two millimetres and pales towards the corners. */
function lipFade(head: Head, around: Around): Float32Array {
  const corner = head.landmarks.ch[0]
  return spread(head, around, [Region.lip, Region.mouth], 2).map((red, i) => smoothstep(0.15, 0.72, red) * (1 - 0.45 * smoothstep(0.7, 1.02, Math.abs(head.positions[i * 3]) / corner)))
}

/** How deep each vertex lies in a crease (`small`) and in a broad hollow such as the bowl of the ear (`wide`), 0..1. */
function hollows(head: Head, { near, start }: Around): { small: Float32Array; wide: Float32Array } {
  const count = head.zone.length, { positions, indices } = head
  const normals = vertexNormals(positions, indices)
  let soft = Float32Array.from(positions), other = new Float32Array(count * 3)
  const small = new Float32Array(count), wide = new Float32Array(count)
  for (let pass = 0; pass < 14; pass++) {
    level(soft, other, near, start)
    ;[soft, other] = [other, soft]
    if (pass && pass < 13) continue
    for (let i = 0; i < count; i++) {
      let deep = 0
      for (let k = 0; k < 3; k++) deep += (soft[i * 3 + k] - positions[i * 3 + k]) * normals[i * 3 + k]
      if (pass) wide[i] = smoothstep(0.0002, 0.0022, deep)
      else {
        // Where the mesh is coarse, a gentle curve lies as far from its neighbours as a crease does where it is fine.
        let edge = 0
        for (let e = start[i]; e < start[i + 1]; e++) edge += Math.hypot(positions[near[e]] - positions[i * 3], positions[near[e] + 1] - positions[i * 3 + 1], positions[near[e] + 2] - positions[i * 3 + 2])
        small[i] = smoothstep(0.00005, 0.0007, deep * Math.min(1, (0.0025 * (start[i + 1] - start[i])) / edge) ** 2)
      }
    }
  }
  return { small, wide }
}

/** `on` is the point of the skin it sits by, and `by` how far from it. */
export type Mole = { on: number; by: V3; radius: number; tone: number }

/** A few moles, each with its own place, size and darkness; many faces have none. Metres. */
export function moles(head: Head, person: Person): Mole[] {
  const random = createRng(person.seed, 'face.moles')
  const count = Math.max(0, Math.floor(random.next() * 9) - 4)
  const face: number[] = []
  for (let i = 0; i < head.zone.length; i++) {
    if (head.zone[i] === Region.skin && head.positions[i * 3 + 2] > head.origin[2] + 0.04) face.push(i)
  }
  // On a lid, a nostril or the border of the lips a mole reads as a hole.
  const { al, sn } = head.landmarks, place = (v: number): V3 => [head.positions[v * 3], head.positions[v * 3 + 1], head.positions[v * 3 + 2]]
  const edges = [...head.lashes.flat(), sn, al, [-al[0], al[1], al[2]] as V3], lips = [...head.zone.keys()].filter((v) => head.zone[v] === Region.lip).map(place)
  const clear = (p: V3) => edges.every((q) => distance(p, q) > 0.011) && lips.every((q) => distance(p, q) > 0.005)
  return Array.from({ length: count }, () => {
    let v = 0
    do v = face[Math.floor(random.next() * face.length)]
    while (!clear(place(v)))
    const nudge = () => (random.next() - 0.5) * 0.002
    return {
      on: v, by: [nudge(), nudge(), 0],
      radius: 0.0007 + 0.0012 * random.next() ** 2.4, tone: 0.25 + 0.6 * random.next(),
    }
  })
}

const FIELDS = ['stubble', 'thin', 'cavity', 'lip', 'pores', 'lines', 'oil', 'uneven'] as const

/** The same skin data for a whole person: the head as painted, the body from the same pigment. */
export function paintPerson(joined: JoinedPerson, head: Head, person: Person): SkinPaint {
  const own = paintSkin(head, person)
  const count = joined.positions.length / 3, old = head.shape.ageing
  const out = { color: new Float32Array(count * 3) } as SkinPaint
  const body = { stubble: 0, thin: 0, cavity: 0, lip: 0, pores: 0.12, lines: 0.5 + 0.4 * old, oil: 0.12, uneven: 0.3 }
  for (const name of FIELDS) out[name] = new Float32Array(count).fill(body[name])
  const plain = zoneColor(person.skin, 'face'), neck = zoneColor(person.skin, 'neck'), palm = zoneColor(person.skin, 'palm')
  const pale = [regionId('palm'), regionId('sole')]
  const ringLow = Math.min(...Array.from(head.seam!, (v) => head.positions[v * 3 + 1]))
  for (let i = 0; i < count; i++) {
    const down = smoothstep(ringLow, ringLow - 0.09, joined.positions[i * 3 + 1])
    out.color.set(pale.includes(joined.region[i]) ? palm : neck.map((c, k) => c + (plain[k] - c) * down), i * 3)
  }
  // The ring leans: it is lower at the throat than at the nape.
  const ends = Array.from(head.seam!, (v) => [head.positions[v * 3 + 1], head.positions[v * 3 + 2]])
  const [front, back] = [ends[0], ends[ends.length / 2]]
  const ringAt = (z: number) => back[0] + (front[0] - back[0]) * clamp((z - back[1]) / (front[1] - back[1]), 0, 1)
  joined.headVertex.forEach((to, from) => {
    // Down at the ring the head takes what the body has there, so no line shows where they meet.
    const near = smoothstep(0.05, 0.008, head.positions[from * 3 + 1] - ringAt(head.positions[from * 3 + 2]))
    out.color.set(neck.map((c, k) => lerp(own.color[from * 3 + k], c, near)), to * 3)
    for (const name of FIELDS) out[name][to] = lerp(own[name][from], body[name], near)
  })
  return out
}

/** The paint of the body and of the worn head: the head as painted, fading down the neck into the skin of the body. */
export function paintWhole(plan: NeckPlan, own: SkinPaint, head: Head, person: Person, { positions: body, normals, indices }: Pick<JoinedPerson, 'positions' | 'normals' | 'indices'>, palm: Float32Array, neckHeight: number): { body: SkinPaint; head: SkinPaint } {
  const plain = zoneColor(person.skin, 'face'), neck = zoneColor(person.skin, 'neck'), hand = zoneColor(person.skin, 'palm')
  const values = { stubble: 0, thin: 0, cavity: 0, lip: 0, pores: 0.12, lines: 0.5 + 0.4 * head.shape.ageing, oil: 0.05, uneven: 0.3 }
  const bare = (count: number) => ({ color: new Float32Array(count * 3), bend: new Float32Array(count), ...Object.fromEntries(FIELDS.map((name) => [name, new Float32Array(count).fill(values[name])])) }) as SkinPaint
  const below = bare(body.length / 3), first = plan.cut.length, above = bare(plan.skinWeight.length / 4)
  for (let v = 0; v < body.length / 3; v++) {
    const down = smoothstep(neckHeight, neckHeight - 0.12, body[v * 3 + 1])
    below.color.set(neck.map((c, k) => lerp(lerp(c, plain[k], down), hand[k], palm[v] ?? 0)), v * 3)
  }
  below.bend = bends(body, normals, indices)
  plan.cut.forEach((v, i) => {
    above.color.set(below.color.subarray(v * 3, v * 3 + 3), i * 3)
    above.bend[i] = below.bend[v]
  })
  const fade = new Float32Array(above.oil.length)
  for (const { vertex, rule, ids, shares } of plan.neck) {
    fade[vertex] = smoothstep(0.15, 0.95, rule)
    for (let j = 0; j < ids.length; j++) above.bend[vertex] += shares[j] * below.bend[ids[j]]
    if (vertex >= first + plan.own.length) for (let j = 0; j < ids.length; j++) for (let k = 0; k < 3; k++) above.color[vertex * 3 + k] += shares[j] * below.color[ids[j] * 3 + k]
  }
  plan.own.forEach((from, i) => {
    const to = first + i, much = fade[to]
    for (let k = 0; k < 3; k++) above.color[to * 3 + k] = lerp(own.color[from * 3 + k], neck[k], much)
    above.bend[to] = lerp(own.bend[from], above.bend[to], much)
    for (const name of FIELDS) above[name][to] = lerp(own[name][from], values[name], much)
  })
  return { body: below, head: above }
}

// 1 on the hair bearing scalp: above a line that runs from the forehead, over the ear, down to the nape.
function hairline(p: V3, head: Head): number {
  const l = head.landmarks
  const x = p[0], z = p[2] - head.origin[2], y = p[1] - head.origin[1]
  const front = l.tr[1] - head.origin[1] - 0.006 - 0.012 * (x / 0.06) ** 2
  // Depth of the head from front (0) to back (1).
  const back = smoothstep(0.05, -0.055, z)
  const line = front * (1 - back) - 0.045 * back
  const temple = Math.abs(x) > 0.05 && z > -0.005 && y < 0.02 ? 0 : 1
  return smoothstep(line - 0.007, line + 0.012, y) * temple
}

const four = (a: Float32Array, b: Float32Array, c: Float32Array, d: Float32Array) => {
  const out = new Float32Array(a.length * 4)
  for (let i = 0; i < a.length; i++) out.set([a[i], b[i], c[i], d[i]], i * 4)
  return out
}

/** The colour with the bend behind it, which leaves no vertex buffer more than before: WebGPU allows eight. */
const bent = ({ color, bend }: SkinPaint) => {
  const out = new Float32Array(bend.length * 4)
  for (let i = 0; i < bend.length; i++) {
    out.set(color.subarray(i * 3, i * 3 + 3), i * 4)
    out[i * 4 + 3] = bend[i]
  }
  return out
}

/** What the material reads in each point, as three vertex attributes. */
export const skinAttributes = (p: SkinPaint): Record<'color' | 'marks' | 'grain', [Float32Array, number]> => ({
  color: [bent(p), 4], marks: [four(p.stubble, p.thin, p.cavity, p.lip), 4], grain: [four(p.pores, p.lines, p.oil, p.uneven), 4],
})
