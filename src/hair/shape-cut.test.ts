import { describe } from 'vitest'
import { shapes } from './testing.ts'

describe('hair on the body: cut', () => {
  shapes([
    ['straight crop', 3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', beard: 'full' } }],
    ['braids, heaviest', 8, { sex: 1, age: 50, fat: 0.45, hair: { type: 'coily', length: 'braids' } }],
    ['bald and old', 10, { sex: 1, age: 90, hair: { length: 'bald' } }],
  ])
})
