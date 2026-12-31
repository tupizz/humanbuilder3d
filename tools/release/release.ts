/** npm run release -- <patch | minor | major | X.Y.Z> : writes the next version and its notes, and leaves the commit to you. The version on main is what asks for a release: docs/releasing.md. */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { notesFor, withNotes } from './notes.ts'
import { main } from './say.ts'
import { next } from './version.ts'

await main(async () => {
  const how = process.argv[2]
  if (!how || process.argv.length > 3) throw new Error('Say which version comes next: npm run release -- <patch | minor | major | X.Y.Z>')
  const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trimEnd()
  if (dirty) throw new Error(`Commit or put away these first:\n${dirty}`)
  const text = readFileSync('package.json', 'utf8'), { version } = JSON.parse(text) as { version: string }, to = next(version, how), notes = notesFor(to)

  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string; packages: Record<string, { version: string }> }
  lock.version = lock.packages[''].version = to
  writeFileSync('package.json', text.replace(`"version": "${version}"`, `"version": "${to}"`))
  writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`)
  writeFileSync('CHANGELOG.md', withNotes(to, new Date().toISOString().slice(0, 10), notes))
  console.log(`${version} becomes ${to}\n\n${notes.trim()}\n\npackage.json, package-lock.json and CHANGELOG.md are written. Read them with git diff, then:\n\n  git add package.json package-lock.json CHANGELOG.md\n  git commit -m "chore(release): ${to}"\n\nIt is released when this commit reaches main.`)
})
