import { bone } from '../body/skeleton.ts'
import { rotate, rx, ry } from '../body/quat.ts'
import type { CharacterMood } from '../character/character.ts'
import { poser, type Base, type Expression } from '../head/base/face.ts'
import { INNER, jawMoves } from '../head/base/mouth.ts'
import { expressionOf, lidFall, MOODS, type Mood } from '../head/moods.ts'
import { smoothstep } from '../head/math.ts'
import { yielding } from '../head/sides.ts'
import type { HairData } from '../hair/build.ts'
import type { NeckPlan } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Person } from '../person/person.ts'
import { sub } from '../person/vec.ts'
import { lidMoves, mouthOf, type Whole } from '../person/whole.ts'
import { rootsOf } from '../render/faced.ts'
import { openLips, thinMouth } from './mouth.ts'
import { brows } from './brows.ts'
import { skinPaint } from './paint.ts'
import type { Document, Surface } from './glb.ts'

/** ARKit names use the wearer's left and right. A few controls combine several of the head's muscles. */
function controls(): Record<string, Expression> {
  const all: Record<string, Expression> = {
    browInnerUp: { inner_brow_raiser_l: 1, inner_brow_raiser_r: 1 },
    cheekPuff: { cheek_puff_l: 1, cheek_puff_r: 1 },
    jawForward: { jaw_thrust: 1 }, jawLeft: { jaw_sideways_left: 1 }, jawRight: { jaw_sideways_right: 1 }, jawOpen: { jaw_drop: 1 },
    mouthClose: { lips_toward: 1 }, mouthLeft: { mouth_left: 1 }, mouthRight: { mouth_right: 1 },
    mouthFunnel: { lip_funneler_lb: 1, lip_funneler_lt: 1, lip_funneler_rb: 1, lip_funneler_rt: 1 },
    mouthPucker: { lip_pucker_l: 1, lip_pucker_r: 1 },
    mouthRollLower: { lip_suck_lb: 1, lip_suck_rb: 1 }, mouthRollUpper: { lip_suck_lt: 1, lip_suck_rt: 1 },
    mouthShrugLower: { chin_raiser_b: 1 }, mouthShrugUpper: { chin_raiser_t: 1 }, tongueOut: { tongue_out: 1 },
  }
  for (const [suffix, side] of [['Left', 'l'], ['Right', 'r']]) {
    const own = {
      browDown: 'brow_lowerer', browOuterUp: 'outer_brow_raiser', cheekSquint: 'cheek_raiser',
      eyeBlink: 'eyes_closed', eyeSquint: 'lid_tightener', eyeWide: 'upper_lid_raiser',
      eyeLookDown: 'eyes_look_down', eyeLookUp: 'eyes_look_up',
      eyeLookIn: side === 'l' ? 'eyes_look_right' : 'eyes_look_left', eyeLookOut: side === 'l' ? 'eyes_look_left' : 'eyes_look_right',
      mouthDimple: 'dimpler', mouthFrown: 'lip_corner_depressor', mouthLowerDown: 'lower_lip_depressor',
      mouthPress: 'lip_pressor', mouthSmile: 'lip_corner_puller', mouthStretch: 'lip_stretcher', mouthUpperUp: 'upper_lip_raiser', noseSneer: 'nose_wrinkler',
    }
    for (const [name, muscle] of Object.entries(own)) all[name + suffix] = { [muscle + '_' + side]: 1 }
  }
  return all
}

const shapes = controls(), names = Object.keys(shapes)
function rigid(count: number, name: string) {
  const skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4)
  for (let v = 0; v < count; v++) { skinIndex[4 * v] = bone(name); skinWeight[4 * v] = 1 }
  return { skinIndex, skinWeight }
}

/** A strand follows its root for both expressions and bone animation. */
function attach(skin: Float32Array, hair: HairData, part: 'lashes' | 'beard', bind: Surface) {
  const { positions: p, indices } = hair.parts[part], roots = rootsOf(p.length / 3, indices)
  const cell = (v: number) => Math.floor(v / 0.006), key = (x: number, y: number, z: number) => x + y * 500 + z * 250000
  const near = new Map<number, number[]>()
  for (let i = 0; i < skin.length; i += 3) {
    const k = key(cell(skin[i]), cell(skin[i + 1]), cell(skin[i + 2]))
    if (!near.has(k)) near.set(k, [])
    near.get(k)!.push(i)
  }
  const on = new Int32Array(roots.length).fill(-1)
  roots.forEach((root, v) => {
    if (root !== v) { on[v] = on[root]; return }
    const i = v * 3, x = cell(p[i]), y = cell(p[i + 1]), z = cell(p[i + 2])
    let best = 0.006 ** 2
    const consider = (q: number) => {
      const d = (p[i] - skin[q]) ** 2 + (p[i + 1] - skin[q + 1]) ** 2 + (p[i + 2] - skin[q + 2]) ** 2
      if (d < best) { best = d; on[v] = q }
    }
    for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) for (let c = z - 1; c <= z + 1; c++) {
      for (const q of near.get(key(a, b, c)) ?? []) consider(q)
    }
    if (part === 'beard' && on[v] < 0) {
      best = Infinity
      for (let q = 0; q < skin.length; q += 3) consider(q)
    }
  })
  if (part === 'beard') {
    const beard = hair.parts.beard
    on.forEach((point, v) => {
      const from = point / 3 * 4
      beard.skinIndex.set(bind.skinIndex.subarray(from, from + 4), v * 4)
      beard.skinWeight.set(bind.skinWeight.subarray(from, from + 4), v * 4)
    })
  }
  return (delta: Float32Array) => p.map((_, i) => {
    const k = on[Math.floor(i / 3)]
    return k < 0 ? 0 : delta[k + i % 3]
  })
}

