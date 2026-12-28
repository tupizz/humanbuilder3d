/**
 * node tools/life-record.ts <wait|turn|behind|hip> [group 0-7] [seconds]
 *   wait     nothing happens
 *   turn     a ball rolls behind them after a second
 *   behind   everybody keeps both hands behind the back the whole time, or on the hips with `hip`
 * Judges the finished bodies on their real skin and adds one line to out/life/records.jsonl: commit, group, seeds, seconds, what came out, and the command that gives the same again.
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { bone } from '../src/body/skeleton.ts'
import { cast } from '../src/life/cast.ts'
import { free } from '../src/life/touch.ts'
import { Wait } from '../src/life/wait.ts'
import { Waiting } from '../src/life/waiting.ts'
import { slip, type Moment } from '../src/motion/analyse.ts'
import { fitted } from './life-clay.ts'
import { DATA, figure } from './preview/subjects/learned.ts'
import { gaps, part } from './skin-gap.ts'

const [kind = 'wait', group = '0', seconds = '20'] = process.argv.slice(2)
if (!['wait', 'turn', 'behind', 'hip'].includes(kind)) throw new Error(`no scenario called ${kind}`)
if (kind === 'behind' || kind === 'hip') {
  const step = Wait.prototype.step, held = { ...free(), [kind]: 1 }
  Wait.prototype.step = function (...given) {
    const moment = step.apply(this, given)
    return { ...moment, hold: { l: held, r: held, over: moment.hold.over } }
  }
}

const members = cast(Number(group)), bodies = members.map((m) => figure(m.person)), waiting = new Waiting(members, true, undefined, bodies.map(fitted))
const { indices } = DATA.worn, SIDES = ['l', 'r'] as const
const skins = bodies.map(({ joined }) => ({ trunk: part(joined, indices, /^(pelvis|spine|thigh|hip)/), hands: SIDES.map((s) => part(joined, indices, new RegExp(`^(hand|thumb|index|middle|ring|pinky).*_${s}$`))) }))
const moments: Moment[][] = members.map(() => []), gap = members.map(() => [[], []] as number[][]), fast = members.map(() => 0)
for (let i = 0; i < 360; i++) waiting.step()
const start = waiting.people.map((p) => p.frame.world.position[bone('pelvis')][1])
for (let i = 0; i < Number(seconds) * 60; i++) {
  if (kind === 'turn' && i === 60) waiting.roll(-1.2, -1.5)
  waiting.step()
  waiting.people.forEach(({ frame, before, mover }, k) => {
    moments[k].push({ frame, soles: mover.soles(), clearance: { l: 0, r: 0 }, leg: {} as Moment['leg'] })
    for (const s of SIDES) {
      const from = (f: typeof frame) => f.world.position[bone(`hand_${s}`)].map((v, a) => v - f.world.position[bone('spine_03')][a])
      const was = from(before)
      fast[k] = Math.max(fast[k], Math.hypot(...from(frame).map((v, a) => v - was[a])) * 60)
    }
    if (i % 30) return
    const { positions } = bodies[k].pose(frame.pose)
    skins[k].hands.forEach((hand, n) => gap[k][n].push(gaps(positions, indices, hand, skins[k].trunk, 0.05).reduce((a, b) => Math.min(a, b), 50)))
  })
}

const round = (v: number, digits = 1) => Number(v.toFixed(digits))
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const people = members.map(({ id, person }, k) => {
  const all = moments[k], turn = all.map((m) => m.frame.angles.pelvis!.turn! * (180 / Math.PI))
  return {
    id, seed: person.seed, age: person.age,
    fell: all.some(({ frame }) => frame.world.position[bone('pelvis')][1] < start[k] - 0.05),
    footSlides: round(slip(all) * 1000), fastestHand: round(fast[k], 2),
    // millimetres from the hand to trunk and hips, below nothing inside; 50 stands for further away
    handNearest: gap[k].map((v) => round(Math.min(...v))), handFurthest: gap[k].map((v) => round(Math.max(...v))),
    hipsTurned: round(Math.max(...turn) - Math.min(...turn)),
  }
})
const record = {
  commit: git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', 'src', 'tools') ? ' with changes' : ''),
  scenario: kind, group: Number(group), seconds: Number(seconds),
  passed: people.every((p) => !p.fell && p.footSlides < 1 && Math.min(...p.handNearest) >= -5),
  people, again: `node tools/life-record.ts ${kind} ${group} ${seconds}`,
}
mkdirSync('out/life', { recursive: true })
appendFileSync('out/life/records.jsonl', `${JSON.stringify(record)}\n`)
console.log(JSON.stringify(record, null, 1))
