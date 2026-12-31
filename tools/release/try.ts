/** node tools/release/try.ts <file.tgz> <sha512> : installs the packed file in an empty project, as a stranger does, before anybody publishes it. The code of others runs here, so this job hands nothing on. */
import { readFileSync, rmSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { stranger } from './install.ts'
import { NAME, sha512 } from './npm.ts'
import { main, tell } from './say.ts'

await main(async () => {
  const [file, packed] = process.argv.slice(2), version = basename(file).slice(NAME.length + 1, -'.tgz'.length), bytes = sha512(readFileSync(file))
  if (bytes !== packed) throw new Error(`This is not the file that was packed. Packed: ${packed}. Here: ${bytes}.`)
  rmSync(stranger(resolve(file), version), { recursive: true, force: true })
  tell(`\`${basename(file)}\` installs in an empty project, and every door of it opens.`)
})
