import type { Built } from '../person/builder.ts'
import type { Answer, Asked } from './worker.ts'

/** How the hands of one person lie on them, in a thread of its own that ends once it has kept what it found. */
export const fitted = ({ person, whole: { body, measures, scale }, outfit }: Built) => new Promise<Exclude<Answer, { error: string }>>((done, fail) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const failed = (why: string) => {
    worker.terminate()
    fail(new Error(why))
  }
  worker.onmessage = ({ data }: MessageEvent<Answer | { done: true }>) => {
    if ('error' in data) return failed(data.error)
    if ('done' in data) return worker.terminate()
    done(data)
    if (data.known) worker.terminate()
  }
  worker.onerror = ({ message }) => failed(message)
  worker.postMessage({ person, joined: body, measures, scale, outfit } satisfies Asked)
})
