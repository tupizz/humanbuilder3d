import type { Fit } from '../../life/touch.ts'
import type { Built } from '../person/builder.ts'
import { pieces } from './pieces.ts'
import type { Answer, Asked } from './worker.ts'

/** milliseconds of sending between two pictures */
const SLICE = 3
const pause = () => new Promise((yes) => setTimeout(yes))

/** How the hands of one person lie on them, in a thread of its own that ends once it has kept what it found. Nothing when they are `unwanted` before that: it takes seconds and hundreds of megabytes. */
export const fitted = ({ person, whole: { body, measures, scale }, outfit }: Built, version: string, unwanted: AbortSignal) => new Promise<Fit | undefined>((done, fail) => {
  if (unwanted.aborted) return done(undefined)
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const failed = (why: string) => {
    worker.terminate()
    fail(new Error(why))
  }
  let found = false
  // what is found is kept before the thread ends, wanted or not
  unwanted.addEventListener('abort', () => {
    if (found) return
    worker.terminate()
    done(undefined)
  }, { once: true })
  worker.onmessage = ({ data }: MessageEvent<Answer | { done: true }>) => {
    if ('error' in data) return failed(data.error)
    if ('done' in data) return worker.terminate()
    found = true
    done(data.fit)
  }
  worker.onerror = ({ message }) => failed(message)
  const send = async () => {
    let until = performance.now() + SLICE
    for (const piece of pieces({ person, joined: body, measures, scale, outfit, version } satisfies Asked)) {
      if (unwanted.aborted) return
      worker.postMessage(piece)
      if (performance.now() < until) continue
      await pause()
      until = performance.now() + SLICE
    }
  }
  send().catch((why) => failed(String(why)))
})
