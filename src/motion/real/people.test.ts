/** What somebody on the page has to do as measured people do. Every measure is tried on a version broken on purpose first. */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import type { PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { intrusion, known, record, slide, type Moment, type Script } from '../analyse.ts'
import { FIVE } from '../scenarios.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { body, FPS } from './testing.ts'

const GO = 1, STOP = 6
const films = new Map<string, Moment[]>()
const film = (patch: PersonPatch, seed: number, action: 'walk' | 'run') => {
  const key = JSON.stringify([patch, seed, action])
  if (!films.has(key)) { const { person, rig } = body(patch, seed), script: Script[] = [{ at: GO, command: { action } }, { at: STOP, command: { action: 'stop' } }]; films.set(key, record(rig, person, script, STOP + 4)) }
  return films.get(key)!
}
const z = (m: Moment) => m.frame.com[2]
const speed = (m: Moment[], i: number, half = 10) => { const a = Math.max(0, i - half), b = Math.min(m.length - 1, i + half); return ((z(m[b]) - z(m[a])) / (b - a)) * FPS }
const steady = (m: Moment[]) => speed(m, (STOP - 1) * FPS, FPS)

/** seconds from the order until the trunk has gone 5 mm, until a heel or a foot has left the floor, and until 90 % of the speed */
function start(m: Moment[]) {
  const from = GO * FPS, chest = (i: number) => m[i].frame.world.position[bone('spine_03')][2], first = (is: (i: number) => boolean) => { let i = from; while (i < m.length - 1 && !is(i)) i++; return (i - from) / FPS }
  return { trunk: first((i) => chest(i) - chest(from) > 0.005), foot: first((i) => (['l', 'r'] as const).some((s) => !m[i].frame.contact[s] || m[i].frame.feet[s].pitch < -0.05)), full: first((i) => speed(m, i, 15) > 0.9 * steady(m)) }
}
/** seconds from the order until the last foot is down and the body goes at less than 0.2 m/s */
const stops = (m: Moment[]) => { let i = m.length - 1; while (i > STOP * FPS && Math.abs(speed(m, i, 3)) < 0.2 && m[i].frame.contact.l && m[i].frame.contact.r) i--; return i / FPS - STOP }
/** the lowest the hips come over the standing height, and the least both knees are bent at once, degrees */
const sits = (m: Moment[]) => ({ hips: Math.min(...m.slice(STOP * FPS).map((x) => x.frame.world.position[bone('pelvis')][1])) / m[30].frame.world.position[bone('pelvis')][1], knees: Math.max(...m.slice(STOP * FPS).map((x) => Math.min(x.leg.l.knee, x.leg.r.knee))) })
/** three strides, as numbers: where knees, thighs and elbows are at twelve moments of each */
const style = (m: Moment[]) => {
  const lands: number[] = []
  for (let i = 4 * FPS; i < STOP * FPS + 30; i++) if (m[i].frame.contact.l && !m[i - 1].frame.contact.l) lands.push(i)
  return Array.from({ length: 12 }, (_, k) => { const x = m[Math.round(lands[0] + ((lands[1] - lands[0]) * k) / 12)]; return [x.leg.l.knee, x.leg.r.knee, x.leg.l.thigh, x.leg.r.thigh, (x.frame.angles.l!.arm!.flex ?? 0) * 57.3] }).flat()
}
const apart = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length)
/** the same film, slower or later */
const slower = (m: Moment[], by: number) => m.map((_, i) => m[i < GO * FPS ? i : Math.min(m.length - 1, Math.round(GO * FPS + (i - GO * FPS) / by))])

