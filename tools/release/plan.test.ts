// The first job: what a push to main asks for, told from the version, npm and GitHub.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fake, type Fake } from './fake.ts'
import { Place } from './testing.ts'

let place: Place, net: Fake
beforeEach(async () => { place = new Place(); net = await fake({ git: place.dir }) })
afterEach(async () => { place.remove(); await net.close() })

const plan = (env = {}) => place.run(net, 'plan.ts', [], env)
const onNpm = (version: string, commit = place.head(), tag?: string) => net.add('humanbuilder3d', version, { name: 'humanbuilder3d', gitHead: commit }, Buffer.from(version), tag)
const onGitHub = (version: string, commit: string, assets = [`humanbuilder3d-${version}.tgz`, `humanbuilder3d-${version}.tgz.sha512`]) => {
  net.refs.set(`tags/v${version}`, commit)
  net.releases.push({ id: 900, tag_name: `v${version}`, name: version, body: '', draft: false, prerelease: false, upload_url: '', assets: assets.map((name, i) => ({ id: i, name, size: 1, state: 'uploaded', bytes: Buffer.from('1') })) })
}

describe('a push to main', () => {
  it('without a version ends well and says why', async () => {
    const { code, out, summary } = await plan()
    expect([code, out.go]).toEqual([0, 'nothing'])
    expect(summary).toContain('0.0.0')
  })

  it('with a version that is on npm and released has nothing to do', async () => {
    const commit = place.version('0.1.0')
    onNpm('0.1.0')
    onGitHub('0.1.0', commit)
    place.change('fix: a later push', 'src/body.ts')
    const { code, out, summary } = await plan()
    expect([code, out.go]).toEqual([0, 'nothing'])
    expect(summary).toContain('0.1.0')
  })

  it('with a new version publishes it as latest, from this commit', async () => {
    onNpm('0.1.0')
    const commit = place.version('0.2.0'), { out } = await plan()
    expect(out).toMatchObject({ go: 'publish', version: '0.2.0', tag: 'latest', commit })
  })

  it('with a beta publishes it as next', async () => {
    onNpm('0.1.0')
    place.version('0.2.0-beta.1')
    expect((await plan()).out).toMatchObject({ go: 'publish', tag: 'next' })
  })

  it('with a package that npm does not know stops before publishing', async () => {
    place.version('0.1.0')
    const { code, out } = await plan()
    expect([code, out.go]).toEqual([0, 'first'])
  })

  it.each([['0.1.9', ['0.1.0', '0.2.0']], ['0.2.0-beta.3', ['0.2.0']], ['0.2.0-beta.1', ['0.1.0', '0.3.0-beta.1']], ['0.2.0-beta.9', ['0.2.0-beta.10']]])('with %s after %j publishes nothing', async (version, before) => {
    for (const v of before) onNpm(v, place.head(), v.includes('-') ? 'next' : 'latest')
    place.version(version)
    const { code, out, summary } = await plan()
    expect([code, out.go]).toEqual([0, 'nothing'])
    expect(summary).toContain(before.at(-1))
  })

  it('with a stable version below a beta still publishes, because people get the stable one', async () => {
    onNpm('0.1.0')
    onNpm('0.2.0-beta.1', place.head(), 'next')
    place.version('0.1.1')
    expect((await plan()).out).toMatchObject({ go: 'publish', tag: 'latest' })
  })

  it('from a private repository publishes nothing', async () => {
    place.version('0.1.0')
    net.state.private = true
    const { code, out, summary } = await plan()
    expect([code, out.go]).toEqual([0, 'nothing'])
    expect(summary).toMatch(/private/)
  })

  it('from another branch publishes nothing', async () => {
    place.version('0.1.0')
    const { out, summary } = await plan({ GITHUB_REF: 'refs/heads/try', GITHUB_EVENT_NAME: 'workflow_dispatch' })
    expect(out.go).toBe('nothing')
    expect(summary).toMatch(/main/)
  })

  it('fails when npm does not answer, and never takes that for a package that is not there', async () => {
    place.version('0.1.0')
    net.state.fault.down = true
    const { code, out, summary } = await plan()
    expect(code).not.toBe(0)
    expect(out.go).toBeUndefined()
    expect(summary).toMatch(/does not answer/)
  })

  it('fails when the version has no notes', async () => {
    onNpm('0.1.0')
    place.version('0.1.0')
    place.write('package.json', place.read('package.json').replace('0.1.0', '0.2.0'))
    place.commit('feat: by hand')
    const { code, summary } = await plan()
    expect(code).not.toBe(0)
    expect(summary).toContain('npm run release')
  })

  it('fails for a number that was published once and taken away, because npm never takes it again', async () => {
    onNpm('0.1.0')
    net.packages.get('humanbuilder3d')!.time['0.2.0'] = '2027-01-01T00:00:00Z'
    place.version('0.2.0')
    const { code, summary } = await plan()
    expect(code).not.toBe(0)
    expect(summary).toContain('0.2.0')
  })
})

