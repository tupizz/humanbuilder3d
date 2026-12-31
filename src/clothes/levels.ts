/** Additional collapse maps baked from the garment nets, in the same vertex order on every wearer. */
import { outside, reduced, thinned, upright, type Onto } from '../levels/thin.ts'
import { vertexNormals } from '../person/part.ts'
import type { Garment } from './drape.ts'
import type { Layer } from './footwear.ts'
import type { Outfit } from './outfit.ts'

let maps: typeof import('./maps.ts').maps
/** Plain clothes only need the two signed levels sent by the worker. */
export async function loadClothLevels() {
  maps ??= (await import('./maps.ts')).maps
}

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
    shirt: levels.map((map, i) => worn.long ? collapse('long', i + 1, worn.shirt.positions.length / 3) : map.shirt),
    trousers: levels.map((map, i) => worn.ankle[0] < 0 ? collapse('short', i, worn.trousers.positions.length / 3) : map.trousers),
  }
}

export function closeShirt({ shirt, long }: Outfit) {
  return long ? thinned(shirt.indices, collapse('long', 0, shirt.positions.length / 3)) : shirt.indices
}

/** At a distance the folded strip needs its outside face and both
 * outlines. Omit the tiny turned-in rows before simplifying. Their
 * normals point in the opposite direction to the visible fabric. */
export function collarShell(g: Garment, list: Uint32Array) {
  const shell = outside(g, list, 1), depth = g.turnedIn.inward
  let proud = 0
  for (let v = 0; v < depth.length; v++) if (g.band[v + g.outer]) proud = Math.min(proud, depth[v])
  const visible = (v: number) => v < g.outer || depth[v - g.outer] === proud
  let n = 0
  for (let i = 0; i < shell.length; i += 3) {
    const a = shell[i], b = shell[i + 1], c = shell[i + 2]
    if (!visible(a) || !visible(b) || !visible(c)) continue
    shell[n++] = a
    shell[n++] = b
    shell[n++] = c
  }
  return shell.subarray(0, n)
}

/** The high collar is part of the silhouette even in the lightest mesh. */
export function reducedCloth(g: Garment, list: Uint32Array, maps: Uint16Array[], collar: boolean) {
  if (!collar || !maps.length) return reduced(g, list, maps)
  const normals = vertexNormals(g.positions, list), shell = outside(g, list, 1)
  return maps.map((map, i) => upright(thinned(i === 1 ? collarShell(g, list) : shell, map), g.positions, normals))
}

export function layerLevels({ lists, positions, reduction }: Layer) {
  if (!reduction) return lists
  const normals = vertexNormals(positions, lists[0])
  // The far shin has very few sides. Retain the normal cuff on a tall sock
  // so its widest chords still pass outside the knee when the calf turns.
  const tall = reduction === 'calves' || reduction === 'above'
  return lists.map((list, i) => upright(thinned(list, collapse(reduction, tall && i === 2 ? 1 : i, positions.length / 3)), positions, normals))
}
