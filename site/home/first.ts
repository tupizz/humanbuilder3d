/** The person the start opens with. site/media.ts draws their picture, so run it again when they change. */
export const FIRST = { seed: 301, sex: 'female', age: 28, origins: { eastAsia: 1 }, skin: { melanin: 0.3 }, hair: { style: 'bob', type: 'straight' } } as const

/** Who comes after them, in this order; after the last one, chance goes on from their seed. */
export const NEXT = [
  { seed: 352, sex: 'male', age: 53, origins: { americas: 1 }, skin: { melanin: 0.5 }, hair: { style: 'crop', type: 'straight' } },
  { seed: 322, sex: 'female', age: 61, origins: { europe: 1 }, skin: { melanin: 0.06 }, hair: { style: 'pixie', type: 'wavy' } },
  { seed: 340, sex: 'female', age: 24, origins: { africa: 1 }, skin: { melanin: 0.92 }, hair: { style: 'afro', type: 'coily' } },
  { seed: 331, sex: 'male', age: 42, origins: { westAsia: 1 }, skin: { melanin: 0.38 }, hair: { style: 'sidepart', type: 'straight' } },
  { seed: 300, sex: 'female', age: 28, origins: { eastAsia: 1 }, skin: { melanin: 0.3 }, hair: { style: 'bob', type: 'straight' } },
] as const
