import type { Fit } from '../../life/touch.ts'
import type { Built } from '../person/builder.ts'
import { pieces } from './pieces.ts'
import type { Answer, Asked } from './worker.ts'

/** milliseconds of sending between two pictures */
const SLICE = 3
const pause = () => new Promise((yes) => setTimeout(yes))

/** How the hands of one person lie on them, in a thread of its own that ends once it has kept what it found. */
export const fitted = ({ person, whole: { body, measures, scale }, outfit }: Built, version: string) => new Promise<Fit>((done, fail) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const failed = (why: string) => {
    worker.terminate()
    fail(new Error(why))
  }
  worker.onmessage = ({ data }: MessageEvent<Answer | { done: true }>) => {
    if ('error' in data) return failed(data.error)
    if ('done' in data) return worker.terminate()
    done(data.fit)
  }
  worker.onerror = ({ message }) => failed(message)
  const send = async () => {
    let until = performance.now() + SLICE
    for (const piece of pieces({ person, joined: body, measures, scale, outfit, version } satisfies Asked)) {
      worker.postMessage(piece)
      if (performance.now() < until) continue
      await pause()
      until = performance.now() + SLICE
    }
  }
  send().catch((why) => failed(String(why)))
})
