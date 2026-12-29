/**
 * People do the two things in which a crowd of 200 showed a bone that jumps: they get up from a crouch, and they stop from a run.
 * Every time it is those who failed and the worst of the others; `CROWD=200 npx vitest run src/motion/real/crowd.test.ts` asks all 200, before a tag.
 * What a bone may turn in one sixtieth of a second is read from the recordings the movement comes from, not from the engine.
 * What could go wrong: a hand that leaves its thigh finds no way to lie on it any more and turns over; the front of a thigh is lost as it
 * comes upright; a hip is turned for the heading of a foot on its toes, which says nothing; a leg in the air is asked for more than its
 * length, locks and springs open; the same leg lands locked and gives way in one tick; a hand on its way to a box goes back and forth,
 * because the hips drop for a leg that lands or the arm is asked for more than its length; the free hand of somebody who stoops stays where
 * it leans on the thigh while the trunk comes down to it, and the elbow is pushed up over the back like a wing.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { dress } from '../../../tools/clothes/clay.ts'
import { figure, FOLDS } from '../../../tools/preview/subjects/learned.ts'
import { bareLap, elbowing, touching, type Touch } from '../../../tools/base-movimento/touch.ts'
import { inverse, mul, type Quat } from '../../body/quat.ts'
import { bone, PARENTS } from '../../body/skeleton.ts'
import { lap } from '../../clothes/lap.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type Person } from '../../person/person.ts'
import { toQuery } from '../../person/url.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known, moves } from '../analyse.ts'
import { FASTEST } from '../rules.ts'
import { createRig } from '../solver.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import type { Thing } from './acting.ts'
import { Piece, type Library } from './piece.ts'

const TICK = 1 / 60, deg = Math.PI / 180
/** the largest turn in a tick, and the largest turn straight back from one tick to the next, degrees */
interface Jolt { turn: number; back: number }
const none = (): Jolt => ({ turn: 0, back: 0 })
const LEGS = ['thigh_l', 'thigh_r', 'calf_l', 'calf_r'] as const, ARMS = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'] as const

/** Hip, knee and elbow of everybody who was recorded doing `kind`: two bones as long as each other between hip and ankle, at the pace of an adult's leg. */
function recorded(file: 'steps' | 'acts', kinds: string[]): Record<'thigh' | 'calf' | 'elbow', Jolt> {
  const { names, pieces } = JSON.parse(readFileSync(new URL(`data/${file}.json`, import.meta.url), 'utf8')) as Library, out = { thigh: none(), calf: none(), elbow: none() }
  for (const r of pieces.filter((p) => kinds.includes(p.kind))) {
    const p = new Piece(names, r, 0.87, false, 1)
    for (const s of ['L', 'R']) {
      const now = (t: number) => {
        const c = s === 'L' ? 0.1 : -0.1, turn = p.at('turn', t), hip = [p.at('x', t) + c * Math.cos(turn), p.at('height', t), p.at('z', t) - c * Math.sin(turn)], [x, y, z] = ['X', 'Y', 'Z'].map((k, i) => p.at(`foot${k}${s}`, t) - hip[i])
        const calf = 2 * Math.acos(Math.min(1, Math.hypot(x, y, z)))
        return { calf, thigh: Math.atan2(z, -y) + calf / 2 + p.at('tilt', t), elbow: p.at(`elbow${s}`, t) }
      }
      for (const n of ['thigh', 'calf', 'elbow'] as const) for (let t = 0, was = 0; t + TICK < p.seconds; t += TICK) {
        const by = (now(t + TICK)[n] - now(t)[n]) / deg
        out[n].turn = Math.max(out[n].turn, Math.abs(by))
        if (by * was < 0) out[n].back = Math.max(out[n].back, Math.min(Math.abs(by), Math.abs(was)))
        was = by
      }
    }
  }
  return out
}

