/** The file that tools/levels/bake.ts writes: for each surface and level, how far back in the list of points each one goes. */
import type { Signs } from './sign.ts'
import type { Onto, Sheet } from './thin.ts'
import { SHEETS } from './thin.ts'

export async function readLevels(bytes: Uint8Array): Promise<{ levels: Onto[]; signs: Signs }> {
  const raw = await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const long = new DataView(raw).getUint32(0, true), { sizes, signs } = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, long))) as { sizes: Record<string, number>; signs: Signs }, levels: Onto[] = []
  let at = 4 + long
  for (const [name, count] of Object.entries(sizes)) {
    const [sheet, level] = name.split('-') as [Sheet, string], steps = new Uint16Array(raw, at, count)
    if (!SHEETS.includes(sheet)) throw new Error(`the levels name a surface that is not there: ${sheet}`)
    ;(levels[+level - 1] ??= {} as Onto)[sheet] = steps.map((back, v) => v - back)
    at += count * 2
  }
  return { levels, signs }
}
