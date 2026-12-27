// Reads NumPy .npz archives: plain arrays of numbers and fixed-length text only, never pickled objects.
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

type Numbers = Float32Array | Float64Array | Int32Array | Uint32Array | Uint8Array | Int8Array | Uint16Array | Int16Array | BigInt64Array
export type NpyArray = { shape: number[]; data: Numbers | string[] }

const kinds: Record<string, new (buffer: ArrayBuffer) => Numbers> = {
  '<f4': Float32Array, '<f8': Float64Array, '<i4': Int32Array, '<u4': Uint32Array, '|u1': Uint8Array, '|i1': Int8Array, '|b1': Uint8Array, '<u2': Uint16Array, '<i2': Int16Array, '<i8': BigInt64Array,
}

function npy(bytes: Buffer): NpyArray {
  const wide = bytes[6] > 1, start = wide ? 12 : 10
  const length = wide ? bytes.readUInt32LE(8) : bytes.readUInt16LE(8)
  const header = bytes.toString('latin1', start, start + length), body = bytes.subarray(start + length)
  const type = /'descr': '([^']+)'/.exec(header)?.[1] ?? '', shape = (/'shape': \(([^)]*)\)/.exec(header)?.[1] ?? '').split(',').filter((s) => s.trim()).map(Number)
  if (header.includes("'fortran_order': True")) throw new Error('column order is not supported')
  if (type.startsWith('<U')) {
    const size = Number(type.slice(2)), count = shape.reduce((a, b) => a * b, 1)
    return { shape, data: Array.from({ length: count }, (_, i) => Array.from({ length: size }, (_, k) => body.readUInt32LE((i * size + k) * 4)).filter(Boolean).map((c) => String.fromCodePoint(c)).join('')) }
  }
  const Kind = kinds[type]
  if (!Kind) throw new Error(`unsupported array type ${type}`)
  return { shape, data: new Kind(new Uint8Array(body).buffer) }
}

export function readNpz(path: string): Record<string, NpyArray> {
  const file = readFileSync(path), out: Record<string, NpyArray> = {}
  let end = file.length - 22
  while (file.readUInt32LE(end) !== 0x06054b50) end--
  let at = file.readUInt32LE(end + 16)
  for (let left = file.readUInt16LE(end + 10); left > 0; left--) {
    const packed = file.readUInt16LE(at + 10), size = file.readUInt32LE(at + 20), names = file.readUInt16LE(at + 28), offset = file.readUInt32LE(at + 42)
    const name = file.toString('utf8', at + 46, at + 46 + names)
    const from = offset + 30 + file.readUInt16LE(offset + 26) + file.readUInt16LE(offset + 28), raw = file.subarray(from, from + size)
    out[name.replace(/\.npy$/, '')] = npy(packed ? inflateRawSync(raw) : Buffer.from(raw))
    at += 46 + names + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32)
  }
  return out
}
