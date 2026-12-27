import type { HairData } from '../../hair/build.ts'
import type { createLook } from '../face/look.ts'

/** The roots on the skin take the colour of the hair, greyed as far as the hair is. */
export function tintRoots(look: ReturnType<typeof createLook>, { colors, spec }: Pick<HairData, 'colors' | 'spec'>) {
  look.skin.hair.value.setRGB(...(colors.head.map((c, k) => c + (colors.white[k] - c) * spec.grey) as [number, number, number]))
}
