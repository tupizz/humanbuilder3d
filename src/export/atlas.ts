/** A material atlas in the rest shape. Join adjacent faces that project onto
 * the same side of a box. Only chart boundaries duplicate vertices. In
 * particular, a print can cross a triangle without splitting the triangle. */
import type { Surface } from './glb.ts'
import { png } from './png.ts'

export type Sample = (a: number, b: number, c: number, u: number, v: number) => number[]

function charts(p: Float32Array, ids: Uint32Array) {
  const parents = Int32Array.from({ length: ids.length / 3 }, (_, i) => i)
  const root = (i: number): number => {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]]
    return i
  }
  const edges = new Map<number, number>(), side = new Int8Array(parents.length)
  const count = p.length / 3
  for (let t = 0; t < ids.length; t += 3) {
    const a = ids[t] * 3, b = ids[t + 1] * 3, c = ids[t + 2] * 3, face = t / 3
    const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]
    const u = p[c] - p[a], v = p[c + 1] - p[a + 1], w = p[c + 2] - p[a + 2]
    const n = [y * w - z * v, z * u - x * w, x * v - y * u]
    const axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)))
    side[face] = axis + (n[axis] < 0 ? 3 : 0)
    for (let k = 0; k < 3; k++) {
      const i = ids[t + k], j = ids[t + (k + 1) % 3]
      const next = edges.get(j * count + i)
      if (next !== undefined && side[next] === side[face]) parents[root(face)] = root(next)
      edges.set(i * count + j, face)
    }
  }
  const faces = new Map<number, number[]>()
  for (let t = 0; t < ids.length; t += 3) {
    const key = root(t / 3)
    if (!faces.has(key)) faces.set(key, [])
    faces.get(key)!.push(t)
  }
  return Array.from(faces, ([key, triangles]) => {
    const x = (side[key] + 1) % 3, y = (side[key] + 2) % 3
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const t of triangles) for (let i = t; i < t + 3; i++) {
      const a = 3 * ids[i]
      left = Math.min(left, p[a + x])
      right = Math.max(right, p[a + x])
      top = Math.min(top, p[a + y])
      bottom = Math.max(bottom, p[a + y])
    }
    return { x, y, left, top, w: right - left, h: bottom - top, triangles }
  }).sort((a, b) => b.h - a.h)
}

// Keep the empty part of a chart the color of the nearest edge, so a
// bilinear sample or a smaller mip level never reads a black background.
function extend(pixels: Uint32Array, width: number, queue: Int32Array) {
  let end = 0
  for (let i = width; i < pixels.length - width; i++) {
    if (pixels[i] && (!pixels[i - 1] || !pixels[i + 1] || !pixels[i - width] || !pixels[i + width])) queue[end++] = i
  }
  function fill(i: number, j: number) {
    if (pixels[j] !== 0) return
    pixels[j] = pixels[i]
    queue[end++] = j
  }
  // Even the last mip uses the entire image. Stop only when the fronts meet.
  for (let from = 0; from < end; from++) {
    const i = queue[from], x = i % width
    if (x > 0) fill(i, i - 1)
    if (x + 1 < width) fill(i, i + 1)
    if (i >= width) fill(i, i - width)
    if (i + width < pixels.length) fill(i, i + width)
  }
}

const channel = (x: number) => Math.round(255 * Math.min(1, x < 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))
type Fabric = Pick<Surface, 'positions' | 'normals' | 'skinIndex' | 'skinWeight' | 'indices' | 'tangent' | 'uv1'>

// Use the center samples to find edges. Neighbors in a uniform region
// already represent the whole texel, so only keep sums at color changes.
// Point i of the optional corners touches texels i, i + 1 and the two below.
function refine(pixels: Uint32Array, width: number, edges: Int32Array, corners?: Uint32Array) {
  let count = 0
  for (let i = width; i < pixels.length - width; i++) {
    const c = pixels[i]
    if (c && (c !== pixels[i - 1] || c !== pixels[i + 1] || c !== pixels[i - width] || c !== pixels[i + width]
      || corners && (c !== corners[i] || c !== corners[i - 1] || c !== corners[i - width] || c !== corners[i - width - 1])))
      edges[i] = 4 * ++count
  }
  return new Float32Array(4 * (count + 1))
}