/** Preserve the shading at rest. Only a change of more than one degree needs a normal in the file. */
function expressionNormals(positions: Float32Array, indices: Uint32Array, deltas: Float32Array[]) {
  const flat = vertexNormals(positions, indices), limit = Math.cos(Math.PI / 180)
  return deltas.map(delta => {
    const turned = vertexNormals(positions.map((p, i) => p + delta[i]), indices)
    for (let i = 0; i < turned.length; i += 3) {
      const dot = flat[i] * turned[i] + flat[i + 1] * turned[i + 1] + flat[i + 2] * turned[i + 2]
      if (dot >= limit) turned.fill(0, i, i + 3)
      else for (let k = i; k < i + 3; k++) turned[k] -= flat[k]
    }
    return turned
  })
}

export async function face(doc: Document, whole: Whole, base: Base, person: Person, plan: NeckPlan, indices: Uint32Array, posed: Whole['worn'],
  hair: HairData, level: number, materials: { skin: number; eye: number; hair: (part: 'lashes' | 'beard') => Surface[] }, editable: boolean, mood?: CharacterMood) {
  const { worn, size, head, parts } = whole
  const make = poser(base, person), rest = make()
  const mouth = mouthOf(base, plan, person, { origin: head.origin, size }), jaw = jawMoves(base)
  const sides = person.traits?.sides, asked = mood ? yielding(expressionOf(mood.name, mood.strength, sides), sides) : {}
  const lids = mood && (MOODS[mood.name] as Mood).lids
  if (lids && mood) {
    const open = (Math.max(...head.lashes[0].map(p => p[1])) - head.eyes[0][1]) * 1000 / size
    asked.eyes_closed_l = asked.eyes_closed_r = lidFall(lids * mood.strength, open, mouth.lids)
  }
  if (asked.brow_lowerer_l) asked.brow_lowerer_l *= mouth.brows[0]
  if (asked.brow_lowerer_r) asked.brow_lowerer_r *= mouth.brows[1]
  const weights = Object.values(shapes).map(shape => {
    const keys = Object.keys(shape)
    return keys.reduce((s, k) => s + (asked[k] ?? 0), 0) / keys.length
  })
  const expressions = editable ? Object.values(shapes) : [asked]
  const omit = level === 2 && !editable && (!mood || !openLips(base, rest.head.positions, make(asked).head.positions, size))
  const { positions, normals } = posed
  mouth.lining.at.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[3 * v + k] += mouth.lining.by[3 * i + k] })
  const partsOfFace: Surface[] = []
  function add(s: Surface, targets: Float32Array[]) {
    if (editable) s.targets = targets
    else if (mood) {
      s.positions = s.positions.map((p, i) => p + targets[0][i])
      if (s === skin) {
        // Keep the rounded lower lip and joined neck even when the exported mesh is reduced.
        const flat = vertexNormals(positions, plan.indices), turned = vertexNormals(s.positions, plan.indices)
        s.normals = normals.map((n, i) => n + (turned[i] - flat[i]))
      } else if (!s.normals) s.normals = vertexNormals(s.positions, s.indices)
    }
    partsOfFace.push(s)
  }
  const change = (move: Expression) => {
    const p = make(move).head.positions, delta = new Float32Array(positions.length)
    plan.own.forEach((v, i) => {
      for (let k = 0; k < 3; k++) delta[(plan.cut.length + i) * 3 + k] = size * (p[v * 3 + k] - rest.head.positions[v * 3 + k])
    })
    return delta
  }
  const deltas = expressions.map(change)
  const skinIndex = plan.skinIndex.slice(), skinWeight = plan.skinWeight.slice()
  // The jaw can also be turned by a skeleton-only player. Its share follows the head's own jaw drop.
  const drop = editable ? deltas[names.indexOf('jawOpen')] : change(shapes.jawOpen)
  for (let v = 0; v < positions.length / 3; v++) {
    const share = smoothstep(0.002, 0.024, -drop[3 * v + 1])
    if (share && skinIndex[4 * v] === bone('head') && skinWeight[4 * v] === 1) {
      skinIndex[4 * v + 1] = bone('jaw')
      skinWeight[4 * v + 1] = share
      skinWeight[4 * v] = 1 - share
    }
  }
  const skin: Surface = { positions, indices, normals, skinIndex, skinWeight, material: materials.skin, ...skinPaint(whole.paint.head, positions, head.origin) }
  if (editable) skin.normalTargets = expressionNormals(positions, plan.indices, deltas)
  const brow = await brows(doc, hair, head.origin, skin, level)
  add(skin, deltas)
  if (brow) {
    brow.normals = skin.normals
    add(brow, deltas)
  }
  // Keep the face continuous at the lip edge but suppress light reflected inside the cheeks.
  const inside = new Set(mouth.lining.at), lining: number[] = [], outside: number[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    const row = +inside.has(a) + +inside.has(b) + +inside.has(c) >= 2 ? lining : outside
    row.push(a, b, c)
  }
  skin.indices = Uint32Array.from(outside)
  if (!omit && lining.length) partsOfFace.push({
    ...skin, indices: Uint32Array.from(lining), color: undefined, uv: undefined,
    material: doc.material('Lining', 1, [0.065, 0.009, 0.007], undefined, { specular: 0 }),
  })
  for (const part of omit ? [] : INNER) {
    const { positions, indices: full } = mouth.parts[part]
    const indices = level ? thinMouth(positions, full) : full
    const flesh = part === 'gums' || part === 'tongue'
    const color = part === 'tongue' ? [0.27, 0.068, 0.055] : flesh ? [0.4, 0.135, 0.12] : [0.66, 0.6, 0.49]
    const shade = positions.map((_, i) => {
      const p = i - i % 3, depth = head.landmarks.sto[2] - positions[p + 2], side = Math.abs(positions[p])
      return (flesh ? 0.31 : 0.035) + (flesh ? 0.69 : 0.965) * smoothstep(0.025, 0.002, depth) * smoothstep(0.035, 0.012, side)
    })
    const bind = rigid(positions.length / 3, 'head')
    for (let i = 0; i < positions.length; i += 3) if (jaw[part][i + 1] < -0.001) bind.skinIndex[i / 3 * 4] = bone('jaw')
    const targets = expressions.map(move => {
      if (move.tongue_out && part === 'tongue') return make(move).parts.tongue.positions.map((p, i) => (p - rest.parts.tongue.positions[i]) * size)
      return jaw[part].map((d, i) => {
        const lower = bind.skinIndex[Math.floor(i / 3) * 4] === bone('jaw')
        const slide = i % 3 === 0 ? (move.jaw_sideways_left ?? 0) - (move.jaw_sideways_right ?? 0) : i % 3 === 2 ? move.jaw_thrust ?? 0 : 0
        return size * (d * (move.jaw_drop ?? 0) + (lower ? 0.006 * slide : 0))
      })
    })
    add({ positions, indices, ...bind, color: shade, material: doc.material(part, flesh ? 0.95 : 0.73, color, undefined, { specular: flesh ? 0 : 0.3 }) }, targets)
  }
  const eye = parts.cornea, bind = rigid(eye.positions.length / 3, 'eye_l'), uv = new Float32Array(eye.positions.length / 3 * 2)
  const targets = expressions.map(() => new Float32Array(eye.positions.length))
  for (let i = 0; i < eye.positions.length; i += 3) {
    const left = eye.positions[i] > 0, side = left ? 'l' : 'r', centre = head.eyes[left ? 0 : 1]
    const local = sub([eye.positions[i], eye.positions[i + 1], eye.positions[i + 2]], centre)
    bind.skinIndex[i / 3 * 4] = bone('eye_' + side)
    uv.set([0.5 + local[0] / (0.03 * size), 0.5 - local[1] / (0.03 * size)], i / 3 * 2)
    expressions.forEach((move, j) => {
      // The globe slides behind the lid during a blink, even when just one eye shuts.
      if (editable && move['eyes_closed_' + side]) targets[j][i + 2] = -0.0016 * size
      const yaw = (move['eyes_look_left_' + side] ?? 0) - (move['eyes_look_right_' + side] ?? 0)
      const pitch = (move['eyes_look_down_' + side] ?? 0) - (move['eyes_look_up_' + side] ?? 0)
      if (yaw || pitch) targets[j].set(sub(rotate(yaw ? ry(yaw * Math.PI / 6) : rx(pitch * Math.PI / 7.2), local), local), i)
    })
  }
  add({ ...eye, ...bind, uv, material: materials.eye }, targets)
  for (const part of ['lashes', 'beard'] as const) {
    if ((omit && part === 'lashes') || !hair.parts[part].indices.length) continue
    const targets = deltas.map(attach(worn.positions, hair, part, skin))
    if (editable && part === 'lashes') {
      // Tracking the roots alone keeps the tips pointing up. The page grows
      // the same ribbons on the closed lids, in the same order as at rest.
      const rest = hair.parts.lashes.positions, shut = lidMoves(base, plan, person, whole).lashes[0].positions
      for (const left of [true, false]) {
        const target = targets[names.indexOf(left ? 'eyeBlinkLeft' : 'eyeBlinkRight')]
        for (let i = 0; i < rest.length; i += 3) {
          const sameEye = (rest[i] > 0) === left
          for (let k = i; k < i + 3; k++) target[k] = sameEye ? shut[k] - rest[k] : 0
        }
      }
    }
    for (const layer of materials.hair(part)) add(layer, targets)
  }
  doc.mesh('face', partsOfFace, editable ? names : undefined, weights)
}
