/** The one place where every tab asks for a person: solved off the main thread, one after the other, and put into a mesh. */
import { readFolds, type FoldData } from '../../body/folds.ts'
import type { Person } from '../../person/person.ts'
import { skinMesh, type SkinMesh } from '../../render/bodyMesh.ts'
import { bytes } from './bytes.ts'
import type { Built } from './worker.ts'

export type Shown = Built & { mesh: SkinMesh }

let folds: Promise<FoldData> | undefined

export function people(): { build(person: Person): Promise<Shown>; stop(): void } {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const waiting: { done(built: Built): void; fail(why: Error): void }[] = []
  const net = (folds ??= bytes(new URL('../../body/data/folds-2.bin', import.meta.url)).then(readFolds))
  // the next tab may try again
  net.catch(() => (folds = undefined))
  let broken: Error | undefined
  worker.onmessage = ({ data }: MessageEvent<Built | { error: string }>) => {
    if (!('error' in data)) return waiting.shift()?.done(data)
    broken = new Error(data.error)
    for (const w of waiting.splice(0)) w.fail(broken)
  }
  return {
    async build(person) {
      if (broken) throw broken
      const [known, built] = await Promise.all([net, new Promise<Built>((done, fail) => {
        waiting.push({ done, fail })
        worker.postMessage(person)
      })])
      const shown = { ...built, mesh: skinMesh(built.joined, built.mark, built.measures, known, built.scale, { ...built.breaths }) }
      ;((window as unknown as { BUILT?: Record<number, Shown> }).BUILT ??= {})[person.seed] = shown
      return shown
    },
    stop: () => worker.terminate(),
  }
}

/** For a tab with one person: while one is made only the newest wish waits. */
export function builder(ready: (shown: Shown, changeMs: number) => void, failed: (why: string) => void): { ask(person: Person): void; stop(): void } {
  const { build, stop } = people()
  let busy = false, waiting: Person | undefined, stopped = false
  const ask = async (person: Person): Promise<void> => {
    if (busy) return void (waiting = person)
    busy = true
    const asked = performance.now()
    try {
      const shown = await build(person)
      if (stopped) return shown.mesh.dispose()
      ready(shown, performance.now() - asked)
    } catch (error) {
      console.error(error)
      if (!stopped) failed(error instanceof Error ? error.message : String(error))
      return
    }
    busy = false
    const next = waiting
    waiting = undefined
    if (next) return ask(next)
  }
  return { ask: (person) => void ask(person), stop: () => ((stopped = true), stop()) }
}