/** Somebody who is told things at given ticks: every bone against its parent, tick by tick. */
class Watched {
  readonly mover
  private readonly turns: Quat[][] = []
  constructor(person: Person) {
    this.mover = moves(createRig(measure(person)), person)
  }
  get now() {
    return this.turns.length
  }
  go(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      this.mover.advance(TICK)
      const { rotation } = this.mover.current.world
      this.turns.push(rotation.map((q, k) => (PARENTS[k] < 0 ? q : mul(inverse(rotation[PARENTS[k]]), q))))
    }
  }
  jolt(name: string, from: number, to = this.now): Jolt {
    const k = bone(name), out = none()
    let was: Vec3 = [0, 0, 0]
    for (let i = from; i < to; i++) {
      const [x, y, z, w] = mul(inverse(this.turns[i - 1][k]), this.turns[i][k]), s = ((w < 0 ? -2 : 2) / deg), by: Vec3 = [x * s, y * s, z * s], long = Math.hypot(...was)
      out.turn = Math.max(out.turn, Math.hypot(...by))
      if (long > 0) out.back = Math.max(out.back, Math.min(long, -(by[0] * was[0] + by[1] * was[1] + by[2] * was[2]) / long))
      was = by
    }
    return out
  }
}

/** Whoever is told to stop: after how many ticks of a run, and of a walk before it. */
interface Runner { who: Person; name: string; walks: number; runs: number }
const CROWD = Number(process.env.CROWD ?? 0), everybody = Array.from({ length: CROWD }, (_, n) => n), LONG = 1_800_000
/** the first four are those of the crowd's own film; then the worst of the 200 */
const RISE = [59, 8, 124, 136, 33, 80, 100, 193, 9, 97, 198, 167]
const runner = (n: number, walks: number, runs: number): Runner => ({ who: createPerson(n), name: `${n}`, walks, runs })
/** two of the crowd's own film, the worst who run at full speed, and those told while they still go over from standing to the run */
const HALT = [
  { ...runner(121, 220, 100), who: createPerson(121, { sex: 1, age: 24, height: 1.75, fat: 0.14 }), name: 'street 20' }, runner(196, 220, 100),
  ...[15, 17, 45, 71].map((n) => runner(n, 110, 150 + (n % 4) * 11)), ...[60, 85].map((n) => runner(n, 0, 189)), ...([[136, 158], [136, 160], [192, 150], [20, 150], [164, 158]] as const).map(([n, runs]) => runner(n, 0, runs)),
]
/** every second one out of a fast walk, on either foot; the others at any moment on their way into the run and in it */
const halts = CROWD ? everybody.map((n) => (n % 2 ? runner(n, 110, 150 + (n % 4) * 11) : runner(n, 0, 110 + ((n * 7) % 90)))) : HALT

/** Told while they still walk, they leave the floor with the knee behind nearly straight, and it bends by 19 to 20 degrees at once: not repaired yet (docs/movement.md). */
const STILL = CROWD === 200 ? ['66 after 122 calf_l', '130 after 120 calf_l', '142 after 114 calf_l'] : []

