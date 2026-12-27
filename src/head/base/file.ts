// The reduced head model as one binary file: a JSON index, then plain number arrays. Large tables are kept as small
// integers with one scale for each row.
const kinds = { f32: Float32Array, i16: Int16Array, i8: Int8Array, u16: Uint16Array, u8: Uint8Array }
type Kind = keyof typeof kinds
type Numbers = Float32Array | Int16Array | Int8Array | Uint16Array | Uint8Array
export type Table = { data: Numbers; shape: number[]; scale?: number[] }
export type Tables = Record<string, Table>

const kindOf = (data: Numbers) => (Object.keys(kinds) as Kind[]).find((k) => data instanceof kinds[k])!

export function pack(tables: Tables): Uint8Array {
  let at = 0
  const index = Object.entries(tables).map(([name, { data, shape, scale }]) => {
    const entry = { name, kind: kindOf(data), at, length: data.length, shape, scale }
    at += Math.ceil(data.byteLength / 4) * 4
    return entry
  })
  const head = new TextEncoder().encode(JSON.stringify(index)), start = 4 + Math.ceil(head.length / 4) * 4
  const out = new Uint8Array(start + at).fill(32, 4, start)
  new DataView(out.buffer).setUint32(0, start - 4, true)
  out.set(head, 4)
  for (const entry of index) {
    const { data } = tables[entry.name]
    out.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), start + entry.at)
  }
  return out
}

export function unpack(buffer: ArrayBuffer): Tables {
  const start = 4 + new DataView(buffer).getUint32(0, true)
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4))) as { name: string; kind: Kind; at: number; length: number; shape: number[]; scale?: number[] }[]
  return Object.fromEntries(index.map(({ name, kind, at, length, shape, scale }) => [name, { data: new kinds[kind](buffer, start + at, length), shape, scale }]))
}

/** Rows of numbers as integers of 8 or 16 bits, each row by its own largest value. */
export function small(rows: Float32Array[], bits: 8 | 16, shape: number[]): Table {
  const top = 2 ** (bits - 1) - 1, size = rows[0].length
  const data = new (bits === 8 ? Int8Array : Int16Array)(rows.length * size)
  const scale = rows.map((row, r) => {
    let largest = 0
    for (const v of row) largest = Math.max(largest, Math.abs(v))
    const unit = largest / top || 1
    row.forEach((v, i) => (data[r * size + i] = Math.round(v / unit)))
    return unit
  })
  return { data, shape, scale }
}
