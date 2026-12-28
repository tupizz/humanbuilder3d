import { describe } from 'vitest'
import { shapes } from './testing.ts'

describe('hair on the body: hanging', () => {
  shapes([
    ['long wavy', 4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long' } }],
    ['bob with bangs', 7, { sex: 0, age: 26, hair: { type: 'straight', style: 'frenchbob' } }],
    ['bun', 15, { sex: 0, age: 30, hair: { type: 'straight', style: 'bun' } }],
    ['tied, tallest', 9, { sex: 0, height: 1.92, hair: { length: 'tied' } }],
  ])
})
