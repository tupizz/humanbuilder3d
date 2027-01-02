/** The pixels of the start page, on the real studio, which draws on a card in Node. */
import { canvas, picture, shows } from '../../src/render/testing.ts'
import { expect, test } from 'vitest'
import { pixelsOf } from '../../site/ease.ts'
import { createStudio } from '../../src/three/studio.ts'

// Two pixels to one, but never more than 8192 along a side or 18 million in all.
test.each([
  ['a window becomes smaller', [1440, 900], [1300, 850], [2600, 1700]],
  ['a window is moved to a screen of 3840 x 2160', [2000, 1300], [3840, 2050], [5806, 3099]],
  ['and back', [3840, 2050], [2000, 1300], [4000, 2600]],
  ['a window is pulled over two screens', [3000, 1300], [5120, 1300], [8192, 2080]],
  ['a large window becomes a little larger', [3840, 2050], [3850, 2050], [5814, 3095]],
] as const)('%s: the first picture already has the pixels it may have', async (_, from, to, pixels) => {
  const page = Object.assign(canvas(), { clientWidth: from[0], clientHeight: from[1] }), studio = await createStudio(page), { ease, end } = pixelsOf(page, studio, 2)
  let now = 0
  const pictures = (many: number) => Array.from({ length: many }, () => (picture((now += 1000 / 60)), shows(page)))
  ease()
  pictures(3)
  Object.assign(page, { clientWidth: to[0], clientHeight: to[1] })
  expect(pictures(3)).toEqual([pixels, pixels, pixels])
  end()
  studio.dispose()
})
