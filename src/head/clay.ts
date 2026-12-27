// Clay pictures straight from Node: z-buffer rasteriser with one shadowed key light.
import { writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { vertexNormals, normalize, dot, cross, sub, type V3 } from './math.ts'

export type ClayMesh = { positions: Float32Array; indices: Uint32Array; color?: V3 | Float32Array }
export type View = { yaw?: number; pitch?: number; target: V3; height: number; key?: V3; wire?: boolean }
export type Image = { width: number; height: number; data: Uint8Array }

export function renderClay(meshes: ClayMesh[], view: View, width: number, height: number): Image {
  const s = 2, w = width * s, h = height * s
  const yaw = ((view.yaw ?? 0) * Math.PI) / 180, pitch = ((view.pitch ?? 0) * Math.PI) / 180
  const forward: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
  const right = normalize(cross([0, 1, 0], forward))
  const up = cross(forward, right)
  const distance = view.height * 5
  const key = normalize(view.key ?? [-0.55, 0.6, 0.6])
  const keyWorld = normalize([
    right[0] * key[0] + up[0] * key[1] + forward[0] * key[2],
    right[1] * key[0] + up[1] * key[1] + forward[1] * key[2],
    right[2] * key[0] + up[2] * key[1] + forward[2] * key[2],
  ])
  const lightRight = normalize(cross([0, 1, 0], keyWorld)), lightUp = cross(keyWorld, lightRight)
  const shadowSize = 1400, shadowSpan = view.height * 1.6
  const shadow = new Float32Array(shadowSize * shadowSize).fill(-Infinity)

  const raster = (
    size: [number, number], project: (p: V3) => V3, mesh: ClayMesh,
    hit: (i: number, a: number, b: number, c: number, wa: number, wb: number, wc: number, depth: number) => void,
  ) => {
    const { positions: p, indices } = mesh
    const screen = new Float32Array(p.length)
    for (let i = 0; i < p.length; i += 3) screen.set(project([p[i], p[i + 1], p[i + 2]]), i)
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3
      const ax = screen[a], ay = screen[a + 1], bx = screen[b], by = screen[b + 1], cx = screen[c], cy = screen[c + 1]
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (area === 0) continue
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(size[0] - 1, Math.ceil(Math.max(ax, bx, cx)))
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(size[1] - 1, Math.ceil(Math.max(ay, by, cy)))
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const wa = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area
        const wb = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area
        const wc = 1 - wa - wb
        if (wa < 0 || wb < 0 || wc < 0) continue
        hit(y * size[0] + x, a, b, c, wa, wb, wc, wa * screen[a + 2] + wb * screen[b + 2] + wc * screen[c + 2])
      }
    }
  }
  const toLight = (p: V3): V3 => {
    const d = sub(p, view.target)
    return [(dot(d, lightRight) / shadowSpan + 0.5) * shadowSize, (dot(d, lightUp) / shadowSpan + 0.5) * shadowSize, dot(d, keyWorld)]
  }
  for (const mesh of meshes) raster([shadowSize, shadowSize], toLight, mesh, (i, _a, _b, _c, _wa, _wb, _wc, d) => {
    if (d > shadow[i]) shadow[i] = d
  })

  const depth = new Float32Array(w * h).fill(-Infinity)
  const color = new Float32Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) color.fill(0.045 + 0.05 * (1 - y / h), (y * w + x) * 3, (y * w + x) * 3 + 3)
  const unit = h / view.height
  for (const mesh of meshes) {
    const p = mesh.positions, normals = vertexNormals(p, mesh.indices)
    const base = mesh.color ?? [0.46, 0.42, 0.39]
    const perVertex = base.length !== 3 || base instanceof Float32Array
    raster([w, h], (q) => {
      const d = sub(q, view.target)
      const z = dot(d, forward), k = distance / (distance - z)
      return [w / 2 + dot(d, right) * unit * k, h / 2 - dot(d, up) * unit * k, z]
    }, mesh, (i, a, b, c, wa, wb, wc, z) => {
      if (z <= depth[i]) return
      depth[i] = z
      const mixAt = (v: Float32Array, o: number) => wa * v[a + o] + wb * v[b + o] + wc * v[c + o]
      let n = normalize([mixAt(normals, 0), mixAt(normals, 1), mixAt(normals, 2)])
      if (dot(n, forward) < 0) n = [-n[0], -n[1], -n[2]]
      const q: V3 = [mixAt(p, 0), mixAt(p, 1), mixAt(p, 2)]
      const l = toLight(q)
      let lit = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const sx = Math.round(l[0]) + dx * 2, sy = Math.round(l[1]) + dy * 2
        if (l[2] > (shadow[sy * shadowSize + sx] ?? -Infinity) - shadowSpan * 0.006) lit += 1 / 9
      }
      const diffuse = Math.max(0, dot(n, keyWorld)) * lit
      const sky = 0.5 + 0.5 * n[1]
      const fill = Math.max(0, dot(n, right) * 0.7 + dot(n, forward) * 0.5)
      const light = 0.12 + 0.16 * sky + 0.16 * fill + 0.95 * diffuse
      for (let k = 0; k < 3; k++) color[i * 3 + k] = (perVertex ? mixAt(base as Float32Array, k) : base[k]) * light
      if (view.wire && Math.min(wa, wb, wc) < 0.035) color.fill(0.03, i * 3, i * 3 + 3)
    })
  }
  const data = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) {
    let v = 0
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) v += color[((y * s + dy) * w + x * s + dx) * 3 + k]
    data[(y * width + x) * 3 + k] = Math.round(255 * Math.pow(Math.min(1, v / (s * s)), 1 / 2.2))
  }
  return { width, height, data }
}

export function sheet(images: Image[], columns: number): Image {
  const { width: w, height: h } = images[0]
  const rows = Math.ceil(images.length / columns)
  const data = new Uint8Array(w * columns * h * rows * 3)
  images.forEach((im, i) => {
    for (let y = 0; y < h; y++) {
      const at = ((Math.floor(i / columns) * h + y) * w * columns + (i % columns) * w) * 3
      data.set(im.data.subarray(y * w * 3, (y + 1) * w * 3), at)
    }
  })
  return { width: w * columns, height: h * rows, data }
}

export function writePng(path: string, image: Image) {
  const { width, height, data } = image
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1)
  const chunk = (type: string, body: Buffer) => {
    const out = Buffer.alloc(body.length + 12)
    out.writeUInt32BE(body.length, 0)
    out.write(type, 4)
    body.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 2], 8)
  writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]))
}
