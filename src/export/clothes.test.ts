import { inflateSync } from 'node:zlib'
import { expect, test, vi } from 'vitest'
import { createCharacter } from '../character/character.ts'
import { atlas } from './atlas.ts'
import { exportGLB } from './index.ts'

vi.mock('../character/lists.ts', async importOriginal => {
  const lists = await importOriginal<typeof import('../character/lists.ts')>()
  return { ...lists, PIECES: { ...lists.PIECES, top: { first: 'New first entry.', ...lists.PIECES.top, extra: 'Another top.' }, over: { layer: 'An outer layer.' } } }
})

test('a valid new garment cannot disappear from the GLB or turn into the default garment', async () => {
  const original = await vi.importActual<typeof import('../character/lists.ts')>('../character/lists.ts')
  const top = { piece: Object.keys(original.PIECES.top)[0] as keyof typeof original.PIECES.top, color: '#aba4ac' }
  for (const [place, piece] of [['top', 'first'], ['top', 'extra'], ['over', 'layer']]) {
    const sheet = createCharacter({ person: { seed: 7 }, clothes: { top, [place]: { piece, color: '#aba4ac' } } })
    await expect(exportGLB(sheet).then(() => undefined)).rejects.toThrow(new RegExp('exporter.*' + piece, 'i'))
  }
})

interface Primitive { indices: number; material: number; attributes: Record<string, number>; targets?: unknown[] }
interface File {
  meshes: { name: string; primitives: Primitive[] }[]
  materials: { name: string; pbrMetallicRoughness: { baseColorTexture?: { index: number } }; normalTexture?: { index: number } }[]
  accessors: { count: number; bufferView: number; min: number[]; max: number[] }[]
  bufferViews: { byteOffset: number; byteLength: number }[]
  textures: { source: number }[]
  images: { bufferView: number }[]
}

// The exporter writes 8-bit RGBA, one IDAT and unfiltered scanlines.
function pixels(png: Uint8Array) {
  const data = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const width = data.getUint32(16), height = data.getUint32(20)
  const rows = inflateSync(png.subarray(41, 41 + data.getUint32(33)))
  const stride = 4 * width + 1
  expect(rows.length).toBe(height * stride)
  const at = (u: number, v: number) => Math.floor(v * height) * stride + 1 + 4 * Math.floor(u * width)
  return { width, height, rows, at }
}

// Read the dye at a physical point on the garment, independently of how UV
// islands are packed or how vertices are numbered. Coordinates in millimeters.
function swatch(position: Float32Array, uv: Float32Array, png: Uint8Array) {
  const { rows, at } = pixels(png)
  return (x: number, y: number, z: number) => {
    let nearest = Infinity, vertex = 0
    for (let i = 0; i < position.length; i += 3) {
      const distance = Math.hypot(position[i] * 1000 - x, position[i + 1] * 1000 - y, position[i + 2] * 1000 - z)
      if (distance < nearest) { nearest = distance; vertex = i / 3 }
    }
    expect(nearest).toBeLessThan(1)
    const i = at(uv[2 * vertex], uv[2 * vertex + 1])
    return '#' + rows.toString('hex', i, i + 3)
  }
}

function model(glb: Uint8Array) {
  const bytes = new DataView(glb.buffer, glb.byteOffset), n = bytes.getUint32(12, true)
  const d: File = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n)))
  const parts = (name: string) => d.meshes.filter(m => m.name === name).flatMap(m => m.primitives)
  const png = (index: number) => {
    const view = d.bufferViews[d.images[d.textures[index].source].bufferView]
    return glb.subarray(28 + n + view.byteOffset, 28 + n + view.byteOffset + view.byteLength)
  }
  const image = (index: number) => {
    const data = png(index)
    return new DataView(data.buffer, data.byteOffset).getUint32(16)
  }
  const color = (p: Primitive) => d.materials[p.material].pbrMetallicRoughness.baseColorTexture
  const floats = (i: number) => {
    const view = d.bufferViews[d.accessors[i].bufferView]
    return new Float32Array(glb.buffer, glb.byteOffset + 28 + n + view.byteOffset, view.byteLength / 4)
  }
  const dye = (p: Primitive) => swatch(floats(p.attributes.POSITION), floats(p.attributes.TEXCOORD_0), png(color(p)!.index))
  return { d, parts, image, color, dye }
}

