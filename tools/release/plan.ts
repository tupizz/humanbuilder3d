/**
 * node tools/release/plan.ts : the first job of .github/workflows/release.yml. It reads the version, npm and GitHub, and says what to do and why.
 * nothing: end here. rehearse: test and pack. first: the same, and a person publishes. publish: all of it. finish: npm has it, the tag or the release is missing.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { filesOf, github, tagged, type Release } from './github.ts'
import { NAME, listing, type Listing } from './npm.ts'
import { notesOf } from './notes.ts'
import { hand, main, tell } from './say.ts'
import { compare, early, highest, tagOf } from './version.ts'

type Go = 'nothing' | 'rehearse' | 'first' | 'publish' | 'finish'
interface Plan { go: Go; why: string; commit: string }

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const head = process.env.GITHUB_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), rehearsal = process.env.REHEARSE === 'true'

/** the highest version that the new one has to pass: people who install by name are only moved on by a stable one */
const before = (npm: Listing) => highest(Object.keys(npm.versions).filter((v) => early(version) || !early(v)))

async function released(commit: string): Promise<boolean> {
  const at = await tagged(version)
  if (at && at !== commit) throw new Error(`The tag v${version} stands on ${at.slice(0, 8)}, but npm has the package made from ${commit.slice(0, 8)}. Look at both before anything else.`)
  const there = await github<Release>('GET', `/releases/tags/v${version}`)
  return Boolean(at && there && filesOf(version).every((f) => there.assets.some((a) => a.name === f && a.state === 'uploaded')))
}

async function plan(): Promise<Plan> {
  const stop = (why: string): Plan => ({ go: 'nothing', why, commit: head })
  if (version === '0.0.0') return stop('The version is still 0.0.0, so nothing was asked for. `npm run release` asks for one.')
  if (!rehearsal && process.env.GITHUB_REF !== 'refs/heads/main') return stop('Only main publishes, and this is another branch.')
  if ((await github<{ private: boolean }>('GET', ''))?.private !== false) return stop(`The repository is private, so ${version} waits until it is open.`)
  const npm = await listing(), there = npm?.versions[version]
  if (there) {
    const commit = there.gitHead
    if (!commit) throw new Error(`npm has ${version}, but not from which commit it was made. Make the tag and the release by hand: docs/releasing.md.`)
    if (spawnSync('git', ['merge-base', '--is-ancestor', commit, head]).status) throw new Error(`npm has ${version} made from ${commit.slice(0, 8)}, which is not on main. Nothing was tagged.`)
    if (await released(commit)) return stop(`${version} is already on npm and released. A new version asks for a release: \`npm run release\`.`)
    return { go: 'finish', why: `${version} is on npm, but its tag or its release is missing. This run makes them.`, commit }
  }
  if (npm?.time?.[version]) throw new Error(`${version} was on npm once and was taken away. npm never takes the same number again: choose the next one.`)
  const last = npm && before(npm)
  if (last && compare(version, last) < 0) return stop(`${version} comes before ${last}, which is on npm already.`)
  if (!notesOf(version)) throw new Error(`CHANGELOG.md says nothing about ${version}. Write the version with \`npm run release\`, not by hand.`)
  if (!npm) return { go: 'first', why: `${NAME} is not on npm yet, and the first version is published by a person. This run tests and packs ${version} for them.`, commit: head }
  return { go: 'publish', why: `${version} is new${last ? ` and comes after ${last}` : ''}. People get it as \`${tagOf(version)}\`.`, commit: head }
}

await main(async () => {
  let { go, why, commit } = await plan()
  if (rehearsal) [go, why, commit] = ['rehearse', `A rehearsal: it tests and packs, and publishes nothing. For a push to main the answer would be: ${why}`, head]
  hand({ go, version, tag: tagOf(version), commit })
  tell(`**${version}: ${go}.** ${why}`)
})
