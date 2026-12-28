/** A small clay renderer: z-buffer, key light with shadow, sky fill, screen-space occlusion, edges. */
import { KEY, RIM, WINDOWS } from '../../src/render/light.ts'

export interface PreviewMesh {
  positions: Float32Array
  indices: Uint32Array
  normals?: Float32Array
  /** linear RGB per vertex; default is grey clay */
  colors?: Float32Array
  /** pairs of vertex indices drawn in the edge view; default is every triangle edge */
  edges?: Uint32Array
  /** bends the normal at a point, told by its triangle and its place in it */
  bend?: (normal: Float32Array, at: number, triangle: [number, number, number], shares: [number, number, number]) => void
}

export interface Camera {
  /** degrees; 0 looks at the front, 90 at the person's left side */
  azimuth: number
  /** degrees above the horizon */
  elevation: number
  target: [number, number, number]
  /** metres of world seen from top to bottom; the projection is orthographic */
  span: number
}

export interface Picture { width: number; height: number; rgb: Uint8Array }

export interface RenderOptions { width: number; height: number; edges?: boolean; floor?: boolean; supersample?: number }

import { vertexNormals } from '../../src/person/part.ts'

const CLAY: [number, number, number] = [0.5, 0.47, 0.44]

function basis(azimuth: number, elevation: number) {
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180
  const forward = [-Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e)]
  const right = [Math.cos(a), 0, -Math.sin(a)]
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]]
  return { right, up, forward }
}

interface Projected { x: Float32Array; y: Float32Array; z: Float32Array }

function project(positions: Float32Array, b: ReturnType<typeof basis>, target: number[], pixelsPerMetre: number, width: number, height: number): Projected {
  const n = positions.length / 3
  const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const px = positions[i * 3] - target[0], py = positions[i * 3 + 1] - target[1], pz = positions[i * 3 + 2] - target[2]
    x[i] = width / 2 + (px * b.right[0] + py * b.right[1] + pz * b.right[2]) * pixelsPerMetre
    y[i] = height / 2 - (px * b.up[0] + py * b.up[1] + pz * b.up[2]) * pixelsPerMetre
    z[i] = px * b.forward[0] + py * b.forward[1] + pz * b.forward[2]
  }
  return { x, y, z }
}

function raster(p: Projected, indices: Uint32Array, width: number, height: number, depth: Float32Array, hit: (pixel: number, tri: number, u: number, v: number) => void) {
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2]
    const x0 = p.x[a], y0 = p.y[a], x1 = p.x[b], y1 = p.y[b], x2 = p.x[c], y2 = p.y[c]
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
    if (area === 0) continue
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)))
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)))
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const sx = px + 0.5, sy = py + 0.5
        const w0 = ((x1 - sx) * (y2 - sy) - (x2 - sx) * (y1 - sy)) / area
        const w1 = ((x2 - sx) * (y0 - sy) - (x0 - sx) * (y2 - sy)) / area
        const w2 = 1 - w0 - w1
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
        const z = w0 * p.z[a] + w1 * p.z[b] + w2 * p.z[c]
        const i = py * width + px
        if (z >= depth[i]) continue
        depth[i] = z
        hit(i, t, w1, w2)
      }
    }
  }
}

const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