/** whoever had a hand that went back and forth on its way to a box, and the worst of the others */
const TAKES = [80, 191, 52, 131, 0, 3, 34]
/** whoever stooped with the elbow of the free arm over its shoulder, and the worst of the others */
const WINGS = [20, 91, 171, 133, 56, 25]
/** heavy women whose elbow came over the shoulder in trousers, two men whose arm sprang to the other way of being told, and whoever is nearest to a limit */
const ELBOWS = [185, 28, 118, 149, 154, 182, 174, 56, 112, 127, 192, 175, 115, 110, 133, 25, 14]
/** those whose palm came furthest off the leg or deepest into it */
const LEANS = [76, 14, 68, 110, 127, 118, 174, 28]
/** That elbow stays under its shoulder, metres: by 2 cm while the arm that takes the thing went through the thigh. Now that it goes round, the knees bend a little further and the free hand has less room. */
const UNDER = 0
/** whose arm was deepest in the thigh as they took something light, on the skin 40 to 60 mm: a few of them, and the two who stand with their feet furthest apart */
const REACH = [34, 112, 29, 107, 24, 192]
/** The upper arm of one of the 200 goes over to the other way of being told as the box leaves the floor, and the hand is off by 8 mm for that: not repaired yet. */
const TURNS = CROWD === 200 ? ['29 box'] : []
/** Slower than this a hand counts as still, metres a second: faster for a swing that lasts, which is then a few millimetres long, as for one of two ticks, which is a jerk. */
const SEEN = { jerk: 0.15, swing: 0.25 }
/** when a hand turns back twice within a tenth of a second, along any line of the body */
function backAndForth(hand: Vec3[], heading: number[]): string[] {
  const out: string[] = []
  for (const k of [0, 1, 2]) for (const [seen, within] of [[SEEN.jerk, 0.034], [SEEN.swing, 0.1]]) {
    let way = 0, turned = -Infinity
    for (let i = 1; i < hand.length; i++) {
      const [x, y, z] = hand[i].map((v, j) => (v - hand[i - 1][j]) / TICK), s = Math.sin(heading[i]), c = Math.cos(heading[i]), v = [x * c - z * s, y, x * s + z * c][k]
      if (Math.abs(v) < seen) continue
      if (way && Math.sign(v) !== way) {
        if ((i - turned) * TICK <= within + 1e-9) out.push(`${['aside', 'up', 'ahead'][k]} at ${(i * TICK).toFixed(2)} s`)
        turned = i
      }
      way = Math.sign(v)
    }
  }
  return out
}

