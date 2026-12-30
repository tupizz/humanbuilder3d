/** The twelve who show the versions: four lengths of hair, light, medium and dark skin, thin and heavy, one of 75, one white-haired. None of them had a part in working the versions out. */
import type { PersonOptions } from '../../../src/human/fields.ts'

export const CAST: PersonOptions[] = [
  { seed: 101, sex: 'male', age: 34, height: 1.8, fat: 0.16, skin: { melanin: 0.15 }, hair: { type: 'straight', style: 'crop', color: 'lightbrown' } },
  { seed: 102, sex: 'female', age: 28, height: 1.66, fat: 0.26, skin: { melanin: 0.8 }, hair: { type: 'coily', style: 'afro', color: 'black' } },
  { seed: 103, sex: 'female', age: 41, height: 1.7, fat: 0.3, skin: { melanin: 0.12 }, hair: { type: 'straight', style: 'long', color: 'blond' } },
  { seed: 104, sex: 'male', age: 75, height: 1.72, fat: 0.27, skin: { melanin: 0.25 }, hair: { type: 'straight', style: 'sidepart', color: 'gray' } },
  { seed: 105, sex: 'female', age: 52, height: 1.6, fat: 0.44, skin: { melanin: 0.45 }, hair: { type: 'wavy', style: 'bob', color: 'darkbrown' } },
  { seed: 106, sex: 'male', age: 23, height: 1.86, fat: 0.1, skin: { melanin: 0.88 }, hair: { type: 'coily', style: 'coilfade', color: 'black' } },
  { seed: 107, sex: 'female', age: 63, height: 1.58, fat: 0.34, skin: { melanin: 0.3 }, hair: { type: 'wavy', style: 'lob', color: 'gray' } },
  { seed: 108, sex: 'male', age: 47, height: 1.76, fat: 0.38, skin: { melanin: 0.5 }, hair: { type: 'straight', style: 'crewcut', color: 'darkbrown', beard: 'full' } },
  { seed: 109, sex: 'female', age: 31, height: 1.74, fat: 0.18, skin: { melanin: 0.6 }, hair: { type: 'curly', style: 'curlycrop', color: 'darkbrown' } },
  { seed: 110, sex: 'male', age: 39, height: 1.69, fat: 0.24, skin: { melanin: 0.7 }, hair: { type: 'coily', style: 'locs', color: 'black' } },
  { seed: 111, sex: 'female', age: 22, height: 1.63, fat: 0.2, skin: { melanin: 0.35 }, hair: { type: 'straight', style: 'pixie', color: 'red' } },
  { seed: 112, sex: 'male', age: 58, height: 1.83, fat: 0.3, skin: { melanin: 0.18 }, hair: { type: 'wavy', style: 'brushed', color: 'gray' } },
]
/** A man and a woman of each build: lean, medium and heavy. */
export const BUILDS: PersonOptions[] = [
  { seed: 121, sex: 'male', age: 30, height: 1.78, fat: 0.1, skin: { melanin: 0.35 }, hair: { type: 'wavy', style: 'crop', color: 'darkbrown' } },
  { seed: 122, sex: 'female', age: 27, height: 1.67, fat: 0.17, skin: { melanin: 0.7 }, hair: { type: 'curly', style: 'curlycrop', color: 'black' } },
  { seed: 123, sex: 'male', age: 44, height: 1.75, fat: 0.24, skin: { melanin: 0.2 }, hair: { type: 'straight', style: 'sidepart', color: 'brown' } },
  { seed: 124, sex: 'female', age: 38, height: 1.63, fat: 0.31, skin: { melanin: 0.15 }, hair: { type: 'straight', style: 'long', color: 'darkbrown' } },
  { seed: 125, sex: 'male', age: 51, height: 1.72, fat: 0.4, skin: { melanin: 0.55 }, hair: { type: 'straight', style: 'crewcut', color: 'gray' } },
  { seed: 126, sex: 'female', age: 47, height: 1.6, fat: 0.47, skin: { melanin: 0.4 }, hair: { type: 'wavy', style: 'bob', color: 'darkbrown' } },
]
/** Four of them walk away. */
export const WALKERS = [0, 2, 3, 1]
