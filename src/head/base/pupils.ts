/** How much of the pupils is seen past lids, the fold over them and the brow, and how far a brow may come down before that skin covers them. */
import { turned, unturned, type Look } from '../gaze.ts'
import type { V3 } from '../math.ts'
import { expressionOf, MOODS, type Mood, type MoodName } from '../moods.ts'
import { LID_REACH, LIDS, type Base, type Built, type Expression } from './face.ts'

/** Millimetres: half a pupil as the cornea shows it, how finely it is looked at, and how far away skin may still come to lie in front of it. */
const HALF = 1.95, GRAIN = 0.15, ROUND = 26
/** Degrees: whoever stands holds the head this much lower than a camera at the height of the face, and eyes with nothing to look at rest a little under it. Read on our page. */
const LEANS = 3.8, LOW = 0.7
/** Millimetres from the middle of the eyeball to the iris. */
const FAR = 13.1
const DEG = 180 / Math.PI

const dots: V3[] = []
for (let y = -HALF; y <= HALF; y += GRAIN) for (let x = -HALF; x <= HALF; x += GRAIN) if (x * x + y * y <= HALF * HALF) dots.push([x, y, 0])

/** Where the eyes go and where the camera is, seen from the head of somebody who stands there and feels this. */
export function facing({ head, gaze }: Pick<Mood, 'head' | 'gaze'>): { towards: V3; view: V3; eye: { yaw: number; pitch: number } } {
  const held: Look['head'] = { yaw: head?.yaw ?? 0, pitch: (head?.pitch ?? 0) - LEANS, roll: head?.roll ?? 0 }, towards = unturned(turned([0, 0, 1], { yaw: gaze?.yaw ?? 0, pitch: (gaze?.pitch ?? 0) - LOW }), held)
  return { towards, view: unturned([0, 0, 1], held), eye: { yaw: Math.atan2(towards[0], towards[2]) * DEG, pitch: Math.atan2(towards[1], Math.hypot(towards[0], towards[2])) * DEG } }
}

/** The triangles of a skin round each eye: the only ones that ever come to lie in front of it. `mm` is a millimetre of this head. */
export function around(positions: ArrayLike<number>, indices: ArrayLike<number>, eyes: readonly V3[], mm = 0.001): Uint32Array[] {
  return eyes.map((eye) => {
    const own: number[] = []
    for (let t = 0; t < indices.length; t += 3) { const v = indices[t] * 3; if (Math.hypot(positions[v] - eye[0], positions[v + 1] - eye[1], positions[v + 2] - eye[2]) < ROUND * mm) own.push(indices[t], indices[t + 1], indices[t + 2]) }
    return Uint32Array.from(own)
  })
}

/** The share of a pupil that a camera sees, 0 to 1. `faces` are the triangles round this eye. */
export function pupil(positions: ArrayLike<number>, faces: Uint32Array, eye: V3, { towards, view }: Pick<ReturnType<typeof facing>, 'towards' | 'view'>, mm = 0.001): number {
  const long = Math.hypot(view[0], view[2]), right: V3 = [view[2] / long, 0, -view[0] / long], up: V3 = [view[1] * right[2] - view[2] * right[1], view[2] * right[0] - view[0] * right[2], view[0] * right[1] - view[1] * right[0]]
  const x0 = eye[0] + towards[0] * FAR * mm, y0 = eye[1] + towards[1] * FAR * mm, z0 = eye[2] + towards[2] * FAR * mm, hid = new Uint8Array(dots.length)
  const flat = (v: number): V3 => { const x = (positions[v * 3] - x0) / mm, y = (positions[v * 3 + 1] - y0) / mm, z = (positions[v * 3 + 2] - z0) / mm; return [right[0] * x + right[1] * y + right[2] * z, up[0] * x + up[1] * y + up[2] * z, view[0] * x + view[1] * y + view[2] * z] }
  for (let t = 0; t < faces.length; t += 3) {
    const a = flat(faces[t]), b = flat(faces[t + 1]), c = flat(faces[t + 2])
    if (Math.max(a[2], b[2], c[2]) < 0 || Math.min(a[0], b[0], c[0]) > HALF || Math.max(a[0], b[0], c[0]) < -HALF || Math.min(a[1], b[1], c[1]) > HALF || Math.max(a[1], b[1], c[1]) < -HALF) continue
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (area) dots.forEach(([x, y], n) => {
      const u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area
      if (u >= 0 && v >= 0 && u + v <= 1 && u * a[2] + v * b[2] + (1 - u - v) * c[2] > 0) hid[n] = 1
    })
  }
  return 1 - hid.reduce((sum, one) => sum + one, 0) / dots.length
}

/** The farthest a brow goes up instead, as a share of its way down: only where hardly any of the pupil shows at rest. */
const UP = 0.6
/** How much of its way down each brow goes, left first: all of it where the skin under it leaves as much of the pupil as the expression `keeps`, and less under a heavy lid, or worry and doubt look like sleep. */
export function browsOf(base: Base, make: (expression?: Expression) => Built): [number, number] {
  // the lids go with the eyes, which look at whoever is there while the head is held for an expression
  const posed = (told: Mood, moves: Expression) => { const way = facing(told), out = { ...moves }, up = way.eye.pitch / LID_REACH.up; for (const [lid, by] of Object.entries(LIDS.up)) out[lid] = (out[lid] ?? 0) + up * by; return { way, head: make(out).head } }
  const rest = posed({}, {}), { eyes } = rest.head, now = new Float32Array(rest.head.positions.length), faces = around(rest.head.positions, base.surfaces.skin.indices, eyes), goes: [number, number] = [1, 1]
  const shown = eyes.map((eye, i) => pupil(rest.head.positions, faces[i], eye, rest.way))
  for (const [name, told] of Object.entries(MOODS) as [MoodName, Mood][]) {
    const moves = expressionOf(name), sides = ['l', 'r'].map((side) => `brow_lowerer_${side}`)
    if (!told.keeps) continue
    const { way, head: { positions: low } } = posed(told, moves), { head: { positions: high } } = posed(told, { ...moves, [sides[0]]: 0, [sides[1]]: 0 })
    sides.forEach((side, eye) => {
      if (!moves[side]) return
      const sees = (much: number) => { for (let i = 0; i < now.length; i++) now[i] = high[i] + much * (low[i] - high[i]); return pupil(now, faces[eye], eyes[eye], way) >= told.keeps! * shown[eye] }
      if (sees(goes[eye])) return
      let from = -UP, to = goes[eye]
      for (let step = 0; step < 7; step++) { const half = (from + to) / 2; if (sees(half)) from = half; else to = half }
      goes[eye] = from
    })
  }
  return goes
}