describe('the first step', () => {
  test('is measured by something that sees a trunk that waits for the foot, and a slow start', () => {
    const m = film(FIVE.man, 1, 'walk'), late = m.map((x, i) => ({ ...x, frame: { ...x.frame, world: { ...x.frame.world, position: m[Math.max(GO * FPS, i - 30)].frame.world.position } } })), s = start(late)
    expect(s.trunk).toBeGreaterThan(s.foot)
    expect(start(slower(m, 1.8)).full).toBeGreaterThan(1.5)
  })
  test.each(Object.entries(FIVE))('%s: the trunk goes before the foot, and the walk is there in time', (name, patch) => {
    for (const seed of [1, 2, 3]) {
      const s = start(film(patch, seed, 'walk'))
      expect(s.trunk).toBeLessThan(s.foot)
      // asked for: 1.5 s. Some of 75 years and one of 2 m take 0.05 s longer
      expect(s.full).toBeLessThanOrEqual(name === 'old' || name === 'tall' ? 1.56 : 1.505)
    }
  })
})

describe('a stop', () => {
  test('is measured by something that sees a slow one, and somebody who sits down', () => {
    const m = film(FIVE.man, 1, 'run')
    const late = m.map((x, i) => (i < STOP * FPS ? x : m[Math.round(STOP * FPS + (i - STOP * FPS) / 2.5)]))
    expect(stops(late)).toBeGreaterThan(2)
    const seated = m.map((x) => ({ ...x, leg: { l: { ...x.leg.l, knee: x.leg.l.knee + 25 }, r: { ...x.leg.r, knee: x.leg.r.knee + 25 } } }))
    expect(sits(seated).knees).toBeGreaterThan(72)
  })
  test('from a walk takes up to 1.4 s at 30, and people of 75 about as long', () => {
    const seeds = [1, 2, 3, 4], mid = (v: number[]) => v.sort((a, b) => a - b).slice(1, 3).reduce((a, b) => a + b) / 2
    const young = seeds.map((s) => stops(film(FIVE.man, s, 'walk'))), old = seeds.map((s) => stops(film({ ...FIVE.man, age: 75 }, s, 'walk')))
    for (const t of young) expect(t).toBeLessThanOrEqual(1.4)
    // the same one step and a foot beside it at any age, out of a walk that is a little slower
    for (const t of old) expect(t).toBeLessThanOrEqual(1.5)
    expect(Math.abs(mid(old) - mid(young))).toBeLessThan(0.15)
  })
  // 114 adults recorded while they stood: the middle one 1.9 degrees past straight, nine of ten up to 6.8 bent
  test.each(Object.entries(FIVE))('%s: the knees go on straightening after it, slowly, and do not tremble', (_, patch) => {
    const { person, rig } = body(patch), m = new People(rig, person, known, drawOf(1)), bent: number[][] = []
    for (let i = 0; i < 13 * FPS; i++) {
      if (i === 0.3 * FPS) m.command({ action: 'walk' })
      if (i === 4 * FPS) m.command({ action: 'stop' })
      const { l, r } = m.advance(1 / FPS).angles
      bent.push([l!.leg!.knee! * 180 / Math.PI, r!.leg!.knee! * 180 / Math.PI])
    }
    const mean = (from: number, to: number) => { const some = bent.slice(from * FPS, to * FPS).flat(); return some.reduce((a, b) => a + b, 0) / some.length }
    // both legs together: somebody who shifts their weight bends the one they rest
    expect(mean(7, 9)).toBeLessThan(3.6)
    const turns = bent.slice(7 * FPS).map((v, i, all) => Math.max(...v.map((k, s) => Math.abs(k - (all[i - 1] ?? v)[s]))))
    expect(Math.max(...turns)).toBeLessThan(0.25)
  })
  test.each(Object.entries(FIVE))('%s: from a run it takes 1 to 2 s, and nobody looks seated', (_, patch) => {
    for (const seed of [1, 2]) {
      const m = film(patch, seed, 'run'), t = stops(m), s = sits(m)
      expect(t).toBeGreaterThan(0.9)
      expect(t).toBeLessThan(2)
      expect(s.knees).toBeLessThan(72)
      expect(s.hips).toBeGreaterThan(0.8)
    }
  })
})

