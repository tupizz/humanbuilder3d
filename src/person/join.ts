/** Welds head and body at the neck ring into one surface with one set of normals. */
import { vertexNormals, type SkinnedPart } from './part.ts'

export interface JoinedPerson extends SkinnedPart {
  normals: Float32Array
  /** head vertex index to joined vertex index, for anything that keeps head indices */
  headVertex: Uint32Array
}

export function joinPerson(body: SkinnedPart, head: SkinnedPart): JoinedPerson {
  if (!body.seam || !head.seam || body.seam.length !== head.seam.length) throw new Error('both parts need the same neck ring')
  const bodyCount = body.positions.length / 3, headCount = head.positions.length / 3
  const headVertex = new Uint32Array(headCount).fill(0xffffffff)
  head.seam.forEach((v, i) => (headVertex[v] = body.seam![i]))
  let next = bodyCount
  const own: number[] = []
  for (let v = 0; v < headCount; v++) if (headVertex[v] === 0xffffffff) (headVertex[v] = next++), own.push(v)

  const grow = <T extends Float32Array | Uint16Array | Uint8Array>(a: T, b: T, stride: number): T => {
    const out = new (a.constructor as new (n: number) => T)(next * stride)
    out.set(a)
    own.forEach((v, i) => out.set(b.subarray(v * stride, (v + 1) * stride), (bodyCount + i) * stride))
    return out
  }
  const positions = grow(body.positions, head.positions, 3)
  const indices = new Uint32Array(body.indices.length + head.indices.length)
  indices.set(body.indices)
  head.indices.forEach((v, i) => (indices[body.indices.length + i] = headVertex[v]))

  const morphs: Record<string, Float32Array> = {}
  for (const [name, delta] of Object.entries(body.morphs)) (morphs[name] = new Float32Array(next * 3)).set(delta)
  for (const [name, delta] of Object.entries(head.morphs)) {
    const out = (morphs[name] ??= new Float32Array(next * 3))
    for (let v = 0; v < headCount; v++) for (let c = 0; c < 3; c++) out[headVertex[v] * 3 + c] = delta[v * 3 + c]
  }

  return {
    positions,
    indices,
    normals: vertexNormals(positions, indices),
    uvs: grow(body.uvs, head.uvs, 2),
    skinIndex: grow(body.skinIndex, head.skinIndex, 4),
    skinWeight: grow(body.skinWeight, head.skinWeight, 4),
    region: grow(body.region, head.region, 1),
    morphs,
    headVertex,
  }
}
