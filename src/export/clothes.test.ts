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
