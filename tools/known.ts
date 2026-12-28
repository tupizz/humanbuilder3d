/**
 * Loaded before every test file. A check listed in docs/move-baseline.json, or with MOVES=engine in docs/engine-baseline.json, has to fail, and by no more than 2 % worse
 * than its value there: when it passes, or gets worse, the suite is red. KNOWN=off judges every check plainly.
 */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, type RunnerTestCase } from 'vitest'
import { listOf, reading, worse, type Failure } from './reading.ts'

const off = process.env.KNOWN === 'off'
const known = new Map(((off ? { failures: [] } : JSON.parse(readFileSync(new URL(`../${listOf()}`, import.meta.url), 'utf8'))).failures as Failure[]).map((f) => [f.name, f]))

/** the name as the JSON report writes it */
const listed = (task: Readonly<RunnerTestCase>) => {
  const names: string[] = []
  for (let t: { name: string; suite?: { name: string } } | undefined = task; t; t = t.suite) names.unshift(t.name)
  return known.get(names.join(' '))
}
const expectFailure = (task: { fails?: boolean }, fails: boolean) => void (task.fails = fails)

if (!off) {
  beforeEach(({ task }) => {
    if (listed(task)) expectFailure(task, true)
  })
  afterEach(({ task }) => {
    const before = listed(task), message = task.result?.errors?.[0]?.message
    if (before && message && worse({ name: before.name, ...reading(message) }, before)) expectFailure(task, false)
  })
}
