// What age and weight do that the model never learned to show apart: four fields of our own over the average head.
// sag: jowl, cheek, brow, lid, nose tip and throat come down; hollow: temple, cheek and eye socket fall in; fold: the lines beside nose and mouth;
// full: throat and low cheek of a heavy person.
// Places and sizes are millimetres on the average head, set by eye; what is measured is in steer.ts.
import { vertexNormals, smoothstep, type V3 } from '../../src/head/math.ts'
import { VERTICES, type Model } from './model.ts'

type Push = [centre: V3, radius: V3, move: V3]
const sag: Push[] = [
  [[41, 203, 90], [12, 12, 16], [2.6, -4.2, 1.2]], // jowl
  [[27, 195, 106], [6, 8, 10], [-0.6, 1, -1.3]], // the dip between jowl and chin
  [[36, 262, 112], [14, 12, 14], [0, -2.8, -1.2]], // cheek pad
  [[34, 319, 116], [20, 7, 14], [0, -1, 0]], // brow
  [[36, 310, 112], [12, 3.6, 9], [0.4, -2.6, 0.9]], // skin of the upper lid
  [[31, 290.5, 111], [11, 4, 9], [0, -0.8, 1.2]], // bag under the eye
  [[0, 267, 144], [11, 9, 12], [0, -2.6, 0.2]], // tip of the nose
  [[25, 230, 118], [6, 5, 8], [0, -0.7, -0.4]], // corner of the mouth
  [[72, 246, 20], [9, 7, 11], [0, -2, 0]], // lobe of the ear
  [[0, 176, 90], [26, 15, 22], [0, -4.5, 1]], // under the chin
  [[11, 150, 62], [3.5, 26, 14], [0.4, 0, 2]], // the two bands of the throat
]
const hollow: Push[] = [
  [[66, 322, 74], [13, 20, 22], [-3.2, 0, -0.6]],
  [[52, 248, 86], [13, 16, 20], [-3.2, 0, -2.4]],
  [[29, 312.5, 113], [12, 4.5, 10], [0, 0, -1.8]],
  [[28, 284, 112], [12, 5, 10], [0, 0, -1.5]],
]
const full: Push[] = [
  [[0, 182, 88], [27, 14, 24], [0, -6, 2]], // under the chin
  [[47, 222, 88], [14, 16, 18], [2.2, -0.5, 1.5]], // low cheek
]
const folds: { line: V3[]; deep: number }[] = [
  { line: [[19, 262, 122], [25, 250, 121], [31, 238, 116], [33, 228, 112]], deep: 1.7 },
  { line: [[28, 227, 116], [31, 216, 112], [32, 205, 105]], deep: 1.1 },
  { line: [[20, 294, 111], [28, 287, 112], [39, 286, 108]], deep: 0.7 },
]

/** Rows of metres for each vertex: sag, hollow, fold, full. */
export function ownFields(model: Model): Float32Array[] {
  const t = model.template, size = VERTICES * 3, out = [0, 1, 2, 3].map(() => new Float32Array(size))
  const skin = model.group('skin'), normals = vertexNormals(t, model.triangles)
  for (let v = 0; v < VERTICES; v++) {
    if (skin[v] < 0.5) continue
    const x = t[v * 3] * 1000, side = Math.sign(x) || 1, p: V3 = [Math.abs(x), t[v * 3 + 1] * 1000, t[v * 3 + 2] * 1000]
    const middle = smoothstep(0, 3, p[0]) // both halves meet without a crease
    for (const [row, pushes] of [sag, hollow, [], full].entries()) for (const [c, r, move] of pushes) {
      const w = Math.exp(-(((p[0] - c[0]) / r[0]) ** 2) - ((p[1] - c[1]) / r[1]) ** 2 - ((p[2] - c[2]) / r[2]) ** 2) / 1000
      out[row][v * 3] += w * move[0] * side * middle
      out[row][v * 3 + 1] += w * move[1]
      out[row][v * 3 + 2] += w * move[2]
    }
    for (const { line, deep } of folds) {
      let near = Infinity, across = 0, along = 0
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]], d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const s = Math.min(1, Math.max(0, d.reduce((sum, u, k) => sum + u * (p[k] - a[k]), 0) / d.reduce((sum, u) => sum + u * u, 0)))
        const off = p.map((u, k) => u - a[k] - s * d[k]), far = Math.hypot(...off)
        // which side of the line, seen from the front: outwards is positive
        if (far < near) (near = far), (across = Math.sign(off[0] * -d[1] + off[1] * d[0]) * far), (along = (i - 1 + s) / (line.length - 1))
      }
      const w = (deep / 1000) * smoothstep(0, 0.2, along) * smoothstep(1, 0.75, along)
      const push = w * (0.75 * Math.exp(-(((across - 6) / 4.5) ** 2)) - Math.exp(-((near / 2.6) ** 2)))
      for (let k = 0; k < 3; k++) out[2][v * 3 + k] += push * normals[v * 3 + k]
    }
  }
  return out
}
