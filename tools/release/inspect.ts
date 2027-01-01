/** Looks through an unpacked package for what may not travel in it. Whatever is not expected is refused, so a new kind of file has to be let in here. */
import { existsSync, globSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const REPOSITORY = 'https://github.com/tupizz/humanbuilder3d'
const CLI = 'dist/export-cli.js'
const EXPORT_FILES = [CLI, 'dist/data/motion-sources.txt', 'dist/maps/blender.json', 'dist/maps/godot.json', 'dist/maps/unity.json', 'dist/maps/unreal.json']
/** every file a package may have, beside those that its `exports` name */
const EXPECTED = [/^dist\/shared-[\w-]{8}\.js$/, /^dist\/data\/[\w-]+\.(bin|json)$/, /^types\/(?:[\w-]+\/)*[\w-]+\.d\.ts$/, /^(cast|schema)\/[\w-]+\.json$/, /^licenses\/[\w.-]+\.txt$/, /^(package\.json|README\.md|LICENSE|NOTICE|THIRD_PARTY\.md|THIRD_PARTY_NOTICES\.txt)$/]
const NEEDED = ['package.json', 'README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY.md', 'THIRD_PARTY_NOTICES.txt']
/** by chance, numbers can read like an address of e-mail, but not like these two */
const IN_NUMBERS = new Set(['a folder of a computer', 'a key'])
const TRACES: [string, RegExp][] = [
  // `site/home/` is a folder of this repository, named in THIRD_PARTY.md
  ['a folder of a computer', /(?<!\bsite)\/(Users|home)\/[\w.-]+|\/(private\/var|var\/folders|private\/tmp)\/|[A-Z]:\\{1,2}Users\\/],
  ['an address of e-mail', /[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/i],
  // since 2026 a ghs_ key of GitHub has dots and no fixed length: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github
  ['a key', /(?<![A-Za-z0-9])(npm_[A-Za-z0-9]{30,}|gh[a-z]_[\w.-]{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|AKIA[A-Z0-9]{16})|-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['a picture or a film', /data:(image|video|audio)\/\w+/],
]

/** What is wrong with the package in `dir`, one line each. The run is public, so a line names the file and the kind of what is there, never the words. `root` is the repository its README leads to. */
export function inspect(dir: string, root: string): string[] {
  const wrong: string[] = [], files = (readdirSync(dir, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => !lstatSync(join(dir, f)).isDirectory()), text = (f: string) => readFileSync(join(dir, f), 'utf8')
  const doors = files.includes('package.json') ? JSON.stringify((JSON.parse(text('package.json')) as { exports?: object }).exports ?? {}) : ''
  for (const f of NEEDED) if (!files.includes(f)) wrong.push(`${f} is missing`)
  for (const f of files) {
    if (!lstatSync(join(dir, f)).isFile()) { wrong.push(`${f} is no plain file`); continue }
    if (!EXPORT_FILES.includes(f) && !EXPECTED.some((e) => e.test(f)) && !(/^dist\/[\w-]+\.js$/.test(f) && doors.includes(`"./${f}"`))) wrong.push(`${f} is not a file the package is known to have`)
    const numbers = f.endsWith('.bin'), words = numbers ? readFileSync(join(dir, f), 'latin1') : text(f), here = [homedir(), resolve(root)].find((p) => p.length > 4 && words.includes(p))
    if (here) wrong.push(`${f} holds a folder of this computer`)
    for (const [what, pattern] of TRACES) if ((!numbers || IN_NUMBERS.has(what)) && pattern.test(words)) wrong.push(`${f} holds ${what}`)
  }
  if (files.includes('package.json')) wrong.push(...ofManifest(JSON.parse(text('package.json')), dir).map((w) => `package.json ${w}`))
  if (files.includes('README.md')) wrong.push(...ofReadme(text('README.md'), root).map((w) => `README.md ${w}`))
  return wrong
}

function ofManifest(it: Record<string, unknown> & { repository?: { url?: string }; publishConfig?: Record<string, unknown>; exports?: Record<string, string | Record<string, string>> }, dir: string): string[] {
  const wrong: string[] = []
  if (it.name !== 'humanbuilder3d') wrong.push(`has the name ${it.name}`)
  for (const key of ['description', 'license', 'version']) if (!it[key]) wrong.push(`has no ${key}`)
  for (const key of ['private', 'scripts', 'dependencies', 'optionalDependencies', 'bundleDependencies', 'devDependencies']) if (it[key]) wrong.push(`has ${key}`)
  if (it.bin !== undefined || it.exports?.['./export']) {
    const bin = { 'humanbuilder3d-export': `./${CLI}` }
    if (JSON.stringify(it.bin) !== JSON.stringify(bin)) wrong.push(`needs only humanbuilder3d-export pointing to ./${CLI} in bin`)
    for (const file of EXPORT_FILES) if (!existsSync(join(dir, file))) wrong.push(`needs ${file} for export`)
  }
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
