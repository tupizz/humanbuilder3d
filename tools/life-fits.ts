/** node tools/life-fits.ts: how the hands of the page's own three people lie on them, worked out here so that nobody waits for it. */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { restJoints } from '../src/body/rig.ts'
import { cast } from '../src/life/cast.ts'
import { keyOf, markOf, pack } from '../src/life/kept.ts'
import { clothedSkin } from '../src/life/skin.ts'
import { fit } from '../src/life/touch.ts'
import { shaped } from './people.ts'
import { FOLDS } from './preview/subjects/learned.ts'

const root = new URL('../', import.meta.url), FILE = new URL('src/life/data/fits-1.bin', root)

/** Everything a fit is worked out with: when any of it changes, what was kept anywhere is of no use. */
export function version(): string {
  const all = createHash('sha256'), code = (folder: string) => readdirSync(new URL(folder, root)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort().map((f) => folder + f)
  for (const file of ['src/life/chance.ts', 'src/life/palm.ts', 'src/life/shape.ts', 'src/life/skin.ts', 'src/life/touch.ts', 'src/person/part.ts', ...code('src/body/'), ...code('src/clothes/')]) all.update(readFileSync(new URL(file, root)))
  return all.digest('hex').slice(0, 16)
}

if (process.argv[1]?.endsWith('life-fits.ts')) {
  const file = pack(version(), cast(0).map(({ person }) => {
    const { body, measures, scale, outfit } = shaped(person), rest = restJoints(measures)
    return { key: keyOf(person, true), mark: markOf(body, outfit), fit: fit(rest, clothedSkin(body, rest, FOLDS, scale, outfit)) }
  }))
  mkdirSync(new URL('.', FILE), { recursive: true })
  writeFileSync(FILE, file)
  console.log(`${(file.length / 1024).toFixed(0)} kB for ${version()}`)
}
