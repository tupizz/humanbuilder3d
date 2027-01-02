/** People whose data comes from a folder of the site, which was not copied again when the library was updated. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { afterAll, expect, test } from 'vitest'
import { pack, unpack } from '../head/base/file.ts'
import { CURVE_FILES } from '../motion/where.ts'
import { threaded, unseen } from './testing.ts'

const folders: string[] = [], src = new URL('../', import.meta.url)
afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true })))
globalThis.document ??= { baseURI: src.href } as Document

/** What `dist/data` holds, in a folder of its own. */
function copied(): string {
  const folder = mkdtempSync(join(tmpdir(), 'served-'))
  folders.push(folder)
  for (const file of ['body/data/person-2.bin', 'body/data/folds-2.bin', 'head/data/head-2.bin', 'person/data/neck-1.bin', 'levels/data/levels-1.bin', ...CURVE_FILES.map((name) => `motion/real/data/${name}`)]) cpSync(new URL(file, src), join(folder, file.split('/').at(-1)!))
  return folder
}
/** The head as it was before it had controls. */
async function older(folder: string, name: string) {
  const { traitStart: _, traitAt: __, traitBy: ___, traitEyes: ____, ...tables } = await unpack(readFileSync(join(folder, 'head-2.bin')))
  rmSync(join(folder, 'head-2.bin'))
  writeFileSync(join(folder, name), gzipSync(pack(tables)))
}
const made = async (folder: string) => {
  const people = await unseen({ base: pathToFileURL(folder + '/').href, worker: threaded() })
  try { const one = await people.add({ seed: 7 }); await one.ready; return one.person.seed } finally { people.dispose() }
}
const AGAIN = /updated.*copy.*dist\/data.*again/i

test('a whole copy makes people', { timeout: 240_000 }, async () => expect(await made(copied())).toBe(7))

test('the folder of the version before says which file is missing and that it has to be copied again', { timeout: 120_000 }, async () => {
  const folder = copied()
  await older(folder, 'head-1.bin')
  const why: Error = await made(folder).then(() => new Error('made'), (error) => error)
  expect(why.message).toMatch(/head-2\.bin/)
  expect(why.message).toMatch(AGAIN)
})

test('an older file under the new name is told apart as well', { timeout: 120_000 }, async () => {
  const folder = copied()
  await older(folder, 'head-2.bin')
  const why: Error = await made(folder).then(() => new Error('made'), (error) => error)
  expect(why.message).toMatch(/head-2\.bin.*version/)
  expect(why.message).toMatch(AGAIN)
})
