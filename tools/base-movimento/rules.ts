/** Rule 7 in numbers: what a recorded film of poses does wrong with its feet, joints and speeds. checks.ts and checks-acts.ts use it. */
import { LIMITS } from '../../src/body/joints.ts'
import { inverse, rotate, type Quat } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { intrusion } from '../../src/motion/analyse.ts'
import { sole, type Sole } from '../../src/motion/feet.ts'
import type { Command, Frame } from '../../src/motion/mover.ts'
import type { PersonPatch } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { someone } from './body.ts'
import { performer, type Moving } from './film.ts'

export const WHO: Record<string, PersonPatch> = {
  man: { sex: 1, age: 30, fat: 0.2, height: 1.78 }, small: { sex: 0, age: 25, fat: 0.2, height: 1.5 }, tall: { sex: 1, age: 35, fat: 0.14, height: 2.0 },
  heavy: { sex: 1, age: 45, fat: 0.45, height: 1.72 }, old: { sex: 0, age: 75, fat: 0.33, height: 1.6 },
}
/** Highest turning speed in the recordings (rules.py), degrees a second. The ankle of the run is the upper quarter: its markers glitch. */
export const FASTEST = { hip: 667, knee: 882, ankle: 962, shoulder: 593, elbow: 498 }
export const FASTEST_WALK = { hip: 296, knee: 461, ankle: 474, shoulder: 154, elbow: 229 }
export const JOINTS = ['pelvis', 'spine_03', 'head', ...['l', 'r'].flatMap((s) => ['thigh', 'calf', 'foot', 'upperarm', 'lowerarm', 'hand'].map((n) => `${n}_${s}`))]
export const SIDES = ['l', 'r'] as const, deg = Math.PI / 180

export interface Tick { p: Vec3[]; q: Quat[]; soles: Record<'l' | 'r', Sole>; goal: Record<'l' | 'r', Vec3>; contact: { l: boolean; r: boolean }; angles: Frame['angles']; inside: number; ground: (x: number, z: number) => number }
export type Body = ReturnType<typeof someone>

export function record(kind: 'engine' | 'learned' | Moving, s: Body, script: [number, Command][], seconds: number, fps = 60): Tick[] {
  const m = typeof kind === 'string' ? performer(kind, s, 1) : kind, out: Tick[] = []
  let next = 0
  for (let i = 0; i < seconds * fps; i++) {
    while (next < script.length && script[next][0] <= i / fps + 1e-9) m.command(script[next++][1])
    const f = m.advance(1 / fps)
    out.push(tick(s, f, (x, z) => m.ground(x, z), fps === 60))
  }
  return out
}
export const tick = (s: Body, f: Frame, ground: Tick['ground'], inside = true): Tick => ({ p: f.world.position.map((v) => [...v] as Vec3), q: f.world.rotation.map((v) => [...v] as Quat), soles: { l: sole(s.rig, f.world, 'l'), r: sole(s.rig, f.world, 'r') },
      goal: { l: [...f.feet.l.ankle], r: [...f.feet.r.ankle] }, contact: { ...f.contact }, angles: structuredClone(f.angles), inside: inside ? intrusion(s.rig, f).depth : 0, ground })
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n] }
const angle = (a: Vec3, b: Vec3) => { const u = unit(a), v = unit(b); return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) / deg }

/** Each joint as directions in the frame of its parent (ball) or as the angle between its two bones (hinge). */
export function joints(t: Tick): Record<string, Vec3 | number> {
  const at = (n: string) => t.p[bone(n)], out: Record<string, Vec3 | number> = {}
  for (const s of SIDES) {
    const thigh = sub(at(`calf_${s}`), at(`thigh_${s}`)), shin = sub(at(`foot_${s}`), at(`calf_${s}`)), upper = sub(at(`lowerarm_${s}`), at(`upperarm_${s}`)), fore = sub(at(`hand_${s}`), at(`lowerarm_${s}`))
    out[`hip_${s}`] = unit(rotate(inverse(t.q[bone('pelvis')]), thigh))
    out[`knee_${s}`] = angle(thigh, shin)
    out[`ankle_${s}`] = angle(shin, sub(t.soles[s].toe, t.soles[s].heel))
    out[`shoulder_${s}`] = unit(rotate(inverse(t.q[bone('spine_03')]), upper))
    out[`elbow_${s}`] = angle(upper, fore)
  }
  return out
}
export const apart = (a: Vec3 | number, b: Vec3 | number) => (typeof a === 'number' ? Math.abs(a - (b as number)) : angle(a, b as Vec3))

