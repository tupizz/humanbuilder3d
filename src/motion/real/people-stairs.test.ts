/** Stairs, whatever was asked before them, and what is fetched on first use. */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known, legAngles, mobile, moves, record, type Moment } from '../analyse.ts'
import type { Command } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { Doing } from './doing.ts'
import { drawOf } from './gait.ts'
import { Known, type Fetch } from './known.ts'
import { People } from './people.ts'
import { body, FPS, RUNNERS } from './testing.ts'

// the way of the hips over a flight goes on sinking to a next tread: at the foot of the stairs there is none, and they were asked for 6 cm more than the leg has
describe('the last landing at the foot of the stairs', () => {
  /** the knee that lands, degrees, 0.1, 0.2 and 0.5 s after it did: 79 landings of 22 people bent it by 22, 26 and 15 there (tools/base-movimento/leave.py) */
  test.each(RUNNERS)('%s: the knee gives as the foot lands, and not when the other one is on its way', (_, patch, seed) => {
    for (const count of [3, 4]) {
      const { person, rig } = body(patch, seed), m = new People(rig, person, known, drawOf(seed)), knee: Record<'l' | 'r', number[]> = { l: [], r: [] }, lands: { i: number; s: 'l' | 'r'; y: number }[] = []
      let down = { l: true, r: true }
      m.command({ action: 'walk' })
      for (let i = 0; i < 9 * FPS; i++) {
        if (i === FPS) m.command({ action: 'stairs', direction: 'down', count })
        const f = m.advance(1 / FPS)
        for (const s of ['l', 'r'] as const) (knee[s].push(legAngles(f, s).knee), f.contact[s] && !down[s] && lands.push({ i, s, y: f.step[s].y }))
        down = { ...f.contact }
      }
      const floor = Math.min(...lands.map((q) => q.y)), { i, s } = lands.find((q) => q.y < floor + 0.01)!, at = (t: number) => knee[s][i + Math.round(t * FPS)]
      expect(Math.max(at(0.1), at(0.2))).toBeGreaterThan(14)
      expect(at(0.5)).toBeLessThan(Math.max(at(0.1), at(0.2)) + 4)
    }
  })
})

// the small one came to rest on the stairs with some way on, crouched, and fell over
test.each(['man', 'small'] as const)('%s: whatever is asked next, nothing jumps: walk, run, crouch, stairs, stop, in any order', (name) => {
  const { person, rig } = body(FIVE[name]), up: Command = { action: 'stairs', direction: 'up' }, orders: Command[] = [{ action: 'walk' }, { action: 'crouch', depth: 1 }, { action: 'walk' }, { action: 'run' }, up, { action: 'crouch', depth: 1 }, { action: 'run' }, { action: 'stop' }]
  const jump = (m: Moment[]) => Math.max(...m.slice(3).map((x, i) => Math.max(...['pelvis', 'spine_03', 'head', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'hand_l', 'hand_r'].map((n) => { const [a, b, c] = [x, m[i + 2], m[i + 1]].map((q) => q.frame.world.position[bone(n)]); return Math.hypot(...[0, 1, 2].map((k) => a[k] - 2 * b[k] + c[k])) * FPS * FPS / 9.81 }))))
  for (const wait of [2.3, 3.1]) {
    const m = record(rig, person, orders.map((command, i) => ({ at: 0.5 + i * wait, command })), 0.5 + orders.length * wait + 2)
    expect(jump(m)).toBeLessThan(60)
    const cut = m.slice(0, 700).concat(m.slice(716))
    expect(jump(cut)).toBeGreaterThan(60)
  }
})

