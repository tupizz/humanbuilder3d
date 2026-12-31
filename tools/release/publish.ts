/**
 * node tools/release/publish.ts <file.tgz> <sha512> <latest | next> : sends exactly the tested file to npm, once.
 * The job that runs this may speak for us to npm, so it installs nothing, and nothing is imported here that is not in this folder or in Node.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { before, listing, NAME, REGISTRY, sha512, spent, type Listing } from './npm.ts'
import { main, tell } from './say.ts'
import { compare, tagOf } from './version.ts'

await main(async () => {
  const [file, tested, tag] = process.argv.slice(2), version = basename(file).match(/^humanbuilder3d-(.+)\.tgz$/)?.[1]
  if (!version) throw new Error(`${file} is not a package of ours.`)
  if (!process.env.GITHUB_ACTIONS && new URL(REGISTRY).hostname !== '127.0.0.1') throw new Error('This publishes from GitHub, and elsewhere only to the rehearsal. The first version is published by hand: docs/releasing.md.')
  const bytes = sha512(readFileSync(file))
  if (bytes !== tested) throw new Error(`This is not the file that was tested. Tested: ${tested}. Here: ${bytes}.`)
  if (tag !== tagOf(version)) throw new Error(`${version} belongs to ${tagOf(version)}, not to ${tag}.`)

  /** whether npm has it already, and with these bytes */
  const there = (all: Listing | null) => {
    const one = all?.versions[version]
    if (one && one.dist.integrity !== tested) throw new Error(`npm has other bytes under ${version}: ${one.dist.integrity}. A number is used once: choose the next one.`)
    return Boolean(one)
  }
  const now = await listing()
  if (there(now)) return tell(`${NAME}@${version} is on npm already, with these very bytes. Nothing was sent.`)
  // the plan of this run may be weeks old when somebody starts the job again, and npm gives people whatever was sent last
  const last = now && before(now, version)
  if (now && spent(now, version)) throw new Error(`${version} was on npm once and was taken away. npm never takes the same number again: choose the next one.`)
  if (last && compare(version, last) < 0) throw new Error(`npm has ${last} by now, and ${version} comes before it. Nothing was sent, and \`${tag}\` stays where it is. Leave this run as it is.`)

  const npm = spawnSync('npm', ['--version'], { encoding: 'utf8' }).stdout.trim()
  if (compare(npm, '11.5.1') < 0) throw new Error(`npm ${npm} cannot publish without a password; it takes 11.5.1 or later.`)
  const sent = spawnSync('npm', ['publish', resolve(file), '--tag', tag, '--access', 'public', '--ignore-scripts'], { stdio: 'inherit' })
  if (sent.status === 0) return tell(`${NAME}@${version} was published as \`${tag}\`, ${tested}.`)
  // the line may have broken after npm had it
  for (let i = 0; i < 4; i++) {
    if (i) await wait(Number(process.env.RELEASE_WAIT_MS ?? 5000))
    if (there(await listing())) return tell(`npm did not say yes, but has ${NAME}@${version} with these very bytes.`)
  }
  throw new Error(`npm did not take ${NAME}@${version}. If it says ENEEDAUTH, E401, E403 or E404, it does not know this workflow as its publisher: see "When a job fails" in docs/releasing.md. Running this job again is safe: it looks first whether the package is there.`)
})
