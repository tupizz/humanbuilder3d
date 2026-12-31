import type { HairData } from '../hair/build.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Document, Surface } from './glb.ts'
import { ribbons, SPAN } from './paint.ts'
import { png } from './png.ts'

/** Project the individual hairs onto a crop of the face UV. Subpixel coverage keeps even white brows visible. */
export async function brows(doc: Document, hair: HairData, origin: Vec3, skin: Surface, level: number): Promise<Surface | undefined> {
  if (!hair.parts.brows.indices.length) return
  const { positions, indices, color } = ribbons(hair, 'brows', 0)
  const supersample = 4, pixels = 2048 >> level, density = supersample * pixels
  const x: number[] = [], y: number[] = []
  for (let i = 0; i < positions.length; i += 3) {
    x.push((0.5 + positions[i] / SPAN) * density)
    y.push((0.5 - (positions[i + 1] - origin[1]) / SPAN) * density)
  }
  const left = Math.floor(Math.min(...x) / supersample) - 3, top = Math.floor(Math.min(...y) / supersample) - 3
  const width = Math.ceil(Math.max(...x) / supersample) + 3 - left, height = Math.ceil(Math.max(...y) / supersample) + 3 - top
  const w = 2 ** Math.ceil(Math.log2(width)), h = 2 ** Math.ceil(Math.log2(height))
  const covered = new Int32Array(w * h * supersample ** 2).fill(-1)
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2]
    const dx = x[b] - x[a], dy = y[b] - y[a], ex = x[c] - x[a], ey = y[c] - y[a]
    const det = dx * ey - dy * ex
    if (!det) continue
    const right = Math.max(x[a], x[b], x[c]), bottom = Math.max(y[a], y[b], y[c])
    for (let j = Math.floor(Math.min(y[a], y[b], y[c])); j < bottom; j++) {
      for (let i = Math.floor(Math.min(x[a], x[b], x[c])); i < right; i++) {
        const u = i + 0.5 - x[a], v = j + 0.5 - y[a]
        const s = (u * ey - v * ex) / det, r = (v * dx - u * dy) / det
        if (s >= 0 && r >= 0 && s + r <= 1) covered[(j - top * supersample) * w * supersample + i - left * supersample] = a
      }
    }
  }
  const rgba = new Uint8Array(w * h * 4), total = [0, 0, 0]
  let samples = 0
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sum = [0, 0, 0], at = (j * w + i) * 4
    let n = 0
    for (let v = 0; v < supersample; v++) for (let u = 0; u < supersample; u++) {
      const a = covered[((j * supersample + v) * w + i) * supersample + u]
      if (a < 0) continue
      for (let k = 0; k < 3; k++) sum[k] += color[3 * a + k]
      n++
    }
    samples += n
    for (let k = 0; k < 3; k++) {
      total[k] += sum[k]
      rgba[at + k] = Math.round(255 * (n ? sum[k] / n : color[k]) ** (1 / 2.2))
    }
    rgba[at + 3] = Math.round(235 * n / supersample ** 2)
  }
  // Mipmaps include transparent pixels. Give them the visible mixture of gray and dark hairs.
  if (hair.spec.grey > 0 && samples) {
    const mean = total.map(c => Math.round(255 * (c / samples) ** (1 / 2.2)))
    for (let i = 0; i < rgba.length; i += 4) if (!rgba[i + 3]) rgba.set(mean, i)
  }
  const uv = skin.uv!.map((v, i) => i % 2 ? (v * pixels - top) / h : (v * pixels - left) / w)
  const triangles: number[] = []
  for (let i = 0; i < skin.indices.length; i += 3) {
    const a = skin.indices[i], b = skin.indices[i + 1], c = skin.indices[i + 2]
    const outside = (k: number) => Math.max(uv[2 * a + k], uv[2 * b + k], uv[2 * c + k]) < 0 ||
      Math.min(uv[2 * a + k], uv[2 * b + k], uv[2 * c + k]) > (k ? height / h : width / w)
    if (!outside(0) && !outside(1) && [a, b, c].every(v => skin.positions[3 * v + 2] > origin[2] + 0.025)) triangles.push(a, b, c)
  }
  if (!triangles.length) return
  const texture = doc.texture('Brow hairs', await png(w, h, rgba), true)
  return {
    ...skin, uv, color: undefined, indices: Uint32Array.from(triangles),
    positions: skin.positions.map((p, i) => p + 0.0001 * skin.normals![i]),
    material: doc.material('Brows', 0.9, undefined, texture, { blend: 1, specular: 0.15 }),
  }
}
