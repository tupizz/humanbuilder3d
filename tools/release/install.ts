/** node tools/release/install.ts <version> : the last job. It installs the version from npm by its name in an empty project, as a stranger does. */
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { arrived, NAME } from './npm.ts'
import { main, tell } from './say.ts'

/** Installs `what`, a file or name@version, opens every door of the package in Node, and gives back the folder of the project. The three.js beside it is the one in our package-lock.json, byte by byte, and nothing runs while it is installed. */
export function stranger(what: string, version: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'stranger-')), pack = join(dir, 'node_modules', NAME)
  const lock = (at: string) => (JSON.parse(readFileSync(join(at, 'package-lock.json'), 'utf8')) as { packages: Record<string, { version: string; integrity: string }> }).packages['node_modules/three'], three = lock('.')
  writeFileSync(join(dir, 'package.json'), '{ "private": true, "type": "module" }\n')
  execFileSync('npm', ['install', what, `three@${three.version}`, '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-online'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
  if (lock(dir).integrity !== three.integrity) throw new Error(`three@${three.version} came with other bytes than package-lock.json knows: ${lock(dir).integrity}.`)
  const packages = readdirSync(join(dir, 'node_modules')).filter((f) => !f.startsWith('.')), it = JSON.parse(readFileSync(join(pack, 'package.json'), 'utf8')) as { version: string; exports: Record<string, string | Record<string, string>> }
  if (it.version !== version) throw new Error(`${what} installs ${it.version} and not ${version}.`)
  if (packages.join() !== `${NAME},three`) throw new Error(`${what} brings along other packages: ${packages.join(', ')}.`)
  const doors: string[] = []
  for (const [door, to] of Object.entries(it.exports)) {
    for (const file of typeof to === 'string' ? [to] : Object.values(to)) if (file.includes('*') ? !globSync(file, { cwd: pack }).length : !existsSync(join(pack, file))) throw new Error(`${door} leads to ${file}, which is not in the package.`)
    // the worker starts to work as soon as it is read
    if (typeof to !== 'string') doors.push(NAME + door.slice(1))
  }
  execFileSync(process.execPath, ['--input-type=module', '-e', `${doors.map((d) => `await import(${JSON.stringify(d)})`).join('\n')}\nconst { createPerson } = await import('${NAME}')\nif (createPerson({ seed: 7 }).seed !== 7) throw new Error('nobody came')`], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
  return dir
}

if (import.meta.main) await main(async () => {
  const version = process.argv[2]
  await arrived(version)
  rmSync(stranger(`${NAME}@${version}`, version), { recursive: true, force: true })
  tell(`\`npm install ${NAME}@${version} three@0.188\` works in an empty project.`)
})
