/** The colors that the seed picks from for each garment. Plain numbers, for whoever writes a person down without drawing them. */
import { createRng } from '../person/rng.ts'

export const SHIRTS = [0xb9bfc2, 0x66756b, 0x8a5b50, 0x54677f, 0xc4b69e, 0x74616e], TROUSERS = [0x38445a, 0x45464a, 0x6e6252]
/** Leather of the closed shoes, the same for everybody until somebody asks for another. */
export const SHOES = 0x35322f
/** What this person took from the wardrobe. */
export function coloursOf(seed: number): { shirt: number; trousers: number } {
  const rng = createRng(seed, 'wardrobe'), one = (from: number[]) => from[Math.floor(rng.next() * from.length)]
  return { shirt: one(SHIRTS), trousers: one(TROUSERS) }
}
