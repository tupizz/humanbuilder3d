/** The worker that makes people, and where the data files are. */
import type { Person } from '../person/person.ts'
import type { Answer, Asked, FileName, Fixed, Lids, Made } from '../worker/people.ts'
import type { Moves } from '../clothes/moves.ts'
import type { WorkshopOptions } from './options.ts'

export type Built = Made & Fixed
interface Wait { made(built: Made): void; failed(why: Error): void; lids(lids: Lids): void; moves(moves: Moves): void }

// Each address stands here whole, because that is what bundlers look for.
const beside = (): Record<FileName, URL> => ({
  'person-2.bin': new URL('../body/data/person-2.bin', import.meta.url),
  'folds-2.bin': new URL('../body/data/folds-2.bin', import.meta.url),
  'head-1.bin': new URL('../head/data/head-1.bin', import.meta.url),
  'neck-1.bin': new URL('../person/data/neck-1.bin', import.meta.url),
})
function own(): Worker {
  try {
    return new Worker(new URL('../worker/people.ts', import.meta.url), { type: 'module' })
  } catch {
    // a browser refuses a worker from another address, such as a CDN, unless a page of its own fetches it
    const from = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('../worker/people.ts', import.meta.url).href)}`], { type: 'text/javascript' }))
    return new Worker(from, { type: 'module' })
  }
}
const HELP = ' If your bundler or server moves files, copy the folder humanbuilder3d/dist/data to your public folder and say People.create({ base: \'/data/\' }).'

export function workshop({ base, worker: make = own }: WorkshopOptions) {
  const folder = base === undefined ? undefined : new URL(String(base).replace(/\/?$/, '/'), document.baseURI)
  const files = Object.fromEntries(Object.entries(beside()).map(([name, url]) => [name, (folder ? new URL(name, folder) : url).href])) as Record<FileName, string>
  const worker = make(), waiting = new Map<number, Wait>(), send = (message: Asked) => worker.postMessage(message)
  let last = 0, broken: Error | undefined, know!: (fixed: Fixed) => void, refuse!: (why: Error) => void
  const fixed = new Promise<Fixed>((yes, no) => ((know = yes), (refuse = no)))
  fixed.catch(() => {})
  const fail = (why: string) => {
    broken ??= new Error(why)
    refuse(broken)
    for (const one of waiting.values()) one.failed(broken)
    waiting.clear()
    worker.terminate()
  }
  worker.onerror = (e) => fail(`The worker of humanbuilder3d did not start${e.message ? `: ${e.message}` : ''}.${HELP}`)
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('fixed' in data) return know(data.fixed)
    if (data.id === undefined) return fail(('error' in data ? data.error : '') + HELP)
    const one = waiting.get(data.id)
    if (!one) return
    if ('made' in data) one.made(data.made)
    else if ('lids' in data) one.lids(data.lids)
    else if ('moves' in data) { one.moves(data.moves); waiting.delete(data.id) }
    else if ('error' in data) { one.failed(new Error(data.error)); waiting.delete(data.id) }
  }
  send({ files })
  return {
    ready: fixed.then(() => {}),
    /** `lids` and `moves` come later, one after the other. Forgetting stops them. */
    make(person: Person, later: Pick<Wait, 'lids' | 'moves'>): { built: Promise<Built>; forget(): void } {
      const id = ++last
      const made = new Promise<Made>((yes, no) => {
        if (broken) return no(broken)
        waiting.set(id, { made: yes, failed: no, ...later })
        send({ make: person, id })
      })
      const built = Promise.all([made, fixed]).then(([one, all]) => ({ ...one, ...all }))
      return { built, forget: () => void (waiting.delete(id) && send({ forget: id })) }
    },
    dispose(): void {
      fail('These people were disposed. Call People.create again.')
    },
  }
}
export type Workshop = ReturnType<typeof workshop>
