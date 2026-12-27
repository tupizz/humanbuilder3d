// Catmull-Clark as a fixed sparse matrix: topology is computed once, each head is a weighted sum.
export type Stencil = Map<number, number>[]
export type Subdivision = { faces: number[][]; stencil: Stencil; region: number[] }

function blend(parts: [Map<number, number>, number][]): Map<number, number> {
  const out = new Map<number, number>()
  for (const [m, w] of parts) for (const [k, v] of m) out.set(k, (out.get(k) ?? 0) + v * w)
  return out
}

export function subdivide(input: Subdivision): Subdivision {
  const { faces, stencil, region } = input
  const n = stencil.length
  const facePoint = faces.map((f) => blend(f.map((v) => [stencil[v], 1 / f.length])))
  const edges = new Map<number, { a: number; b: number; faces: number[] }>()
  const key = (a: number, b: number) => (a < b ? a * n + b : b * n + a)
  faces.forEach((f, fi) => {
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length]
      const e = edges.get(key(a, b))
      if (e) e.faces.push(fi)
      else edges.set(key(a, b), { a, b, faces: [fi] })
    })
  })
  const vertexFaces: number[][] = Array.from({ length: n }, () => [])
  faces.forEach((f, fi) => f.forEach((v) => vertexFaces[v].push(fi)))
  const vertexEdges: { other: number; boundary: boolean }[][] = Array.from({ length: n }, () => [])
  for (const e of edges.values()) {
    const boundary = e.faces.length === 1
    vertexEdges[e.a].push({ other: e.b, boundary })
    vertexEdges[e.b].push({ other: e.a, boundary })
  }
  const out: Stencil = []
  const outRegion: number[] = []
  for (let v = 0; v < n; v++) {
    const rim = vertexEdges[v].filter((e) => e.boundary)
    if (rim.length === 2) {
      out.push(blend([[stencil[v], 0.75], [stencil[rim[0].other], 0.125], [stencil[rim[1].other], 0.125]]))
    } else {
      const k = vertexEdges[v].length
      const parts: [Map<number, number>, number][] = [[stencil[v], (k - 2) / k]]
      for (const e of vertexEdges[v]) parts.push([stencil[e.other], 1 / (k * k)])
      for (const f of vertexFaces[v]) parts.push([facePoint[f], 1 / (k * k)])
      out.push(blend(parts))
    }
    outRegion.push(region[v])
  }
  const edgeIndex = new Map<number, number>()
  for (const [k, e] of edges) {
    edgeIndex.set(k, out.length)
    out.push(
      e.faces.length === 2
        ? blend([[stencil[e.a], 0.25], [stencil[e.b], 0.25], [facePoint[e.faces[0]], 0.25], [facePoint[e.faces[1]], 0.25]])
        : blend([[stencil[e.a], 0.5], [stencil[e.b], 0.5]]),
    )
    // A special region wins over plain skin only when both ends carry it.
    outRegion.push(region[e.a] === region[e.b] ? region[e.a] : Math.min(region[e.a], region[e.b]))
  }
  const faceStart = out.length
  faces.forEach((f, fi) => {
    out.push(facePoint[fi])
    outRegion.push(Math.min(...f.map((v) => region[v])))
  })
  const outFaces: number[][] = []
  faces.forEach((f, fi) => {
    f.forEach((v, i) => {
      const next = edgeIndex.get(key(v, f[(i + 1) % f.length]))!
      const prev = edgeIndex.get(key(f[(i + f.length - 1) % f.length], v))!
      outFaces.push([v, next, faceStart + fi, prev])
    })
  })
  return { faces: outFaces, stencil: out, region: outRegion }
}

export type Matrix = { start: Uint32Array; column: Uint32Array; weight: Float32Array }

export function compile(stencil: Stencil): Matrix {
  const start = new Uint32Array(stencil.length + 1)
  let total = 0
  stencil.forEach((m, i) => (start[i + 1] = total += m.size))
  const column = new Uint32Array(total), weight = new Float32Array(total)
  let at = 0
  for (const m of stencil) for (const [k, v] of m) {
    column[at] = k
    weight[at++] = v
  }
  return { start, column, weight }
}

export function applyRow(m: Matrix, row: number, cage: Float32Array): [number, number, number] {
  let x = 0, y = 0, z = 0
  for (let i = m.start[row]; i < m.start[row + 1]; i++) {
    const c = m.column[i] * 3, w = m.weight[i]
    x += cage[c] * w
    y += cage[c + 1] * w
    z += cage[c + 2] * w
  }
  return [x, y, z]
}