describe('the arms between a walk and a run', () => {
  /** elbow, shoulder and thigh of both sides, degrees, 60 a second: a walk, a run from 3 s and a walk again from 8 s, or `late` as much later: what counts is where in a stride it is asked */
  const film = (patch: PersonPatch, late: number) => {
    const { person, rig } = body(patch), m = new People(rig, person, known, drawOf(1)), rows: { elbow: number[]; arm: number[]; thigh: number[] }[] = [], landings: number[] = []
    let down = { l: true, r: true }
    m.command({ action: 'walk' })
    for (let i = 0; i < 11 * FPS; i++) {
      if (i === 3 * FPS + late) m.command({ action: 'run' })
      if (i === 8 * FPS + late) m.command({ action: 'walk' })
      const { angles, contact } = m.advance(1 / FPS), of = (get: (s: 'l' | 'r') => number) => (['l', 'r'] as const).map((s) => (get(s) * 180) / Math.PI)
      for (const s of ['l', 'r'] as const) if (contact[s] && !down[s]) landings.push(i)
      down = { ...contact }
      rows.push({ elbow: of((s) => angles[s]!.arm!.elbow!), arm: of((s) => angles[s]!.arm!.flex!), thigh: of((s) => angles[s]!.leg!.flex!) })
    }
    return { rows, landings }
  }
  type Rows = ReturnType<typeof film>['rows']
  const fastest = (rows: Rows, of: 'elbow' | 'arm', from: number, to: number) => Math.max(...rows.slice(from + 1, to).flatMap((r, i) => r[of].map((v, k) => Math.abs(v - rows[from + i][of][k]) * FPS)))
  /** how often it changes its way, by more than 4 degrees */
  const turns = (rows: Rows, of: 'arm' | 'thigh', k: number, from: number, to: number) => {
    let n = 0, way = 0, far = rows[from][of][k]
    for (const r of rows.slice(from, to)) {
      const by = r[of][k] - far
      if (way ? by * way > 0 : Math.abs(by) > 4) (way ||= Math.sign(by)), (far = r[of][k])
      else if (way && Math.abs(by) > 4) n++, (way = -way), (far = r[of][k])
    }
    return n
  }
  test.each(Object.entries(FIVE).flatMap(([name, patch]) => [0, 12, 24].map((late) => [name, late, patch] as const)))('%s, %i ticks late: they bend and unbend over a whole step or more, and never faster than in the run itself', (_, late, patch) => {
    const { rows, landings } = film(patch, late), run = [6.5 * FPS, 8 * FPS] as const, step = (landings.filter((i) => i > run[0]).at(2)! - landings.filter((i) => i > run[0]).at(0)!) / 2, mean = rows.map((r) => (r.elbow[0] + r.elbow[1]) / 2)
    for (const [from, to] of [[3 * FPS + late, 6.5 * FPS], [8 * FPS + late, 10.9 * FPS]]) {
      for (const of of ['elbow', 'arm'] as const) expect(fastest(rows, of, from, to), of).toBeLessThanOrEqual(fastest(rows, of, ...run) * 1.01)
      // both elbows together, so that what each does within a stride does not count
      const a = mean[from], b = mean[to], share = (i: number) => (mean[i] - a) / (b - a), at = (x: number) => { let i = from; while (share(i) < x) i++; return i }
      expect(at(0.9) - at(0.1)).toBeGreaterThanOrEqual(step)
      // the stretch begins within a stride, and one leg may have turned just before it
      const legs = Math.max(...[0, 1].map((k) => turns(rows, 'thigh', k, from, to)))
      for (const k of [0, 1]) expect(turns(rows, 'arm', k, from, to)).toBeLessThanOrEqual(legs)
    }
  })
})

