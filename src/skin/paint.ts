// Per-vertex skin data of a head: colour from pigment by zone, stubble, thinness and creases.
import { createRng } from '../person/rng.ts'
import type { Person } from '../person/person.ts'
import type { Head } from '../head/head.ts'
import type { JoinedPerson } from '../person/join.ts'
import { regionId } from '../person/part.ts'
import { Region } from '../head/cage.ts'
import { smoothstep, vertexNormals, type V3 } from '../head/math.ts'
import { zoneColor, type Rgb, type Zone } from './tone/tone.ts'

export type SkinPaint = {
  color: Float32Array // linear RGB, diffuse albedo
  stubble: Float32Array // share of short hair, 0..1
  thin: Float32Array // light shining through: ears, nose wings
  cavity: Float32Array // 0 open .. 1 deep crease
  lip: Float32Array // 1 on the red of the lips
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

export function paintSkin(head: Head, person: Person): SkinPaint {
  const count = head.zone.length
  const l = head.landmarks
  const color = new Float32Array(count * 3), stubble = new Float32Array(count), thin = new Float32Array(count), cavity = new Float32Array(count)
  const lip = new Float32Array(count)
  const colors = {} as Record<Zone, Rgb>
  for (const zone of ['face', 'cheek', 'nose', 'ear', 'lid', 'lip', 'scalp', 'neck'] as Zone[]) colors[zone] = zoneColor(person.skin, zone)

  const near = (p: V3, c: V3, rx: number, ry: number, rz: number) => {
    const dx = (Math.abs(p[0]) - Math.abs(c[0])) / rx, dy = (p[1] - c[1]) / ry, dz = (p[2] - c[2]) / rz
    return Math.exp(-(dx * dx + dy * dy + dz * dz))
  }
  const cheek: V3 = [0.043, l.sn[1] + 0.012, l.sn[2] - 0.022]
  const nose: V3 = [0, l.prn[1], l.prn[2]]
  const male = person.sex * smoothstep(16, 24, person.age)

  // Creases: how far each vertex sits below the mean of its neighbours.
  const normals = vertexNormals(head.positions, head.indices)
  const sum = new Float32Array(count * 3), degree = new Float32Array(count)
  for (let t = 0; t < head.indices.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = head.indices[t + e], b = head.indices[t + ((e + 1) % 3)]
      for (const [from, to] of [[a, b], [b, a]]) {
        for (let k = 0; k < 3; k++) sum[from * 3 + k] += head.positions[to * 3 + k]
        degree[from]++
      }
    }
  }

  for (let i = 0; i < count; i++) {
    const p: V3 = [head.positions[i * 3], head.positions[i * 3 + 1], head.positions[i * 3 + 2]]
    const zone = head.zone[i]
    const weights: [Zone, number][] = [
      ['cheek', near(p, cheek, 0.024, 0.02, 0.035)],
      ['nose', near(p, nose, 0.017, 0.016, 0.02)],
      ['neck', smoothstep(l.gn[1] + 0.004, l.gn[1] - 0.03, p[1])],
      ['lid', near(p, [(l.en[0] + l.ex[0]) / 2, l.en[1], l.en[2]], 0.02, 0.013, 0.025)],
      ['ear', zone === Region.ear ? 0.9 : 0],
      ['scalp', zone === Region.scalp ? 1 : 0],
      ['lip', zone === Region.lip ? 1 : zone === Region.mouth ? 1 : 0],
    ]
    const c: Rgb = [...colors.face]
    for (const [name, w] of weights) for (let k = 0; k < 3; k++) c[k] += (colors[name][k] - c[k]) * Math.min(1, w)
    const deep = zone === Region.nostril ? 0.25 : zone === Region.mouth ? 0.35 : 1
    lip[i] = zone === Region.lip ? 1 : 0
    color.set([c[0] * deep, c[1] * deep, c[2] * deep], i * 3)

    let hollow = 0
    for (let k = 0; k < 3; k++) hollow += (sum[i * 3 + k] / (degree[i] || 1) - p[k]) * normals[i * 3 + k]
    // The join with the body is ruffled by its stitching, which is not a skin crease.
    cavity[i] = smoothstep(0.00005, 0.0007, hollow) * smoothstep(l.gn[1] - 0.05, l.gn[1] - 0.02, p[1])

    thin[i] = zone === Region.ear ? 1 : 0.6 * near(p, [l.al[0], l.al[1], l.al[2]], 0.007, 0.008, 0.01)

    // Shaved scalp with a soft hairline; on men the shadow of the beard.
    const scalp = zone === Region.ear ? 0 : hairline(p, head)
    const beard = male * smoothstep(l.sn[1] + 0.002, l.sn[1] - 0.008, p[1]) * smoothstep(l.gn[1] - 0.035, l.gn[1] - 0.005, p[1])
      * smoothstep(l.go[2] - 0.01, l.go[2] + 0.03, p[2]) * (zone === Region.lip || zone === Region.mouth ? 0 : 1)
    stubble[i] = Math.max(scalp, beard * 0.3)
  }
  return { color, stubble, thin, cavity, lip }
}

/** Up to five moles on the face: each its own place and size, and many faces with none. [x, y, z, radius] m. */
export function moles(head: Head, person: Person): [number, number, number, number][] {
  const random = createRng(person.seed, 'face.moles')
  const count = Math.max(0, Math.floor(random.next() * 9) - 4)
  const face: number[] = []
  for (let i = 0; i < head.zone.length; i++) {
    if (head.zone[i] === Region.skin && head.positions[i * 3 + 2] > head.origin[2] + 0.04) face.push(i)
  }
  return Array.from({ length: count }, () => {
    const v = face[Math.floor(random.next() * face.length)]
    const nudge = () => (random.next() - 0.5) * 0.002
    return [head.positions[v * 3] + nudge(), head.positions[v * 3 + 1] + nudge(), head.positions[v * 3 + 2], 0.0006 + 0.0011 * random.next() ** 2]
  })
}

/** The same skin data for a whole person: the head as painted, the body from the same pigment. */
export function paintPerson(joined: JoinedPerson, head: Head, person: Person): SkinPaint {
  const own = paintSkin(head, person)
  const count = joined.positions.length / 3
  const out: SkinPaint = {
    color: new Float32Array(count * 3), stubble: new Float32Array(count), thin: new Float32Array(count),
    cavity: new Float32Array(count), lip: new Float32Array(count),
  }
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
  const ringAt = (z: number) => back[0] + (front[0] - back[0]) * Math.max(0, Math.min(1, (z - back[1]) / (front[1] - back[1])))
  joined.headVertex.forEach((to, from) => {
    // Down at the ring the head takes the colour the body has there, so no line shows where they meet.
    const near = smoothstep(0.05, 0.008, head.positions[from * 3 + 1] - ringAt(head.positions[from * 3 + 2]))
    out.color.set(neck.map((c, k) => own.color[from * 3 + k] + (c - own.color[from * 3 + k]) * near), to * 3)
    for (const name of ['stubble', 'thin', 'cavity', 'lip'] as const) out[name][to] = own[name][from] * (1 - near)
  })
  return out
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
  return smoothstep(line - 0.005, line + 0.007, y) * temple
}

/** The four masks as one vertex attribute: stubble, thin, cavity, lip. */
export function skinMarks({ stubble, thin, cavity, lip }: SkinPaint): Float32Array {
  const out = new Float32Array(stubble.length * 4)
  for (let i = 0; i < stubble.length; i++) out.set([stubble[i], thin[i], cavity[i], lip[i]], i * 4)
  return out
}
