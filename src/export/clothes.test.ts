import { expect, test, vi } from 'vitest'
import { createCharacter } from '../character/character.ts'
import { exportGLB } from './index.ts'

vi.mock('../character/lists.ts', async importOriginal => {
  const lists = await importOriginal<typeof import('../character/lists.ts')>()
  return { ...lists, PIECES: { ...lists.PIECES, top: { ...lists.PIECES.top, extra: 'Another top.' }, over: { layer: 'An outer layer.' } } }
})

test('a valid new garment cannot disappear from the GLB or turn into the default garment', async () => {
  for (const [place, piece] of [['top', 'extra'], ['over', 'layer']]) {
    const sheet = createCharacter({ person: { seed: 7 }, clothes: { [place]: { piece, color: '#aba4ac' } } })
    await expect(exportGLB(sheet).then(() => undefined)).rejects.toThrow(new RegExp('exporter.*' + piece, 'i'))
  }
})