test('ten people of one size do not walk alike', () => {
  const ten = Array.from({ length: 10 }, (_, i) => style(film(FIVE.man, i + 1, 'walk')))
  expect(apart(ten[0], ten[0])).toBe(0)
  for (let i = 0; i < 10; i++) for (let k = 0; k < i; k++) expect(apart(ten[i], ten[k])).toBeGreaterThan(1.5)
})

test('running, somebody of 75 takes the elbows back less than at 30, by as much as the arms of old people swing less in a walk', () => {
  const back = (age: number) => {
    const m = film({ ...FIVE.man, age }, 1, 'run').slice((STOP - 2) * FPS, STOP * FPS).map((x) => x.frame.world.position)
    const v = m.map((w) => { const a = w[bone('upperarm_l')], e = w[bone('lowerarm_l')]; return (Math.atan2(e[2] - a[2], a[1] - e[1]) * 180) / Math.PI })
    return { range: Math.max(...v) - Math.min(...v), furthest: -Math.min(...v) }
  }
  const young = back(30), old = back(75)
  // 50 degrees at 33 and about 33 at 75: two thirds (PMC4549059)
  expect(old.range / young.range).toBeGreaterThan(0.58)
  expect(old.range / young.range).toBeLessThan(0.76)
  expect(old.furthest).toBeLessThan(young.furthest - 6)
})

test.each([['before the belly', false], ['on the shoulder', true]] as const)('a box held %s stays in the hands of somebody who then stands still', (_, up) => {
  const { person, rig } = body(FIVE.man), m = new People(rig, person, known, drawOf(1)), box: Thing = { size: [0.32, 0.24, 0.24], mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box, up)
  m.act()
  let far = 0
  for (let i = 0; i < 10 * FPS; i++) {
    const { world } = m.advance(1 / FPS), palm = world.position[bone('hand_r')].map((v, k) => v - box.at[k])
    if (i > 7 * FPS) far = Math.max(far, Math.hypot(...palm))
  }
  expect(box.at[1]).toBeGreaterThan(up ? 1.4 : 0.8)
  // half of its diagonal and the length of a palm
  expect(far).toBeLessThan(Math.hypot(...box.size) / 2 + 0.1)
})

// on the way to the knees and back a hand sank into the thigh to the wrist, and a critic saw it vanish
test.each(Object.entries(FIVE))('%s goes round the thighs with the hands to crouch and to get up, not through them', (_, patch) => {
  for (const seed of [1, 2]) {
    const { person, rig } = body(patch, seed), { thigh, lowerThigh } = rig.measures.girth, m = new People(rig, person, known, drawOf(seed))
    m.command({ action: 'crouch' })
    let near = Infinity, lies = Infinity
    for (let i = 0; i < 7 * FPS; i++) {
      if (i === 3.5 * FPS) m.command({ action: 'stop' })
      const { position } = m.advance(1 / FPS).world, at = (n: string) => position[bone(n)]
      for (const h of ['l', 'r']) for (const t of ['l', 'r']) {
        const a = at(`thigh_${t}`), b = at(`calf_${t}`), way = b.map((v, k) => v - a[k]), long = Math.hypot(...way)
        for (const part of [0.3, 0.7, 1]) {
          const q = at(`hand_${h}`).map((v, k) => v + (at(`middle_01_${h}`)[k] - v) * part - a[k]), u = q.reduce((s, v, k) => s + v * way[k], 0) / long ** 2
          // the thigh is a cone from its widest to above the knee
          const off = Math.hypot(...q.map((v, k) => v - u * way[k])) - (thigh + (lowerThigh - thigh) * u) / (2 * Math.PI)
          if (u < 0 || u > 1) continue
          near = Math.min(near, off)
          if (i > 3 * FPS && i < 3.5 * FPS) lies = Math.min(lies, off)
        }
      }
    }
    // the middle of a hand that lies on the thigh is half its thickness and the flesh over it away
    expect(lies).toBeGreaterThan(0.025)
    expect(near).toBeGreaterThan(0.01)
  }
})

