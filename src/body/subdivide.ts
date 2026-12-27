/** Catmull-Clark subdivision of a polygon cage. The topology is analysed once; applying it is a weighted sum. */

export interface Subdivision {
  /** quads of the refined mesh */
  faces: number[][]
  vertexCount: number
  /** index of the new vertex on the cage edge a-b; cage vertex i keeps index i */
  edge(a: number, b: number): number
  /** refined values from cage values with `stride` numbers per vertex */
  apply(values: Float32Array, stride: number): Float32Array
}

export function subdivision(faces: number[][], count: number): Subdivision {
  const edgeIds = new Map<number, number>()
  const edges: { a: number; b: number; faces: number[] }[] = []
  const key = (a: number, b: number) => Math.min(a, b) * 1e6 + Math.max(a, b)
  const vertexFaces: number[][] = Array.from({ length: count }, () => [])
  const vertexEdges: number[][] = Array.from({ length: count }, () => [])
  faces.forEach((face, f) => {
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length]
      let e = edgeIds.get(key(a, b))
      if (e === undefined) {
        e = edges.push({ a, b, faces: [] }) - 1
        edgeIds.set(key(a, b), e)
        vertexEdges[a].push(e)
        vertexEdges[b].push(e)
      }
      edges[e].faces.push(f)
      vertexFaces[a].push(f)
    })
  })

  // Order: moved cage vertices, edge points, face points.
  const edgeStart = count
  const faceStart = count + edges.length
  const stencil: [number, number][][] = []
  const facePoint = (f: number, weight: number, into: [number, number][]) => {
    for (const v of faces[f]) into.push([v, weight / faces[f].length])
  }
  for (let v = 0; v < count; v++) {
    const out: [number, number][] = []
    const border = vertexEdges[v].filter((e) => edges[e].faces.length === 1)
    if (border.length) {
      out.push([v, 0.75])
      for (const e of border) out.push([edges[e].a === v ? edges[e].b : edges[e].a, 0.25 / border.length])
    } else {
      const n = vertexFaces[v].length
      for (const f of vertexFaces[v]) facePoint(f, 1 / (n * n), out)
      for (const e of vertexEdges[v]) {
        out.push([v, 1 / (n * n)])
        out.push([edges[e].a === v ? edges[e].b : edges[e].a, 1 / (n * n)])
      }
      out.push([v, (n - 3) / n])
    }
    stencil.push(out)
  }
  for (const edge of edges) {
    const out: [number, number][] = []
    if (edge.faces.length === 1) out.push([edge.a, 0.5], [edge.b, 0.5])
    else {
      out.push([edge.a, 0.25], [edge.b, 0.25])
      for (const f of edge.faces) facePoint(f, 0.25, out)
    }
    stencil.push(out)
  }
  faces.forEach((_, f) => {
    const out: [number, number][] = []
    facePoint(f, 1, out)
    stencil.push(out)
  })

  const quads: number[][] = []
  faces.forEach((face, f) => {
    face.forEach((v, i) => {
      const next = face[(i + 1) % face.length]
      const prev = face[(i + face.length - 1) % face.length]
      quads.push([v, edgeStart + edgeIds.get(key(v, next))!, faceStart + f, edgeStart + edgeIds.get(key(prev, v))!])
    })
  })

  // Flatten into typed arrays, merging repeated sources.
  const offsets = new Uint32Array(stencil.length + 1)
  const sources: number[] = []
  const weights: number[] = []
  stencil.forEach((list, i) => {
    const merged = new Map<number, number>()
    for (const [v, w] of list) merged.set(v, (merged.get(v) ?? 0) + w)
    for (const [v, w] of merged) {
      sources.push(v)
      weights.push(w)
    }
    offsets[i + 1] = sources.length
  })
  const from = new Uint32Array(sources)
  const weight = new Float64Array(weights)

  return {
    faces: quads,
    vertexCount: stencil.length,
    edge: (a, b) => edgeStart + edgeIds.get(key(a, b))!,
    apply(values, stride) {
      const out = new Float32Array(stencil.length * stride)
      for (let i = 0; i < stencil.length; i++) {
        for (let k = offsets[i]; k < offsets[i + 1]; k++) {
          const w = weight[k], s = from[k] * stride
          for (let c = 0; c < stride; c++) out[i * stride + c] += w * values[s + c]
        }
      }
      return out
    },
  }
}
