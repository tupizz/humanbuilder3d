/**
 * Shares the test files among the machines of a round by how long each takes, and starts the longest first. Vitest deals them out by the hash of their names, as many files to each machine,
 * and one machine got twelve minutes of work where the other had seven. The seconds are in test-times.json; only their proportions count, so they may come from any machine:
 *
 *   npx vitest run --reporter=json --outputFile=out/tests.json && node tools/test-times.ts out/tests.json
 *
 * A file that is not listed yet runs all the same, and counts as a middling one until somebody measures again.
 */
import { relative } from 'node:path'
import { BaseSequencer, type TestSpecification } from 'vitest/node'
import times from './test-times.json' with { type: 'json' }

const MIDDLING = 60

/** Longest first, each to the machine that has the least to do so far. The same list gives the same shares on every machine. */
export function deal(files: readonly string[], machines: number, seconds: Readonly<Record<string, number>> = times): string[][] {
  const of = (f: string) => seconds[f] ?? MIDDLING, shares = Array.from({ length: machines }, () => ({ files: [] as string[], sum: 0 }))
  for (const f of files.toSorted((a, b) => of(b) - of(a) || (a < b ? -1 : 1))) {
    const least = shares.reduce((a, b) => (b.sum < a.sum ? b : a))
    least.files.push(f)
    least.sum += of(f)
  }
  return shares.map((s) => s.files)
}

export default class Longest extends BaseSequencer {
  private dealt(files: TestSpecification[], machines: number): TestSpecification[][] {
    const by = new Map(files.map((f) => [relative(this.ctx.config.root, f.moduleId).replaceAll('\\', '/'), f]))
    return deal([...by.keys()], machines).map((names) => names.map((name) => by.get(name)!))
  }
  override async shard(files: TestSpecification[]) {
    const { index, count } = this.ctx.config.shard!
    return this.dealt(files, count)[index - 1]
  }
  override async sort(files: TestSpecification[]) {
    return this.dealt(files, 1)[0]
  }
}