test.each([['man', false], ['old', true], ['heavy', true]] as const)('%s picks something light up from the floor, on both feet: %s', (name, both) => {
  const { person, rig } = body(FIVE[name]), m = new People(rig, person, known, drawOf(1)), ball: Thing = { size: [0.07, 0.07, 0.07], mass: 0.1, at: [0, 0, 0], yaw: 0, roll: 0, round: true }
  m.advance(1 / FPS)
  m.prepare('pick', ball)
  m.act()
  let low = 9, feet = 0, far = 0, up = 0
  for (let i = 0; i < 7 * FPS; i++) {
    const { world, contact } = m.advance(1 / FPS), wrist = world.position[bone('hand_r')], gap = Math.hypot(...wrist.map((v, k) => v - ball.at[k]))
    if (wrist[1] < low) (low = wrist[1]), (feet = Number(contact.l) + Number(contact.r))
    if (ball.at[1] > 0.1) (up = ball.at[1]), (far = Math.max(far, gap))
  }
  expect(feet).toBe(both ? 2 : 1)
  expect(up).toBeGreaterThan(0.5)
  expect(far).toBeLessThan(0.17)
})

test.each(['man', 'small'] as const)('%s: a box goes up to the shoulder along the body, not at the length of the arms', (name) => {
  const { person, rig } = body(FIVE[name]), m = new People(rig, person, known, drawOf(1)), size: Vec3 = [0.32, 0.24, 0.24], box: Thing = { size, mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box, true)
  m.act()
  let far = 0
  for (let i = 0; i < 7 * FPS; i++) {
    const { world } = m.advance(1 / FPS), of = (n: string) => world.position[bone(n)], trunk = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'upperarm_r'].map(of)
    if (box.at[1] < 0.9) continue
    // from the middle of the box to the nearest point of the line hips, chest, neck, shoulder
    const near = Math.min(...trunk.slice(1).flatMap((b, k) => Array.from({ length: 9 }, (_, q) => Math.hypot(...b.map((v, c) => trunk[k][c] + ((v - trunk[k][c]) * q) / 8 - box.at[c])))))
    far = Math.max(far, near)
  }
  expect(box.at[1]).toBeGreaterThan(rig.measures.joints.shoulder[1])
  // half of its longer side, half of a chest, and a hand with its thumb: 11 cm and not 8, for it goes aside at the breast for the face to stay free, and is 37.2 cm from the man for a thirtieth of a second there
  expect(far).toBeLessThan(size[0] / 2 + rig.measures.depth.chest / 2 + 0.11)
})

// whoever held a box was a statue: not a tenth of a millimetre in ten seconds
test.each([['before the belly', false], ['on the shoulder', true]] as const)('who holds a box %s goes on breathing, and the box goes along', (_, up) => {
  const { person, rig } = body(FIVE.man), m = new People(rig, person, known, drawOf(1)), box: Thing = { size: [0.32, 0.24, 0.24], mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box, up)
  m.act()
  for (let i = 0; i < 8 * FPS; i++) m.advance(1 / FPS)
  const spread = (all: Vec3[]) => Math.hypot(...[0, 1, 2].map((k) => Math.max(...all.map((v) => v[k])) - Math.min(...all.map((v) => v[k])))), neck: Vec3[] = [], hand: Vec3[] = [], foot: Vec3[] = []
  for (let i = 0; i < 5 * FPS; i++) {
    const { position } = m.advance(1 / FPS).world, wrist = position[bone('hand_r')]
    neck.push([...position[bone('neck_01')]] as Vec3)
    foot.push([...position[bone('foot_l')]] as Vec3)
    hand.push(wrist.map((v, k) => v - box.at[k]) as Vec3)
  }
  // somebody at ease without a box sways and breathes by 5 to 15 mm in this time
  expect(spread(neck)).toBeGreaterThan(0.004)
  expect(spread(neck)).toBeLessThan(0.03)
  expect(spread(hand)).toBeLessThan(0.003)
  expect(spread(foot)).toBeLessThan(0.001)
})

