import type { Fit } from '../../life/touch.ts'
import type { Built } from '../person/builder.ts'
import type { Answer, Asked } from './worker.ts'

/** How the hands of these people lie on their bodies, each worked out in a thread of its own. */
export const fits = (people: Built[]): Promise<Fit[]> => Promise.all(people.map(({ whole: { body, measures, scale }, outfit }) => new Promise<Fit>((done, fail) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const end = (answer: Answer) => {
    worker.terminate()
    if ('error' in answer) fail(new Error(answer.error))
    else done(answer)
  }
  worker.onmessage = ({ data }: MessageEvent<Answer>) => end(data)
  worker.onerror = ({ message }) => end({ error: message })
  worker.postMessage({ joined: body, measures, scale, outfit } satisfies Asked)
})))
