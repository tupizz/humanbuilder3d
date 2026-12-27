/**
 * The files of the learned data: gzip around a length, an index in JSON and the arrays one after the other.
 * Coordinates are stored one axis after the other, as steps from the vertex before, in whole numbers of a unit per row.
 */
export const FORMAT = 1

export interface Entry { type: 'i8' | 'i16' | 'u8' | 'u16' | 'f32'; at: number; length: number; units?: number[] }
export interface Index { format: number; notice: string; source: Record<string, string>; arrays: Record<string, Entry>; joints?: string[] }
export interface Packed {
  index: Index
  array(name: string): Int8Array | Int16Array | Uint8Array | Uint16Array | Float32Array
  /** rows of xyz per vertex, back from steps */
  rows(name: string, vertices: number): Float32Array[]
}

const TYPES = { i8: Int8Array, i16: Int16Array, u8: Uint8Array, u16: Uint16Array, f32: Float32Array }

export async function unpack(bytes: Uint8Array): Promise<Packed> {
  const open = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))
  const raw = await new Response(open).arrayBuffer()
  const length = new DataView(raw).getUint32(0, true)
  const index: Index = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, length)))
  if (index.format !== FORMAT) throw new Error(`body data of format ${index.format}, this code reads ${FORMAT}`)
  const start = Math.ceil((4 + length) / 4) * 4
  const array = (name: string) => {
    const entry = index.arrays[name]
    return new TYPES[entry.type](raw, start + entry.at, entry.length)
  }
  return {
    index,
    array,
    rows(name, vertices) {
      const steps = array(name)
      return index.arrays[name].units!.map((unit, r) => {
        const out = new Float32Array(vertices * 3)
        for (let k = 0; k < 3; k++) {
          let value = 0
          for (let v = 0, i = (r * 3 + k) * vertices; v < vertices; v++, i++) {
            // the steps wrap round like the whole numbers they are stored in
            value = steps instanceof Int8Array ? ((value + steps[i]) << 24) >> 24 : ((value + steps[i]) << 16) >> 16
            out[v * 3 + k] = value * unit
          }
        }
        return out
      })
    },
  }
}
