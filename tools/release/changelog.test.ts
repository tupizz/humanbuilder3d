// `npm run release` on a small repository: the version it writes, and what it tells the people who use the library.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Place } from './testing.ts'

let place: Place
beforeEach(() => void (place = new Place()))
afterEach(() => place.remove())

const release = async (how: string) => { const r = await place.run(null, 'release.ts', [how]); return { ...r, version: JSON.parse(place.read('package.json')).version as string } }
/** the notes of one version, without the heading */
const notes = (version: string) => place.read('CHANGELOG.md').split(/^## /m).find((s) => s.startsWith(`${version} `))!.split('\n').slice(1).join('\n').trim()

describe('npm run release', () => {
  it('writes the version in both files, and the first notes say what the library does', async () => {
    const { code, said, version } = await release('minor')
    expect(code, said).toBe(0)
    expect(version).toBe('0.1.0')
    const lock = JSON.parse(place.read('package-lock.json'))
    expect([lock.version, lock.packages[''].version, lock.packages['node_modules/other'].version]).toEqual(['0.1.0', '0.1.0', '0.0.0'])
    expect(place.read('CHANGELOG.md').split('\n')[0]).toMatch(/do not edit/i)
    expect(notes('0.1.0')).toMatch(/three\.js/)
    expect(notes('0.1.0')).not.toMatch(/^- People$/m)
    // it shows what changed and leaves the commit to a person
    expect(said).toContain('0.1.0')
    expect(place.git('log', '-1', '--format=%s')).toBe('feat: people')
  })

  it.each([
    ['0.1.0', 'patch', '0.1.1'], ['0.1.9', 'minor', '0.2.0'], ['0.9.3', 'major', '1.0.0'], ['0.1.0', '0.2.0-beta.1', '0.2.0-beta.1'],
    ['0.2.0-beta.1', 'minor', '0.2.0'], ['0.2.0-beta.1', 'patch', '0.2.0'], ['0.2.0-beta.9', '0.2.0-beta.10', '0.2.0-beta.10'], ['0.2.0-beta.1', '0.2.0', '0.2.0'],
  ])('%s, %s: %s', async (from, how, to) => {
    place.version(from)
    expect((await release(how)).version).toBe(to)
  })

  it.each([['0.2.0', '0.1.9'], ['0.2.0', '0.2.0'], ['0.2.0', '0.2.0-beta.1'], ['0.2.0', '1.0'], ['0.2.0', 'v0.3.0'], ['0.2.0', '01.0.0'], ['0.2.0', ''], ['0.2.0', '0.3.0+mac']])('%s cannot become %j, and nothing is written', async (from, to) => {
    const before = place.version(from), { code } = await release(to)
    expect(code).not.toBe(0)
    expect(place.git('status', '--porcelain')).toBe('')
    expect(place.head()).toBe(before)
  })

  it('does nothing while something is not committed, a new file included', async () => {
    place.write('new.txt', 'x')
    const { code, said, version } = await release('patch')
    expect(code).not.toBe(0)
    expect(said).toContain('new.txt')
    expect(version).toBe('0.0.0')
  })

  it('tells only what somebody who installs the package can notice', async () => {
    place.version('0.1.0')
    place.change('feat(hair): curls that move in the wind', 'src/body.ts')
    place.change('fix: a person can be 2.10 m tall', 'src/body.ts')
    place.change('perf(crowd): half the time for each person', 'src/body.ts')
    place.change('feat(api)!: `add` asks for a name', 'src/body.ts')
    place.write('src/body.ts', 'x')
    place.commit('refactor(body): one table\n\nBREAKING CHANGE: `weigh` gives kilograms')
    place.change('fix(site): the menu closes', 'site/menu.ts')
    place.change('feat(demo): a new button', 'src/viewer/button.ts')
    place.change('feat(site): the address keeps the person', 'src/body.ts')
    place.change('fix(crowd): crowd.add takes `null`', 'src/body.ts')
    place.change('test(body): more people', 'src/body.ts')
    place.change('fix(body): the test of the elbow', 'src/body.test.ts')
    place.change('docs: how to walk', 'docs/guide.md')
    place.change('chore: tidy', 'src/body.ts')
    place.change('no type at all', 'src/body.ts')
    const { code, said } = await release('minor')
    expect(code, said).toBe(0)
    expect(notes('0.2.0')).toBe(`### Breaking changes

- **Body:** \`weigh\` gives kilograms
- **API:** \`add\` asks for a name

### New

- **Hair:** Curls that move in the wind

### Faster

- **Crowd:** Half the time for each person

### Fixed

- **Crowd:** crowd.add takes \`null\`
- A person can be 2.10 m tall`)
  })

  it('counts from the last version that came to main, with the branches that came in after it', async () => {
    // a branch from before the version, merged after it
    place.git('checkout', '-q', '-b', 'late')
    place.change('fix: from a late branch', 'src/body.ts')
    place.git('checkout', '-q', 'main')
    place.change('fix: before the version', 'src/crowd/lists.ts')
    place.git('checkout', '-q', '-b', 'release')
    place.version('0.1.0')
    place.git('checkout', '-q', 'main')
    place.git('merge', '-q', '--no-ff', '-m', 'merge: release', 'release')
    place.git('merge', '-q', '--no-ff', '-m', 'merge: late', 'late')
    await release('patch')
    expect(notes('0.1.1')).toContain('From a late branch')
    expect(notes('0.1.1')).not.toContain('Before the version')
    // the older section stays as it was
    expect(notes('0.1.0')).toBe('- Something new.')
  })

  it('takes the tag when there is one, also from the public copy, whose commits have other names', async () => {
    place.version('0.1.0')
    const here = place.change('fix: in the same push as the version', 'src/body.ts')
    // the same files in a history of its own
    const copy = place.git('commit-tree', `${here}^{tree}`, '-m', 'copy')
    place.git('tag', 'v0.1.0', copy)
    place.change('fix: after it', 'src/body.ts')
    await release('patch')
    expect(notes('0.1.1')).toContain('After it')
    expect(notes('0.1.1')).not.toContain('In the same push')
  })

  it('tells a stable version everything since the last stable one, not since its own beta', async () => {
    place.version('0.1.0')
    place.change('feat: before the beta', 'src/body.ts')
    place.version('0.2.0-beta.1')
    place.change('fix: after the beta', 'src/body.ts')
    await release('0.2.0-beta.2')
    expect(notes('0.2.0-beta.2')).not.toContain('Before the beta')
    place.git('checkout', '-q', '--', '.')
    await release('0.2.0')
    expect(notes('0.2.0')).toContain('Before the beta')
    expect(notes('0.2.0')).toContain('After the beta')
  })

  it('says so when nothing changed for whoever installs it', async () => {
    place.version('0.1.0')
    const { code } = await release('patch')
    expect(code).toBe(0)
    expect(notes('0.1.1')).toMatch(/same/i)
  })
})
