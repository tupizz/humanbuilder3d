/**
 * The smoothest correction that meets the named curves. Over the drawn regions it solves
 * min |L d|^2 + PULL |d_c - e_c|^2 + REST |d|^2 for the displacement d, where L is the umbrella operator and
 * e_c the offset each curve vertex asks for. The matrix depends on the connectivity alone, so it is factored
 * once; a person is one back substitution.
 */
const PULL = 400
const REST = 0.004

export interface Fair {
  /** adds the displacement to `positions` (xyz per cage vertex); `offsets` is indexed like the curve list */
  apply(positions: Float32Array, offsets: ArrayLike<number>): void
}

/** Reverse Cuthill-McKee over the patch, which keeps the matrix a narrow band. */
function ordering(patch: number[], near: ArrayLike<ArrayLike<number>>): number[] {
  const inside = new Set(patch)
  const degree = (v: number) => near[v].length
  const seen = new Set<number>()
  const order: number[] = []
  for (const start of [...patch].sort((a, b) => degree(a) - degree(b) || a - b)) {
    if (seen.has(start)) continue
    seen.add(start)
    let head = order.push(start) - 1
    for (; head < order.length; head++) {
      const v = order[head]
      const next = Array.from(near[v]).filter((u) => inside.has(u) && !seen.has(u)).sort((a, b) => degree(a) - degree(b) || a - b)
      for (const u of next) seen.add(u), order.push(u)
    }
  }
  return order.reverse()
}

export function fair(near: ArrayLike<ArrayLike<number>>, patch: number[], curves: number[]): Fair {
  const order = ordering(patch, near)
  const n = order.length
  const at = new Map(order.map((v, i) => [v, i]))
  // rows of L: each patch vertex and its neighbours; vertices outside the patch do not move
  const rows: [number, number][][] = []
  const touched = new Set<number>(order)
  for (const v of order) for (const u of Array.from(near[v])) touched.add(u)
  for (const v of touched) {
    const row: [number, number][] = []
    const i = at.get(v)
    if (i !== undefined) row.push([i, -1])
    for (const u of Array.from(near[v])) {
      const j = at.get(u)
      if (j !== undefined) row.push([j, 1 / near[v].length])
    }
    rows.push(row)
  }
  let band = 0
  for (const row of rows) for (const [a] of row) for (const [b] of row) band = Math.max(band, a - b)
  const w = band + 1
  // A[i][i - j] for j <= i
  const A = new Float64Array(n * w)
  for (const row of rows) for (const [a, va] of row) for (const [b, vb] of row) if (b <= a) A[a * w + a - b] += va * vb
  const pulled = curves.map((v) => at.get(v)!)
  for (let i = 0; i < n; i++) A[i * w] += REST
  for (const i of pulled) A[i * w] += PULL
  for (let j = 0; j < n; j++) {
    let d = A[j * w]
    for (let k = Math.max(0, j - band); k < j; k++) d -= A[j * w + j - k] ** 2
    d = Math.sqrt(d)
    A[j * w] = d
    for (let i = j + 1; i < Math.min(n, j + w); i++) {
      let s = A[i * w + i - j]
      for (let k = Math.max(0, i - band); k < j; k++) s -= A[i * w + i - k] * A[j * w + j - k]
      A[i * w + i - j] = s / d
    }
  }
  const x = new Float64Array(n)
  return {
    apply(positions, offsets) {
      for (let c = 0; c < 3; c++) {
        x.fill(0)
        for (let q = 0; q < pulled.length; q++) x[pulled[q]] += PULL * offsets[q * 3 + c]
        for (let i = 0; i < n; i++) {
          let s = x[i]
          for (let k = Math.max(0, i - band); k < i; k++) s -= A[i * w + i - k] * x[k]
          x[i] = s / A[i * w]
        }
        for (let i = n - 1; i >= 0; i--) {
          let s = x[i]
          for (let k = i + 1; k < Math.min(n, i + w); k++) s -= A[k * w + k - i] * x[k]
          x[i] = s / A[i * w]
        }
        for (let i = 0; i < n; i++) positions[order[i] * 3 + c] += x[i]
      }
    },
  }
}
