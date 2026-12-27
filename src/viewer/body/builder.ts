/** Asks for people one at a time, and only for the newest after that; every tab shows the learned body through this. */
import { readFolds, type FoldData } from '../../body/folds.ts'
import type { Person } from '../../person/person.ts'
import { skinMesh, type SkinMesh } from '../../render/bodyMesh.ts'
import { bytes } from './bytes.ts'
import type { Built } from './worker.ts'

let folds: Promise<FoldData> | undefined

export function builder(ready: (built: Built, mesh: SkinMesh, changeMs: number) => void, failed: (why: string) => void): { ask(person: Person): void; stop(): void } {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let busy = false, waiting: Person | undefined, asked = 0, stopped = false
  const net = (folds ??= bytes(new URL('../../body/data/folds-2.bin', import.meta.url)).then(readFolds))
  const ask = (person: Person) => {
    if (busy) return void (waiting = person)
    busy = true
    asked = performance.now()
    worker.postMessage(person)
  }
  const fail = (why: string) => {
    folds = undefined
    console.error(why)
    if (!stopped) failed(why)
  }
  net.catch((error) => fail(String(error)))
  worker.onmessage = async ({ data }: MessageEvent<Built | { error: string }>) => {
    if ('error' in data) return fail(data.error)
    const known = await net.catch(() => undefined)
    if (!known || stopped) return
    ready(data, skinMesh(data.joined, data.mark, data.measures, known, data.scale), performance.now() - asked)
    busy = false
    const next = waiting
    waiting = undefined
    if (next) ask(next)
  }
  return { ask, stop: () => ((stopped = true), worker.terminate()) }
}