function patch(w = 1, h = 1) {
  const positions = new Float32Array([0, 0, 0, w, 0, 0, 0, h, 0])
  return { positions, indices: new Uint32Array([0, 1, 2]), skinIndex: new Uint16Array(12), skinWeight: new Float32Array(12) }
}

test('even the smallest mip of a solid white panel stays white', async () => {
  const panel = patch()
  const { image } = await atlas(panel, panel.positions, () => [1, 1, 1], 64)
  const { rows, width, height } = pixels(image)
  for (let y = 0; y < height; y++) {
    const line = y * (4 * width + 1) + 1
    expect(rows.subarray(line, line + 4 * width).every(c => c === 255)).toBe(true)
  }
})

test('a half-white, half-black texel at a stripe edge holds half the light', async () => {
  const panel = patch()
  const { image, mesh } = await atlas(panel, panel.positions, (_a, _b, _c, u) => Array(3).fill(+(u >= 0.25)), 64)
  const { rows, at } = pixels(image), { uv } = mesh
  const i = at(0.75 * uv[0] + 0.25 * uv[2], 0.75 * uv[1] + 0.25 * uv[5])
  expect([...rows.subarray(i, i + 4)]).toEqual([188, 188, 188, 255])
})

test('a line half a texel wide between two texel centers leaves its light in both', async () => {
  const panel = patch()
  // Texel centers sit on whole numbers of u * 64. The line covers a quarter of texels 16 and 17.
  const line = (_a: number, _b: number, _c: number, u: number) => Array(3).fill(+(u * 64 > 16.25 && u * 64 < 16.75))
  const { image, mesh } = await atlas(panel, panel.positions, line, 64, true)
  const { rows, at } = pixels(image), { uv } = mesh
  const read = (texel: number) => rows[at(uv[0] + texel / 64 * (uv[2] - uv[0]), 0.75 * uv[1] + 0.25 * uv[5])]
  expect([15, 16, 17, 18].map(read)).toEqual([0, 137, 137, 0])
})

test('a long strip of cloth still fits a 4096 pixel texture', async () => {
  const panel = patch(2, 0.01)
  const { image } = await atlas(panel, panel.positions, () => [1, 1, 1], 3000)
  const { width, height } = pixels(image)
  expect(Math.max(width, height)).toBeLessThanOrEqual(4096)
})

test.each(['close', 'medium', 'far'] as const)('a printed outfit keeps four separate fabrics on the skeleton at %s range', async size => {
  const sheet = createCharacter({ person: { seed: 77, sex: 0, height: 1.45 }, clothes: {
    top: { piece: 'turtleneck', pattern: 'stripes', color: '#136766' }, bottom: { piece: 'shorts', pattern: 'blocks', color: '#334260' },
    socks: { piece: 'knee', pattern: 'plaid', color: '#f1dfb6' }, shoes: { piece: 'sneakers', pattern: 'stripes', color: '#c94d30' },
  } })
  const { d, parts, image, color, dye } = model((await exportGLB(sheet, { size })).glb)
  if (size === 'medium') {
    const chest = dye(parts('top')[0]), shoe = dye(parts('shoes')[0])
    expect(chest(-59, 1050, 156)).toBe(sheet.clothes.top.color)
    expect(chest(-63, 959, 177)).toBe('#b2b7ab')
    expect(dye(parts('bottom')[0])(68, 493, 138)).toBe(sheet.clothes.bottom.color)
    expect(dye(parts('socks')[0])(51, 134, 25)).toBe(sheet.clothes.socks!.color)
    expect(shoe(113, 44, 7)).toBe(sheet.clothes.shoes.color)
    // The heel and toe lie under different stripes. Allow one sRGB
    // level for filtering where the sole turns up at the edge.
    for (const sole of [shoe(39, 0, 12), shoe(67, 0, 152)]) {
      const rgb = Buffer.from(sole.slice(1), 'hex')
      for (const [i, c] of [194, 185, 173].entries()) expect(Math.abs(rgb[i] - c)).toBeLessThanOrEqual(1)
    }
  }
  const maps = new Set<number>()
  let triangles = 0
  for (const name of ['top', 'bottom', 'socks', 'shoes']) {
    expect(parts(name)).toHaveLength(1)
    const [p] = parts(name)
    expect(p.targets).toBeUndefined()
    expect(p.attributes).toMatchObject({ TEXCOORD_0: expect.any(Number), JOINTS_0: expect.any(Number), WEIGHTS_0: expect.any(Number) })
    const texture = color(p)!.index
    maps.add(texture)
    expect(image(texture)).toBeGreaterThan(64)
    const normal = d.materials[p.material].normalTexture
    if (normal) expect(image(normal.index)).toBe(1)
    triangles += d.accessors[p.indices].count / 3
  }
  expect(maps.size).toBe(4)
  expect(new Set(d.materials.map(m => m.name)).size).toBe(d.materials.length)
  expect(triangles).toBeLessThanOrEqual(size === 'close' ? 20_000 : 6_000)
  expect(d.accessors[parts('bottom')[0].attributes.POSITION].min[1]).toBeGreaterThan(0.25)
})

