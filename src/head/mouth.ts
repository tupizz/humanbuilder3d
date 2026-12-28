// The mouth as named curves: seam between the lips, border of the red, and a profile across them.
// Half a mouth, person's left. Every loop runs from the lower midline round the corner to the upper midline.
import { add, clamp, mix, smoothstep, type V3 } from './math.ts'
import type { landmarks } from './landmarks.ts'
import type { Shape } from './shape.ts'

// Where the points of a loop stand between midline (0) and corner (1).
const LOWER = [0, 0.17, 0.34, 0.51, 0.67, 0.81, 0.91, 0.97]
const UPPER = [0.97, 0.91, 0.8, 0.64, 0.46, 0.31]
export const CORNER = LOWER.length
export const POINTS = LOWER.length + UPPER.length + 3

export type LipLoop = 'far' | 'near' | 'roll' | 'border' | 'upperThird' | 'crest' | 'wet' | 'seam'

export function mouthCurves(s: Shape, { sto }: ReturnType<typeof landmarks>) {
  const half = s.mouthWidth / 2
  const peak = clamp((s.philtrumWidth * 0.58) / half, 0.12, 0.35)
  const at = [...LOWER, 1, ...UPPER, peak, 0]
  const upper = (k: number) => k > CORNER

  // A thin lower lip hardly stands out over the hollow under it.
  const thick = clamp(s.lowerVermilion / 9, 0.3, 1)
  // The seam follows the arch of the teeth; a small tubercle hangs in the middle of the upper lip.
  const wrap = (f: number) => -11 * Math.pow(f, 2)
  const seamY = (f: number) =>
    s.cornerLift * f * f + (0.25 + 0.3 * s.seamWave) * (0.4 + 0.6 * thick) * Math.sin(Math.PI * smoothstep(0, 0.75, f)) - Math.max(0, 0.1 + 0.2 * s.cupidBow + 0.25 * s.tubercle) * (0.4 + 0.6 * thick) * Math.exp(-((f / 0.14) ** 2))
  // Height of the red over the seam as a share of its height in the middle.
  const redAbove = (f: number, k: number) => {
    const bow = 0.42 * s.cupidBow
    if (k === POINTS - 1) return 1
    if (f <= peak + 1e-6) return 1 + bow
    const t = (f - peak) / (1 - peak)
    return (1 + bow) * (1 - Math.pow(t, 1.12)) * (1 - 0.1 * Math.sin(Math.PI * t))
  }
  const redBelow = (f: number) => Math.pow(1 - Math.pow(f, 2.7), 0.85)
  // How full the lip still is on the way to the corner.
  const taper = (f: number) => Math.pow(Math.max(0, 1 - f ** 2.4), 0.75)
  const fullUp = 1.6 + 0.16 * (s.upperVermilion - 6), fullLow = 3.2 + 0.18 * (s.lowerVermilion - 8)

  // Along each loop at the corner: how far out and how deep, so that the corner sinks into a small pit.
  const pit: Record<Exclude<LipLoop, 'far'>, [number, number]> = {
    near: [5, 0.6], roll: [2.6, -1.4], border: [1.1, -3], upperThird: [0.5, -3.4], crest: [-0.2, -3.8], wet: [-0.8, -4.4], seam: [-1.4, -5.2],
  }
  // Across the lips: share of the way from border to seam, share of the full bulge of the upper and of the lower lip.
  // The lower lip is a roll, fullest well below the seam; the upper one is fullest near it.
  const across: Partial<Record<LipLoop, [number, number, number]>> = {
    border: [0, 0, 0], upperThird: [0.3, 0.78, 0.8], crest: [0.6, 1, 1.12], wet: [0.88, 0.62, 0.78], seam: [1, 0, 0],
  }

  // A short upper lip has less room between the red and the nose.
  const room = Math.min(1, (s.upperLip - s.upperVermilion) / 13)
  const point = (loop: Exclude<LipLoop, 'far'>, k: number): V3 => {
    const f = at[k], x = half * f
    if (k === CORNER) {
      const [out, deep] = pit[loop]
      return [half + out, sto[1] + s.cornerLift + 0.7 + 0.1 * out, sto[2] + 3 + wrap(1 + out / half) + deep]
    }
    const up = upper(k), near = up ? taper(f) : taper(f) * (1 - 0.35 * smoothstep(0.3, 0.9, f))
    // The lower lip runs up a little behind the upper one, so no gap opens along the seam.
    const tucked = !up && loop === 'seam'
    const seam: V3 = [x, sto[1] + seamY(f) + (tucked ? 1.2 * near : 0), sto[2] + wrap(f) - (tucked ? 0.5 * near : 0) - (up ? 0 : (1.3 + 1.8 * (1 - thick)) * near)]
    const height = up ? 0.81 * s.upperVermilion * redAbove(f, k) : 1.16 * s.lowerVermilion * redBelow(f)
    // Seen from the side the upper lip leans over the lower one.
    const edge: V3 = [x, sto[1] + s.cornerLift * f * f + (up ? height : -height), seam[2] + (up ? 1.7 : 0.7 * thick) * near + 1.2 * (1 - near)]
    const place = across[loop]
    if (place) {
      const p = mix(edge, seam, place[0])
      return [p[0], p[1], p[2] + (up ? fullUp * place[1] : fullLow * place[2] * (1 + 0.14 * Math.sin(Math.PI * smoothstep(0, 0.6, f)))) * near]
    }
    // Skin beside the red: a thin roll, then a plane; under the lower lip the surface falls into a hollow.
    const side = up ? 1 : -1
    const ridge = up ? (k === POINTS - 1 ? -1.1 : k === POINTS - 2 ? 1.4 : k === POINTS - 3 ? -0.2 : 0) : 0
    if (loop === 'roll') return add(edge, [0.02 * x, side * (up ? 1.3 * room : 1.3), (up ? 0.5 : -0.6) * near + ridge * 0.7])
    return add(edge, [0.07 * x, side * (up ? 3.8 * room : 3.6), (up ? -0.25 : -2.2 * thick) * near + ridge])
  }
  const loop = (name: Exclude<LipLoop, 'far'>) => at.map((_, k): V3 => {
    const p = point(name, k)
    return at[k] === 0 ? [0, p[1], p[2]] : p
  })
  // Behind the seam: the back of the lips, then a pocket for teeth and tongue.
  const behind = (spread: number, open: number, back: number) => loop('seam').map((p, k): V3 =>
    [p[0] * spread, p[1] + (k === CORNER ? 0 : upper(k) ? open : -open), p[2] - back])
  return { loop, behind, upper }
}
