/** node tools/release/pack.ts <folder> : builds the package once, looks through the packed file, installs it in an empty project and leaves it in the folder. That file, byte by byte, is what goes to npm. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { inspect } from './inspect.ts'
import { stranger } from './install.ts'
import { NAME, sha512 } from './npm.ts'
import { hand, main, tell } from './say.ts'

await main(async () => {
  const to = resolve(process.argv[2] ?? 'out/package'), box = mkdtempSync(join(tmpdir(), 'pack-')), made = join(box, 'made'), git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  try {
    const dirty = git('status', '--porcelain')
    if (dirty) throw new Error(`The package says from which commit it was made, so commit these first:\n${dirty}`)
    execFileSync(process.execPath, ['tools/library/build.ts', made], { stdio: ['ignore', 'ignore', 'inherit'] })
    // npm shows this field. The tag is made from it, also by a run that comes much later.
    const manifest = join(made, 'package.json'), it = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }
    writeFileSync(manifest, `${JSON.stringify({ ...it, gitHead: git('rev-parse', 'HEAD') }, null, 2)}\n`)

    rmSync(to, { recursive: true, force: true })
    mkdirSync(to, { recursive: true })
    execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', to], { cwd: made, stdio: ['ignore', 'ignore', 'inherit'] })
    const file = `${NAME}-${it.version}.tgz`, path = join(to, file), bytes = readFileSync(path)
    // what npm put into the file, not what we meant to put there
    execFileSync('tar', ['-xzf', path, '-C', box])
    const pack = join(box, 'package'), wrong = inspect(pack, '.')
    if (wrong.length) throw new Error(`The package may not go out:\n\n${wrong.map((w) => `- ${w}`).join('\n')}`)
    rmSync(stranger(path, it.version), { recursive: true, force: true })

    const files = (readdirSync(pack, { recursive: true }) as string[]).map((f) => ({ f, size: statSync(join(pack, f)) })).filter(({ size }) => size.isFile()).map(({ f, size }) => ({ f, size: size.size })), mb = (n: number) => `${(n / 1e6).toFixed(2)} MB`
    hand({ file, sha512: sha512(bytes) })
    tell(`\`${file}\`: ${mb(bytes.length)}, ${mb(files.reduce((n, f) => n + f.size, 0))} unpacked, ${files.length} files. It was looked through and installed in an empty project.\n\n\`${sha512(bytes)}\`\n\n| The largest | Size |\n| --- | --- |\n${files.toSorted((a, b) => b.size - a.size).slice(0, 5).map(({ f, size }) => `| \`${f}\` | ${mb(size)} |`).join('\n')}`)
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})
