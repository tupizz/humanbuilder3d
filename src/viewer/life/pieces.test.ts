import { expect, test } from 'vitest'
import { gathering, pieces } from './pieces.ts'

test('what arrives in pieces is what was sent, lists in order and nothing left out', () => {
  const from = Array.from({ length: 1301 }, (_, i) => ({ of: [i, i + 1, i + 2], share: [0.2, 0.3, 0.5] }))
  const sent = { person: { seed: 7, name: undefined, skin: { tone: 0.4 } }, scale: 1.02, none: undefined, short: [1, 2, 3], empty: {}, outfit: { shirt: { positions: new Float32Array(40_000).map((_, i) => i), from }, hidden: new Uint8Array([1, 0, 1]) } }
  const all = [...pieces(sent)], take = gathering<typeof sent>()
  // no message holds more than a small part of the list, however it is sent
  const longest = (v: unknown): number => (Array.isArray(v) ? Math.max(v.length, ...v.map(longest)) : v && Object.getPrototypeOf(v) === Object.prototype ? Math.max(0, ...Object.values(v).map(longest)) : 0)
  expect(Math.max(...all.map(longest))).toBeLessThan(from.length / 2)
  const got = all.map((p) => take(structuredClone(p)))
  expect(got.slice(0, -1).every((v) => v === undefined)).toBe(true)
  expect(got.at(-1)).toEqual(sent)
})
