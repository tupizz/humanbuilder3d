import { expect, test } from 'vitest'
import { MOVES, PIECES } from '../character/lists.ts'
import { words } from './words.ts'

test('every movement and its controls have Portuguese names', () => {
  const keys = Object.entries(MOVES).flatMap(([name, move]) => [name, ...Object.keys(move.options)])
  const pt = words('pt-BR'), en = words('en')
  expect(keys.filter(k => !pt(k) || pt(k) === en(k))).toEqual([])
  expect(['wave', 'talk', 'width'].map(pt)).toEqual(['Acenar', 'Conversar', 'Amplitude'])
})

test('every garment has a Portuguese name distinct from its key', () => {
  const pt = words('pt-BR'), pieces = Object.values(PIECES).flatMap(Object.keys)
  expect(pieces.filter(key => !pt(key) || pt(key).toLowerCase() === key)).toEqual([])
  expect(pt('shoes')).toBe('Sapatos')
  expect(words('en')('tshirt')).toBe('T-shirt')
})
