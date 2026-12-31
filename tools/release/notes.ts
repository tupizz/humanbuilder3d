/** CHANGELOG.md: one section for each version, newest first. `npm run release` writes it and nobody else. */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { compare, early } from './version.ts'

const TOP = '<!-- Written by `npm run release` from the commits. Do not edit it by hand. -->\n\n# Changelog\n'
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const old = () => (existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : '')
const sections = () => old().split(/^(?=## )/m).slice(1)

/** what the file says about a version, without its heading */
export const notesOf = (version: string): string | undefined => sections().find((s) => s.startsWith(`## ${version} `))?.replace(/^.*\n/, '').trim()
/** The file with a new section on top. What the section tells again goes: the one of the same version, and with `after` those of the versions behind it, which nobody got. */
export const withNotes = (version: string, day: string, notes: string, after?: string): string => {
  const kept = sections().filter((s) => { const [, was] = s.split(' '); return was !== version && !(after && tellsOf(version, was) && compare(was, after) > 0) })
  return [TOP, `## ${version} - ${day}\n\n${notes.trim()}\n`, ...kept.map((s) => `${s.trim()}\n`)].join('\n')
}
/** a stable version tells again what its betas told */
const tellsOf = (version: string, other: string) => early(version) || !early(other)

/** The commit up to which the version before `to` told its story, or the version `after`: its tag, or where main first had that number. */
function since(to: string, after?: string): string | null {
  const versions = git('log', '--first-parent', '--format=%H', '--', 'package.json').split('\n').filter(Boolean).map((commit) => ({ commit, version: (JSON.parse(git('show', `${commit}:package.json`)) as { version: string }).version }))
  const from = versions.findIndex(({ version }) => (after ? version === after : version !== to && tellsOf(to, version)))
  if (after && from < 0) throw new Error(`main never had the version ${after}.`)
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
export function notesFor(version: string, after?: string): string {
  const from = since(version, after)
  if (!from) return readFileSync(join(import.meta.dirname, 'first.md'), 'utf8')
  const ours = reached(), lines: Record<string, Set<string>> = { breaking: new Set(), feat: new Set(), perf: new Set(), fix: new Set() }
  // the newest first, so that whatever takes something back is met before it
  const commits = read('--no-merges', '--topo-order', `${from}..HEAD`), inside = new Set(commits.map((c) => c.commit)), gone = new Set<string>()
  for (const one of commits) {
    if (gone.has(one.commit)) continue
    const back = takenBack(one), here = one.files.some((f) => ours.has(f))
    // nobody ever saw what came and went between two versions
    for (const it of back) if (inside.has(it.commit)) gone.add(it.commit); else if (here) for (const [was, how] of undone(it)) if (told(was)) lines.fix.add(`- ${told(was)!.part}${how}: ${told(was)!.words}`)
    const it = !back.length && here && told(one)
    if (it) lines[it.kind].add(`- ${it.part}${/^[a-z]+(?=[ ,])/.test(it.words) ? it.words[0].toUpperCase() + it.words.slice(1) : it.words}`)
  }
  return KINDS.filter(([kind]) => lines[kind].size).map(([kind, title]) => `### ${title}\n\n${[...lines[kind]].join('\n')}`).join('\n\n') || 'The library does the same as before. Only its package was made again.'
}

interface Commit { commit: string; subject: string; body: string; files: string[] }
const read = (...which: string[]): Commit[] => git('log', '--name-only', '--format=%x01%H%x00%s%x00%b%x00', ...which).split('\x01').slice(1).map((c) => { const [commit, subject, body, files] = c.split('\0'); return { commit, subject, body, files: files.split('\n') } })
/** What a commit says to whoever installs the package, if anything. */
function told({ subject, body }: Commit): { kind: string; part: string; words: string } | undefined {
  const m = subject.match(/^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/)
  if (!m) return undefined
  const [, type, scope, mark, words] = m, broken = body.match(/^BREAKING[ -]CHANGE: ([^]+?)(?:\n\n|\n[\w-]+: |$)/m)?.[1].replace(/\s+/g, ' ').trim(), kind = mark || broken ? 'breaking' : type
  if (!KINDS.some(([one]) => one === kind) || (kind !== 'breaking' && PAGES.has(scope))) return undefined
  return { kind, part: Object.hasOwn(PARTS, scope ?? '') ? `**${PARTS[scope]}:** ` : '', words: broken ?? words }
}
/** The commits that one takes back, as `git revert` writes it: of a merge, all that it brought. One with a number of the public copy is found by its words. */
function takenBack({ commit, subject, body }: Commit): Commit[] {
  return [...body.matchAll(/^This reverts commit ([0-9a-f]{7,40})\b/gm)].flatMap(([, number]) => {
    let it = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${number}^{commit}`], { encoding: 'utf8' }).stdout.trim()
    if (!it) {
      const words = subject.match(/^(?:Revert|Reapply) "(.+)"$/)?.[1]
      it = git('log', '--format=%H %s', `${commit}^`).split('\n').find((l) => l.slice(41) === words)?.slice(0, 40) ?? ''
    }
    if (!it) return []
    return git('rev-list', '--parents', '-1', it).split(' ').length > 2 ? read('--no-merges', '--topo-order', `${it}^1..${it}`) : read('-1', it)
  })
}
/** What a commit from an earlier version was about, once it is taken back; if it took something back itself, that is there again. */
function undone(it: Commit, how = 'Taken back'): [Commit, string][] {
  const back = takenBack(it)
  return back.length ? back.flatMap((one) => undone(one, how === 'Taken back' ? 'Back again' : 'Taken back')) : [[it, how]]
}
