/** node tools/library/build.ts [folder] : writes dist-lib, the folder that npm packs, or another empty folder. */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { rolldown, type Plugin } from 'rolldown'
import { filesOf, licenses, notices } from './notices.ts'
import { chmodSync } from 'node:fs'
import { freeFiles } from '../../src/export/licences.ts'
import { boneMaps } from '../../src/export/maps.ts'
import { ON_NPM, worded } from './install.ts'
import { schemaText } from './schema.ts'

const root = join(import.meta.dirname, '../..'), out = resolve(root, process.argv[2] ?? 'dist-lib'), dist = join(out, 'dist')
const NAME = 'humanbuilder3d'
const DATA = ['src/body/data/person-2.bin', 'src/body/data/folds-2.bin', 'src/head/data/head-2.bin', 'src/person/data/neck-1.bin', 'src/levels/data/levels-1.bin']
if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'THIRD_PARTY_NOTICES.txt'))) throw new Error(`${out} holds something else: name an empty folder`)
rmSync(out, { recursive: true, force: true })
const CURVES = 'src/motion/real/data', MOVES = readdirSync(join(root, CURVES)).filter((f) => f.endsWith('.json'))
mkdirSync(join(dist, 'data'), { recursive: true })
for (const file of [...DATA, ...MOVES.map((f) => `${CURVES}/${f}`)]) copyFileSync(join(root, file), join(dist, 'data', basename(file)))

