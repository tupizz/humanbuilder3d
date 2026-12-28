// Skin colour from pigment. One function for face and body.
import { MEAN_INDEX, blood, d65, mean, melanin, xBar, yBar, zBar } from './spectra.ts'

export type Rgb = [number, number, number] // linear sRGB

export const SPECULAR = 0.028 // surface reflection, left to the material

// Melanin index (absorbance in the red) of the darkest and lightest face skin measured: 0.5 and 99.5 %.
const LIGHTEST = 0.54
const DARKEST = 2.37

export type Pigment = {
  melanin: number // 0 lightest .. 1 darkest
  blood: number // 0 pale .. 1 flushed, 0.5 typical
}

/** Slider position to melanin index: steps that look even, since absorbance acts on a log scale. */
export const melaninIndex = (m: number) => LIGHTEST * Math.pow(DARKEST / LIGHTEST, Math.min(1.08, Math.max(0, m)))

/** Diffuse reflectance spectrum, without the surface shine. */
export function reflectance({ melanin: m, blood: b }: Pigment): number[] {
  const index = melaninIndex(m)
  const h = (b - 0.5) * 4.4 // standard deviations of blood among faces
  // Darker skin hides the blood under it.
  const show = Math.min(1, 1.15 - 0.3 * m)
  return mean.map((a, i) => Math.exp(-Math.max(0.05, a + melanin[i] * (index - MEAN_INDEX) + blood[i] * h * show)))
}

export function linearRgb(spectrum: number[]): Rgb {
  let x = 0, y = 0, z = 0, white = 0
  for (let i = 0; i < spectrum.length; i++) {
    x += xBar[i] * d65[i] * spectrum[i]
    y += yBar[i] * d65[i] * spectrum[i]
    z += zBar[i] * d65[i] * spectrum[i]
    white += yBar[i] * d65[i]
  }
  x /= white
  y /= white
  z /= white
  return [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ]
}

export const skinColor = (pigment: Pigment): Rgb => linearRgb(reflectance(pigment))

export type Zone = 'face' | 'cheek' | 'nose' | 'ear' | 'lid' | 'lip' | 'scalp' | 'neck' | 'palm'

// Offsets from the person's own pigment. Cheek, nose, ear and neck follow the site means of ISSA;
// lids and lips have no spectra there and are guessed.
const zones: Record<Zone, Pigment> = {
  face: { melanin: 0, blood: 0 },
  cheek: { melanin: -0.02, blood: 0.1 },
  nose: { melanin: 0.03, blood: 0.12 },
  ear: { melanin: 0.05, blood: 0.16 },
  lid: { melanin: 0.07, blood: 0.05 },
  lip: { melanin: 0.1, blood: 0.75 },
  scalp: { melanin: 0.02, blood: -0.03 },
  neck: { melanin: -0.02, blood: -0.18 },
  palm: { melanin: 0, blood: 0.15 },
}

/** The person's pigment as it is in one zone. */
export function zoneOffset(person: Pigment & { tan?: number }, zone: Zone): Pigment {
  const offset = zones[zone]
  const tan = (person.tan ?? 0) * 0.08
  return {
    // Palms and soles make far less pigment and hardly tan.
    melanin: zone === 'palm' ? person.melanin * 0.45 : person.melanin + offset.melanin + (zone === 'lid' || zone === 'lip' ? 0 : tan),
    blood: person.blood + offset.blood,
  }
}

export const zoneColor = (person: Pigment & { tan?: number }, zone: Zone): Rgb => skinColor(zoneOffset(person, zone))
