/** The movement of the near person, made by the engine on its own body and read on the bones of the far one. */
import { forward, type World } from '../../src/body/pose.ts'
import { grounded } from '../../src/body/poses.ts'
import { bone } from '../../src/body/skeleton.ts'
import type { Clip, Frame } from '../../src/crowd/format.ts'
import { FAR_BONES } from '../../src/crowd/skeleton.ts'
import { atEase } from '../../src/life/ease.ts'
import type { Near } from './near.ts'

/** A checkout whose `src/motion` holds the recorded movement; without one people only stand still. */
const ENGINE = process.env.CROWD_ENGINE
const from = (path: string) => import(new URL(path, `file://${ENGINE}/`).href)
const engine = ENGINE ? { ...(await from('src/motion/solver.ts')), ...(await from('src/motion/analyse.ts')) } : undefined

type Turn = Frame['turn'][number]
type Place = Frame['place'][number]
const ids = FAR_BONES.map(bone)
const frameOf = ({ rotation, position }: World): Frame => ({ turn: ids.map((b) => [...rotation[b]] as Turn), place: ids.map((b) => [...position[b]] as Place) })
const mixed = (a: Frame, b: Frame, t: number): Frame => ({
  turn: a.turn.map((q, i) => {
    const r = b.turn[i], same = q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3] < 0 ? -1 : 1, m = q.map((v, k) => v * (1 - t) + same * r[k] * t), l = Math.hypot(...m)
    return m.map((v) => v / l) as Turn
  }),
  place: a.place.map((p, i) => p.map((v, k) => v + (b.place[i][k] - v) * t) as Place),
})
const moved = (f: Frame, x: number, z: number): Frame => ({ turn: f.turn, place: f.place.map((p) => [p[0] - x, p[1], p[2] - z]) })

/** Finer than any clip, so that a clip may begin between two of its moments. */
const FINE = 240
interface Moment { frame: { world: World; contact: { l: boolean; r: boolean } } }
interface Film { frames: Frame[]; down: Record<'l' | 'r', boolean[]> }
const film = (who: Near, script: { at: number; command: object }[], seconds: number): Film => {
  const moments = engine!.record(engine!.createRig(who.whole.measures), who.person, script, seconds, FINE) as Moment[]
  return { frames: moments.map((m) => frameOf(m.frame.world)), down: { l: moments.map((m) => m.frame.contact.l), r: moments.map((m) => m.frame.contact.r) } }
}
const at = (film: Film, t: number) => { const i = Math.min(film.frames.length - 2, Math.floor(t * FINE)); return mixed(film.frames[i], film.frames[i + 1], t * FINE - i) }
/** From and to, in seconds of the clip, that a foot is on the floor. */
function stands(down: boolean[], start: number, end: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = Math.round(start * FINE); i <= Math.round(end * FINE); i++) if (down[i]) { const t = i / FINE - start; if (out.length && down[i - 1]) out.at(-1)![1] = t; else out.push([t, t]) }
  return out.filter(([a, b]) => b > a).map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)])
}

export type Made = Omit<Clip, 'at'> & { list: Frame[] }
/** A stretch of a film as a loop: what its end has more than its beginning is taken away little by little. */
function looped(name: string, film: Film, start: number, end: number, rate: number): Made {
  const seconds = end - start, frames = Math.max(2, Math.round(seconds * rate)), a = at(film, start), b = at(film, end), metres = b.place[1][2] - a.place[1][2], side = b.place[1][0] - a.place[1][0]
  const list = Array.from({ length: frames }, (_, i) => {
    const t = i / frames, here = moved(at(film, start + t * seconds), a.place[1][0] + side * t, a.place[1][2] + metres * t), over = moved(b, a.place[1][0] + side, a.place[1][2] + metres), home = moved(a, a.place[1][0], a.place[1][2])
    // the way from the end back to the beginning, a share of it at a time
    return { turn: here.turn.map((q, k) => times(partly(over.turn[k], home.turn[k], t), q)), place: here.place.map((p, k) => p.map((v, c) => v + (home.place[k][c] - over.place[k][c]) * t) as Place) }
  })
  return { name, frames, seconds, loops: true, metres, left: stands(film.down.l, start, end), right: stands(film.down.r, start, end), list }
}
const times = (a: Turn, b: Turn): Turn => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
/** A share of the turn that leads from one to the other. */
function partly(one: Turn, two: Turn, share: number): Turn {
  const d = times(two, [-one[0], -one[1], -one[2], one[3]]), s = d[3] < 0 ? -1 : 1, q = [d[0] * s * share, d[1] * s * share, d[2] * s * share, 1 - share + d[3] * s * share], l = Math.hypot(...q)
  return q.map((v) => v / l) as Turn
}
/** The moments when a foot comes down. */
const lands = (down: boolean[], after: number) => down.flatMap((d, i) => (d && !down[i - 1] && i / FINE > after ? [i / FINE] : []))

/** A stride of somebody who walks or runs at a steady speed. */
function gait(name: string, who: Near, command: object, rate: number): Made {
  const shot = film(who, [{ at: 0, command }], 7.2), [start, end] = lands(shot.down.l, 4)
  return looped(name, shot, start, end, rate)
}

export function moves(who: Near, rate = 30): Made[] {
  const { whole, person, rest } = who, still: Made = { name: 'pose', frames: 1, seconds: 0, loops: true, metres: 0, left: [[0, 0]], right: [[0, 0]], list: [frameOf(forward(rest, grounded(whole.measures, atEase(person))))] }
  if (!engine) return [still]
  return [still, gait('walk', who, { action: 'walk' }, rate)]
}
