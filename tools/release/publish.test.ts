// From the packed file to npm, the tag and the release, against a server that plays npm and GitHub, broken in every place where a run can fall.
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fake, type Fake } from './fake.ts'
import { Place, three } from './testing.ts'

let place: Place, net: Fake
beforeEach(async () => { place = new Place(); net = await fake(); await three(net) })
afterEach(async () => { place.remove(); await net.close() })

const pack = async () => { const r = await place.run(net, 'pack.ts', ['out/package']); expect(r.code, r.said).toBe(0); return { file: join('out/package', r.out.file), sha512: r.out.sha512 } }
const publish = (file: string, sha512: string, tag = 'latest') => place.run(net, 'publish.ts', [file, sha512, tag])
const announce = (version: string, commit: string, sha512 = '') => place.run(net, 'announce.ts', [version, commit, sha512])
const mine = () => net.packages.get('humanbuilder3d')!
/** 0.1.0 is there already, as a person published it */
const before = () => net.add('humanbuilder3d', '0.1.0', {}, Buffer.from('0.1.0'))

describe('the packed file', () => {
  it('goes to npm byte by byte, and says from which commit it is', async () => {
    before()
    const commit = place.version('0.2.0'), { file, sha512 } = await pack(), { code, said } = await publish(file, sha512)
    expect(code, said).toBe(0)
    expect(mine().versions['0.2.0'].dist.integrity).toBe(sha512)
    expect(mine().versions['0.2.0']).toMatchObject({ gitHead: commit })
    expect(mine()['dist-tags'].latest).toBe('0.2.0')
  })

  it('that is not the tested one is refused', async () => {
    before()
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    appendFileSync(join(place.dir, file), 'x')
    const { code, summary } = await publish(file, sha512)
    expect(code).not.toBe(0)
    expect(summary).toContain(sha512)
    expect(net.published()).toEqual([])
  })

  it('of a beta leaves latest alone', async () => {
    before()
    place.version('0.2.0-beta.1')
    const { file, sha512 } = await pack()
    expect((await publish(file, sha512, 'next')).code).toBe(0)
    expect(mine()['dist-tags']).toEqual({ latest: '0.1.0', next: '0.2.0-beta.1' })
    // and nobody can ask for it by mistake
    expect((await publish(file, sha512, 'latest')).code).not.toBe(0)
  })

  it('is not sent twice, neither after a good run nor after npm hung up with the package in hand', async () => {
    before()
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    net.state.fault.hangUp = true
    const { code, said } = await publish(file, sha512)
    expect(code, said).toBe(0)
    expect((await publish(file, sha512)).code).toBe(0)
    expect(net.published()).toEqual(['published humanbuilder3d@0.2.0 as latest'])
  })

  it('is refused when npm has other bytes under the same number', async () => {
    net.add('humanbuilder3d', '0.2.0', {}, Buffer.from('other bytes'))
    place.version('0.2.0')
    const { file, sha512 } = await pack(), { code, summary } = await publish(file, sha512)
    expect(code).not.toBe(0)
    expect(summary).toMatch(/other/)
  })

  it('leads to the guide when npm does not know this workflow', async () => {
    before()
    place.version('0.2.0')
    const { file, sha512 } = await pack(), { code, summary } = await place.run(net, 'publish.ts', [file, sha512, 'latest'], { npm_config_userconfig: '/dev/null' })
    expect(code).not.toBe(0)
    expect(summary).toContain('docs/releasing.md')
    expect(net.published()).toEqual([])
  })

  it('never leaves for the real npm from a computer that is not GitHub', async () => {
    place.version('0.2.0')
    const { file, sha512 } = await pack(), { code, said } = await place.run(net, 'publish.ts', [file, sha512, 'latest'], { npm_config_registry: 'https://registry.npmjs.org/', npm_config_offline: 'true' })
    expect(code).not.toBe(0)
    expect(said).toMatch(/GitHub/)
  })
})

describe('the tag and the release', () => {
  let commit = '', sha512 = ''
  beforeEach(async () => {
    before()
    commit = place.version('0.2.0', '- Hair that moves.\n- `${{ secrets }}` and "quotes" stay as they are.')
    const made = await pack()
    sha512 = made.sha512
    await publish(made.file, sha512)
    place.change('fix: main went on', 'src/body.ts')
  })
  const whole = () => {
    expect(net.refs.get('tags/v0.2.0')).toBe(commit)
    expect(net.releases).toHaveLength(1)
    const [r] = net.releases
    expect(r).toMatchObject({ tag_name: 'v0.2.0', draft: false, prerelease: false, make_latest: 'true' })
    expect(r.body).toContain('- Hair that moves.\n- `${{ secrets }}` and "quotes" stay as they are.')
    expect(r.body).toContain(sha512)
    expect(r.assets.map((f) => f.name).sort()).toEqual(['humanbuilder3d-0.2.0.tgz', 'humanbuilder3d-0.2.0.tgz.sha512'])
    expect(r.assets.find((f) => f.name.endsWith('.tgz'))!.bytes.equals(readFileSync(join(place.dir, 'out/package/humanbuilder3d-0.2.0.tgz')))).toBe(true)
  }

  it('hold the published file and its notes, at the commit it was made from', async () => {
    const { code, said } = await announce('0.2.0', commit, sha512)
    expect(code, said).toBe(0)
    whole()
  })

  it.each(['POST /git/refs', 'POST /releases', 'POST /upload', 'PATCH /releases'])('are finished by the next run when GitHub fails at %s', async (request) => {
    net.state.fault.github = request
    expect((await announce('0.2.0', commit, sha512)).code).not.toBe(0)
    // nobody sees half a release
    expect(net.releases.filter((r) => !r.draft)).toEqual([])
    expect((await place.run(net, 'plan.ts')).out).toMatchObject({ go: 'finish', commit })
    expect((await announce('0.2.0', commit)).code).toBe(0)
    whole()
    expect((await place.run(net, 'plan.ts')).out.go).toBe('nothing')
  })

  it('change nothing when they are run once more', async () => {
    await announce('0.2.0', commit, sha512)
    const asked = net.log.length
    expect((await announce('0.2.0', commit, sha512)).code).toBe(0)
    expect(net.log.slice(asked)).toEqual([])
  })

  it('wait until npm shows the version', async () => {
    net.state.fault.late = 5
    expect((await announce('0.2.0', commit, sha512)).code).toBe(0)
    whole()
  })

  it('never move a tag that stands somewhere else', async () => {
    net.refs.set('tags/v0.2.0', '0'.repeat(40))
    expect((await announce('0.2.0', commit, sha512)).code).not.toBe(0)
    expect(net.refs.get('tags/v0.2.0')).toBe('0'.repeat(40))
    expect(net.releases).toEqual([])
  })

  it('are refused when npm serves another file than the tested one', async () => {
    expect((await announce('0.2.0', commit, `sha512-${Buffer.alloc(64).toString('base64')}`)).code).not.toBe(0)
    expect(net.refs.size).toBe(0)
  })
})

describe('the last look, by name in an empty project', () => {
  it('waits for npm and finds the version that was published', async () => {
    before()
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    await publish(file, sha512)
    net.state.fault.late = 3
    const { code, said } = await place.run(net, 'install.ts', ['0.2.0'])
    expect(code, said).toBe(0)
  })

  it('fails for a version that never comes', async () => {
    before()
    expect((await place.run(net, 'install.ts', ['0.2.0'], { RELEASE_WAIT_MS: '1' })).code).not.toBe(0)
  })
})
