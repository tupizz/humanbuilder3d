/** The real workers in Node, for tests of `People`: each is a thread that runs src/worker/people.ts, with what a browser has around it. Nothing is drawn. */
import { readFile } from 'node:fs/promises'
import { Worker as Thread, type Transferable } from 'node:worker_threads'
import { People, type PeopleOptions } from './people.ts'

/** Files by `file:` addresses, which the fetch of Node refuses. */
const FETCH = `{ const real = globalThis.fetch; globalThis.fetch = async (url, ...more) => String(url).startsWith('file:') ? import('node:fs/promises').then(async ({ readFile }) => { const bytes = await readFile(new URL(url)); return new Response(bytes, { headers: { 'content-length': bytes.length } }) }) : real(url, ...more) }`
const INSIDE = `${FETCH}
const { parentPort } = await import('node:worker_threads')
globalThis.self = globalThis
globalThis.postMessage = (message, { transfer = [] } = {}) => parentPort.postMessage({ message, given: transfer.reduce((sum, { byteLength }) => sum + byteLength, 0) }, transfer)
globalThis.close = () => parentPort.close()
const early = []
parentPort.on('message', (data) => (globalThis.onmessage ? globalThis.onmessage({ data }) : early.push(data)))
await import(${JSON.stringify(new URL('../worker/people.ts', import.meta.url).href)})
for (const data of early) globalThis.onmessage({ data })`

export interface Made { /** what it said, by its first key that is not \`id\`, when, ms, and how many bytes of it were given and not copied */ said: { id?: number; what: string; at: number; given: number }[]; worker: Worker; /** as when a browser runs out of memory */ die(): void }
/** A worker as the page sees one. */
export function threaded(all: Made[] = []): () => Worker {
  return () => {
    const thread = new Thread(new URL(`data:text/javascript,${encodeURIComponent(INSIDE)}`)), said: Made['said'] = []
    const worker = { onmessage: null, onerror: null, postMessage: (message: unknown, transfer: Transferable[] = []) => thread.postMessage(message, transfer), terminate: () => void thread.terminate() } as unknown as Worker
    thread.on('message', ({ message: data, given }) => {
      said.push({ id: data.id, what: Object.keys(data).find((k) => k !== 'id')!, at: performance.now(), given })
      worker.onmessage?.({ data } as MessageEvent)
    })
    thread.on('error', (why) => worker.onerror?.({ message: String(why) } as ErrorEvent))
    all.push({ said, worker, die: () => worker.onerror?.({ message: 'out of memory' } as ErrorEvent) })
    return worker
  }
}

/** People who are never drawn. */
export async function unseen(options: Partial<PeopleOptions> = {}): Promise<People> {
  const real = globalThis.fetch
  globalThis.fetch = async (url, ...more) => (String(url).startsWith('file:') ? new Response(new Uint8Array(await readFile(new URL(String(url))))) : real(url as string, ...more))
  // no picture is ever drawn: what waits for the next one goes on soon
  globalThis.requestAnimationFrame ??= (then) => Number(setTimeout(() => then(performance.now()), 4))
  return People.create({ renderer: { isWebGPURenderer: true } as never, worker: threaded(), ...options })
}
