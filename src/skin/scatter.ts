// How light spreads under the skin: what that makes of a lamp that grazes a bent surface, and how much of a fine relief is left of it.

type Colours = [number, number, number]

/** How often light is turned aside and how often it is lost in skin, in red, green and blue, one over millimetres: measured, Jensen and others, A Practical Model for Subsurface Light Transport, 2001, there called Skin1. */
const TURNED: Colours = [0.74, 0.88, 1.01], LOST: Colours = [0.032, 0.17, 0.48]

/**
 * Of the light that goes in at one point, e^(-r / d) / 4 + 3 e^(-r / 3 d) / 4 comes out further away than r: the profile of Christensen and Burley,
 * Approximate Reflectance Profiles for Efficient Subsurface Scattering, 2015. Their d is how far light travels, here 3.7, 1.4 and 0.7 mm, over 3.5 + 100 (albedo - 0.33)^4, which is 3.5 within a twentieth for the skin that was measured.
 */
const SCALE = LOST.map((lost, k) => 1e-3 / Math.sqrt(3 * lost * (lost + TURNED[k])) / 3.5) as Colours, beyond = (r: number) => (Math.exp(-r) + 3 * Math.exp(-r / 3)) / 4

/** How many equal parts the light is cut into, and how far away the middle of each part comes out, in units of d. */
const PARTS = 24
const RINGS = Array.from({ length: PARTS }, (_, i) => {
  let near = 0, far = 40
  for (let n = 0; n < 40; n++) { const r = (near + far) / 2; if (beyond(r) > 1 - (i + 0.5) / PARTS) near = r; else far = r }
  return near
})

/** The table: so many steps of the cosine from -1 to 1, with one step exactly at 0, and so many of the curvature from 0 to `SHARPEST`, one over metres. */
export const ACROSS = 129, DOWN = 17, SHARPEST = 1000 / 3

/**
 * Light that a ball of skin gives back where the lamp stands at this cosine, 1 where flat skin faces it. What comes out of one point went in on rings around it,
 * as far away along the chord as on flat skin, and every ring gives the mean of what falls on it. The rings of all points together cover the ball evenly, so all the light that falls in comes out again.
 */
export function spread(cosine: number, curvature: number): Colours {
  const sine = Math.sqrt(Math.max(0, 1 - cosine * cosine))
  return SCALE.map((d) => {
    let sum = 0
    for (const ring of RINGS) {
      const near = Math.max(-1, 1 - (ring * d * curvature) ** 2 / 2), middle = cosine * near, sway = sine * Math.sqrt(Math.max(0, 1 - near * near))
      if (middle >= sway) sum += middle
      else if (middle > -sway) {
        // only part of the ring sees the lamp
        const seen = Math.acos(-middle / sway)
        sum += (middle * seen + sway * Math.sin(seen)) / Math.PI
      }
    }
    return sum / RINGS.length
  }) as Colours
}

/** `spread` as rows of the cosine, one for each curvature, four numbers a place. */
export function scatterTable(): Float32Array {
  const table = new Float32Array(ACROSS * DOWN * 4)
  const middle = (ACROSS - 1) / 2, put = (x: number, y: number, light: number[]) => table.set([...light, 1], (y * ACROSS + x) * 4)
  for (let y = 0; y < DOWN; y++) {
    // on the side of the lamp there is as much as on the far side and the light that falls in on top, less what a sharp bend takes away
    const curvature = (SHARPEST * y) / (DOWN - 1), away = spread(-1, curvature), whole = spread(1, curvature).map((light, k) => light - away[k])
    for (let x = 0; x <= middle; x++) {
      const light = spread(x / middle - 1, curvature)
      put(x, y, light)
      put(ACROSS - 1 - x, y, light.map((l, k) => l + whole[k] * (1 - x / middle)))
    }
  }
  return table
}

/** What the light under the skin leaves of the shading of a relief that repeats every `length` metres, in red, green and blue. */
export const left = (length: number) => SCALE.map((d) => { const k = ((2 * Math.PI * d) / length) ** 2; return (1 / Math.sqrt(1 + k) + 3 / Math.sqrt(1 + 9 * k)) / 4 }) as Colours

/** How far light goes to one side, the standard deviation in metres, in red, green and blue. */
export const reach = SCALE.map((d) => Math.sqrt(7) * d) as Colours