describe('a tag that is there before the version', () => {
  it.each([['first', []], ['publish', ['0.1.0']]])('stops %s when it stands on another commit, while npm has nothing yet, and says what to do', async (_, before) => {
    for (const v of before) onNpm(v)
    const other = place.head()
    net.refs.set('tags/v0.2.0', other)
    place.version('0.2.0')
    const { code, out, summary } = await plan()
    expect(code).not.toBe(0)
    expect(out.go).toBeUndefined()
    expect(summary).toContain(other)
    expect(summary).toContain('gh api -X DELETE repos/tupizz/humanbuilder3d/git/refs/tags/v0.2.0')
  })

  it('changes nothing when it stands on this very commit', async () => {
    onNpm('0.1.0')
    net.refs.set('tags/v0.2.0', place.version('0.2.0'))
    expect((await plan()).out.go).toBe('publish')
  })
})

describe('a package that was taken away whole', () => {
  // npm goes on knowing the name and the numbers, and says nothing about versions: https://registry.npmjs.org/loadyml
  beforeEach(() => { onNpm('0.1.0'); onNpm('0.2.0'); net.unpublish('humanbuilder3d') })

  it('is published by a person again, who hears that npm makes them wait', async () => {
    place.version('0.3.0')
    const { code, said, out, summary } = await plan()
    expect([code, out.go], said).toEqual([0, 'first'])
    expect(summary).toContain('24 hours')
  })

  it('does not take a number it had', async () => {
    place.version('0.2.0')
    const { code, summary } = await plan()
    expect(code).not.toBe(0)
    expect(summary).toMatch(/0\.2\.0 was on npm once/)
  })
})

describe('after a run that fell in the middle', () => {
  it('goes on with the commit that was published, not with the one of today', async () => {
    const commit = place.version('0.1.0')
    onNpm('0.1.0')
    place.change('fix: a later push', 'src/body.ts')
    expect((await plan()).out).toMatchObject({ go: 'finish', version: '0.1.0', commit })
  })

  it('goes on when only a file of the release is missing', async () => {
    const commit = place.version('0.1.0')
    onNpm('0.1.0')
    onGitHub('0.1.0', commit, ['humanbuilder3d-0.1.0.tgz'])
    expect((await plan()).out.go).toBe('finish')
  })

  it('stops when what is on npm was made from a commit that is not on main', async () => {
    place.git('checkout', '-q', '-b', 'elsewhere')
    const elsewhere = place.version('0.1.0')
    place.git('checkout', '-q', 'main')
    place.version('0.1.0', '- Other notes.')
    onNpm('0.1.0', elsewhere)
    const { code, summary } = await plan()
    expect(code).not.toBe(0)
    expect(summary).toContain(elsewhere.slice(0, 8))
  })
})

describe('a rehearsal', () => {
  it.each([['0.0.0', false], ['0.1.0', true]])('of %s runs on any branch, private or not, and says what a push would do', async (version, closed) => {
    if (version !== '0.0.0') place.version(version)
    net.state.private = closed
    const { code, out, summary } = await plan({ REHEARSE: 'true', GITHUB_REF: 'refs/heads/try', GITHUB_EVENT_NAME: 'workflow_dispatch' })
    expect([code, out.go]).toEqual([0, 'rehearse'])
    expect(summary).toMatch(/rehearsal/i)
  })
})
