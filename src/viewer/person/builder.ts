/** Asks for whole people one at a time, and only for the newest after that. The worker stays, with the files it has opened. */
import { readFolds, type FoldData } from '../../body/folds.ts'
import type { NeckPlan } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import type { Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'
import type { Answer } from './worker.ts'

export interface Built { person: Person; whole: Whole; plan: NeckPlan; mark: Uint8Array; folds: FoldData; buildMs: number }

let last = 0
let shared: { worker: Worker; folds: Promise<FoldData>; fixed?: { plan: NeckPlan; mark: Uint8Array } } | undefined

export function wholeBuilder(ready: (built: Built, changeMs: number) => void, failed: (why: string) => void): { ask(person: Person): void; stop(): void } {
  const own = (shared ??= {
    worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    folds: bytes(new URL('../../body/data/folds-2.bin', import.meta.url)).then(readFolds),
  })
  // the answer waited for: one that a closed tab had asked for is not for here
  let mine = 0, waiting: Person | undefined, asked = 0, stopped = false
  const fail = (why: string) => {
    shared?.worker.terminate()
    shared = undefined
    console.error(why)
    if (!stopped) failed(why)
  }
  own.folds.catch((error) => fail(String(error)))
  const ask = (person: Person) => {
    if (mine) return void (waiting = person)
    mine = ++last
    asked = performance.now()
    own.worker.postMessage({ id: mine, person })
  }
  const hear = async ({ data }: MessageEvent<Answer>) => {
    if ('error' in data) return fail(data.error)
    if ('plan' in data) return void (own.fixed = data)
    if (data.id !== mine) return
    const folds = await own.folds.catch(() => undefined)
    if (!folds || stopped) return
    ready({ ...data, ...own.fixed!, folds }, performance.now() - asked)
    mine = 0
    const next = waiting
    waiting = undefined
    if (next) ask(next)
  }
  own.worker.addEventListener('message', hear)
  return { ask, stop: () => ((stopped = true), own.worker.removeEventListener('message', hear)) }
}