export function render(meshes: PreviewMesh[], camera: Camera, options: RenderOptions): Picture {
  const ss = options.supersample ?? 2
  const width = options.width * ss, height = options.height * ss
  const ppm = height / camera.span
  const view = basis(camera.azimuth, camera.elevation)
  const depth = new Float32Array(width * height).fill(Infinity)
  const normal = new Float32Array(width * height * 3)
  const color = new Float32Array(width * height * 3)
  const world = new Float32Array(width * height * 3)

  const all = [...meshes]
  if (options.floor !== false) {
    const r = 2.2
    all.push({ positions: new Float32Array([-r, -0.0015, -r, -r, -0.0015, r, r, -0.0015, r, r, -0.0015, -r]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), colors: new Float32Array(Array(4).fill([0.6, 0.6, 0.62]).flat()) })
  }

  for (const mesh of all) {
    const normals = mesh.normals ?? vertexNormals(mesh.positions, mesh.indices)
    const p = project(mesh.positions, view, camera.target, ppm, width, height)
    raster(p, mesh.indices, width, height, depth, (i, t, u, v) => {
      const a = mesh.indices[t], b = mesh.indices[t + 1], c = mesh.indices[t + 2]
      const w = 1 - u - v
      for (let k = 0; k < 3; k++) {
        normal[i * 3 + k] = w * normals[a * 3 + k] + u * normals[b * 3 + k] + v * normals[c * 3 + k]
        world[i * 3 + k] = w * mesh.positions[a * 3 + k] + u * mesh.positions[b * 3 + k] + v * mesh.positions[c * 3 + k]
        color[i * 3 + k] = mesh.colors ? w * mesh.colors[a * 3 + k] + u * mesh.colors[b * 3 + k] + v * mesh.colors[c * 3 + k] : CLAY[k]
      }
      mesh.bend?.(normal, i * 3, [a, b, c], [w, u, v])
    })
  }

  // Key light from the upper left of the camera, with its own depth map.
  const light = basis(camera.azimuth + KEY.turn, KEY.up)
  const toLight = light.forward.map((v) => -v)
  const shadowSize = 1400
  const shadowPpm = shadowSize / (camera.span * 1.7)
  const shadowDepth = new Float32Array(shadowSize * shadowSize).fill(Infinity)
  for (const mesh of meshes) raster(project(mesh.positions, light, camera.target, shadowPpm, shadowSize, shadowSize), mesh.indices, shadowSize, shadowSize, shadowDepth, () => {})

  const fillDir = basis(camera.azimuth + WINDOWS[1].turn, WINDOWS[1].up).forward.map((v) => -v)
  const rimDir = basis(camera.azimuth + RIM.turn, RIM.up).forward.map((v) => -v)
  const shaded = new Float32Array(width * height * 3)
  const radius = 0.035 * ppm
  const offsets = Array.from({ length: 16 }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / 16) * radius, t = k * 2.39996
    return [Math.round(Math.cos(t) * r), Math.round(Math.sin(t) * r)]
  })

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const out = i * 3
      if (depth[i] === Infinity) {
        const g = 0.62 - 0.2 * (y / height)
        shaded[out] = g
        shaded[out + 1] = g
        shaded[out + 2] = g * 1.02
        continue
      }
      let nx = normal[out], ny = normal[out + 1], nz = normal[out + 2]
      const l = Math.hypot(nx, ny, nz) || 1
      nx /= l
      ny /= l
      nz /= l

      // shadow, 3x3 filtered
      const wx = world[out] - camera.target[0], wy = world[out + 1] - camera.target[1], wz = world[out + 2] - camera.target[2]
      const sx = shadowSize / 2 + (wx * light.right[0] + wy * light.right[1] + wz * light.right[2]) * shadowPpm
      const sy = shadowSize / 2 - (wx * light.up[0] + wy * light.up[1] + wz * light.up[2]) * shadowPpm
      const sz = wx * light.forward[0] + wy * light.forward[1] + wz * light.forward[2]
      let lit = 0
      for (let dy = -2; dy <= 2; dy += 2) {
        for (let dx = -2; dx <= 2; dx += 2) {
          const u = Math.round(sx) + dx, v = Math.round(sy) + dy
          if (u < 0 || v < 0 || u >= shadowSize || v >= shadowSize || sz < shadowDepth[v * shadowSize + u] + 0.012) lit++
        }
      }
      lit /= 9

      // ambient occlusion from the depth buffer
      let occlusion = 0
      for (const [dx, dy] of offsets) {
        const u = x + dx, v = y + dy
        if (u < 0 || v < 0 || u >= width || v >= height) continue
        const diff = depth[i] - depth[v * width + u]
        if (diff > 0.004 && diff < 0.12) occlusion++
      }
      const ao = 1 - 0.75 * Math.max(0, occlusion / offsets.length - 0.12)

      const key = Math.max(0, (nx * toLight[0] + ny * toLight[1] + nz * toLight[2] + 0.08) / 1.08) * lit
      const fill = Math.max(0, nx * fillDir[0] + ny * fillDir[1] + nz * fillDir[2])
      const rim = Math.max(0, nx * rimDir[0] + ny * rimDir[1] + nz * rimDir[2])
      const sky = 0.5 + 0.5 * ny
      const e = 1.05 * key + (0.17 + 0.3 * sky) * ao + 0.16 * fill * ao + 0.25 * rim * rim
      for (let k = 0; k < 3; k++) shaded[out + k] = color[out + k] * e
    }
  }

  if (options.edges) {
    for (const mesh of meshes) {
      const p = project(mesh.positions, view, camera.target, ppm, width, height)
      let edges = mesh.edges
      if (!edges) {
        const list: number[] = []
        for (let t = 0; t < mesh.indices.length; t += 3) for (let k = 0; k < 3; k++) list.push(mesh.indices[t + k], mesh.indices[t + ((k + 1) % 3)])
        edges = new Uint32Array(list)
      }
      for (let e = 0; e < edges.length; e += 2) {
        const a = edges[e], b = edges[e + 1]
        const steps = Math.ceil(Math.max(Math.abs(p.x[b] - p.x[a]), Math.abs(p.y[b] - p.y[a]))) + 1
        for (let s = 0; s <= steps; s++) {
          const t = s / steps
          const x = Math.round(p.x[a] + (p.x[b] - p.x[a]) * t - 0.5), y = Math.round(p.y[a] + (p.y[b] - p.y[a]) * t - 0.5)
          if (x < 0 || y < 0 || x >= width || y >= height) continue
          const i = y * width + x
          if (p.z[a] + (p.z[b] - p.z[a]) * t <= depth[i] + 0.006) shaded.set([0.03, 0.04, 0.06], i * 3)
        }
      }
    }
  }

  const rgb = new Uint8Array(options.width * options.height * 3)
  for (let y = 0; y < options.height; y++) {
    for (let x = 0; x < options.width; x++) {
      for (let k = 0; k < 3; k++) {
        let sum = 0
        for (let dy = 0; dy < ss; dy++) {
          for (let dx = 0; dx < ss; dx++) {
            const v = shaded[((y * ss + dy) * width + x * ss + dx) * 3 + k]
            sum += v / (1 + 0.18 * v * v)
          }
        }
        rgb[(y * options.width + x) * 3 + k] = Math.round(255 * Math.min(1, srgb(Math.min(1, sum / (ss * ss)))))
      }
    }
  }
  return { width: options.width, height: options.height, rgb }
}
