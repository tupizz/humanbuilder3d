// Tables of numbers as one binary file: a JSON index, then plain number arrays, all inside gzip. Large tables are kept
// as small integers with one scale for each row; rows of points are stored one axis after the other, as steps from the
// point before, which halves the file.
const kinds = { f32: Float32Array, i16: Int16Array, i8: Int8Array, u16: Uint16Array, u8: Uint8Array }
type Kind = keyof typeof kinds
type Numbers = Float32Array | Int16Array | Int8Array | Uint16Array | Uint8Array
export type Table = { data: Numbers; shape: number[]; scale?: number[] }
export type Tables = Record<string, Table>

const kindOf = (data: Numbers) => (Object.keys(kinds) as Kind[]).find((k) => data instanceof kinds[k])!

const isPoints = ({ data, shape }: Table) => shape.length === 3 && shape[2] === 3 && (data instanceof Int8Array || data instanceof Int16Array)

function toSteps({ data, shape: [rows, points] }: Table): Numbers {
  const out = data.slice()
  for (let r = 0, i = 0; r < rows; r++) for (let k = 0; k < 3; k++) for (let v = 0, last = 0; v < points; v++, i++) {
    const value = data[(r * points + v) * 3 + k]
    out[i] = value - last
    last = value
  }
  return out
}

function fromSteps(steps: Numbers, [rows, points]: number[]): Numbers {
  const out = steps.slice()
  for (let r = 0, i = 0; r < rows; r++) for (let k = 0; k < 3; k++) {
    // The array wraps round by itself, like the steps did.
    out[r * points * 3 + k] = steps[i++]
    for (let at = (r * points + 1) * 3 + k, end = (r + 1) * points * 3; at < end; at += 3) out[at] = out[at - 3] + steps[i++]
  }
  return out
}

/** The bytes of the file, before gzip. */
export function pack(given: Tables): Uint8Array {
  const tables = Object.entries(given).map(([name, table]) => ({ name, ...table, steps: isPoints(table), data: isPoints(table) ? toSteps(table) : table.data }))
  let at = 0
  const index = tables.map(({ name, data, shape, scale, steps }) => {
    const entry = { name, kind: kindOf(data), at, length: data.length, shape, scale, steps }
    at += Math.ceil(data.byteLength / 4) * 4
    return entry
  })
  const head = new TextEncoder().encode(JSON.stringify(index)), start = 4 + Math.ceil(head.length / 4) * 4
  const out = new Uint8Array(start + at).fill(32, 4, start)
  new DataView(out.buffer).setUint32(0, start - 4, true)
  out.set(head, 4)
  tables.forEach(({ data }, i) => out.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), start + index[i].at))
  return out
}

export async function unpack(bytes: Uint8Array): Promise<Tables> {
  const open = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))
  const buffer = await new Response(open).arrayBuffer(), start = 4 + new DataView(buffer).getUint32(0, true)
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4))) as { name: string; kind: Kind; at: number; length: number; shape: number[]; scale?: number[]; steps: boolean }[]
  return Object.fromEntries(index.map(({ name, kind, at, length, shape, scale, steps }) => {
    const data = new kinds[kind](buffer, start + at, length)
    return [name, { data: steps ? fromSteps(data, shape) : data, shape, scale }]
  }))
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
