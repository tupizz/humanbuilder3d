import { expect, test, vi } from 'vitest'
import { createCharacter } from '../character/character.ts'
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
function model(glb: Uint8Array) {
  const bytes = new DataView(glb.buffer, glb.byteOffset), n = bytes.getUint32(12, true)
  const d: File = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n)))
  const parts = (name: string) => d.meshes.filter(m => m.name === name).flatMap(m => m.primitives)
  const image = (index: number) => {
    const view = d.bufferViews[d.images[d.textures[index].source].bufferView]
    return bytes.getUint32(28 + n + view.byteOffset + 16)
  }
  const color = (p: Primitive) => d.materials[p.material].pbrMetallicRoughness.baseColorTexture
  return { d, parts, image, color }
}

test.each(['close', 'medium', 'far'] as const)('a printed outfit keeps four separate fabrics on the skeleton at %s range', async size => {
  const sheet = createCharacter({ person: { seed: 77, sex: 0, height: 1.45 }, clothes: {
    top: { piece: 'turtleneck', pattern: 'stripes' }, bottom: { piece: 'shorts', pattern: 'blocks' },
    socks: { piece: 'knee', pattern: 'plaid' }, shoes: { piece: 'sneakers', pattern: 'stripes' },
  } })
  const { d, parts, image, color } = model((await exportGLB(sheet, { size })).glb)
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
}, 40_000)

test.each([['shorts', 'ankle', 0], ['trousers', 'knee', 0], ['shorts', 'knee', 1]] as const)(
  '%s and boots show only the visible part of %s socks', async (bottom, socks, visible) => {
    const sheet = createCharacter({ person: { seed: 7 }, clothes: {
      top: { piece: 'tshirt' }, bottom: { piece: bottom }, socks: { piece: socks }, shoes: { piece: 'boots' },
    } })
    const { parts } = model((await exportGLB(sheet, { size: 'far', moves: [] })).glb)
    expect(parts('socks')).toHaveLength(visible)
    expect(parts('shoes')).toHaveLength(1)
  }, 40_000)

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
}, 40_000)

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
}, 30_000)
