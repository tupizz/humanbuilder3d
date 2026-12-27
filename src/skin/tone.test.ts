// The bounds are the face measurements of ISSA (doi:10.6084/m9.figshare.28228571), 9,195 spectra, specular included.
import { describe, expect, it } from 'vitest'
import { SPECULAR, skinColor, zoneColor, type Rgb } from './tone/tone.ts'

function lab([r, g, b]: Rgb) {
  const [R, G, B] = [r + SPECULAR, g + SPECULAR, b + SPECULAR]
  const xyz = [0.4124 * R + 0.3576 * G + 0.1805 * B, 0.2126 * R + 0.7152 * G + 0.0722 * B, 0.0193 * R + 0.1192 * G + 0.9505 * B]
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const [x, y, z] = [f(xyz[0] / 0.9505), f(xyz[1]), f(xyz[2] / 1.089)]
  return { L: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) }
}

const steps = Array.from({ length: 11 }, (_, i) => i / 10)

describe('skin colour from pigment', () => {
  it('stays inside the measured human range', () => {
    for (const melanin of steps) {
      for (const blood of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        const c = lab(skinColor({ melanin, blood }))
        expect(c.L).toBeGreaterThan(22.7)
        expect(c.L).toBeLessThan(74)
        expect(c.a).toBeGreaterThan(1.6)
        expect(c.a).toBeLessThan(26)
        expect(c.b).toBeGreaterThan(1.4)
        expect(c.b).toBeLessThan(29)
      }
    }
  })

  it('reaches both ends of the range', () => {
    // 0.5 and 99.5 % of the measured lightness: 29.9 and 70.0
    expect(lab(skinColor({ melanin: 0, blood: 0.5 })).L).toBeGreaterThan(65)
    expect(lab(skinColor({ melanin: 1, blood: 0.5 })).L).toBeLessThan(34)
  })

  it('darkens steadily with melanin and reddens with blood', () => {
    for (let i = 1; i < steps.length; i++) {
      expect(lab(skinColor({ melanin: steps[i], blood: 0.5 })).L).toBeLessThan(lab(skinColor({ melanin: steps[i - 1], blood: 0.5 })).L)
    }
    for (const melanin of [0, 0.5, 1]) {
      expect(lab(skinColor({ melanin, blood: 0.8 })).a).toBeGreaterThan(lab(skinColor({ melanin, blood: 0.2 })).a)
    }
  })

  it('keeps nose redder and neck paler in blood than the face', () => {
    // ISSA Caucasian means: nose a* 13.2, forehead 12.4, neck 8.1
    const person = { melanin: 0.25, blood: 0.5 }
    const a = (zone: 'face' | 'nose' | 'neck') => lab(zoneColor(person, zone)).a
    expect(a('nose')).toBeGreaterThan(a('face'))
    expect(a('neck')).toBeLessThan(a('face'))
  })
})