export function check(all: Tick[], from: number, to: number, fastest = FASTEST) {
  const a = Math.max(3, Math.round(from * 60)), b = Math.min(all.length - 1, Math.round(to * 60))
  let slide = 0, slideAt = '', sunk = 0, sunkAt = '', insideAt = '', snap = 0, snapAt = '', over = 0, overAt = '', flips = 0, flipAt = '', beyond = 0, beyondAt = '', same = 0, inside = 0, early = 0, away = 0
  const held: Record<string, Vec3> = {}, J = all.map(joints), leaving = { l: 0, r: 0 }
  for (let i = a; i < b; i++) {
    const t = all[i], when = (i / 60).toFixed(2)
    if (t.inside > inside) (inside = t.inside), (insideAt = when)
    for (const s of SIDES) {
      const gap = Math.hypot(...sub(t.p[bone(`foot_${s}`)], t.goal[s]))
      if (t.contact[s]) {
        away = Math.max(away, gap)
        leaving[s] = gap > 0.005 ? leaving[s] + 1 : 0
        early = Math.max(early, leaving[s])
      } else leaving[s] = 0
      for (const part of ['heel', 'ball', 'toe'] as const) {
        const q = t.soles[s][part], high = q[1] - t.ground(q[0], q[2]), key = s + part
        if (-high > sunk) (sunk = -high), (sunkAt = `${key} ${when}`)
        if (!t.contact[s] || high > 0.004) delete held[key]
        else if (!held[key]) held[key] = q
        else {
          const by = Math.hypot(q[0] - held[key][0], q[2] - held[key][2])
          if (by > slide) (slide = by), (slideAt = `${key} ${when}`)
        }
      }
    }
    let moved = 0
    for (const n of JOINTS) {
      const k = bone(n), [p0, p1, p2, p3] = [0, 1, 2, 3].map((d) => all[i - d].p[k])
      moved = Math.max(moved, Math.hypot(...sub(p0, p1)))
      const g = Math.hypot(...[0, 1, 2].map((c) => p0[c] - 3 * p1[c] + 3 * p2[c] - p3[c])) * 3600 / 9.81
      if (g > snap) (snap = g), (snapAt = `${n} ${when}`)
    }
    // the same pose twice while the body travels
    if (moved < 1e-4 && Math.hypot(...sub(all[i - 1].p[1], all[i - 2].p[1])) > 0.005) same++
    for (const [name, now] of Object.entries(J[i])) {
      const speed = apart(now, J[i - 1][name]) * 60, share = speed / fastest[name.split('_')[0] as keyof typeof FASTEST]
      if (share > over) (over = share), (overAt = `${name} ${when} ${speed.toFixed(0)}/s`)
      if (typeof now === 'number') {
        const v = [0, 1, 2].map((d) => (J[i - d][name] as number) - (J[i - d - 1][name] as number))
        // one frame against the way of the frames before and after it, faster than 60 degrees a second
        if (Math.min(...v.map(Math.abs)) > 1 && Math.sign(v[0]) === Math.sign(v[2]) && Math.sign(v[1]) !== Math.sign(v[0])) flips++, (flipAt = `${name} ${when}`)
      }
    }
    const inspect = (o: object | undefined, limits: Record<string, readonly [number, number]>, where: string) => {
      for (const [k, v] of Object.entries(o ?? {})) {
        if (!limits[k] || k === 'fist') continue
        const d = v / deg, out = Math.max(limits[k][0] - d, d - limits[k][1])
        if (out > beyond) (beyond = out), (beyondAt = `${where}.${k} ${when}`)
      }
    }
    for (const s of SIDES) inspect(t.angles[s]?.arm, LIMITS.arm as never, `arm_${s}`), inspect(t.angles[s]?.leg, LIMITS.leg as never, `leg_${s}`)
    inspect(t.angles.spine, LIMITS.spine as never, 'spine')
  }
  return { slide: slide * 1000, slideAt, sunk: sunk * 1000, sunkAt, insideAt, snap, snapAt, over, overAt, flips, flipAt, beyond, beyondAt, same, inside: inside * 1000, away: away * 1000, early: (early / 60) * 1000 }
}

export const f = (v: number, d = 0) => v.toFixed(d)
export const line = (c: ReturnType<typeof check>) => `slide ${f(c.slide)} mm${c.slide > 5 ? ` (${c.slideAt})` : ''} | sunk ${f(c.sunk)}${c.sunk > 3 ? ` (${c.sunkAt})` : ''} | inside ${f(c.inside)}${c.inside > 5 ? ` (${c.insideAt})` : ''} | snap ${f(c.snap)} g (${c.snapAt}) | speed ${f(c.over, 2)} x (${c.overAt}) | reversals ${c.flips} ${c.flipAt} | over a limit ${f(c.beyond, 1)} ${c.beyondAt} | same pose ${c.same} | leaves ${f(c.away)} mm, ${f(c.early)} ms early`