describe('stairs', () => {
  // the hips of somebody of 2 m fell 25 cm onto the first tread, and a foot jolted by 180 g
  test.each([['up', 1.5], ['up', 1.78], ['up', 2], ['down', 1.78], ['down', 2]] as const)('are walked, %s, by a runner of %d m who has slowed down before them, told of them while running or to run once they are there', (direction, height) => {
    const { person, rig } = body({ ...FIVE.man, height }), stairs: Command = { action: 'stairs', direction }
    for (const orders of [[[0, { action: 'run' }], [4, stairs]], [[0, { action: 'run' }], [4.25, stairs]], [[0, { action: 'walk' }], [2, stairs], [2.1, { action: 'run' }]]] as [number, Command][][]) {
      const m = new People(rig, person, known, drawOf(1)), at: Vec3[][] = [], speeds: number[] = []
      let jolt = 0, before: number | undefined
      for (let i = 0; i < 8.5 * FPS; i++) {
        for (const [t, c] of orders) if (Math.round(t * FPS) === i) m.command(c)
        const { world, com } = m.advance(1 / FPS)
        at.push(world.position.map((v) => [...v] as Vec3))
        speeds.push(com[2])
        const told = orders.find(([, c]) => c === stairs)![0] * FPS
        // the first bone is a mark on the floor, not a part of the body
        if (i > told) jolt = Math.max(jolt, ...at[i].map((p, k) => (Math.hypot(...p.map((v, c) => v - 2 * at[i - 1][k][c] + at[i - 2][k][c])) * FPS * FPS) / 9.81).slice(1))
        if (before === undefined && Math.abs(m.ground(com[0], com[2])) > 0.05) before = (speeds[i] - speeds[i - 12]) * 5
      }
      expect(before, 'never came to the stairs').toBeDefined()
      expect(before).toBeLessThan(1.3)
      expect(jolt).toBeLessThan(60)
    }
  })
  // hips that a leg out of reach pulled down were let up again in one tick, a jolt of up to 16 mm; while that was tuned, those of somebody of 2 m fell by 118 mm as the foot set out for the step below
  test.each(['up', 'down'] as const)('are come to on foot, %s, with no hitch in the hips, wherever in a step the order comes', (direction) => {
    for (const [name, patch, seed] of [['man', FIVE.man, 1], ['tall', FIVE.tall, 1], ['another man', FIVE.man, 7]] as const) {
      const { person, rig } = body(patch, seed)
      for (const told of [2.5, 2.7, 3.1]) {
        const m = new People(rig, person, known, drawOf(seed)), hips: number[] = []
        m.command({ action: 'walk' })
        for (let i = 0; i < (told + 4) * FPS; i++) {
          if (i === Math.round(told * FPS)) m.command({ action: 'stairs', direction })
          hips.push(m.advance(1 / FPS).world.position[bone('pelvis')][1])
        }
        expect(Math.abs(hips.at(-1)! - hips[10]), `${name} never came to the stairs`).toBeGreaterThan(0.1)
        const hitch = Math.max(...hips.map((y, i) => (i > 30 ? Math.abs(y - 2 * hips[i - 1] + hips[i - 2]) : 0)))
        expect(hitch * 1000, `${name}, told at ${told} s`).toBeLessThan(8.5)
      }
    }
  })
  // the recorded people went down treads of 44 cm with the foot nearly level, and on common ones a critic saw it held out flat over the edge
  test('of common depth are gone down with the toes ahead, as far as people do', () => {
    for (const patch of Object.values(FIVE)) {
      const { person, rig } = body(patch), m = new People(rig, person, known, drawOf(1)), way = { l: [] as number[], r: [] as number[] }, points: number[] = []
      m.command({ action: 'stairs', direction: 'down', count: 6 })
      for (let i = 0; i < 7 * FPS; i++) {
        const { contact, feet, step } = m.advance(1 / FPS)
        for (const side of ['l', 'r'] as const) {
          if (!contact[side]) way[side].push(-feet[side].pitch)
          else if (way[side].length) {
            // at 83 % of the stride people on common stairs point it down by 22 degrees at a riser of 15 cm and by 36 at one of 17
            if (step[side].kind === 'down') points.push((way[side][Math.floor(way[side].length * 0.55)] * 180) / Math.PI)
            way[side] = []
          }
        }
      }
      expect(points.length).toBeGreaterThan(4)
      // the last one goes to the level floor
      for (const p of points.slice(1, -1)) expect(p).toBeGreaterThan(18), expect(p).toBeLessThan(50)
    }
  })
  // a shoe of 29 cm on a tread of 24: the heel has nowhere to stand but over the edge
  const { person, rig } = body(FIVE.tall)
  const sunk = (m: Moment[]) => Math.min(...m.flatMap((x) => [x.clearance.l, x.clearance.r]))
  test('of 20 cm are climbed by somebody of 2 m, with no tip of a shoe in a step', () => {
    const m = record(rig, person, [{ at: 0.3, command: { action: 'stairs', direction: 'up', riser: 0.2, count: 4 } }], 9)
    expect(m.at(-1)!.frame.step.l.y).toBeCloseTo(0.8, 6)
    expect(sunk(m)).toBeGreaterThan(-0.003)
    // the measure sees a body that is 1 cm low
    expect(Math.min(...m.map((x) => x.soles.l.toe[1] - 0.01 - m.mover.ground(x.soles.l.toe[0], x.soles.l.toe[2])))).toBeLessThan(-0.003)
  })
})