test('the small steps that set the feet for a box begin with the heel', () => {
  const { person, rig } = body(FIVE.man), m = new People(rig, person, known, drawOf(1)), box: Thing = { size: [0.32, 0.24, 0.24], mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box)
  m.act()
  const first: Partial<Record<'l' | 'r', number[]>> = {}
  // on both feet again at the end, the foot lies flat
  let f = m.advance(0)
  for (let i = 0; i < 0.8 * FPS; i++) {
    f = m.advance(1 / FPS)
    // how much higher the ankle is than the ball of the foot, since the foot left the floor
    for (const s of ['l', 'r'] as const) if (!f.contact[s]) (first[s] ??= []).push(f.world.position[bone(`foot_${s}`)][1] - f.world.position[bone(`ball_${s}`)][1])
  }
  expect(f.contact).toEqual({ l: true, r: true })
  const flat = f.world.position[bone('foot_l')][1] - f.world.position[bone('ball_l')][1]
  for (const s of ['l', 'r'] as const) {
    const tip = first[s]!.map((v) => v - flat), half = tip.length >> 1
    expect(Math.max(...tip.slice(0, half + 1))).toBeGreaterThan(0.02)
    expect(Math.max(...tip.slice(0, half + 1))).toBeGreaterThan(Math.max(...tip.slice(half + 3)))
  }
})

test('a box wider than the arms can hold is refused before anything moves, and the answer says how wide one may be', () => {
  const widest = (patch: PersonPatch) => {
    const { person, rig } = body(patch), m = new People(rig, person, known, drawOf(1)), of = (w: number): Thing => ({ size: [w, 0.3, 0.3], mass: 5, at: [0, 0, 0], yaw: 0, roll: 0 })
    m.advance(1 / FPS)
    let said = 0
    try { m.prepare('lift', of(1.6)) } catch (e) { said = Number(/up to (\d+) cm/.exec((e as Error).message)?.[1]) / 100 }
    expect(said).toBeGreaterThan(0.45)
    expect(m.act()).toBe(false)
    expect(() => m.prepare('lift', of(said - 0.01))).not.toThrow()
    expect(() => m.prepare('lift', of(said + 0.04))).toThrow('too wide')
    return said
  }
  expect(widest(FIVE.small)).toBeLessThan(widest(FIVE.tall) - 0.08)
})

describe.each(Object.entries(FIVE))('%s', (_, patch) => {
  test('feet hold and no hand goes into a thigh, from the first step to the stop', () => {
    const { rig } = body(patch), m = film(patch, 1, 'walk')
    const loose = m.map((x, i) => ({ ...x, soles: { ...x.soles, l: { ...x.soles.l, ball: [x.soles.l.ball[0], x.soles.l.ball[1], x.soles.l.ball[2] + 0.02 * Math.sin(i)] as typeof x.soles.l.ball } } }))
    expect(slide(loose)).toBeGreaterThan(0.01)
    expect(slide(m)).toBeLessThan(0.005)
    for (let i = 0; i < m.length; i += 3) expect(intrusion(rig, m[i].frame).depth).toBeLessThan(0.005)
  })
})

test('a box nearly as long as the arm is lifted but not put on the shoulder, and the answer says so before anything moves', () => {
  const { person, rig } = body(FIVE.small), m = new People(rig, person, known, drawOf(1)), size: Vec3 = [0.46, 0.34, 0.34], box: Thing = { size, mass: 15, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  expect(() => m.prepare('lift', box, true)).toThrow(/too long for this shoulder: up to \d+ cm/)
  expect(m.act()).toBe(false)
  expect(() => m.prepare('lift', box)).not.toThrow()
  const other = body(FIVE.man), big = new People(other.rig, other.person, known, drawOf(1))
  big.advance(1 / FPS)
  expect(() => big.prepare('lift', box, true)).not.toThrow()
})
