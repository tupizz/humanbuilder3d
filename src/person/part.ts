/** What each mesh hands over (docs/contract.md, section 7), plus the seam. */
export interface SkinnedPart {
  positions: Float32Array
  indices: Uint32Array
  uvs: Float32Array
  /** 4 per vertex, indices into BONES of src/body/skeleton.ts */
  skinIndex: Uint16Array
  skinWeight: Float32Array
  region: Uint8Array
  morphs: Record<string, Float32Array>
  /** the 48 vertices of the neck ring, in the order of neckRing(); absent on parts that do not reach it */
  seam?: Uint32Array
}

/** Values of `region`. Add at the end only. */
export const REGIONS = ['skin', 'palm', 'sole', 'nail', 'garment', 'lip', 'ear', 'scalp'] as const
export type Region = (typeof REGIONS)[number]
export const regionId = (name: Region) => REGIONS.indexOf(name)

/** Area-weighted vertex normals. */
export function vertexNormals(positions: Float32Array, indices: Uint32Array, out = new Float32Array(positions.length)): Float32Array {
  out.fill(0)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    out[a] += x
    out[a + 1] += y
    out[a + 2] += z
    out[b] += x
    out[b + 1] += y
    out[b + 2] += z
    out[c] += x
    out[c + 1] += y
    out[c + 2] += z
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]) || 1
    out[i] /= l
    out[i + 1] /= l
    out[i + 2] /= l
  }
  return out
}
