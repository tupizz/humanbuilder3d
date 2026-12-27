import { lockAtlas } from '../../hair/atlas.ts'
import type { HairData } from '../../hair/build.ts'

let sent = false

/** What a worker hands to the page: no strands, and the atlas with the first one. */
export function forPage(hair: HairData) {
  const atlas = sent ? undefined : lockAtlas()
  sent = true
  return { ...hair, strands: undefined, atlas }
}
