/** The one place where every tab asks for whole people. The worker stays, with the files it has opened, and makes them one after the other. */
import { readFolds, type FoldData } from '../../body/folds.ts'
import type { Mips } from '../../hair/atlas.ts'
import type { NeckPlan } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import type { Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'
import type { Answer, Clothes, Lids, Made } from './worker.ts'

type Fixed = { plan: NeckPlan; mark: Uint8Array; atlas: Mips }
export type Built = Made & Fixed & { folds: FoldData }
type Learnt = { lids: Lids; buildMs: number }

interface Shop { ask<T>(question: { person: Person; clothes: Clothes } | { person: Person; lidsOf: Whole }): Promise<T>; folds: Promise<FoldData>; fixed: Promise<Fixed> }
let shop: Shop | undefined

function open(): Shop {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), waiting = new Map<number, { done(answer: unknown): void; fail(why: Error): void }>()
  const folds = bytes(new URL('../../body/data/folds-2.bin', import.meta.url)).then(readFolds)
  let last = 0, broken: Error | undefined, known!: (fixed: Fixed) => void, unknown!: (why: Error) => void
  const fixed = new Promise<Fixed>((done, failed) => ((known = done), (unknown = failed)))
  // whoever asks next may try again
  const fail = (why: string) => {
    broken = new Error(why)
    worker.terminate()
    shop = undefined
    unknown(broken)
    for (const w of waiting.values()) w.fail(broken)
    waiting.clear()
  }
  folds.catch((error) => fail(String(error)))
  fixed.catch(() => {})
  worker.onerror = (e) => fail(e.message)
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('error' in data) return fail(data.error)
    if ('plan' in data) return known(data)
    waiting.get(data.id)?.done(data)
    waiting.delete(data.id)
  }
  return {
    folds, fixed,
    ask: <T>(question: { person: Person; clothes: Clothes } | { person: Person; lidsOf: Whole }) => new Promise<T>((done, failed) => {
      if (broken) return failed(broken)
      waiting.set(++last, { done: done as (answer: unknown) => void, fail: failed })
      worker.postMessage({ ...question, id: last })
    }),
  }
}

/** Opens the files before anybody is asked for. */
export const prepare = (): void => void (shop ??= open())

/** Somebody new, and later how the lids of that person move. */
export async function build(person: Person, clothes: Clothes = 'fitted'): Promise<Built> {
  const { ask, folds, fixed } = (shop ??= open()), [made, plan, net] = await Promise.all([ask<Made>({ person, clothes }), fixed, folds])
  return { ...made, ...plan, folds: net }
}
export const lidsOf = ({ person, whole }: Built): Promise<Learnt> => (shop ??= open()).ask({ person, lidsOf: whole })

/**
 * For a tab with one person: while one is made only the newest wish waits. `ready` gets a person as soon as there is one,
 * `lids` how the lids of the last one move, once nobody else is waited for.
 */
export function wholeBuilder({ ready, lids, failed }: { ready(built: Built, changeMs: number): void; lids(lids: Lids, buildMs: number): void; failed(why: string): void }): { ask(person: Person): void; stop(): void } {
  let busy = false, waiting: Person | undefined, stopped = false, asked = 0
  const ask = async (person: Person): Promise<void> => {
    if (busy) return void (waiting = person)
    busy = true
    const mine = ++asked, start = performance.now()
    try {
      const built = await build(person)
      if (stopped) return
      ready(built, performance.now() - start)
      busy = false
      const next = waiting
      waiting = undefined
      if (next) return ask(next)
      const learnt = await lidsOf(built)
      if (!stopped && mine === asked) lids(learnt.lids, learnt.buildMs)
    } catch (error) {
      busy = false
      console.error(error)
      if (!stopped) failed(error instanceof Error ? error.message : String(error))
    }
  }
  return { ask: (person) => void ask(person), stop: () => void (stopped = true) }
}
