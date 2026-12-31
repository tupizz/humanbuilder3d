import { expect, test } from 'vitest'
import { MOVES } from '../character/lists.ts'
import { words } from './words.ts'

test('every movement and its controls have Portuguese names', () => {
  const keys = Object.entries(MOVES).flatMap(([name, move]) => [name, ...Object.keys(move.options)])
  const pt = words('pt-BR'), en = words('en')
  expect(keys.filter(k => !pt(k) || pt(k) === en(k))).toEqual([])
  expect(['wave', 'talk', 'width'].map(pt)).toEqual(['Acenar', 'Conversar', 'Amplitude'])
})
