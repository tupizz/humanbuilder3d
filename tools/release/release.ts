/** npm run release -- <patch | minor | major | X.Y.Z> [--since X.Y.Z] : writes the next version and its notes, and leaves the commit to you. The version that is there already gets its notes again, as long as npm does not have it. The version on main is what asks for a release: docs/releasing.md. */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { notesFor, withNotes } from './notes.ts'
import { listing, spent } from './npm.ts'
import { main } from './say.ts'
import { next } from './version.ts'

await main(async () => {
  const { positionals: [how, ...more], values: { since } } = parseArgs({ allowPositionals: true, options: { since: { type: 'string' } } })
  if (!how || more.length) throw new Error('Say which version comes next: npm run release -- <patch | minor | major | X.Y.Z>')
  const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trimEnd()
  if (dirty) throw new Error(`Commit or put away these first:\n${dirty}`)
  const text = readFileSync('package.json', 'utf8'), { version } = JSON.parse(text) as { version: string }, again = how === version && version !== '0.0.0', to = again ? version : next(version, how)
  if (again) {
    const npm = await listing()
    if (npm && (npm.versions[to] || spent(npm, to))) throw new Error(`npm has had ${to} already, so its notes stay as they are. Choose the next version.`)
  }
  const notes = notesFor(to, since)

  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string; packages: Record<string, { version: string }> }
  lock.version = lock.packages[''].version = to
  writeFileSync('package.json', text.replace(`"version": "${version}"`, `"version": "${to}"`))
  writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`)
  writeFileSync('CHANGELOG.md', withNotes(to, new Date().toISOString().slice(0, 10), notes, since))
  console.log(`${again ? `The notes of ${to} again` : `${version} becomes ${to}`}\n\n${notes.trim()}\n\npackage.json, package-lock.json and CHANGELOG.md are written. Read them with git diff, then:\n\n  git add package.json package-lock.json CHANGELOG.md\n  git commit -m "chore(release): ${to}${again ? ' with new notes' : ''}"\n\nIt is released when this commit reaches main.`)
})
