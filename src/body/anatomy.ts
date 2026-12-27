/**
 * The body as bones' frames, muscles with an origin, an insertion and a belly, and fat that varies by region.
 * Everything is placed from the joints, so a posed skeleton moves its own anatomy.
 */
import type { Joints, Measures } from '../person/measure.ts'
import { clamp, type Person } from '../person/person.ts'
import { add, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { armRings, legRings, limbFrame, mirrorX, trunkLevels, type Group, type Side } from './cage.ts'
import { blend, column, ellipsoid, limb, strand, type Part, type Sdf } from './field.ts'

export interface Build {
  /** muscle above (positive) or below the usual for the sex, about one unit per standard deviation */
  muscle: number
  /** fat above the usual for a lean adult of the sex, as a share of body mass */
  fat: number
  /** blending width of muscles: wider means the fat hides them */
  soft: number
  female: number
  belly: number
  low: number
}

export function composition(person: Person): Build {
  const female = 1 - person.sex
  const muscle = clamp((person.muscle - (16.3 + 3.7 * person.sex)) / (1.4 + 0.4 * person.sex), -2, 2.6)
  const fat = clamp(person.fat - (0.2 - 0.07 * person.sex), -0.1, 0.32)
  const soft = 0.014 + 0.13 * Math.max(0, fat) + 0.012 * female
  return { muscle, fat, soft, female, belly: Math.max(0, fat) * (0.45 + person.fatPattern), low: Math.max(0, fat) * (1.45 - person.fatPattern) }
}

function trunk(person: Person, m: Measures, j: Joints): Sdf {
  const s = m.stature / 1.7
  const c = composition(person)
  const h = m.heights
  const levels = trunkLevels(m)
  const chest = m.breadth.chest / 2, waist = m.breadth.waist / 2
  const at = (name: string) => levels.find((l) => l.name === name)!
  const top = at('holeTop')
  // where the back and front of the core are at a height
  const surface = (y: number, key: 'front' | 'back') => {
    let i = 1
    while (i < levels.length - 1 && levels[i].y < y) i++
    const t = clamp((y - levels[i - 1].y) / (levels[i].y - levels[i - 1].y), 0, 1)
    return levels[i - 1][key] + (levels[i][key] - levels[i - 1][key]) * t
  }
  const neckTop = h.cervicale + 0.045 * s
  const core = column([
    { ...levels[0], y: levels[0].y - 0.015 * s, a: levels[0].a * 0.9, front: levels[0].front * 0.92, back: levels[0].back * 0.82 },
    ...levels.map((l) => {
      const slim = l.name === 'buttock' || l.name === 'hip' ? 0.86 : 0.965
      return { ...l, a: l.a * 0.98, front: l.front * 0.97, back: l.back * slim }
    }),
    { y: top.y + 0.03 * s, a: top.a * 0.6, front: top.front, back: top.back * 0.9, e: 2.2 },
    { y: neckTop, a: m.girth.neck / (2 * Math.PI) * 0.94, front: 0.062 * s, back: -0.042 * s, e: 2 },
  ])
  const parts: Part[] = [{ f: core, k: 0.01 }]
  const soft = c.soft
  const bulk = 1 + 0.16 * c.muscle

  // neck muscles from behind the ear to the breastbone
  for (const side of [1, -1]) {
    parts.push({ f: strand([[0.04 * side * s, neckTop - 0.018 * s, -0.004 * s], [0.028 * side * s, h.cervicale - 0.02 * s, 0.022 * s], [0.012 * side * s, h.suprasternale, surface(h.suprasternale, 'front') - 0.008 * s]], [0.012 * s, 0.012 * s * bulk, 0.008 * s]), k: soft })
  }
  for (const side of [1, -1]) {
    const x = (v: number) => v * side * s
    const acromion: Vec3 = [side * (j.shoulder[0] + 0.004 * s), top.y - 0.004 * s, j.shoulder[2] - 0.012 * s]
    // trapezius: skull and spine to the tip of the shoulder
    parts.push({ f: strand([[x(0.026), h.cervicale - 0.008 * s, -0.036 * s], [side * j.shoulder[0] * 0.5, top.y + 0.002 * s + 0.006 * c.muscle * s, -0.045 * s], acromion], [0.018 * s * bulk, 0.028 * s * bulk, 0.016 * s], [0, 0, 1], 0.8), k: soft + 0.015 })
    // collarbone
    parts.push({ f: strand([[x(0.014), h.suprasternale - 0.002 * s, surface(h.suprasternale, 'front') - 0.006 * s], [x(0.075), h.suprasternale + 0.012 * s, surface(top.y - 0.02 * s, 'front') - 0.004 * s], [side * j.shoulder[0] * 0.92, top.y - 0.002 * s, j.shoulder[2] + 0.012 * s]], [0.0085 * s, 0.007 * s, 0.008 * s]), k: 0.012 + soft * 0.5 })
    // pectoralis: breastbone and collarbone to the upper arm
    const front = surface(h.chest, 'front')
    parts.push({ f: ellipsoid([x(0.072), h.chest + 0.042 * s, front - 0.03 * s], [0.09 * s, 0.062 * s, (0.015 + 0.006 * c.muscle + 0.016 * Math.max(0, c.fat) * person.sex) * s], [-0.18 * side, 1, 0.12]), k: soft + 0.006 })
    if (c.female > 0.05) {
      const size = c.female * (0.8 + 2.2 * Math.max(0, c.fat + 0.03))
      parts.push({ f: ellipsoid([x(0.072), h.chest - 0.008 * s - 0.03 * Math.max(0, c.fat) * s, front - 0.014 * s], [0.054 * s * (0.6 + 0.4 * size), 0.05 * s * (0.6 + 0.4 * size), 0.034 * s * size], [0, 1, 0.25], [1, 0, -0.35 * side]), k: 0.024 })
    }
    parts.push({ f: strand([[x(0.03), h.chest + 0.085 * s, front - 0.03 * s], [side * chest * 0.95, h.axilla + 0.02 * s, 0.035 * s], [side * (j.shoulder[0] + 0.02 * s), j.shoulder[1] - 0.06 * s, 0.02 * s]], [0.016 * s, 0.022 * s * bulk, 0.015 * s], [0, 0.3, 1], 0.7), k: soft + 0.008 })
    // shoulder blade
    parts.push({ f: ellipsoid([x(0.085), h.axilla + 0.03 * s, surface(h.axilla, 'back') + 0.016 * s], [0.05 * s, 0.072 * s, (0.018 + 0.004 * c.muscle) * s], [0.28 * side, 1, 0.1], [1, 0, 0.35 * side]), k: soft + 0.008 })
    // latissimus: lower back to the armpit
    parts.push({ f: strand([[x(0.045), h.waist + 0.085 * s, surface(h.waist + 0.085 * s, 'back') + 0.036 * s], [side * chest * 0.74, h.chest - 0.012 * s, -0.062 * s], [side * (j.shoulder[0] - 0.012 * s), j.shoulder[1] - 0.075 * s, -0.03 * s]], [0.022 * s, (0.04 + 0.008 * c.muscle) * s, 0.022 * s], [side * 0.6, 0, -1], 0.62), k: soft + 0.012 })
    // the columns beside the spine
    const loin = h.iliocristale
    parts.push({ f: strand([[x(0.038), loin - 0.02 * s, surface(loin, 'back') + 0.019 * s], [x(0.04), h.waist + 0.07 * s, surface(h.waist + 0.07 * s, 'back') + 0.017 * s], [x(0.032), h.chest + 0.02 * s, surface(h.chest, 'back') + 0.021 * s]], [0.017 * s, 0.019 * s * bulk, 0.01 * s]), k: soft + 0.022 })
    // gluteus: the back of the pelvis to the thigh
    const seat = surface(h.buttock, 'back')
    parts.push({ f: ellipsoid([x(0.066), h.buttock + 0.008 * s, seat + 0.073 * s - 0.008 * c.low * s], [0.073 * s * (1 + 0.3 * c.low), 0.088 * s, (0.063 + 0.045 * c.low) * s], [0.22 * side, 1, -0.2], [1, -0.12 * side, 0.45 * side]), k: 0.022 + soft * 0.6 })
    // saddle and flank fat
    if (c.low > 0.02) parts.push({ f: ellipsoid([side * (m.breadth.hip / 2 - 0.035 * s), h.trochanter - 0.03 * s, -0.02 * s], [(0.028 + 0.055 * c.low) * s, 0.12 * s, (0.05 + 0.08 * c.low) * s]), k: 0.07 })
    if (c.belly > 0.04) parts.push({ f: ellipsoid([side * waist * 0.66, h.iliocristale + 0.016 * s, -0.022 * s], [(0.022 + 0.11 * c.belly) * s, 0.062 * s, (0.05 + 0.14 * c.belly) * s], [0, 1, 0.2], [1, 0.25 * side, 0]), k: 0.045 })
    // lean, built people: the front of the belly in blocks, the ribs' edge
    const define = clamp((0.1 - c.fat) * 8, 0, 1) * clamp(0.4 + c.muscle * 0.6, 0, 1)
    if (define > 0.05) {
      for (const [dy, r] of [[0.092, 1], [0.052, 1], [0.012, 0.95]] as const) {
        const y = h.waist + dy * s
        parts.push({ f: ellipsoid([x(0.03), y, surface(y, 'front') - 0.012 * s], [0.026 * s * r, 0.02 * s, 0.013 * s * define]), k: 0.016 })
      }
    }
  }
  // belly fat hangs lower as it grows
  if (c.belly > 0.025) {
    const y = h.waist - (0.02 + 0.14 * c.belly) * s
    parts.push({ f: ellipsoid([0, y, surface(y, 'front') - (0.07 - 0.02 * c.belly) * s], [(0.085 + 0.2 * c.belly) * s, (0.085 + 0.14 * c.belly) * s, (0.05 + 0.26 * c.belly) * s], [0, 1, 0.12]), k: 0.042 })
    // the fold under a hanging belly
    if (c.belly > 0.19) {
      const fold = y - (0.075 + 0.12 * c.belly) * s
      parts.push({ f: strand([[-0.11 * s, fold + 0.03 * s, surface(fold, 'front') + 0.01 * s], [0, fold - 0.006 * s, surface(fold, 'front') + 0.035 * s], [0.11 * s, fold + 0.03 * s, surface(fold, 'front') + 0.01 * s]], [0.004 * s, 0.012 * s, 0.004 * s]), k: 0.02, carve: true })
    }
  }
  // grooves: spine, cleft of the buttocks, navel, breastbone
  parts.push({ f: strand([[0, h.iliocristale - 0.03 * s, surface(h.iliocristale, 'back') - 0.004 * s], [0, h.waist + 0.08 * s, surface(h.waist + 0.08 * s, 'back') - 0.007 * s], [0, h.chest + 0.04 * s, surface(h.chest, 'back') - 0.006 * s], [0, h.cervicale - 0.04 * s, surface(top.y, 'back') - 0.016 * s]], [0.008 * s, 0.011 * s, 0.01 * s, 0.005 * s]), k: 0.026, carve: true })
  const seat = surface(h.buttock, 'back')
  parts.push({ f: strand([[0, h.buttock + 0.075 * s, seat - 0.03 * s], [0, h.buttock + 0.01 * s, seat - 0.016 * s], [0, h.crotch + 0.0 * s, seat + 0.008 * s]], [0.006 * s, 0.024 * s, 0.026 * s], [1, 0, 0], 0.45), k: 0.022, carve: true })
  const navelY = h.waist - 0.012 * s - 0.06 * c.belly * s
  const navelZ = surface(navelY, 'front') + (0.004 + 0.13 * c.belly) * s
  parts.push({ f: ellipsoid([0, navelY, navelZ], [0.009 * s, 0.012 * s, (0.011 + 0.015 * c.belly) * s]), k: 0.008, carve: true })
  parts.push({ f: strand([[0, h.chest + 0.07 * s, surface(h.chest + 0.07 * s, 'front') + 0.006 * s], [0, h.chest - 0.02 * s, surface(h.chest, 'front') + 0.005 * s]], [0.008 * s, 0.008 * s]), k: 0.022, carve: true })
  return blend(parts)
}

function armField(person: Person, m: Measures, j: Joints, side: Side): Sdf {
  const s = m.stature / 1.7
  const c = composition(person)
  const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
  const base = limbFrame(flip(j.shoulder), flip(j.elbow), flip(j.wrist), [0, 0, 1])
  const frame = { at: base.at, w: base.w, u: (t: number) => (side === 'r' ? scale(base.u(t), -1) : base.u(t)) }
  const rings = armRings(person, m)
  const upper = (m.girth.biceps * 0.915) / (2 * Math.PI)
  const fore = (m.girth.forearm * 0.93) / (2 * Math.PI)
  const point = (t: number, out: number, front: number) => add(add(frame.at(t), scale(frame.u(t), out)), scale(frame.w(t), front))
  const bulk = 1 + 0.17 * c.muscle
  const axis = normalize(sub(frame.at(1), frame.at(0)))
  const soft = c.soft * 0.8
  const parts: Part[] = [{ f: limb(frame, [{ s: 0.02, a: upper * 0.85, b: upper * 0.9 }, ...rings.map((r) => ({ ...r, a: r.a * 0.95, b: r.b * 0.95 }))]), k: 0.01 }]
  parts.push({ f: ellipsoid(point(0.17, upper * 0.3, 0), [upper * 0.86 * bulk, upper * 1.9, upper * 1.08 * bulk], scale(axis, -1), frame.u(0.2)), k: soft + 0.006 })
  parts.push({ f: strand([point(0.3, 0, upper * 0.25), point(0.62, 0, upper * 0.48), point(0.92, 0, upper * 0.2)], [upper * 0.35, upper * 0.66 * bulk, upper * 0.2]), k: soft })
  parts.push({ f: strand([point(0.2, -upper * 0.1, -upper * 0.3), point(0.5, upper * 0.05, -upper * 0.46), point(0.96, 0, -upper * 0.3)], [upper * 0.45, upper * 0.66 * bulk, upper * 0.2]), k: soft })
  parts.push({ f: strand([point(0.84, fore * 0.45, fore * 0.25), point(1.22, fore * 0.22, fore * 0.42), point(1.72, fore * 0.05, fore * 0.35)], [fore * 0.34, fore * 0.64 * bulk, fore * 0.14]), k: soft })
  parts.push({ f: strand([point(0.95, -fore * 0.35, -fore * 0.2), point(1.25, -fore * 0.3, -fore * 0.15), point(1.7, -fore * 0.1, -fore * 0.1)], [fore * 0.4, fore * 0.62 * bulk, fore * 0.16]), k: soft })
  // the point of the elbow and the outer wrist bone
  parts.push({ f: ellipsoid(point(1.0, 0, -upper * 0.7), [0.012 * s, 0.017 * s, 0.012 * s], axis), k: 0.012 + soft * 0.5 })
  parts.push({ f: ellipsoid(point(1.95, -0.005 * s, -m.girth.wrist / 7), [0.0075 * s, 0.011 * s, 0.008 * s], axis), k: 0.008 })
  return blend(parts)
}

function legField(person: Person, m: Measures, j: Joints, side: Side): Sdf {
  const s = m.stature / 1.7
  const c = composition(person)
  const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
  const base = limbFrame(flip(j.hip), flip(j.knee), flip(j.ankle), [0, 0, 1])
  const frame = { at: base.at, w: base.w, u: (t: number) => (side === 'r' ? base.u(t) : scale(base.u(t), -1)) }
  // here `u` is the outer side of either leg and `w` the front
  const out = frame.u(0.5)[0] * (side === 'r' ? -1 : 1) > 0 ? 1 : -1
  const lateral = (t: number) => scale(frame.u(t), out)
  const point = (t: number, side_: number, front: number) => add(add(frame.at(t), scale(lateral(t), side_)), scale(frame.w(t), front))
  const thigh = m.girth.thigh / (2 * Math.PI)
  const low = m.girth.lowerThigh / (2 * Math.PI)
  const calf = m.girth.calf / (2 * Math.PI)
  const ankle = m.girth.ankle / (2 * Math.PI)
  const knee = low * 0.9 + 0.012 * person.fat
  const bulk = 1 + 0.07 * c.muscle
  const soft = c.soft
  const axis = normalize(sub(frame.at(1), frame.at(0)))
  const rings = legRings(person, m).map((r) => ({ s: r.s, a: r.b * 0.95, b: r.a * 0.95 }))
  const parts: Part[] = [{ f: limb(frame, [{ s: -0.05, a: thigh * 0.9, b: thigh * 0.9 }, ...rings, { s: 2.04, a: ankle, b: ankle }]), k: 0.01 }]
  const lean = (p: Part[]) => parts.push(...p)
  lean([
    { f: strand([point(0.05, thigh * 0.2, thigh * 0.35), point(0.45, thigh * 0.08, thigh * 0.5), point(0.88, 0, knee * 0.4)], [thigh * 0.3, thigh * 0.56 * bulk, thigh * 0.18]), k: soft + 0.004 },
    { f: strand([point(0.15, thigh * 0.5, 0), point(0.56, thigh * 0.36, thigh * 0.12), point(0.93, knee * 0.55, knee * 0.2)], [thigh * 0.3, thigh * 0.55 * bulk, knee * 0.22]), k: soft + 0.004 },
    { f: ellipsoid(point(0.85, -low * 0.46, low * 0.34), [low * 0.55 * bulk, low * 1.25, low * 0.58 * bulk], add(axis, scale(lateral(0.8), -0.25))), k: soft },
    { f: strand([point(0.06, -thigh * 0.05, -thigh * 0.3), point(0.5, 0, -thigh * 0.42), point(0.95, 0, -knee * 0.3)], [thigh * 0.45, thigh * 0.57 * bulk, knee * 0.35]), k: soft + 0.006 },
    { f: strand([point(0.08, -thigh * 0.42, 0), point(0.34, -thigh * 0.48, -thigh * 0.04), point(0.8, -low * 0.3, 0)], [thigh * 0.45, thigh * 0.5 * (1 + 0.4 * c.low), low * 0.3]), k: soft + 0.012 },
    // calf: two heads, the inner one longer
    { f: strand([point(0.96, -calf * 0.3, -calf * 0.36), point(1.24, -calf * 0.3, -calf * 0.46), point(1.52, -calf * 0.1, -calf * 0.2)], [calf * 0.34, calf * 0.66 * bulk, calf * 0.2]), k: soft * 0.8 },
    { f: strand([point(0.96, calf * 0.3, -calf * 0.34), point(1.18, calf * 0.34, -calf * 0.38), point(1.43, calf * 0.12, -calf * 0.18)], [calf * 0.33, calf * 0.6 * bulk, calf * 0.18]), k: soft * 0.8 },
    // Achilles tendon
    { f: strand([point(1.5, 0, -calf * 0.38), point(1.8, 0, -ankle * 0.82), point(2.03, 0, -ankle * 0.9)], [ankle * 0.45, ankle * 0.32, ankle * 0.36], frame.u(1.8), 0.75), k: 0.014 + soft * 0.4 },
    // kneecap and the tendon under it
    { f: ellipsoid(point(0.985, 0, knee * 0.76), [0.022 * s, 0.027 * s, 0.012 * s], scale(axis, -1)), k: 0.01 + soft * 0.6 },
    { f: strand([point(1.04, 0, knee * 0.82), point(1.13, 0, knee * 0.76)], [0.01 * s, 0.009 * s]), k: 0.016 },
    // shin bone
    { f: strand([point(1.12, -calf * 0.16, calf * 0.44), point(1.6, -ankle * 0.22, calf * 0.34), point(1.95, -ankle * 0.3, ankle * 0.5)], [0.012 * s, 0.01 * s, 0.01 * s]), k: 0.018 + soft * 0.4 },
  ])
  // hollows beside the kneecap and behind the knee
  parts.push({ f: ellipsoid(point(1.0, 0, -knee * 1.22), [knee * 0.36, knee * 0.9, knee * 0.36], axis), k: 0.022, carve: true })
  for (const hand of [1, -1]) parts.push({ f: ellipsoid(point(1.01, hand * knee * 0.66, knee * 0.86), [0.007 * s, 0.02 * s, 0.008 * s], axis), k: 0.025, carve: true })
  return blend(parts)
}

export type Anatomy = Record<Group, Sdf>

export function anatomy(person: Person, m: Measures, joints: Joints = m.joints): Anatomy {
  return {
    trunk: trunk(person, m, joints),
    arm_l: armField(person, m, joints, 'l'),
    arm_r: armField(person, m, joints, 'r'),
    leg_l: legField(person, m, joints, 'l'),
    leg_r: legField(person, m, joints, 'r'),
  }
}
