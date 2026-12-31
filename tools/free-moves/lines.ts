/** Line figures, drawn from joint places. No browser and no graphics card. */
import type { Vec3 } from '../../src/person/vec.ts'
import type { Picture } from '../preview/raster.ts'

export type Stroke = { points: Vec3[]; colour: [number, number, number]; wide?: number }
export interface View { azimuth: number; target: Vec3; span: number; width: number; height: number }

export function draw(strokes: Stroke[], { azimuth, target, span, width, height }: View, floor?: number): Picture {
  const rgb = new Uint8Array(width * height * 3).fill(245), a = azimuth * Math.PI / 180, scale = height / span
  const flat = (p: Vec3) => {
    const d = p.map((v, k) => v - target[k])
    return [width / 2 + (d[0] * Math.cos(a) - d[2] * Math.sin(a)) * scale, height / 2 - d[1] * scale]
  }
  const line = ([x0, y0]: number[], [x1, y1]: number[], colour: [number, number, number], wide: number) => {
    const r = wide / 2 + 1, long = Math.hypot(x1 - x0, y1 - y0) || 1e-9
    for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - r)); y <= Math.min(height - 1, Math.max(y0, y1) + r); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - r)); x <= Math.min(width - 1, Math.max(x0, x1) + r); x++) {
        const t = Math.min(1, Math.max(0, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / long ** 2))
        const cover = Math.min(1, Math.max(0, wide / 2 + 0.5 - Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0))))
        if (cover) for (let k = 0, i = (y * width + x) * 3; k < 3; k++) rgb[i + k] += (colour[k] - rgb[i + k]) * cover
      }
    }
  }
  if (floor !== undefined) { const y = flat([0, floor, 0])[1]; line([0, y], [width, y], [205, 205, 205], 1) }
  for (const { points, colour, wide = 2.5 } of strokes) {
    if (!points.flat().every(Number.isFinite)) continue
    for (let i = 1; i < points.length; i++) line(flat(points[i - 1]), flat(points[i]), colour, wide)
  }
  return { width, height, rgb }
}

export const LEFT: [number, number, number] = [30, 95, 200], RIGHT: [number, number, number] = [205, 60, 40], TRUNK: [number, number, number] = [60, 60, 65]
