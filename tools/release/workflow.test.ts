// The rules that a workflow file cannot say about itself. Whether GitHub likes it is asked from actionlint and from a run.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '../..'), read = (f: string) => readFileSync(join(root, f), 'utf8')
const release = read('.github/workflows/release.yml'), check = read('.github/workflows/check.yml')
/** every job of the release, by name */
const jobs = Object.fromEntries(release.split(/^jobs:\n/m)[1].split(/^ {2}(?=\w[\w-]*:\n)/m).filter((j) => j.trim() && !j.trim().startsWith('#')).map((j) => [j.slice(0, j.indexOf(':')), j]))
const imports = (file: string, seen = new Set<string>()): Set<string> => {
  for (const [, from] of read(file).matchAll(/(?:from|import)\s*\(?'([^']+)'/g)) {
    const to = from.startsWith('.') ? join(file, '..', from) : from
    if (!seen.has(to)) { seen.add(to); if (from.startsWith('.')) imports(to, seen) }
  }
  return seen
}

describe('the workflows', () => {
  it('hold every action of others to one commit, with its version beside it', () => {
    for (const [, action, rest] of (release + check).matchAll(/uses: ([^\s@]+)(.*)/g)) if (!action.startsWith('./')) expect(rest, action).toMatch(/^@[0-9a-f]{40} # v\d+\.\d+\.\d+$/)
  })

  it('put nothing from outside into a command', () => {
    for (const text of [release, check]) for (const [run] of text.matchAll(/^( *)-? *run: (?:\|\n(?:\1 {2,}.*\n)+|.*)/gm)) expect(run.replace(/\$\{\{ (matrix\.part|strategy\.job-total) \}\}/g, '')).not.toContain('${{')
  })

  it('run only scripts that a computer can run too', () => {
    const steps = [...release.matchAll(/run: (.*)/g)].map((m) => m[1])
    expect(steps.length).toBeGreaterThan(5)
    for (const step of steps) expect(step).toMatch(/^(npm ci --ignore-scripts|node tools\/release\/\w+\.ts( .*)?)$/)
  })
})

describe('the release', () => {
  it('gives each job only what it needs', () => {
    expect(release.split('jobs:')[0]).toMatch(/^permissions: \{\}$/m)
    const may = (word: string) => Object.keys(jobs).filter((j) => jobs[j].includes(word))
    expect(may('id-token: write')).toEqual(['publish'])
    expect(may('contents: write')).toEqual(['announce'])
    expect(release).not.toMatch(/secrets\./)
  })

  it('does nothing in the copy of somebody else, where it would make our tags and releases', () => {
    expect(jobs.plan).toMatch(/^ {4}if: github\.repository == 'tupizz\/humanbuilder3d'$/m)
    // every other job waits for the plan, and one that may run after a job that did not asks for its answer
    for (const [name, job] of Object.entries(jobs)) if (name !== 'plan') expect(job, name).toMatch(/needs: (plan$|\[plan, )/m)
    for (const [name, job] of Object.entries(jobs)) if (job.includes('cancelled()')) expect(job, name).toMatch(/needs\.\w+\.(result == 'success'|outputs\.go == )/)
  })

  it('installs nothing where it may publish', () => {
    expect(jobs.publish).not.toMatch(/npm (ci|i|install)\b/)
    for (const from of imports('tools/release/publish.ts')) expect(from).toMatch(/^node:|^tools\/release\//)
    expect(jobs.publish).toMatch(/environment: npm/)
    // nothing goes out before the tests, and before the packed file worked in an empty project
    expect(jobs.publish).toMatch(/needs: \[plan, check, pack, try\]/)
  })

  it('installs the packed file in a job that hands nothing on, and compares it with the sum of the job that made it', () => {
    expect(jobs.pack).not.toContain('try.ts')
    expect(jobs.try).toMatch(/needs: \[plan, pack\]/)
    expect(jobs.try).not.toMatch(/upload-artifact|outputs:$/m)
    for (const job of ['try', 'publish']) expect(jobs[job], job).toContain('SHA512: ${{ needs.pack.outputs.sha512 }}')
    for (const file of ['tools/release/pack.ts', 'tools/release/publish.ts']) expect([...imports(file)], file).not.toContain('tools/release/install.ts')
  })

  it('takes the tests from check.yml, and neither cancels the other', () => {
    expect(jobs.check).toContain('uses: ./.github/workflows/check.yml')
    expect(check).toMatch(/^ {2}workflow_call:$/m)
    const own = (text: string) => text.match(/^concurrency:\n((?: {2}.*\n)+)/m)![1]
    expect(own(release)).toMatch(/cancel-in-progress: false/)
    // a pull request gives way to its next push, a release to nobody
    expect(own(check)).toMatch(/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/)
    expect(own(check)).toContain('github.run_id')
  })

  it('has no script that nobody calls', () => {
    const called = readdirSync(join(root, 'tools/release')).filter((f) => release.includes(`tools/release/${f}`)).sort()
    expect(called).toEqual(['announce.ts', 'install.ts', 'next.ts', 'pack.ts', 'plan.ts', 'publish.ts', 'try.ts'])
  })
})
