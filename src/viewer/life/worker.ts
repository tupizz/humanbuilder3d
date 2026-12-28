/** Works out how the hands lie on each body off the main thread. */
import { readFolds } from '../../body/folds.ts'
import { restJoints } from '../../body/rig.ts'
import { skinOf } from '../../life/skin.ts'
import { fit, type Fit } from '../../life/touch.ts'
import type { Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'

export type Asked = Pick<Whole, 'measures' | 'scale'> & { joined: Whole['body'] }
export type Answer = Fit | { error: string }

const data = bytes(new URL('../../body/data/folds-2.bin', import.meta.url)).then(readFolds)

self.onmessage = async ({ data: { joined, measures, scale } }: MessageEvent<Asked>) => {
  try {
    const rest = restJoints(measures)
    postMessage(fit(rest, skinOf(joined, rest, await data, scale)) satisfies Answer)
  } catch (error) {
    postMessage({ error: String(error) } satisfies Answer)
  }
}
