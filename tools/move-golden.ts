/** node tools/move-golden.ts [--write]: compares the poses of every scenario with src/motion/golden.json, or records them. */
import { readFileSync, writeFileSync } from 'node:fs'
import { fingerprint } from '../src/motion/golden.ts'
import { SCENARIOS, type ScenarioName } from '../src/motion/scenarios.ts'

const FILE = 'src/motion/golden.json'
const scenarios = Object.fromEntries((Object.keys(SCENARIOS) as ScenarioName[]).map((name) => [name, fingerprint(name, (mover) => mover.advance(1 / 60))]))
if (process.argv.includes('--write')) writeFileSync(FILE, `${JSON.stringify({ node: process.version, scenarios }, null, 1)}\n`)
else {
  const golden = JSON.parse(readFileSync(FILE, 'utf8')).scenarios as Record<string, string>
  const changed = Object.keys(scenarios).filter((name) => scenarios[name as ScenarioName] !== golden[name])
  console.log(changed.length ? `changed: ${changed.join(', ')}` : 'same bytes')
  process.exitCode = changed.length ? 1 : 0
}
