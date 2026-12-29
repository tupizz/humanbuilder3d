// Hair colour from its two pigments.
import { smoothstep } from '../head/math.ts'

export type Rgb = [number, number, number]

/**
 * Absorption per unit of pigment in red, green, blue (d'Eon et al. 2011, as used by Chiang et al. 2016). Blue is ours, less than their
 * 1.37 and 1.05: the curve of the picture takes blue away first, and pale hair went olive.
 */
const EUMELANIN: Rgb = [0.419, 0.697, 1.1]
const PHEOMELANIN: Rgb = [0.187, 0.43, 0.84]

/** Azimuthal roughness of the colour mapping. */
const BETA = 0.3

/** Colour that a body of fibres with this absorption shows (Chiang et al. 2016, equation 9 inverted). */
export function pigmentColor(eumelanin: number, pheomelanin: number): Rgb {
  const b = BETA
  const scale = 5.969 - 0.215 * b + 2.532 * b ** 2 - 10.73 * b ** 3 + 5.574 * b ** 4 + 0.245 * b ** 5
  return EUMELANIN.map((e, k) => Math.exp(-Math.sqrt(eumelanin * e + pheomelanin * PHEOMELANIN[k]) * scale)) as Rgb
}

/** Pigment of the natural shades, [eumelanin, pheomelanin], by eye against how dark a whole head of that hair looks. */
export const SHADES = {
  black: [1.9, 0.25],
  darkbrown: [1.15, 0.3],
  brown: [0.62, 0.36],
  lightbrown: [0.27, 0.32],
  blond: [0.085, 0.14],
  red: [0.02, 0.95],
  grey: [0.02, 0.01],
} satisfies Record<string, [number, number]>

export type Shade = keyof typeof SHADES

/** How far hair of which this share is white behaves like white hair: the dark hairs in between keep the light until few are left. By eye. */
export const paleness = (share: number) => smoothstep(0, 0.7, share)
/** Among dark hairs a white one takes some of their colour from the light between them; pure white it would be a splinter. */
export const amongDark = ({ white, natural }: { white: Rgb; natural: Rgb }, share: number) => white.map((c, k) => natural[k] + (c - natural[k]) * (0.45 + 0.55 * Math.min(1, share / 0.6))) as Rgb
/**
 * How much of the light the scales of a hair throw back as shine. Turned hairs scatter it, and so do the ends that short
 * hair points everywhere; brows, beard and matted hair have little, stubble none. Lengths in mm. White hair is so light that
 * a full shine on one lock would be a white spot.
 */
export const glossOf = ({ cut, curl, top, beardLength, grey }: { cut: string; curl: 'straight' | 'wavy' | 'curly' | 'coily'; top: number; beardLength: number; grey: number }, part: string) =>
  part === 'head' ? (cut === 'locs' ? 0.15 : 1) * { straight: 1, wavy: 0.55, curly: top > 60 ? 0.2 : 0.55, coily: 0.5 }[curl] * Math.min(0.75, 0.08 + top / 260) * (1 - 0.5 * paleness(grey)) : part === 'beard' ? (beardLength < 2 ? 0 : 0.05) : 0.12
/** Hair that hangs past the chin, part of it before the shoulders and part behind them. */
export const isLoose = ({ cut, curl }: { cut: string; curl: string }) => cut === 'long' && curl !== 'coily'
/**
 * How much less the ends throw back than the roots: `shine` off the surface, `inner` of the light that went once round inside. It comes on over the share of the length in `over`.
 * What hangs loose is years old at its ends. It lies on the chest at one slant, all of it in the band of the shine, and with the shine of younger hair it was a grey lock before a dark head, from the chin on.
 */
export const wornOf = (spec: { cut: string; curl: string }, part: string) => (part === 'head' && isLoose(spec) ? { shine: 0.92, inner: 0.5, over: [0.22, 0.55] } : { shine: 0.78, inner: 0, over: [0.35, 0.9] })
/** How much of the head's grey each part shows. Stubble is never all white: there each white hair would be a grain of salt on the skin. The first white hairs of the head lie between dark ones and hardly change its tone, by eye a tenth of them still reads as dark hair. In a beard they are few, or each would be seen by itself; the last dark ones go with the rest, or they would be specks. */
export const greyOf = (part: string, { beardLength }: { beardLength: number }, share: number) =>
  part === 'beard' ? (beardLength < 2 ? Math.min(1.25 * share, 0.6) : 1.25 * share * Math.min(1, share / 0.35) * (1 + 0.3 * smoothstep(0.6, 0.85, share))) : part === 'head' ? share * Math.min(1, share / 0.6) ** 0.8 : part === 'brows' ? 0.4 * share : 0
/** How light a colour looks. */
export const toneOf = (color: Rgb) => color.reduce((sum, c, k) => sum + c * [0.21, 0.72, 0.07][k], 0)
/** How light a colour of hair looks as one even tone. */
export const evenTone = (color: Rgb) => toneOf(color.map((c) => c ** 0.85) as Rgb)
/** 1 for black, 0 from brown on */
export const blackness = (color: Rgb) => smoothstep(0.016, 0.008, evenTone(color))
/** 0 up to light brown, 1 for blond */
export const blondness = (color: Rgb) => smoothstep(0.08, 0.19, evenTone(color))
/** How much of the hair before a point keeps the light from it. White hair takes none away and hands it on, blond hair most of it, so what lies below a gap is hardly darker than the rest. */
export const shadeOf = (part: string, { grey, color }: { grey: number; color: Rgb }) => (part === 'head' ? 1 - Math.max(0.65 * paleness(grey), 0.5 * blondness(color)) : 1)
/** Light that crossed many hairs is never quite black. Only black hair needs it: on brown it would lay a grey over the colour. Brows and beard are too thin for much of it. */
export const floorOf = (part: string, color: Rgb) => (part === 'head' ? 0.004 + 0.024 * Math.exp(-color[0] / 0.015) : 0.004)

/** Share of the length over which dyed hair has grown out, for hair of `top` mm. */
export const grownOut = (top: number) => Math.min(0.5, 18 / top)