describe(CROWD ? `${CROWD} people` : 'the worst of a crowd', () => {
  test('get up from a crouch without a bone that jumps', () => {
    const { thigh, calf } = recorded('acts', ['crouch']), elbow = Math.max(recorded('acts', ['lift', 'pick']).elbow.turn, recorded('steps', ['halt']).elbow.turn), wrong: string[] = []
    for (const n of CROWD ? everybody : RISE) {
      const w = new Watched(createPerson(n))
      w.go(20)
      w.mover.command({ action: 'crouch' })
      w.go(150 + (n % 7) * 9)
      const told = w.now
      w.mover.command({ action: 'stop' })
      w.go(80)
      const see = (name: string, turn: number, back: number) => { const j = w.jolt(name, told); if (j.turn > turn || j.back > back) wrong.push(`${n} ${name} turns ${j.turn.toFixed(1)}, back ${j.back.toFixed(1)}`) }
      // many of them go lower than those in the hall did, in the same time
      for (const b of LEGS) { const r = b.startsWith('thigh') ? thigh : calf; see(b, r.turn * 1.4, 1) }
      // this limit is our own choice, because nobody was recorded with their hands on their thighs: half as fast again as the fastest elbow of all the recordings
      for (const b of ARMS) see(b, elbow * 1.5, 4.5)
    }
    expect(wrong).toEqual([])
  }, LONG)

  test('a hand that goes back and forth is seen by what looks for it', () => {
    const goes = [0.57, 0.57, -0.31, 0.84, 0.84], hand: Vec3[] = [[0, 0, 0]]
    for (const v of goes) hand.push([0, 0, hand.at(-1)![2] + v * TICK])
    expect(backAndForth(hand, hand.map(() => 0))).not.toEqual([])
  })

  /** takes something up and sets it down: when a hand that has it goes back and forth, and how high the elbow of the free one comes over its shoulder with both feet down, metres */
  const takes = new Map<string, { turns: string[]; elbow: number }>()
  const take = (n: number, what: 'box' | 'tin') => {
    const had = takes.get(n + what)
    if (had) return had
    const own = createPerson(n), m = new People(createRig(measure(own)), own, known, drawOf(own.seed)), thing: Thing = what === 'box' ? { size: [0.4, 0.3, 0.3], mass: 5, at: [0, 0, 0], yaw: 0, roll: 0 } : { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }, hands: Record<'l' | 'r', Vec3[]> = { l: [], r: [] }, heading: number[] = []
    let elbow = -Infinity
    const go = (seconds: number) => { for (let i = 0; i < seconds / TICK; i++) {
      const f = m.advance(TICK), { position: p } = f.world
      heading.push(f.heading)
      for (const s of ['l', 'r'] as const) hands[s].push([...p[bone(`hand_${s}`)]])
      if (what === 'tin' && f.contact.l && f.contact.r) elbow = Math.max(elbow, p[bone('lowerarm_l')][1] - p[bone('upperarm_l')][1])
    } }
    m.advance(TICK)
    m.prepare(what === 'box' ? 'lift' : 'pick', thing, what === 'box' ? false : 'r')
    m.act()
    go(5.5)
    m.putDown()
    go(5.5)
    const out = { turns: (what === 'box' ? (['l', 'r'] as const) : (['r'] as const)).flatMap((s) => backAndForth(hands[s], heading).map((w) => `${n} ${what} ${s} ${w}`)), elbow }
    takes.set(n + what, out)
    return out
  }

  test('take something up and set it down without a hand that goes back and forth', () => {
    const wrong = (CROWD ? everybody : TAKES).flatMap((n) => (['box', 'tin'] as const).flatMap((what) => take(n, what).turns)), had = TURNS.filter((k) => wrong.some((w) => w.startsWith(k)))
    expect(wrong.filter((w) => !TURNS.some((k) => w.startsWith(k)))).toEqual([])
    // whoever repairs them takes them off the list
    expect(had).toEqual(TURNS)
  }, LONG)

  test('take something light with the elbow of the free arm under its shoulder, for as long as both feet are down', () => {
    expect((CROWD ? everybody : WINGS).map((n) => [n, take(n, 'tin').elbow] as const).filter(([, high]) => high > -UNDER).map(([n, high]) => `${n} ${(100 * high).toFixed(1)} cm`)).toEqual([])
  }, LONG)

  // In a film the hand hung before the knee it seemed to lean on. Measured on the bent skin, from when the palm comes to the leg to when it leaves it: neither off it nor in it
  test('lean on the leg itself with the free hand when they stoop: the palm touches it, the fingers lie over it and nothing goes into it', () => {
    const wrong: string[] = [], most = { palm: -Infinity, finger: -Infinity, deep: -Infinity, elbow: -Infinity }
    for (const n of CROWD ? everybody : LEANS) {
      const own = createPerson(n), f = figure(own), touch = touching(f), m = new People(createRig(f.measures), own, known, drawOf(own.seed)), thing: Thing = { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }
      // a leg behind is for those who trust the other one, and their free arm goes back
      if (own.age < 60 && f.measures.bmi < 30) continue
      m.wear({ lap: bareLap(f) })
      m.advance(TICK)
      for (const act of ['takes', 'lays down'] as const) {
        if (act === 'takes') { m.prepare('pick', thing, 'r'); m.act() } else m.putDown()
        const seen: (Touch & { high: number })[] = [], stood = m.current.world.position[bone('upperarm_l')][1]
        for (let i = 0; i < 330; i++) {
          const { world: { position: p }, pose } = m.advance(TICK), high = p[bone('upperarm_l')][1]
          if (high > stood - 0.03) continue
          most.elbow = Math.max(most.elbow, p[bone('lowerarm_l')][1] - high)
          if (i % 6 === 0) seen.push({ ...touch(pose), high })
        }
        const on = (t: Touch) => t.palm < 0.016, first = seen.findIndex(on), last = seen.findLastIndex(on), leans = seen.slice(first, last + 1), low = seen.reduce((a, t, i) => (t.high < seen[a].high ? i : a), 0)
        const palm = Math.max(...leans.map((t) => t.palm)), deep = seen.reduce((a, t) => (t.deep > a.deep ? t : a)), rest = seen[low].fingers.toSorted((a, b) => a - b)
        most.palm = Math.max(most.palm, palm), most.deep = Math.max(most.deep, deep.deep), most.finger = Math.max(most.finger, rest[2])
        // it is there well before the lowest moment and well after it
        if (first < 0 || low - first < 3 || last - low < 3) wrong.push(`${n} ${act} without leaning on the leg`)
        else if (palm > 0.016) wrong.push(`${n} ${act}: the palm comes off by ${(1000 * palm).toFixed(1)} mm`)
        if (deep.deep > 0.01) wrong.push(`${n} ${act}: ${deep.bone} is ${(1000 * deep.deep).toFixed(1)} mm in the leg`)
        // three of four: beside a narrow knee there is nothing under one of them
        if (rest[2] > 0.025) wrong.push(`${n} ${act}: fingers in the air, ${seen[low].fingers.map((v) => (1000 * v).toFixed(0)).join(' ')} mm`)
      }
    }
    console.log(`the free hand of who stoops: palm off by ${(1000 * most.palm).toFixed(1)} mm at most, in by ${(1000 * most.deep).toFixed(1)}, third finger off by ${(1000 * most.finger).toFixed(1)}; the elbow ${(-100 * most.elbow).toFixed(1)} cm under its shoulder at least`)
    expect(wrong).toEqual([])
  }, LONG)

  // Told of trousers, as the page tells everybody, heavy women still had it 6 cm over the shoulder: the hand lies higher on cloth, and only bare skin was looked at
  test('keep the free elbow under its shoulder and out of the body when they stoop, told of bare skin, of trousers or of nothing, and it never springs from one place to another', () => {
    const wrong: string[] = [], most = { over: -Infinity, trunk: -Infinity, legs: -Infinity, step: 0, jolt: 0 }
    for (const n of CROWD ? everybody : ELBOWS) {
      const own = createPerson(n), f = figure(own)
      if (own.age < 60 && f.measures.bmi < 30) continue
      const inside = elbowing(f), tells = { skin: { lap: bareLap(f) }, trousers: { lap: lap(dress(toQuery(own)), f.joined, f.measures, FOLDS, f.body.scale) }, nothing: undefined }
      for (const [told, worn] of Object.entries(tells)) {
        const m = new People(createRig(f.measures), own, known, drawOf(own.seed)), thing: Thing = { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }, at = (b: string) => m.current.world.position[bone(b)], been: Vec3[] = [], see = { over: -Infinity, trunk: -Infinity, legs: -Infinity, step: 0, jolt: 0 }
        if (worn) m.wear(worn)
        m.advance(TICK)
        const stood = at('upperarm_l')[1]
        for (let i = 0; i < 660; i++) {
          if (!i) { m.prepare('pick', thing, 'r'); m.act() }
          if (i === 330) m.putDown()
          const { contact, pose } = m.advance(TICK), elbow = at('lowerarm_l'), high = at('upperarm_l')[1]
          been.push([...elbow])
          const [a, b, c] = been.slice(-3), apart = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
          if (b) see.step = Math.max(see.step, apart(been.at(-1)!, been.at(-2)!))
          if (c) see.jolt = Math.max(see.jolt, Math.hypot(...a.map((v, k) => v - 2 * b[k] + c[k])) / TICK ** 2 / 9.81)
          if (contact.l && contact.r) see.over = Math.max(see.over, elbow[1] - high)
          if (high < 0.93 * stood && i % 10 === 0) { const deep = inside(pose); see.trunk = Math.max(see.trunk, deep.trunk), see.legs = Math.max(see.legs, deep.legs) }
        }
        for (const k of Object.keys(most) as (keyof typeof most)[]) most[k] = Math.max(most[k], see[k])
        const say = (what: string, is: boolean) => { if (is) wrong.push(`${n} told of ${told}: ${what}`) }
        say(`${(100 * see.over).toFixed(1)} cm over the shoulder`, see.over > (told === 'skin' ? -0.025 : -UNDER))
        say(`${(1000 * see.trunk).toFixed(0)} mm in the trunk`, see.trunk > 0.01), say(`${(1000 * see.legs).toFixed(0)} mm in a leg`, see.legs > 0.01)
        // on its way down and up it goes 4 cm in a tick; where it changed sides it was 10 to 50
        say(`${(1000 * see.step).toFixed(0)} mm in one tick`, see.step > 0.05), say(`a jolt of ${see.jolt.toFixed(1)} g`, see.jolt > 9)
      }
    }
    console.log(`the free elbow of who stoops: ${(-100 * most.over).toFixed(1)} cm under its shoulder at least, in the trunk by ${(1000 * most.trunk).toFixed(1)} mm at most, in a leg by ${(1000 * most.legs).toFixed(1)}; ${(1000 * most.step).toFixed(0)} mm in one tick at most, a jolt of ${most.jolt.toFixed(1)} g`)
    expect(wrong).toEqual([])
  }, LONG)

  test('take something light, and lay it down, with an arm that goes past the outside of the thigh and not through it', () => {
    const wrong: string[] = []
    let most = 0
    for (const n of CROWD ? everybody : REACH) {
      const own = createPerson(n), f = figure(own)
      if (own.age < 60 && f.measures.bmi < 30) continue
      const inside = elbowing(f, 'r'), m = new People(createRig(f.measures), own, known, drawOf(own.seed)), thing: Thing = { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }, high = () => m.current.world.position[bone('upperarm_r')][1]
      m.wear({ lap: bareLap(f) })
      m.advance(TICK)
      const stood = high()
      let deep = 0
      for (let i = 0; i < 660; i++) {
        if (!i) { m.prepare('pick', thing, 'r'); m.act() }
        if (i === 330) m.putDown()
        const { pose } = m.advance(TICK)
        if (high() < 0.93 * stood && i % 6 === 0) deep = Math.max(deep, inside(pose).legs)
      }
      most = Math.max(most, deep)
      if (deep > 0.01) wrong.push(`${n}: ${(1000 * deep).toFixed(0)} mm`)
    }
    console.log(`the arm that takes something light is ${(1000 * most).toFixed(0)} mm in a leg at most`)
    expect(wrong).toEqual([])
  }, LONG)

  test('stop from a run without a leg that locks and springs open', () => {
    const halt = recorded('steps', ['halt']), wrong: string[] = []
    // the stride they are in goes on to its end, so the speed of a run is right as well; the table says what 95 of 100 strides keep to
    const most = { thigh: 1.1 * Math.max(halt.thigh.turn, FASTEST.run.hip * TICK), calf: 1.1 * Math.max(halt.calf.turn, FASTEST.run.knee * TICK) }
    for (const { who, name, walks, runs } of halts) {
      const w = new Watched(who)
      if (walks) (w.mover.command({ action: 'walk', speed: 1.7 }), w.go(walks))
      w.mover.command({ action: 'run' })
      w.go(runs)
      const told = w.now
      w.mover.command({ action: 'stop' })
      w.go(75)
      for (const b of LEGS) {
        const part = b.startsWith('thigh') ? 'thigh' : 'calf', j = w.jolt(b, told)
        if (j.turn > most[part] || j.back > halt[part].back) wrong.push(`${name} after ${runs} ${b} turns ${j.turn.toFixed(1)}, back ${j.back.toFixed(1)}`)
      }
    }
    const known = wrong.filter((w) => STILL.some((k) => w.startsWith(k)))
    expect(wrong.filter((w) => !known.includes(w))).toEqual([])
    // whoever repairs them takes them off the list
    expect(known).toHaveLength(STILL.length)
  }, LONG)
})