/** In the sources the worker and the data lie in their own folders; in the package they lie beside the code. */
const beside: Plugin = {
  name: 'beside',
  transform: (code, id) => {
    if (id.endsWith('/src/export/data.ts')) return code.replace(/new URL\('\.\.\/[^']*\/data\/([^']+)'/g, "new URL('./data/$1'").replaceAll("../../docs/licences/", "../licenses/").replace("../../docs/SOURCES.md", "./data/motion-sources.txt")
    if (id.endsWith('/src/motion/where.ts')) {
      const moved = code.replaceAll("new URL('./real/data/", "new URL('./data/")
      if (moved.split("'./data/").length !== MOVES.length + 1) throw new Error('src/motion/where.ts names other files than its folder holds')
      return moved
    }
    if (!id.endsWith('/src/three/start.ts')) return null
    const moved = code.replace(/new URL\('\.\.\/[^']*\/data\/([^']+)'/g, "new URL('./data/$1'").replaceAll("new URL('../worker/people.ts'", "new URL('./worker.js'")
    if (moved.split("'./data/").length !== DATA.length + 1 || !moved.includes('./worker.js')) throw new Error('start.ts names its files in another way now: mend tools/library/build.ts')
    return moved
  },
}
/** The page's side of the library reads two small entries of the table of the body; the other 830 kB belong to the worker. */
const light: Plugin = {
  name: 'light',
  transform: async (_, id) => {
    if (!id.endsWith('/src/person/bodyTable.ts')) return null
    const read = new Set([...readFileSync(join(root, 'src/body/learnedJoints.ts'), 'utf8').matchAll(/BODY_TABLE\.(\w+)/g)].map(([, key]) => key)), { BODY_TABLE } = await import(id)
    return `export const BODY_TABLE = ${JSON.stringify(Object.fromEntries(Object.entries(BODY_TABLE).filter(([key]) => read.has(key))))}`
  },
}
const BANNER = `/*! ${NAME} | MIT for our code | contains data from MHR (Meta, Apache 2.0) and GNM Head (Google, Apache 2.0), changed | see THIRD_PARTY_NOTICES.txt */`
/** `whole`: one file, because a bundler that makes a classic worker of ours cannot split it. */
const make = async (input: Record<string, string>, whole: boolean, ...plugins: Plugin[]) => {
  const bundle = await rolldown({ input, cwd: root, external: /^three(\/|$)/, plugins: [beside, ...plugins], platform: 'browser', treeshake: { moduleSideEffects: false } })
  await bundle.write({ dir: dist, format: 'esm', entryFileNames: '[name].js', chunkFileNames: 'shared-[hash].js', codeSplitting: whole ? false : undefined, minify: { compress: true, mangle: true, codegen: { removeWhitespace: true } }, comments: { legal: true }, postBanner: BANNER })
  await bundle.close()
}
await make({ worker: 'src/worker/people.ts' }, true)
await make({ index: 'src/index.ts', early: 'src/early.ts', three: 'src/three/index.ts' }, false, light)
// by itself, so that whoever does not use it gets the same files as before
await make({ crowd: 'src/crowd/crowd.ts', 'crowd-lists': 'src/crowd/lists.ts' }, false)
await make({ export: 'src/export/index.ts', 'export-cli': 'tools/export/cli.ts' }, false, {
  name: 'export-cli',
  resolveId: id => id.startsWith('node:') ? { id, external: true } : null,
})
writeFileSync(join(dist, 'data/motion-sources.txt'), readFileSync(join(root, 'docs/SOURCES.md'), 'utf8').split('\n').filter(line => line.startsWith('| `src/motion/real/data/')).join('\n'))
chmodSync(join(dist, 'export-cli.js'), 0o755)
mkdirSync(join(dist, 'maps'))
for (const [key, map] of Object.entries(boneMaps())) writeFileSync(join(dist, 'maps', key + '.json'), JSON.stringify(map, null, 2) + '\n')
// Keep the editor out of the engine graph and reuse the exact engine files in the package.
await make({ builder: 'src/builder/index.ts' }, false, {
  name: 'builder',
  resolveId(id, importer) {
    if (!importer?.includes('/src/builder/')) return
    if (id === '../index.ts') return { id: './index.js', external: true }
    if (id === '../three/index.ts') return { id: './three.js', external: true }
  },
})
await make({ cast: 'src/character/cast/index.ts' }, false)
for (const f of readdirSync(dist)) if (f.startsWith('worker') && /\bfrom\s*["']/.test(readFileSync(join(dist, f), 'utf8').slice(-2000))) throw new Error('the worker must stand alone')

// ---- types: only the files that the entries reach
const types = join(out, 'types')
execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', join(root, 'tools/library/tsconfig.json'), '--outDir', types], { stdio: 'inherit' })
execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', join(root, 'tools/export/tsconfig.json'), '--outDir', types], { stdio: 'inherit' })
// Extend the public entry points for this build only. Other writers may add entries to the shared config.
const editorConfig = join(out, 'builder.tsconfig.json')
writeFileSync(editorConfig, JSON.stringify({
  extends: join(root, 'tools/library/tsconfig.json'), files: [join(root, 'src/builder/index.ts')], include: [],
  compilerOptions: { typeRoots: [join(root, 'node_modules/@types'), join(root, 'node_modules')] },
}))
execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', editorConfig, '--outDir', types], { stdio: 'inherit' })
rmSync(editorConfig)
const kept = new Set<string>(), reach = (file: string) => {
  if (kept.has(file)) return
  kept.add(file)
  const text = readFileSync(file, 'utf8')
  for (const [, from] of text.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) reach(join(dirname(file), from.replace(/\.ts$/, '.d.ts')))
  writeFileSync(file, text.replace(/(['"])(\.[^'"]+)\.ts\1/g, '$1$2.js$1'))
}
reach(join(types, 'index.d.ts'))
reach(join(types, 'early.d.ts'))
reach(join(types, 'three/index.d.ts'))
reach(join(types, 'crowd/crowd.d.ts'))
reach(join(types, 'export/index.d.ts'))
reach(join(types, 'builder/index.d.ts'))
reach(join(types, 'character/cast/index.d.ts'))
const sweep = (dir: string) => {
  for (const f of readdirSync(dir)) {
    const path = join(dir, f)
    if (statSync(path).isDirectory()) sweep(path)
    else if (!kept.has(path)) rmSync(path)
  }
  if (!readdirSync(dir).length) rmSync(dir, { recursive: true })
}
sweep(types)

// ---- for the editors of whoever writes a character by hand
mkdirSync(join(out, 'schema'))
for (const version of [1, 2] as const) writeFileSync(join(out, `schema/character-${version}.json`), schemaText(version))
// the cast once more as files, for whoever wants one of them to begin with
const CAST = 'src/character/cast'
mkdirSync(join(out, 'cast'))
for (const f of readdirSync(join(root, CAST))) if (f.endsWith('.json')) copyFileSync(join(root, CAST, f), join(out, 'cast', f))

// ---- what npm needs, taken from the one package.json
const { name, version, description, keywords, repository, homepage, bugs, author, license, publishConfig, peerDependencies, peerDependenciesMeta } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
writeFileSync(join(out, 'package.json'), `${JSON.stringify({
  name, version, description, keywords, repository, homepage, bugs, author, license, type: 'module', sideEffects: false,
  bin: { 'humanbuilder3d-export': './dist/export-cli.js' },
  exports: {
    './export': { types: './types/export/index.d.ts', default: './dist/export.js' },
    './maps/*': './dist/maps/*',
    '.': { types: './types/index.d.ts', default: './dist/index.js' },
    './builder': { types: './types/builder/index.d.ts', default: './dist/builder.js' },
    './three': { types: './types/three/index.d.ts', default: './dist/three.js' },
    './early': { types: './types/early.d.ts', default: './dist/early.js' },
    './crowd': { types: './types/crowd/crowd.d.ts', default: './dist/crowd.js' },
    './crowd/lists': { types: './types/crowd/lists.d.ts', default: './dist/crowd-lists.js' },
    './cast': { types: './types/character/cast/index.d.ts', default: './dist/cast.js' },
    './cast/*.json': './cast/*.json',
    './schema/*': './schema/*',
    './worker': './dist/worker.js',
    './data/*': './dist/data/*',
    './package.json': './package.json',
  },
  types: './types/index.d.ts', main: './dist/index.js', module: './dist/index.js',
  files: ['dist', 'types', 'cast', 'schema', 'licenses', 'NOTICE', 'THIRD_PARTY.md', 'THIRD_PARTY_NOTICES.txt'],
  peerDependencies, peerDependenciesMeta, publishConfig,
}, null, 2)}\n`)
// the package has no docs folder, so its links lead to the repository; and npm shows this README beside a version that is on npm
const readme = readFileSync(join(root, 'README.md'), 'utf8')
writeFileSync(join(out, 'README.md'), (ON_NPM || version === '0.0.0' ? readme : worded('README.md', readme, true)).replace(/\]\((?!https?:|#)([^)]+)\)/g, (_, to: string) => `](https://github.com/tupizz/humanbuilder3d/${/\.(jpg|png|webp)$/.test(to) ? 'raw' : 'blob'}/main/${to})`))
for (const f of ['LICENSE', 'NOTICE', 'THIRD_PARTY.md']) copyFileSync(join(root, f), join(out, f))

// ---- the terms of what others made: every text once by itself, and all in one file
const texts = licenses(false), told = readFileSync(join(root, 'THIRD_PARTY.md'), 'utf8')
for (const f of filesOf('src')) if (/\.(bin|json|pack|gz)$/.test(f) && !told.includes(`\`${f}\``)) throw new Error(`THIRD_PARTY.md does not say where ${f} comes from`)
mkdirSync(join(out, 'licenses'))
for (const f of texts) copyFileSync(join(root, f), join(out, 'licenses', basename(f)))
writeFileSync(join(out, 'THIRD_PARTY_NOTICES.txt'), notices(false))

// Check the URLs that survived bundling, including shared chunks. Package data and licenses must travel with the code.
for (const name of readdirSync(dist).filter(f => f.endsWith('.js'))) {
  const code = readFileSync(join(dist, name), 'utf8')
  for (const [, path] of code.matchAll(/new URL\(\s*["'`]([^"'`]+)["'`]\s*,\s*import\.meta\.url\s*\)/g)) {
    const file = resolve(dist, path)
    if (relative(out, file).startsWith('..') || !existsSync(file)) throw new Error(`${name} points outside the package or to a missing file: ${path}`)
  }
}
if (!freeFiles(readFileSync(join(dist, 'data/motion-sources.txt'), 'utf8')).has('gait.json')) throw new Error('The export package has no CC0 row for gait.json.')

const size = (dir: string): number => readdirSync(dir).reduce((n, f) => { const path = join(dir, f), s = statSync(path); if (s.isDirectory()) return n + size(path); console.log(`${(s.size / 1000).toFixed(0).padStart(6)} kB  ${relative(out, path)}`); return n + s.size }, 0)
console.log(`${(size(out) / 1e6).toFixed(2)} MB in ${relative(root, out)}`)
