/** node tools/move-golden.ts [--write]: compares where the joints are in every scenario with src/motion/golden.json, or records them. */
import { readFileSync, writeFileSync } from 'node:fs'
import { furthest, NEAR, pack, places, unpack } from '../src/motion/golden.ts'
import { SCENARIOS, type ScenarioName } from '../src/motion/scenarios.ts'

const FILE = 'src/motion/golden.json', all = (Object.keys(SCENARIOS) as ScenarioName[]).map((name) => [name, places(name, (mover) => mover.advance(1 / 60))] as const)
if (process.argv.includes('--write')) writeFileSync(FILE, `${JSON.stringify({ scenes: Object.fromEntries(all.map(([name, is]) => [name, pack(is)])) }, null, 1)}\n`)
else {
  const { scenes } = JSON.parse(readFileSync(FILE, 'utf8')) as { scenes: Record<string, string> }
  for (const [name, is] of all) {
    const { off, point, second } = furthest(is, unpack(scenes[name])), far = !(off < NEAR)
    console.log(`${name}: ${(off * 1000).toFixed(2)} mm${far ? `, ${point} at ${second.toFixed(2)} s: changed` : ''}`)
    if (far) process.exitCode = 1
  }
}
