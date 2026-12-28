/** What a tick of three people costs, our old engine and the page side by side: node tools/base-movimento/cost.ts [what] [people] [turns]
 *  Both do the same in one process, a tick of the one and then a tick of the other, and who goes first changes every tick. The same run is made
 *  several times over, and of every tick the quickest counts: what else the computer does then adds little. */
import { createPerson } from '../../src/human/fields.ts'
import { engine, moves } from '../../src/motion/analyse.ts'
import type { Command } from '../../src/motion/mover.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'

const [what = 'stairs', people = '3', turns = '8'] = process.argv.slice(2)
const WHO = [[30, 1.78, 74, 'male'], [25, 1.5, 47, 'female'], [68, 1.6, 68, 'female'], [45, 1.72, 104, 'male'], [75, 1.7, 72, 'male']] as const
const START: Record<string, Command> = { stand: { action: 'stop' }, walk: { action: 'walk' }, run: { action: 'run' }, crouch: { action: 'crouch', depth: 1 }, stairs: { action: 'stairs', direction: 'up', count: 30 } }
const WARM = 120, LONG = 420, sides = [engine, moves]
const least = sides.map(() => new Array<number>(LONG).fill(Infinity)), before = process.cpuUsage(), began = performance.now()
for (let turn = 0; turn < Number(turns); turn++) {
  const all = sides.map((make) => Array.from({ length: Number(people) }, (_, i) => { const [age, height, weight, sex] = WHO[i % 5], p = createPerson({ seed: i + 1, age, height, weight, sex }); return make(createRig(measure(p)), p) }))
  for (const side of all) for (const m of side) void m.command(START[what])
  for (let i = 0; i < LONG; i++) for (const s of (i + turn) % 2 ? [0, 1] : [1, 0]) {
    const a = performance.now()
    for (const m of all[s]) m.advance(1 / 60)
    least[s][i] = Math.min(least[s][i], performance.now() - a)
  }
}
const used = process.cpuUsage(before), share = (used.user + used.system) / 1000 / (performance.now() - began)
least.forEach((ticks, s) => { const t = ticks.slice(WARM).sort((a, b) => a - b); console.log(`${what}, ${people} people, ${s ? 'page' : 'old engine'}: ${t[t.length >> 1].toFixed(2)} ms, 95 of 100 under ${t[Math.floor(t.length * 0.95)].toFixed(2)}`) })
console.log(`${turns} turns; the process had ${(share * 100).toFixed(0)} % of a core`)
