import { describe } from 'vitest'
import { shapes } from './testing.ts'

describe('hair on the body: coiled', () => {
  shapes([
    ['short coils', 5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short' } }],
    ['long curls, head turned down to a child', 6, { sex: 0, age: 9, hair: { type: 'curly', length: 'long' } }],
  ])
})
