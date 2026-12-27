/**
 * The smoothest skin through the named curves. Over the drawn regions it solves
 * min |L x|^2 + PULL |x_c - curve_c|^2 + rest |x - drawn|^2, where L is the umbrella operator weighted by the
 * edge lengths of one reference body. The matrix is the same for everybody, so it is factored once; a person
 * is one back substitution.
 */
const PULL = 400

export interface Fair {
  /** smooths `positions` (xyz per cage vertex) in place; `targets` is indexed like the curve list */
  apply(positions: Float32Array, targets: ArrayLike<number>): void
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

export function fair(near: ArrayLike<ArrayLike<number>>, reference: Float32Array, patch: number[], curves: number[], rest: (v: number) => number): Fair {
  const order = ordering(patch, near)
  const n = order.length
  const at = new Map(order.map((v, i) => [v, i]))
  // rows of L for each patch vertex and its neighbours; vertices outside the patch do not move
  const rows: { all: [number, number][]; free: [number, number][] }[] = []
  const touched = new Set<number>(order)
  for (const v of order) for (const u of Array.from(near[v])) touched.add(u)
  for (const v of touched) {
    const all: [number, number][] = []
    let sum = 0
    for (const u of Array.from(near[v])) {
      const w = 1 / (0.004 + Math.hypot(reference[u * 3] - reference[v * 3], reference[u * 3 + 1] - reference[v * 3 + 1], reference[u * 3 + 2] - reference[v * 3 + 2]))
      all.push([u, w])
      sum += w
    }
    for (const entry of all) entry[1] /= sum
    all.push([v, -1])
    rows.push({ all, free: all.filter(([u]) => at.has(u)).map(([u, w]): [number, number] => [at.get(u)!, w]) })
  }
  let band = 0
  for (const { free } of rows) for (const [a] of free) for (const [b] of free) band = Math.max(band, a - b)
  const w = band + 1
  // A[i][i - j] for j <= i
  const A = new Float64Array(n * w)
  for (const { free } of rows) for (const [a, va] of free) for (const [b, vb] of free) if (b <= a) A[a * w + a - b] += va * vb
  const pulled = curves.map((v) => at.get(v)!)
  const hold = order.map((v) => rest(v))
  for (let i = 0; i < n; i++) A[i * w] += hold[i]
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
    apply(positions, targets) {
      for (let c = 0; c < 3; c++) {
        x.fill(0)
        // solved as a displacement from the drawn positions
        for (const { all, free } of rows) {
          let bend = 0
          for (const [u, weight] of all) bend += weight * positions[u * 3 + c]
          for (const [i, weight] of free) x[i] -= weight * bend
        }
        pulled.forEach((i, q) => (x[i] += PULL * (targets[q * 3 + c] - positions[curves[q] * 3 + c])))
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
