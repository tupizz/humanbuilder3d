// Hair colour from its two pigments.

export type Rgb = [number, number, number]

/** Absorption per unit of pigment in red, green, blue (d'Eon et al. 2011, as used by Chiang et al. 2016). */
const EUMELANIN: Rgb = [0.419, 0.697, 1.37]
const PHEOMELANIN: Rgb = [0.187, 0.4, 1.05]

/** Azimuthal roughness of the colour mapping. */
const BETA = 0.3

/** Colour that a body of fibres with this absorption shows (Chiang et al. 2016, equation 9 inverted). */
export function pigmentColor(eumelanin: number, pheomelanin: number): Rgb {
  const b = BETA
  const scale = 5.969 - 0.215 * b + 2.532 * b ** 2 - 10.73 * b ** 3 + 5.574 * b ** 4 + 0.245 * b ** 5
  return EUMELANIN.map((e, k) => Math.exp(-Math.sqrt(eumelanin * e + pheomelanin * PHEOMELANIN[k]) * scale)) as Rgb
}

/** Pigment of the natural shades, [eumelanin, pheomelanin]. Black and blond from d'Eon; the rest between, by eye. */
export const SHADES = {
  black: [8, 0.4],
  darkbrown: [3.6, 0.45],
  brown: [1.7, 0.4],
  lightbrown: [0.85, 0.3],
  blond: [0.32, 0.12],
  red: [0.35, 1.3],
  grey: [0.02, 0.01],
} satisfies Record<string, [number, number]>

export type Shade = keyof typeof SHADES
