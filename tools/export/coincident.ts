/** Check the actual indexed GLB, across primitives and regardless of winding or shared accessors.
 * Two triangles coincide if all three corners pair up within one micrometer in the bind pose. */
const tolerance = 1e-6
interface Triangle { p: Float32Array; a: number; b: number; c: number; x: number }
interface Primitive { attributes: { POSITION: number }; indices: number }

function same(t: Triangle, u: Triangle) {
  const near = (i: number, j: number) =>
    (t.p[i] - u.p[j]) ** 2 + (t.p[i + 1] - u.p[j + 1]) ** 2 + (t.p[i + 2] - u.p[j + 2]) ** 2 <= tolerance ** 2
  const match = (a: number, b: number, c: number) =>
    near(t.a, a) && ((near(t.b, b) && near(t.c, c)) || (near(t.b, c) && near(t.c, b)))
  return match(u.a, u.b, u.c) || match(u.b, u.c, u.a) || match(u.c, u.a, u.b)
}

export function coincident(glb: Uint8Array) {
  const length = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true)
  const doc = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length)))
  // Exporter positions and indices are contiguous. Align Buffer slices if necessary.
  const bytes = glb.subarray(28 + length)
  const bin = bytes.byteOffset % 4 ? Uint8Array.from(bytes) : bytes
  function offset(index: number) {
    const a = doc.accessors[index], v = doc.bufferViews[a.bufferView]
    if (v.byteStride) throw new Error('Expected packed mesh data.')
    return bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  }
  const duplicates: Record<string, number> = {}
  for (const mesh of doc.meshes) {
    const faces: Triangle[] = []
    for (const { attributes: { POSITION }, indices } of mesh.primitives as Primitive[]) {
      const p = new Float32Array(bin.buffer, offset(POSITION), doc.accessors[POSITION].count * 3)
      const index = doc.accessors[indices]
      const ids = index.componentType === 5123 ? new Uint16Array(bin.buffer, offset(indices), index.count)
        : new Uint32Array(bin.buffer, offset(indices), index.count)
      for (let i = 0; i < ids.length; i += 3) {
        const a = ids[i] * 3, b = ids[i + 1] * 3, c = ids[i + 2] * 3
        faces.push({ p, a, b, c, x: (p[a] + p[b] + p[c]) / 3 })
      }
    }
    // A matching centroid is at most one micrometer away on X, even across a grid boundary.
    faces.sort((a, b) => a.x - b.x)
    faces.forEach((face, i) => {
      for (let j = i - 1; j >= 0 && face.x - faces[j].x <= tolerance; j--) {
        if (same(face, faces[j])) {
          duplicates[mesh.name] = (duplicates[mesh.name] ?? 0) + 1
          break
        }
      }
    })
  }
  return duplicates
}
