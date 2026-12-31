// `npm run release` on a small repository: the version it writes, and what it tells the people who use the library.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fake, type Fake } from './fake.ts'
import { Place } from './testing.ts'

let place: Place, net: Fake
beforeEach(async () => { place = new Place(); net = await fake() })
afterEach(async () => { place.remove(); await net.close() })

const release = async (how: string, ...more: string[]) => { const r = await place.run(net, 'release.ts', [how, ...more]); return { ...r, version: JSON.parse(place.read('package.json')).version as string } }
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

  it.each([['0.2.0', '0.1.9'], ['0.2.0', '0.2.0-beta.1'], ['0.2.0', '1.0'], ['0.2.0', 'v0.3.0'], ['0.2.0', '01.0.0'], ['0.2.0', ''], ['0.2.0', '0.3.0+mac']])('%s cannot become %j, and nothing is written', async (from, to) => {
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

  it('writes the notes of a version again while npm does not have it, with what was mended since', async () => {
    place.version('0.1.0')
    place.change('feat: a hat', 'src/body.ts')
    await release('0.2.0')
    place.commit('chore(release): 0.2.0')
    place.change('fix: the hat stays on', 'src/body.ts')
    const { code, said, version } = await release('0.2.0')
    expect([code, version], said).toEqual([0, '0.2.0'])
    expect(notes('0.2.0')).toBe('### New\n\n- A hat\n\n### Fixed\n\n- The hat stays on')
    expect(place.read('CHANGELOG.md').match(/^## .*$/gm)!.map((h) => h.split(' ')[1])).toEqual(['0.2.0', '0.1.0'])

    place.commit('docs(release): the notes of 0.2.0 again')
    net.add('humanbuilder3d', '0.1.0', {}, Buffer.from('0.1.0'))
    net.add('humanbuilder3d', '0.2.0', {}, Buffer.from('0.2.0'))
    expect((await release('0.2.0')).code).not.toBe(0)
    net.unpublish('humanbuilder3d', '0.2.0')
    expect((await release('0.2.0')).code).not.toBe(0)
    expect(place.git('status', '--porcelain')).toBe('')
  })

  it('tells everything since a version of your choice, when the one between never came out', async () => {
    place.version('0.1.0')
    place.change('feat: a hat', 'src/body.ts')
    await release('0.2.0')
    place.commit('chore(release): 0.2.0')
    place.change('fix: the hat stays on', 'src/body.ts')
    expect((await release('0.3.0', '--since', '0.1.5')).code).not.toBe(0)
    expect(place.git('status', '--porcelain')).toBe('')
    const { code, said } = await release('0.3.0', '--since', '0.1.0')
    expect(code, said).toBe(0)
    expect(notes('0.3.0')).toContain('- A hat')
    expect(notes('0.3.0')).toContain('- The hat stays on')
    // nobody ever got 0.2.0, so it is not told as if somebody had
    expect(place.read('CHANGELOG.md').match(/^## .*$/gm)!.map((h) => h.split(' ')[1])).toEqual(['0.3.0', '0.1.0'])
  })

  it('says so when nothing changed for whoever installs it', async () => {
    place.version('0.1.0')
    const { code } = await release('patch')
    expect(code).toBe(0)
    expect(notes('0.1.1')).toMatch(/same/i)
  })
})

describe('what was taken back', () => {
  const revert = (commit: string, ...more: string[]) => { place.git('revert', '--no-edit', ...more, commit); return place.head() }
  const same = 'The library does the same as before. Only its package was made again.'

  it('after a version that had it is told, with what it was', async () => {
    const hat = place.change('feat(hair)!: a hat that nobody asked for', 'src/body.ts')
    place.version('0.1.0')
    revert(hat)
    await release('patch')
    expect(notes('0.1.1')).toBe('### Fixed\n\n- **Hair:** Taken back: a hat that nobody asked for')
  })

  it('before anybody had it is not told, and neither is what it was', async () => {
    place.version('0.1.0')
    const hat = place.change('feat(api)!: a hat', 'src/body.ts')
    place.change('fix: something else', 'src/crowd/lists.ts')
    revert(hat)
    await release('patch')
    expect(notes('0.1.1')).toBe('### Fixed\n\n- Something else')
  })

  it('and brought in again is there, whatever git calls it', async () => {
    place.version('0.1.0')
    const hat = place.change('feat: a hat', 'src/body.ts')
    revert(revert(hat))
    await release('patch')
    expect(notes('0.1.1')).toBe('### New\n\n- A hat')
  })

  it('in one version and brought in again in the next is told as back', async () => {
    const hat = place.change('feat(hair): a hat', 'src/body.ts')
    place.version('0.1.0')
    const back = revert(hat)
    place.write('package.json', place.read('package.json').replace('0.1.0', '0.1.1'))
    place.commit('chore(release): 0.1.1')
    revert(back)
    await release('patch')
    expect(notes('0.1.2')).toBe('### Fixed\n\n- **Hair:** Back again: a hat')
  })

  it('and brought in again after a version that had it changes nothing', async () => {
    const hat = place.change('feat: a hat', 'src/body.ts')
    place.version('0.1.0')
    revert(revert(hat))
    await release('patch')
    expect(notes('0.1.1')).toBe(same)
  })

  it('with a whole branch is told one by one', async () => {
    place.git('checkout', '-q', '-b', 'hats')
    place.change('feat: a hat', 'src/body.ts')
    place.change('test: of the hat', 'src/body.test.ts')
    place.change('fix(body): the ears under it', 'src/crowd/lists.ts')
    place.git('checkout', '-q', 'main')
    place.git('merge', '-q', '--no-ff', '-m', 'merge: hats', 'hats')
    const merge = place.head()
    place.version('0.1.0')
    revert(merge, '-m', '1')
    await release('patch')
    expect(notes('0.1.1').split('\n').filter(Boolean).sort()).toEqual(['### Fixed', '- **Body:** Taken back: the ears under it', '- Taken back: a hat'].sort())
  })

  it('by a commit that names the number of the public copy is found by its words', async () => {
    place.change('feat: a hat', 'src/body.ts')
    place.version('0.1.0')
    place.change(`Revert "feat: a hat"\n\nThis reverts commit ${'0123456789'.repeat(4)}.`, 'src/body.ts')
    await release('patch')
    expect(notes('0.1.1')).toBe('### Fixed\n\n- Taken back: a hat')
  })

  it('and is ours alone is not told', async () => {
    const test = place.change('test: more people', 'src/body.ts'), menu = place.change('fix(site): the menu', 'src/crowd/lists.ts'), page = place.change('fix: a page', 'site/page.ts')
    place.version('0.1.0')
    for (const one of [page, menu, test]) revert(one)
    await release('patch')
    expect(notes('0.1.1')).toBe(same)
  })
})
