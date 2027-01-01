/** How far hands and forearms are from what somebody wears, and from the skin that shows, in the pose they are in: millimetres, less than nothing inside. */
import { MARK } from '../src/body/skin.ts'
import type { Garment } from '../src/clothes/drape.ts'
import type { Outfit } from '../src/clothes/outfit.ts'
import { gap, part, type Part } from './skin-gap.ts'
import { DATA, type Figure } from './preview/subjects/learned.ts'
import type { Dressed } from './worn.ts'

const SIDES = ['l', 'r'] as const
const HAND = '(hand|thumb|index|middle|ring|pinky).*'
/** `on`: what the hand is nearest to; `worn`: how far it is from shirt and trousers of the trunk; `held`: from the other arm to hand or forearm */
export interface Reach { hand: number; fore: number; on: string; worn: number; held: number }

export function clothGap({ joined }: Figure, outfit: Outfit, far = 0.05): (d: Dressed) => Reach[] {
  const { indices, mark } = DATA.worn, count = joined.positions.length / 3
  const seen = (p: Part): Part => ({ ...p, triangles: p.triangles.filter((t) => mark[t / 3] !== MARK.hidden && !outfit.hidden[t / 3]) })
  const cloth = (g: Garment, which: RegExp) => part(g, g.indices.subarray(0, g.outerIndices), which)
  const { shirt, trousers } = outfit, trunk = cloth(shirt, /^(pelvis|spine|clavicle|hip|thigh|neck)/), legs = cloth(trousers, /./), head = seen(part(joined, indices, /^(head|jaw|neck)/))
  const sides = SIDES.map((s, i) => {
    const o = SIDES[1 - i]
    return {
      hand: part(joined, indices, new RegExp(`^${HAND}_${s}$`)), fore: part(joined, indices, new RegExp(`^lowerarm.*_${s}$`)),
      sleeve: cloth(shirt, new RegExp(`^(upperarm|lowerarm).*_${o}$`)), arm: seen(part(joined, indices, new RegExp(`^((upperarm|lowerarm).*|${HAND})_${o}$`))),
    }
  })
  /** the points of the body, then those of a garment, with the triangles of the garment alone */
  const joinedWith = (skin: Float32Array, g: Float32Array) => { const all = new Float32Array(skin.length + g.length); all.set(skin); all.set(g, skin.length); return all }
  const moved = (g: Garment) => Uint32Array.from(g.indices, (v) => v + count), shirtIndices = moved(shirt), legIndices = moved(trousers)
  return ({ skin, shirt: s, trousers: l }) => {
    const withShirt = joinedWith(skin, s), withLegs = joinedWith(skin, l)
    return sides.map(({ hand, fore, sleeve, arm }) => {
      const on = { shirt: [withShirt, shirtIndices, trunk], trousers: [withLegs, legIndices, legs], sleeve: [withShirt, shirtIndices, sleeve], arm: [skin, indices, arm], head: [skin, indices, head] } as const
      const ask = (from: Part, only = Object.keys(on) as (keyof typeof on)[]) => only.map((name) => { const [p, idx, to] = on[name]; return { name, gap: gap(p, idx, from, to, far) } }).reduce((a, b) => (b.gap < a.gap ? b : a))
      const worn = ask(hand, ['shirt', 'trousers']), other = ask(hand, ['sleeve', 'arm']), face = ask(hand, ['head']), near = [worn, other, face].reduce((a, b) => (b.gap < a.gap ? b : a)), wrist = ask(fore, ['sleeve', 'arm']).gap
      return { hand: near.gap, on: near.name, worn: worn.gap, held: Math.min(other.gap, wrist), fore: Math.min(wrist, ask(fore, ['shirt', 'trousers']).gap) }
    })
  }
}