describe('what is fetched on first use', () => {
  const { person, rig } = body(FIVE.man), up: Command = { action: 'stairs', direction: 'up' }
  const somebody = (fetch: Partial<Fetch>) => {
    const few = new Known({ ...known.curves, up: undefined, down: undefined }, { run: known.curves.run }, { ...known.lib, pieces: known.lib.pieces.filter((p) => p.low === undefined) }, { stairs: () => new Promise(() => {}), acts: () => new Promise(() => {}), ...fetch })
    return mobile(few)(rig, person)
  }
  const later = () => new Promise((r) => setTimeout(r))
  const height = (m: ReturnType<typeof moves>) => m.current.step.l.y
  test('makes the order wait, and then stairs are climbed as people do', async () => {
    let come!: () => void
    const m = somebody({ stairs: () => new Promise((r) => (come = () => r({ up: known.curves.up, down: known.curves.down }))) }), ready = moves(rig, person)
    m.command(up)
    m.advance(1)
    expect(m.flights).toHaveLength(0)
    come()
    await later()
    expect(m.flights).toHaveLength(1)
    ready.advance(1)
    ready.command(up)
    for (let i = 0; i < 480; i++) m.advance(1 / 60), ready.advance(1 / 60)
    expect(height(m)).toBeGreaterThan(0.5)
    expect(m.current.world.position).toEqual(ready.current.world.position)
  })
  test('gives way to a newer order', async () => {
    let come!: () => void
    const m = somebody({ stairs: () => new Promise((r) => (come = () => r({ up: known.curves.up, down: known.curves.down }))) })
    m.command(up)
    m.command({ action: 'walk' })
    come()
    await later()
    for (let i = 0; i < 240; i++) m.advance(1 / 60)
    expect(m.flights).toHaveLength(0)
    expect(m.current.state).toBe('walk')
  })
  test('is refused when it cannot be had, and asked for again the next time', async () => {
    let asked = 0
    const m = somebody({ stairs: () => (asked++, Promise.reject(new Error('offline'))), acts: () => Promise.resolve({ lib: { names: known.lib.names, pieces: known.lib.pieces.filter((p) => p.low !== undefined) }, Doing }) })
    await expect(m.command(up)).rejects.toThrow('offline')
    for (let i = 0; i < 180; i++) m.advance(1 / 60)
    expect(m.flights).toHaveLength(0)
    expect(m.current.state).toBe('stand')
    await expect(m.command(up)).rejects.toThrow('offline')
    expect(asked).toBe(2)
    m.command({ action: 'crouch', depth: 1 })
    await later()
    for (let i = 0; i < 180; i++) m.advance(1 / 60)
    expect(m.current.state).toBe('crouch')
  })
})
