/** The one place where every tab asks for whole people. The worker stays, with the files it has opened, and makes them one after the other. */
import type { FoldData } from '../../body/folds.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Mips } from '../../hair/atlas.ts'
import type { NeckPlan } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import type { Answer, Clothes, Lids, Made, Question } from './worker.ts'

type Fixed = { plan: NeckPlan; mark: Uint8Array; atlas: Mips; folds: FoldData }
export type Built = Made & Fixed
type Learnt = { lids: Lids; buildMs: number }

type Asked = Question extends infer Q ? (Q extends Question ? Omit<Q, 'id'> : never) : never
interface Shop { ask<T>(question: Asked): Promise<T>; fixed: Promise<Fixed> }
let shop: Shop | undefined

function open(): Shop {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), waiting = new Map<number, { done(answer: unknown): void; fail(why: Error): void }>()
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
  fixed.catch(() => {})
  worker.onerror = (e) => fail(e.message)
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('error' in data) return fail(data.error)
    if ('plan' in data) return known(data)
    waiting.get(data.id)?.done(data)
    waiting.delete(data.id)
  }
  return {
    fixed,
    ask: <T>(question: Asked) => new Promise<T>((done, failed) => {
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
  const { ask, fixed } = (shop ??= open()), [made, plan] = await Promise.all([ask<Made>({ person, clothes }), fixed])
  return { ...made, ...plan }
}
export const lidsOf = ({ person, whole }: Built): Promise<Learnt> => (shop ??= open()).ask({ person, lidsOf: whole })
/** How fitted clothes move, learnt from this person's own walk; nothing when somebody else was asked for meanwhile. */
export const movesOf = async ({ person, whole, outfit }: Built): Promise<{ moves?: Moves; buildMs: number } | undefined> => outfit && (shop ??= open()).ask({ person, movesOf: whole, outfit })

/**
 * For a tab with one person: while one is made only the newest wish waits. `ready` gets a person as soon as there is one,
 * `lids` how the lids of the last one move and `moves` how the clothes do, once nobody else is waited for.
 * Clothes only know how to stand and walk: a tab that asks for more leaves `moves` out and they are fitted all along.
 */
export function wholeBuilder({ ready, lids, moves, failed }: { ready(built: Built, changeMs: number): void; lids(lids: Lids, buildMs: number): void; moves?(moves: Moves, buildMs: number): void; failed(why: string): void }): { ask(person: Person): void; stop(): void } {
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
      if (stopped || mine !== asked) return
      lids(learnt.lids, learnt.buildMs)
      if (!moves) return
      const worn = await movesOf(built)
      if (worn?.moves && !stopped && mine === asked) moves(worn.moves, worn.buildMs)
    } catch (error) {
      busy = false
      console.error(error)
      if (!stopped) failed(error instanceof Error ? error.message : String(error))
    }
  }
  return { ask: (person) => void ask(person), stop: () => void (stopped = true) }
}
