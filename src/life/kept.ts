/**
 * How the hands of somebody lie on them, made earlier and kept: numbers worked out from body and clothes, nothing recorded.
 * A mark of both goes along: a fit whose mark is not that of the body in hand is worked out anew.
 */
import type { Person } from '../person/person.ts'
import type { Fit } from './touch.ts'

/** points taken from body and garments each, and metres that one may be off: engines round differently, bodies differ by more */
const POINTS = 60, SAME = 1e-4

export interface Kept { key: string; mark: number[]; fit: Fit }
/** Who it is of. Two engines may differ in the last digits of a person. */
export const keyOf = (person: Person, dressed: boolean) => JSON.stringify([dressed, person], (_, v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v))

interface Points { positions: Float32Array }

/** A few points of a body and of the clothes on it. */
export function markOf(body: Points, clothes?: { shirt: Points; trousers: Points }): number[] {
  return [body, ...(clothes ? [clothes.shirt, clothes.trousers] : [])].flatMap(({ positions }) => {
    const count = positions.length / 3
    return [count, ...Array.from({ length: POINTS }, (_, i) => Math.floor(((i + 0.5) * count) / POINTS)).flatMap((v) => [...positions.subarray(v * 3, v * 3 + 3)])]
  })
}

export const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < SAME)

/** One file: the length of the JSON, the JSON with every list of numbers as its place, and the numbers. */
export function pack(version: string, kept: Kept[]): Uint8Array<ArrayBuffer> {
  const numbers: number[] = []
  const placed = (v: unknown): unknown => {
    const typed = v instanceof Float32Array
    if (typed || (Array.isArray(v) && v.length && v.every((x) => typeof x === 'number'))) {
      const list = v as ArrayLike<number>, from = numbers.length
      for (let i = 0; i < list.length; i++) numbers.push(list[i])
      return { from, count: list.length, typed }
    }
    if (Array.isArray(v)) return v.map(placed)
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, placed(x)])) : v
  }
  const text = JSON.stringify({ version, kept: placed(kept) }), words = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4))
  const file = new Uint8Array(4 + words.length + numbers.length * 4)
  new DataView(file.buffer).setUint32(0, words.length, true)
  file.set(words, 4)
  file.set(new Uint8Array(new Float32Array(numbers).buffer), 4 + words.length)
  return file
}

export function unpack(file: Uint8Array): { version: string; kept: Kept[] } {
  const start = 4 + new DataView(file.buffer, file.byteOffset).getUint32(0, true), numbers = new Float32Array(file.buffer.slice(file.byteOffset + start, file.byteOffset + file.byteLength))
  return JSON.parse(new TextDecoder().decode(file.subarray(4, start)), (_, v) => {
    if (typeof v?.typed !== 'boolean') return v
    const list = numbers.slice(v.from, v.from + v.count)
    return v.typed ? list : [...list]
  })
}
