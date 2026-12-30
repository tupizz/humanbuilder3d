/**
 * How two hands have a box: by its sides when it is light, from below when it is heavy, where the lower edges lie across the palms.
 * Nobody we may use was recorded from near enough to see their hands, so all of it is our choice, tried on the skin of five people.
 */
import type { Vec3 } from '../../person/vec.ts'
import { clamp, mix } from '../../person/person.ts'
import { deg, gentle, type Side } from './legs.ts'

/** from this share of the own weight on a box is borne from below */
const HEAVY = 0.1
/** How the left hand has it: `under`, how far it looks up from below the side, and `ahead`, how far its fingers point ahead and not down or in, degrees; `off`, the
 *  middle of the palm from the lower edge, and `front`, how far it is before the middle of the box, metres and palms. */
export interface Clasp { under: number; ahead: number; off: number; front: number; elbow: Vec3 }
export const BELOW: Clasp = { under: 40, ahead: 48, off: 0.03, front: 0, elbow: [0.7, 0.55, 0.5] }
/** The fingers bent round the lower edge and the palm on the side: how a hand gets below a box that is tipped on the floor, and has it while it hangs on long arms. */
const HOOKED = { under: 12, ahead: 30, off: 0.38, elbow: [0.7, 0.4, 0.5] as Vec3 }
/** Where along a heavy box the hands are, of its depth from its middle: as near to the middle as long arms get without going through its rear edges, or `CORNERS` palms
 *  before the rear corners for whoever has no better way: the shortest arms need the last of them. They stay there until it is put down. */
const PLACES = [-0.1, -1 / 6, -0.21, -0.25, -0.29, -0.33], CORNERS = [0.45, 0.25]
/** Whoever took it further back than `far` moves one hand and then the other to where long arms could not go, once it lies against the belly: when each goes, seconds, and how far
 *  it comes off the box on its way, metres. Our choice. */
export const SHIFTS = { far: -0.17, to: PLACES[0], l: [-0.3, 0.6], r: [0.4, 0.6], off: 0.018, all: 1.05 } as const
/** `t` seconds after the body has come to rest with it, which it is a little after the box lies there: where along it that hand is, and how far off. */
export function shifted(place: number, side: Side, t: number, to: number): { place: number; off: number } {
  const u = place === to ? 0 : clamp((t - SHIFTS[side][0]) / SHIFTS[side][1], 0, 1)
  return { place: mix(place, to, gentle(u)), off: SHIFTS.off * Math.sin(Math.PI * u) ** 2 }
}
export const placesOf = (depth: number, palm: number): number[] => { const last = CORNERS.map((c) => Math.min(0, (c * palm) / depth - 0.5)); return [...PLACES.filter((v) => v > last[0] + 0.02), ...last] }
/** where the last bones of the fingers go round the front edge of a small box, palms before that edge; a large one is held in the middle */
const EDGE = 0.46

/** how far the wrist is from the shoulder with a heavy box, of the arm, with shoulders as high as those of somebody who reaches ahead: it hangs on arms that bend by some 35 degrees, its lower edge at the hips */
export const HANGS = 0.95
export const heavy = (mass: number, weight: number) => mass / weight >= HEAVY
/** how high on the sides of a box hands have it, metres */
export const gripOf = (h: number) => Math.min(0.78 * h, 0.28)

/** By the sides, `grip` over the lower edge: fingers down where the arm hangs, ahead where the elbow is bent, `up` of the way. */
export function sides(box: Vec3, palm: number, grip: number, up: number): Clasp {
  return { under: 0, ahead: mix(38, 62, up), off: grip / palm, front: Math.max(0, Math.min(0.5, box[2] / 2 / palm - EDGE)), elbow: [0.45, 0.6, 0.7] }
}
function between(a: Clasp, b: Clasp, k: number): Clasp {
  const of = (n: 'under' | 'ahead' | 'off' | 'front') => mix(a[n], b[n], k)
  return { under: of('under'), ahead: of('ahead'), off: of('off'), front: of('front'), elbow: a.elbow.map((v, i) => mix(v, b.elbow[i], k)) as Vec3 }
}
/** `share` of the way from the side to the fingers round the lower edge, and `up` of the way from there to the edge across the palm, as the arms bend. */
export function below(from: Clasp, box: Vec3, palm: number, share: number, up: number, place = PLACES[0]): Clasp {
  const front = (place * box[2]) / palm
  return between(between(from, { ...HOOKED, front }, gentle(share)), { ...BELOW, front }, gentle(up) * (share < 1 ? 0 : 1))
}

/** How somebody gets their hands below a box: it is tipped, one hand goes under the edge that is up, it is tipped the other way, and the other hand goes. In seconds and
 *  metres, our choice: `edge`, how high an edge comes; `rests`, how high the one stays that lies on fingers; when each edge is up, and when each hand goes. */
export const ROCKS = { edge: 0.055, rests: 0.03, left: [0, 0.34], sinks: [0.62, 0.3], right: [0.72, 0.34], l: [0.24, 0.34], r: [0.96, 0.34], all: 1.34 } as const
/** a plank on its edge tips no further than this, and its edges come up by so much less */
const TIPS = Math.sin(25 * deg), rocks = (wide: number) => Math.min(1, (TIPS * wide) / ROCKS.edge)
const during = (t: number, [from, long]: readonly [number, number]) => gentle((t - from) / long)
/** `t` seconds after the hands are there: how high the left and the right edge are, and how far each hand has gone. */
export const tipped = (t: number, wide: number) => ({ edge: { l: rocks(wide) * (ROCKS.edge * during(t, ROCKS.left) - (ROCKS.edge - ROCKS.rests) * during(t, ROCKS.sinks)), r: rocks(wide) * ROCKS.edge * during(t, ROCKS.right) }, under: { l: clamp((t - ROCKS.l[0]) / ROCKS.l[1], 0, 1), r: clamp((t - ROCKS.r[0]) / ROCKS.r[1], 0, 1) } })

/** Where that puts a hand, from the middle of the box, for somebody who faces +z: the palm, what it looks away from, its fingers and its wrist. */
export function handOn(box: Vec3, palm: number, side: Side, c: Clasp, away = 0): { palm: Vec3; out: Vec3; along: Vec3; wrist: Vec3 } {
  const g = side === 'l' ? 1 : -1, a = c.under * deg, b = c.ahead * deg, down: Vec3 = [-g * Math.sin(a), -Math.cos(a), 0], out: Vec3 = [g * Math.cos(a), -Math.sin(a), 0]
  const along: Vec3 = [down[0] * Math.cos(b), down[1] * Math.cos(b), Math.sin(b)], at = [(g * box[0]) / 2, -box[1] / 2, c.front * palm].map((v, k) => v - down[k] * c.off * palm + out[k] * away) as Vec3
  return { palm: at, out, along, wrist: at.map((v, k) => v + palm * (0.36 * out[k] - 0.62 * along[k])) as Vec3 }
}
