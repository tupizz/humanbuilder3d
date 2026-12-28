/**
 * KNOWN=off npx vitest run src/motion --reporter=json --outputFile=out/motion.json; node tools/move-baseline.ts out/motion.json [--check]
 *
 * With MOVES=engine before both commands, and only the three files the old engine is judged by (`npm run check:engine` names them), it is about our old engine alone.
 * Writes docs/move-baseline.json or docs/engine-baseline.json: every failing movement check with its value and its limit. With --check it writes
 * nothing and fails when a check fails that did not, or when a value got worse by more than 2 %.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { listOf, reading, worse, type Failure } from './reading.ts'

interface Report { numTotalTests: number; testResults: { assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] }

const FILE = listOf()
const [from = 'out/motion.json', flag] = process.argv.slice(2)
const report = JSON.parse(readFileSync(from, 'utf8')) as Report
const failures: Failure[] = report.testResults
  .flatMap((file) => file.assertionResults)
  .filter((t) => t.status === 'failed')
  .map((t): Failure => ({ name: t.fullName, ...reading(t.failureMessages[0]) }))
  .sort((a, b) => (a.name < b.name ? -1 : 1))

if (flag === '--check') {
  const before = new Map((JSON.parse(readFileSync(FILE, 'utf8')).failures as Failure[]).map((f) => [f.name, f]))
  const bad = failures.filter((f) => !before.has(f.name) || worse(f, before.get(f.name)!))
  for (const f of bad) console.log(before.has(f.name) ? 'worse' : 'new  ', f.name, before.get(f.name)?.value ?? '', '->', f.value, 'limit', f.limit)
  console.log(`${failures.length} fail, ${before.size} before, ${bad.length} new or worse`)
  process.exitCode = bad.length ? 1 : 0
} else {
  writeFileSync(FILE, `${JSON.stringify({ total: report.numTotalTests, failures }, null, 1)}\n`)
  console.log(`${failures.length} of ${report.numTotalTests} fail`)
}