test('the thin line of a check crosses the shin of a short person seen from afar', async () => {
  const sheet = createCharacter({
    person: { seed: 140, sex: 0, age: 30, height: 1.4, fat: 0.16, muscle: 14, fatPattern: 0, proportions: { legs: -2.5, arms: -2.5, shoulders: -1.5, hips: -2.5, feet: -2.5, neck: -2.5, hands: -2.5, head: -2.5 } },
    clothes: { top: { piece: 'tshirt' }, bottom: { piece: 'trousers', pattern: 'plaid', color: '#334260' }, shoes: { piece: 'boots' } },
  })
  const { parts, dye } = model((await exportGLB(sheet, { size: 'far', moves: [] })).glb)
  // A line covers part of this texel and misses its center. Plain cloth here is a gap in the line.
  expect(dye(parts('bottom')[0])(-23.1, 222.5, 47.7)).not.toBe(sheet.clothes.bottom.color)
})

test.each([['shorts', 'ankle', 0], ['trousers', 'knee', 0], ['shorts', 'knee', 1]] as const)(
  '%s and boots show only the visible part of %s socks', async (bottom, socks, visible) => {
    const sheet = createCharacter({ person: { seed: 7 }, clothes: {
      top: { piece: 'tshirt' }, bottom: { piece: bottom }, socks: { piece: socks }, shoes: { piece: 'boots' },
    } })
    const { parts } = model((await exportGLB(sheet, { size: 'far', moves: [] })).glb)
    expect(parts('socks')).toHaveLength(visible)
    expect(parts('shoes')).toHaveLength(1)
  })

test('a print on the original shoe covers the leather and leaves the sole plain', async () => {
  const sheet = createCharacter({ person: { seed: 4 }, clothes: {
    top: { piece: 'tshirt' }, shoes: { piece: 'shoes', pattern: 'plaid' }, socks: { piece: 'ankle' },
  } })
  const { parts, color } = model((await exportGLB(sheet, { size: 'medium', moves: [] })).glb)
  const [leather, sole] = parts('shoes')
  expect(parts('socks')).toHaveLength(1)
  expect(color(leather)).toBeDefined()
  expect(leather.attributes.TEXCOORD_0).toBeDefined()
  expect(color(sole)).toBeUndefined()
})

test('a newly accepted garment field must not disappear during export', async () => {
  const module = await import('../character/character.ts')
  const sheet = createCharacter({ person: { seed: 7 }, clothes: { top: { piece: 'tshirt' } } })
  const invalid = structuredClone(sheet)
  Object.assign(invalid.clothes.top, { missingField: 'stripes' })
  for (const source of [invalid, JSON.stringify(invalid)]) {
    await expect(exportGLB(source)).rejects.toMatchObject({ name: 'CharacterError', message: expect.stringMatching(/tshirt.*missingField/) })
  }
  // A newer reader can accept fields and prints this exporter has never seen.
  Object.assign(sheet.clothes.top, { pattern: 'dots', finish: 'satin' })
  const reader = vi.spyOn(module, 'readCharacter').mockReturnValue(sheet)
  try {
    await expect(exportGLB(sheet).then(() => undefined)).rejects.toThrow(/tshirt.*(?=.*dots)(?=.*finish)/)
  } finally { reader.mockRestore() }
})
