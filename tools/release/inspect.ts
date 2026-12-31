/** Looks through an unpacked package for what may not travel in it. Whatever is not expected is refused, so a new kind of file has to be let in here. */
import { createHash } from 'node:crypto'
import { existsSync, globSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const REPOSITORY = 'https://github.com/tupizz/humanbuilder3d'
/** every file a package may have, beside those that its `exports` name */
const EXPECTED = [/^dist\/shared-[\w-]{8}\.js$/, /^dist\/data\/[\w-]+\.(bin|json)$/, /^types\/(?:[\w-]+\/)*[\w-]+\.d\.ts$/, /^(cast|schema)\/[\w-]+\.json$/, /^licenses\/[\w.-]+\.txt$/, /^(package\.json|README\.md|LICENSE|NOTICE|THIRD_PARTY\.md|THIRD_PARTY_NOTICES\.txt)$/]
const NEEDED = ['package.json', 'README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY.md', 'THIRD_PARTY_NOTICES.txt']
const TRACES: [string, RegExp][] = [
  ['a folder of a computer', /\/(Users|home)\/[\w.-]+|\/(private\/var|var\/folders|private\/tmp)\/|[A-Z]:\\{1,2}Users\\/],
  ['an address of e-mail', /[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/i],
  ['a key', /\b(npm_[A-Za-z0-9]{36}|gh[a-z]_[A-Za-z0-9]{36}|github_pat_\w{20,}|sk-[\w-]{20,}|AKIA[A-Z0-9]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['a picture or a film', /data:(image|video|audio)\/\w+/],
]
/**
 * Names of people and of other projects that have no place here. The list would tell what it hides, so it holds only the start of the sha256 of each word, in small letters.
 * To add one: node -e "console.log(require('crypto').createHash('sha256').update('word').digest('hex').slice(0, 16))"
 */
export const PRIVATE: ReadonlySet<string> = new Set([
  '04cec58f0c25239f', '13c5d2696fc3d69a', '15c1ecad216b4152', '25420fb048038dd9', '3cf48f3ba37d1157', '46f553f4bde3dad0', '52d4ce23590af945', '5e7554cbcd53df66',
  '6a381cb7b5d144bf', '73ffb4a7b845d7eb', 'ad13a69793538067', 'b4c4f4e614d343b4', 'bd9fe04fd9bc632e', 'd4193e8816774fc0', 'd8b1858e24ae6176', 'e0c924608fdcda85',
  'e5be6b2fc69cf45d', 'eb2e5549177a3932', 'ee603b18ad2cf693',
])
export const hash = (word: string): string => createHash('sha256').update(word.toLowerCase()).digest('hex').slice(0, 16)

/** What is wrong with the package in `dir`, one line each. `root` is the repository its README leads to. */
export function inspect(dir: string, root: string, names: ReadonlySet<string> = PRIVATE): string[] {
  const wrong: string[] = [], files = (readdirSync(dir, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => !lstatSync(join(dir, f)).isDirectory()), text = (f: string) => readFileSync(join(dir, f), 'utf8')
  const doors = files.includes('package.json') ? JSON.stringify((JSON.parse(text('package.json')) as { exports?: object }).exports ?? {}) : ''
  for (const f of NEEDED) if (!files.includes(f)) wrong.push(`${f} is missing`)
  for (const f of files) {
    if (!lstatSync(join(dir, f)).isFile()) { wrong.push(`${f} is no plain file`); continue }
    if (!EXPECTED.some((e) => e.test(f)) && !(/^dist\/[\w-]+\.js$/.test(f) && doors.includes(`"./${f}"`))) wrong.push(`${f} is not a file the package is known to have`)
    if (f.endsWith('.bin')) continue
    const words = text(f), here = [homedir(), resolve(root)].find((p) => p.length > 4 && words.includes(p))
    if (here) wrong.push(`${f} holds a folder of this computer`)
    for (const [what, pattern] of TRACES) { const found = words.match(pattern); if (found) wrong.push(`${f} holds ${what}: ${found[0].slice(0, 60)}`) }
    for (const word of new Set(words.match(/\p{L}{3,}/gu))) if (names.has(hash(word))) wrong.push(`${f} holds a name that is not to travel: ${word}`)
  }
  if (files.includes('package.json')) wrong.push(...ofManifest(JSON.parse(text('package.json')), dir).map((w) => `package.json ${w}`))
  if (files.includes('README.md')) wrong.push(...ofReadme(text('README.md'), root).map((w) => `README.md ${w}`))
  return wrong
}

function ofManifest(it: Record<string, unknown> & { repository?: { url?: string }; publishConfig?: Record<string, unknown>; exports?: Record<string, string | Record<string, string>> }, dir: string): string[] {
  const wrong: string[] = []
  if (it.name !== 'humanbuilder3d') wrong.push(`has the name ${it.name}`)
  for (const key of ['description', 'license', 'version']) if (!it[key]) wrong.push(`has no ${key}`)
  for (const key of ['private', 'scripts', 'bin', 'dependencies', 'optionalDependencies', 'bundleDependencies', 'devDependencies']) if (it[key]) wrong.push(`has ${key}`)
  // npm compares this letter by letter with the repository that publishes
  if (it.repository?.url !== `git+${REPOSITORY}.git`) wrong.push(`leads to the repository ${it.repository?.url}`)
  if (JSON.stringify(it.publishConfig) !== '{"access":"public"}') wrong.push('needs publishConfig with public access and nothing else')
  for (const [door, to] of Object.entries(it.exports ?? {})) for (const file of typeof to === 'string' ? [to] : Object.values(to)) if (file.includes('*') ? !globSync(file, { cwd: dir }).length : !existsSync(join(dir, file))) wrong.push(`leads from ${door} to ${file}, which is not there`)
  return wrong
}

/** npm shows the README on a page of its own, where only whole addresses lead anywhere */
function ofReadme(words: string, root: string): string[] {
  const links = [...words.matchAll(/\]\(([^)\s]+)[^)]*\)|\b(?:src|href|srcset)=["']([^"']+)["']/g)].map((m) => m[1] ?? m[2]), wrong: string[] = []
  for (const link of links) {
    const ours = link.match(/^https:\/\/github\.com\/tupizz\/humanbuilder3d\/(?:blob|raw|tree)\/main\/([^#?]+)/i)?.[1]
    if (!/^(https:|#)/.test(link)) wrong.push(`has a link that npm cannot follow: ${link}`)
    else if (ours && !existsSync(join(root, decodeURIComponent(ours)))) wrong.push(`leads to ${ours}, which is not in the repository`)
  }
  return wrong
}
