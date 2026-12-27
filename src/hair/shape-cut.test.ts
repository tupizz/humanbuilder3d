import { describe } from 'vitest'
import { shapes } from './testing.ts'

describe('hair on the body: cut', () => {
  shapes([
    ['straight crop', 3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', beard: 'full' } }],
    ['braids, heaviest', 8, { sex: 1, age: 50, fat: 0.45, hair: { type: 'coily', length: 'braids' } }],
    ['mullet, long only at the back', 20, { sex: 1, age: 24, hair: { type: 'wavy', style: 'mullet' } }],
    ['combed back', 11, { sex: 1, age: 40, hair: { type: 'straight', style: 'slickback' } }],
    ['braids on the skin', 26, { sex: 0, age: 27, hair: { type: 'coily', style: 'cornrows' } }],
    ['bald and old', 10, { sex: 1, age: 90, hair: { length: 'bald' } }],
  ])
})