function paint(rgba: Uint8Array, width: number, ids: Uint32Array, indices: Uint32Array, coords: number[], sample: Sample, edges: Int32Array, sums?: Float32Array) {
  // Sample through the same interpolated attributes as the shader. Include
  // half a pixel around thin triangles, preferring any true interior sample.
  for (let t = 0; t < ids.length; t += 3) {
    const a = 2 * indices[t], b = 2 * indices[t + 1], c = 2 * indices[t + 2]
    const x = coords[a], y = coords[a + 1], bx = coords[b] - x, by = coords[b + 1] - y
    const cx = coords[c] - x, cy = coords[c + 1] - y, det = bx * cy - by * cx
    if (!det) continue
    const du = (Math.abs(cx) + Math.abs(cy)) * 0.5 / Math.abs(det)
    const dv = (Math.abs(bx) + Math.abs(by)) * 0.5 / Math.abs(det)
    const dw = (Math.abs(cx - bx) + Math.abs(cy - by)) * 0.5 / Math.abs(det)
    const right = Math.ceil(x + Math.max(0, bx, cx)), bottom = Math.ceil(y + Math.max(0, by, cy))
    const left = Math.floor(x + Math.min(0, bx, cx))
    for (let j = Math.floor(y + Math.min(0, by, cy)); j <= bottom; j++) for (let i = left; i <= right; i++) {
      const u = ((i - x) * cy - (j - y) * cx) / det, v = ((j - y) * bx - (i - x) * by) / det
      if (u < -du || v < -dv || u + v > 1 + dw) continue
      const k = (j * width + i) * 4
      if (sums) {
        const at = edges[k / 4]
        if (!at) continue
        // Integrate a 4 by 4 grid in linear light. Adjacent triangles
        // contribute their own subpixels when the cell crosses a seam.
        for (let dy = -0.375; dy < 0.5; dy += 0.25) for (let dx = -0.375; dx < 0.5; dx += 0.25) {
          const s = u + (dx * cy - dy * cx) / det, r = v + (dy * bx - dx * by) / det
          if (s < 0 || r < 0 || s + r > 1) continue
          const color = sample(ids[t], ids[t + 1], ids[t + 2], s, r)
          for (let n = 0; n < 3; n++) sums[at + n] += color[n]
          sums[at + 3]++
        }
        continue
      }
      if (rgba[k + 3] && (u < 0 || v < 0 || u + v > 1)) continue
      const sum = Math.max(0, 1 - u - v) + Math.max(0, u) + Math.max(0, v)
      const color = sample(ids[t], ids[t + 1], ids[t + 2], Math.max(0, u) / sum, Math.max(0, v) / sum)
      for (let n = 0; n < 3; n++) rgba[k + n] = channel(color[n])
      rgba[k + 3] = 255
    }
  }
}

const MAX_SIDE = 4096

function pack(patches: ReturnType<typeof charts>, density: number) {
  const pad = Math.max(4, Math.ceil(density * 0.005)), border = 2 * pad + 2
  const widthOf = (w: number) => Math.ceil(w * density) + border
  const area = patches.reduce((a, p) => a + widthOf(p.w) * widthOf(p.h), 0)
  const width = Math.max(Math.ceil(Math.sqrt(area * 1.15)), ...patches.map(p => widthOf(p.w)))
  let x = 0, y = 0, height = 0
  const placed = patches.map(p => {
    const w = widthOf(p.w), h = widthOf(p.h)
    if (x + w > width) { x = 0; y = height }
    const origin = { p, x: x + pad, y: y + pad }
    x += w
    height = Math.max(height, y + h)
    return origin
  })
  return { width, height, placed }
}

export async function atlas(surface: Fabric, rest: Float32Array, sample: Sample, density: number, thin = false) {
  const { indices: ids } = surface, patches = charts(rest, ids)
  let layout = pack(patches, density)
  // Repack before allocating the image. Rounding and row breaks can change
  // as the density falls, so check the actual dimensions each time.
  while (Math.max(layout.width, layout.height) > MAX_SIDE) {
    density = Math.floor(density * MAX_SIDE / Math.max(layout.width, layout.height))
    if (density < 1) throw new RangeError('Too many garment charts for a 4096 pixel texture.')
    layout = pack(patches, density)
  }
  const { width, height, placed } = layout
  const indices = new Uint32Array(ids.length), original: number[] = [], coords: number[] = []
  for (const { p, x, y } of placed) {
    const seen = new Map<number, number>()
    for (const t of p.triangles) for (let i = t; i < t + 3; i++) {
      const v = ids[i]
      if (!seen.has(v)) {
        seen.set(v, original.length)
        original.push(v)
        coords.push(x + (rest[3 * v + p.x] - p.left) * density, y + (rest[3 * v + p.y] - p.top) * density)
      }
      indices[i] = seen.get(v)!
    }
  }

  const rgba = new Uint8Array(width * height * 4), pixels = new Uint32Array(rgba.buffer)
  const scratch = new Int32Array(pixels.length)
  paint(rgba, width, ids, indices, coords, sample, scratch)
  // A line thinner than a texel can pass between two centers, so the same
  // painting also looks at the corners, half a texel further on.
  const corners = thin ? new Uint8Array(rgba.length) : undefined
  if (corners) paint(corners, width, ids, indices, coords.map(v => v - 0.5), sample, scratch)
  const sums = refine(pixels, width, scratch, corners && new Uint32Array(corners.buffer))
  paint(rgba, width, ids, indices, coords, sample, scratch, sums)
  for (let i = 0; i < scratch.length; i++) {
    const at = scratch[i]
    if (!at || !sums[at + 3]) continue
    for (let n = 0; n < 3; n++) rgba[4 * i + n] = channel(sums[at + n] / sums[at + 3])
  }
  extend(pixels, width, scratch)
  const uv = Float32Array.from(coords, (v, i) => (v + 0.5) / (i % 2 ? height : width))
  const take = <A extends Float32Array | Uint16Array>(values: A, stride: number) => {
    const out = values instanceof Uint16Array ? new Uint16Array(original.length * stride) : new Float32Array(original.length * stride)
    original.forEach((v, i) => out.set(values.subarray(v * stride, (v + 1) * stride), i * stride))
    return out as A
  }
  const mesh = {
    indices, uv, positions: take(surface.positions, 3), normals: surface.normals && take(surface.normals, 3),
    skinIndex: take(surface.skinIndex, 4), skinWeight: take(surface.skinWeight, 4),
    tangent: surface.tangent && take(surface.tangent, 4), uv1: surface.uv1 && take(surface.uv1, 2),
  }
  return { mesh, image: await png(width, height, rgba) }
}
