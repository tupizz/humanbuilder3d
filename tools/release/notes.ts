/** CHANGELOG.md: one section for each version, newest first. `npm run release` writes it and nobody else. */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { early } from './version.ts'

const TOP = '<!-- Written by `npm run release` from the commits. Do not edit it by hand. -->\n\n# Changelog\n'
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const old = () => (existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : '')
const sections = () => old().split(/^(?=## )/m).slice(1)

/** what the file says about a version, without its heading */
export const notesOf = (version: string): string | undefined => sections().find((s) => s.startsWith(`## ${version} `))?.replace(/^.*\n/, '').trim()
export const withNotes = (version: string, day: string, notes: string): string => [TOP, `## ${version} - ${day}\n\n${notes.trim()}\n`, ...sections().map((s) => `${s.trim()}\n`)].join('\n')

/** The commit up to which the last version told its story: its tag, or where main first had that number. */
function since(stable: boolean): string | null {
  const versions = git('log', '--first-parent', '--format=%H', '--', 'package.json').split('\n').filter(Boolean).map((commit) => ({ commit, version: (JSON.parse(git('show', `${commit}:package.json`)) as { version: string }).version }))
  const from = versions.findIndex(({ version }) => !(stable && early(version)))
  if (from < 0 || versions[from].version === '0.0.0') return null
  let first = from
  while (versions[first + 1]?.version === versions[from].version) first++
  return tagged(`v${versions[from].version}`) ?? versions[first].commit
}
/** The public repository is a copy with other commits, so a tag from there is found by the files it holds. */
function tagged(tag: string): string | undefined {
  if (!git('tag', '--list', tag)) return undefined
  const files = git('rev-parse', `${tag}^{tree}`)
  return git('log', '--format=%T %H').split('\n').find((l) => l.startsWith(files))?.split(' ')[1]
}

/** Every source that reaches the package, found by its imports, and what puts the package together. */
function reached(): Set<string> {
  const found = new Set(['tools/library/build.ts', 'tools/library/schema.ts']), go = (file: string) => {
    if (found.has(file) || !existsSync(file)) return
    found.add(file)
    if (file.endsWith('.ts')) for (const [, to] of readFileSync(file, 'utf8').matchAll(/(?:from|import|new URL)\s*\(?\s*['"](\.[^'"]+)['"]/g)) go(join(dirname(file), to))
  }
  // the doors of the package are named once, where it is built
  const entries = [...readFileSync('tools/library/build.ts', 'utf8').matchAll(/make\(\{([^}]+)\}/g)].flatMap(([, input]) => [...input.matchAll(/: '(src\/[^']+\.ts)'/g)].map((m) => m[1]))
  if (!entries.length) throw new Error('tools/library/build.ts names what it packs in another way now: mend tools/release/notes.ts')
  entries.forEach(go)
  return found
}
/** Parts that a reader of the guides knows by these names. Other scopes are ours and stay out. */
const PARTS: Record<string, string> = { api: 'API', beard: 'Hair', body: 'Body', builder: 'Builder', cast: 'Cast', character: 'Characters', clothes: 'Clothes', crowd: 'Crowd', eye: 'Eyes', eyes: 'Eyes', face: 'Face', hair: 'Hair', life: 'Life', light: 'Light', motion: 'Movement', skin: 'Skin' }
/** What a commit says with these is about our pages, also when it needed a change in the library. What breaks something is told in any case. */
const PAGES = new Set(['site', 'home', 'page', 'demo', 'viewer', 'tools'])
const KINDS = [['breaking', 'Breaking changes'], ['feat', 'New'], ['perf', 'Faster'], ['fix', 'Fixed']] as const

/** What changed for whoever installs the package, from the commits since the last version; or what the library does, for the first one. */
export function notesFor(version: string): string {
  const from = since(!early(version))
  if (!from) return readFileSync(join(import.meta.dirname, 'first.md'), 'utf8')
  const ours = reached(), lines: Record<string, Set<string>> = { breaking: new Set(), feat: new Set(), perf: new Set(), fix: new Set() }
  for (const commit of git('log', '--no-merges', '--name-only', '--format=%x01%s%x00%b%x00', `${from}..HEAD`).split('\x01').slice(1)) {
    const [subject, body, files] = commit.split('\0'), m = subject.match(/^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/)
    if (!m || !files.split('\n').some((f) => ours.has(f))) continue
    const [, type, scope, mark, words] = m, broken = body.match(/^BREAKING[ -]CHANGE: ([^]+?)(?:\n\n|\n[\w-]+: |$)/m)?.[1].replace(/\s+/g, ' ').trim()
    const kind = mark || broken ? 'breaking' : type, said = broken ?? words, part = Object.hasOwn(PARTS, scope ?? '') ? `**${PARTS[scope]}:** ` : ''
    if (Object.hasOwn(lines, kind) && (kind === 'breaking' || !PAGES.has(scope))) lines[kind].add(`- ${part}${/^[a-z]+(?=[ ,])/.test(said) ? said[0].toUpperCase() + said.slice(1) : said}`)
  }
  return KINDS.filter(([kind]) => lines[kind].size).map(([kind, title]) => `### ${title}\n\n${[...lines[kind]].join('\n')}`).join('\n\n') || 'The library does the same as before. Only its package was made again.'
}
