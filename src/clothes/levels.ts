/** Additional collapse maps baked from the garment nets, in the same vertex order on every wearer. */
import type { Onto } from '../levels/thin.ts'
import type { Outfit } from './outfit.ts'
import { maps } from './maps.ts'

const cache = new Map<string, Uint16Array>()
function collapse(name: keyof typeof maps, level: number, count: number) {
  const key = name + level
  let onto = cache.get(key)
  if (!onto) {
    const bytes = atob(maps[name][level])
    onto = Uint16Array.from({ length: count }, (_, v) => v)
    for (let i = 0, v = 0; i < bytes.length; v++) {
      let n = 0, shift = 0, byte: number
      do {
        byte = bytes.charCodeAt(i++)
        n += (byte & 127) << shift
        shift += 7
      } while (byte & 128)
      onto[v] = v + ((n >>> 1) ^ -(n & 1))
      if (v >= count || onto[v] >= count) throw new Error('The cut has changed. Run tools/clothes/levels.ts again.')
    }
    cache.set(key, onto)
  }
  return onto
}

export function garmentLevels(worn: Outfit, levels: Onto[]) {
  return {
    shirt: levels.map((map, i) => worn.long ? collapse('long', i, worn.shirt.positions.length / 3) : map.shirt),
    trousers: levels.map((_, i) => collapse(worn.ankle[0] < 0 ? 'short' : 'legs', i, worn.trousers.positions.length / 3)),
  }
}
