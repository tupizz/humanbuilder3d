/**
 * npx vitest run src/motion --reporter=json --outputFile=out/motion.json; node tools/move-baseline.ts out/motion.json [--check]
 *
 * Writes docs/move-baseline.json: every failing movement check with its value and its limit. With --check it writes
 * nothing and fails when a check fails that did not, or when a value got worse by more than 2 %.
 */
import { readFileSync, writeFileSync } from 'node:fs'

interface Failure { name: string; value: number | null; limit: number | null }
interface Report { numTotalTests: number; testResults: { assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] }

const FILE = 'docs/move-baseline.json'
const [from = 'out/motion.json', flag] = process.argv.slice(2)
const report = JSON.parse(readFileSync(from, 'utf8')) as Report
const failures: Failure[] = report.testResults
  .flatMap((file) => file.assertionResults)
  .filter((t) => t.status === 'failed')
  .map((t) => {
    const found = /expected (-?[\d.e+-]+) to be \w+(?: \w+)* (?:than|to) (-?[\d.e+-]+)/.exec(t.failureMessages[0] ?? '')
    return { name: t.fullName, value: found ? Number(Number(found[1]).toPrecision(5)) : null, limit: found ? Number(found[2]) : null }
  })
  .sort((a, b) => (a.name < b.name ? -1 : 1))

if (flag === '--check') {
  const before = new Map((JSON.parse(readFileSync(FILE, 'utf8')).failures as Failure[]).map((f) => [f.name, f]))
  const off = (f: Failure) => Math.abs((f.value ?? 0) - (f.limit ?? 0))
  const worse = failures.filter((f) => !before.has(f.name) || off(f) > off(before.get(f.name)!) + 0.02 * Math.abs(before.get(f.name)!.value ?? 0))
  for (const f of worse) console.log(before.has(f.name) ? 'worse' : 'new  ', f.name, before.get(f.name)?.value ?? '', '->', f.value, 'limit', f.limit)
  console.log(`${failures.length} fail, ${before.size} before, ${worse.length} new or worse`)
  process.exitCode = worse.length ? 1 : 0
} else {
  writeFileSync(FILE, `${JSON.stringify({ total: report.numTotalTests, failures }, null, 1)}\n`)
  console.log(`${failures.length} of ${report.numTotalTests} fail`)
}
