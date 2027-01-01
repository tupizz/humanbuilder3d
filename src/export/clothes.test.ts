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

test('one error identifies every garment and pattern that prevents GLB export', async () => {
  const sheet = createCharacter({ person: { seed: 7 }, clothes: {
    top: { piece: 'tshirt', pattern: 'stripes' }, bottom: { piece: 'shorts' },
    socks: { piece: 'knee' }, shoes: { piece: 'boots' },
  } })
  await expect(exportGLB(sheet)).rejects.toThrow(/(?=.*tshirt.*pattern)(?=.*shorts)(?=.*knee)(?=.*boots)/s)
})

test('a newly accepted garment field must not disappear during export', async () => {
  const module = await import('../character/character.ts')
  const sheet = createCharacter({ person: { seed: 7 }, clothes: { top: { piece: 'tshirt' } } })
  const invalid = structuredClone(sheet)
  Object.assign(invalid.clothes.top, { missingField: 'stripes' })
  for (const source of [invalid, JSON.stringify(invalid)]) {
    await expect(exportGLB(source)).rejects.toMatchObject({ name: 'CharacterError', message: expect.stringMatching(/tshirt.*missingField/) })
  }
  // Simulate the next sheet reader accepting a patterned garment.
  Object.assign(sheet.clothes.top, { pattern: 'stripes' })
  const reader = vi.spyOn(module, 'readCharacter').mockReturnValue(sheet)
  try {
    await expect(exportGLB(sheet).then(() => undefined)).rejects.toThrow(/tshirt.*pattern/)
  } finally { reader.mockRestore() }
}, 30_000)
