// From the packed file to npm, the tag and the release, against a server that plays npm and GitHub, broken in every place where a run can fall.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fake, OWNER, type Fake } from './fake.ts'
import { Place, three } from './testing.ts'

let place: Place, net: Fake
beforeEach(async () => { place = new Place(); net = await fake({ git: place.dir }); three(net) })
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

  it('has its sum beside it, written as npm writes it', async () => {
    place.version('0.1.0')
    const { file, sha512 } = await pack()
    // two files in the archive of GitHub: with one alone, a double click on a Mac unpacks the package too, and what is left is no package
    expect(readFileSync(join(place.dir, `${file}.sha512`), 'utf8')).toBe(`${sha512}\n`)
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

  it('of an old run is not sent after a higher one came out, and the run that sent it stays green', async () => {
    before()
    place.version('0.2.0')
    const old = await pack()
    place.version('0.3.0')
    const { file, sha512 } = await pack(), kept = readFileSync(join(place.dir, file))
    expect((await publish(file, sha512)).code).toBe(0)

    // the file of the old run, as its artifact still holds it
    place.git('checkout', '-q', 'HEAD~1')
    expect((await pack()).sha512).toBe(old.sha512)
    const { code, summary } = await publish(old.file, old.sha512)
    expect(code).not.toBe(0)
    expect(summary).toContain('0.3.0')
    expect(net.published()).toEqual(['published humanbuilder3d@0.3.0 as latest'])
    expect(mine()['dist-tags'].latest).toBe('0.3.0')

    writeFileSync(join(place.dir, file), kept)
    net.add('humanbuilder3d', '0.4.0', {}, Buffer.from('0.4.0'))
    const again = await publish(file, sha512)
    expect(again.code, again.said).toBe(0)
  })

  it('of a stable version may come after a beta of a higher one, and a beta not after its stable one', async () => {
    before()
    net.add('humanbuilder3d', '0.3.0-beta.1', {}, Buffer.from('beta'), 'next')
    place.version('0.2.0')
    const stable = await pack()
    expect((await publish(stable.file, stable.sha512)).code).toBe(0)
    place.version('0.2.0-beta.1')
    const early = await pack()
    expect((await publish(early.file, early.sha512, 'next')).code).not.toBe(0)
    expect(mine()['dist-tags']).toEqual({ latest: '0.2.0', next: '0.3.0-beta.1' })
  })

  it('is not sent under a number that was taken away meanwhile', async () => {
    before()
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    net.add('humanbuilder3d', '0.2.0', {}, Buffer.from('other'))
    net.unpublish('humanbuilder3d', '0.2.0')
    const { code, summary } = await publish(file, sha512)
    expect(code).not.toBe(0)
    expect(summary).toMatch(/choose the next/)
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
    expect(r.assets.find((f) => f.name.endsWith('.sha512'))!.bytes.toString()).toBe(`${sha512}\n`)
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

  it('come also when a workflow of main is another one by now, with a command for the tag if GitHub refuses it', async () => {
    place.write('.github/workflows/release.yml', 'on: push # another one')
    place.commit('ci: another workflow')
    const { code, summary } = await announce('0.2.0', commit, sha512), command = summary.match(/^gh api .*$/m)?.[0]
    expect(code).not.toBe(0)
    expect(command).toBe(`gh api repos/tupizz/humanbuilder3d/git/refs -f ref=refs/tags/v0.2.0 -f sha=${commit}`)
    // what the command does, by somebody who may change workflows
    const made = await fetch(`${net.env.GITHUB_API_URL}/repos/tupizz/humanbuilder3d/git/refs`, { method: 'POST', headers: { authorization: `Bearer ${OWNER}` }, body: JSON.stringify({ ref: 'refs/tags/v0.2.0', sha: commit }) })
    expect(made.status).toBe(201)
    const again = await announce('0.2.0', commit, sha512)
    expect(again.code, again.said).toBe(0)
    whole()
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

it('the release of a beta is never the latest one, not even when npm has no other version', async () => {
  const commit = place.version('0.1.0-beta.1'), { file } = await pack()
  net.add('humanbuilder3d', '0.1.0-beta.1', { gitHead: commit }, readFileSync(join(place.dir, file)), 'next')
  expect(mine()['dist-tags'].latest).toBe('0.1.0-beta.1')
  const { code, said } = await announce('0.1.0-beta.1', commit)
  expect(code, said).toBe(0)
  expect(net.releases[0]).toMatchObject({ prerelease: true, draft: false, make_latest: 'false' })
})

describe('the packed file in an empty project', () => {
  const tried = (file: string, sha512: string) => place.run(net, 'try.ts', [file, sha512])

  it('installs with the three.js of our own tests and opens every door', async () => {
    place.version('0.2.0')
    // a newer one that would come by its name alone
    net.add('three', '0.188.1', { name: 'three', type: 'module', main: 'index.js' }, Buffer.from('not even a package'))
    const { file, sha512 } = await pack(), { code, said } = await tried(file, sha512)
    expect(code, said).toBe(0)
  })

  it('is refused when it is not the one that was packed, before anything is installed', async () => {
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    appendFileSync(join(place.dir, file), 'x')
    const { code, summary } = await tried(file, sha512)
    expect(code).not.toBe(0)
    expect(summary).toContain(sha512)
  })

  it('is refused when three.js is not the one that package-lock.json knows', async () => {
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    net.packages.delete('three')
    three(net, 'throw new Error("somebody else")\n')
    const { code, said } = await tried(file, sha512)
    expect(code).not.toBe(0)
    expect(said).toMatch(/package-lock\.json/)
    expect(said).not.toMatch(/somebody else/)
  })

  it('is refused when a door does not open', async () => {
    place.write('files.json', JSON.stringify({ ...JSON.parse(place.read('files.json')), 'dist/index.js': "import 'nowhere'\n" }))
    place.version('0.2.0')
    const { file, sha512 } = await pack()
    expect((await tried(file, sha512)).code).not.toBe(0)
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
