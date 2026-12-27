/** node tools/move-golden.ts [--write]: compares the poses of every scenario with src/motion/golden.json, or records them. */
import { readFileSync, writeFileSync } from 'node:fs'
import { fingerprint, WHO } from '../src/motion/golden.ts'
import { SCENARIOS, type ScenarioName } from '../src/motion/scenarios.ts'

const FILE = 'src/motion/golden.json'
const now = Object.fromEntries(Object.entries(WHO).map(([who, make]) => [who, Object.fromEntries((Object.keys(SCENARIOS) as ScenarioName[]).map((name) => [name, fingerprint(name, (mover) => mover.advance(1 / 60), make)]))]))
if (process.argv.includes('--write')) writeFileSync(FILE, `${JSON.stringify({ node: process.version, ...now }, null, 1)}\n`)
else {
  const golden = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Record<string, string>>
  const changed = Object.entries(now).flatMap(([who, all]) => Object.keys(all).filter((name) => all[name] !== golden[who]?.[name]).map((name) => `${who} ${name}`))
  console.log(changed.length ? `changed: ${changed.join(', ')}` : 'same bytes')
  process.exitCode = changed.length ? 1 : 0
}
