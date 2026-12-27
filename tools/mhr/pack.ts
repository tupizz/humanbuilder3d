/** Writes the files that src/body/packed.ts opens. */
import { gzipSync } from 'node:zlib'
import { FORMAT, type Entry, type Index } from '../../src/body/packed.ts'

type Row = Int8Array | Int16Array | Uint8Array | Uint16Array | Float32Array
const TYPE = new Map<unknown, Entry['type']>([[Int8Array, 'i8'], [Int16Array, 'i16'], [Uint8Array, 'u8'], [Uint16Array, 'u16'], [Float32Array, 'f32']])

export const NOTICE = 'Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache License 2.0. Changed: posed anew, cut along hems, reduced. See docs/licences/mhr.txt.'

export function pack(source: Record<string, string>, arrays: Record<string, Row | { data: Row; units: number[] }>, joints?: string[]): Uint8Array {
  const entries: Record<string, Entry> = {}, blocks: Uint8Array[] = []
  let at = 0
  for (const [name, given] of Object.entries(arrays)) {
    const data = 'units' in given ? given.data : given
    entries[name] = { type: TYPE.get(data.constructor)!, at, length: data.length, ...('units' in given && { units: given.units }) }
    const block = new Uint8Array(Math.ceil(data.byteLength / 4) * 4)
    block.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    blocks.push(block)
    at += block.length
  }
  const index: Index = { format: FORMAT, notice: NOTICE, source, arrays: entries, ...(joints && { joints }) }
  const text = new TextEncoder().encode(JSON.stringify(index)), start = Math.ceil((4 + text.length) / 4) * 4
  const raw = new Uint8Array(start + at)
  new DataView(raw.buffer).setUint32(0, text.length, true)
  raw.set(text, 4)
  let o = start
  for (const block of blocks) raw.set(block, o), (o += block.length)
  const packed = gzipSync(raw, { level: 9 })
  packed[9] = 255 // the system that packed it does not matter
  return packed
}

/** Rows of xyz per vertex: one axis after the other, steps from the vertex before, whole numbers of a unit per row. */
export function steps(rows: Float32Array[], bits: 8 | 16): { data: Row; units: number[] } {
  const n = rows[0].length / 3, data = new (bits === 8 ? Int8Array : Int16Array)(rows.length * n * 3), units: number[] = []
  rows.forEach((row, r) => {
    const unit = row.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / (2 ** (bits - 1) - 1)
    units.push(unit)
    for (let k = 0; k < 3; k++) for (let v = 0, last = 0; v < n; v++) {
      const value = Math.round(row[v * 3 + k] / unit)
      data[(r * 3 + k) * n + v] = value - last
      last = value
    }
  })
  return { data, units }
}
