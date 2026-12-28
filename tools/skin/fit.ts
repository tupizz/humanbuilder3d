/**
 * node tools/skin/fit.ts [--check] : writes src/skin/tone/colour.ts, the colour of skin for each amount of melanin and blood, as two short curves.
 * It works the colour out from the spectra of ISSA and the tables of the CIE, which stay here, and refuses a fit that anybody could tell from it.
 * With --check it only compares the file that is there.
 */
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { bloodOf, melaninIndex, skinColor, type Rgb } from '../../src/skin/tone/tone.ts'
import { d65, xBar, yBar, zBar } from './cie.ts'
import { blood, mean, MEAN_INDEX, melanin } from './issa.ts'

/** Everything the paint asks for: tan and hollows go past the ends of melanin, lips far past the end of blood. */
const M = [-0.2, 1.6] as const, B = [-0.45, 1.8] as const, T = 6, U = 4, WORST = 0.3
const lowest = bloodOf(0, B[0]), highest = bloodOf(0, B[1]) + 0.2, MIDDLE = (lowest + highest) / 2, HALF = (highest - lowest) / 2

/** `h`: blood in standard deviations. */
function exact(m: number, h: number): Rgb {
  const index = melaninIndex(m), sum = [0, 0, 0]
  let white = 0
  mean.forEach((a, i) => {
    const back = Math.exp(-Math.max(0.05, a + melanin[i] * (index - MEAN_INDEX) + blood[i] * h)) * d65[i]
    ;[xBar, yBar, zBar].forEach((bar, k) => (sum[k] += bar[i] * back))
    white += yBar[i] * d65[i]
  })
  const [x, y, z] = sum.map((v) => v / white)
  return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z]
}

function lab([r, g, b]: Rgb, shine: number) {
  const [R, G, B] = [r + shine, g + shine, b + shine], f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** CIEDE2000, Sharma, Wu and Dalal 2005. */
export function difference([L1, a1, b1]: number[], [L2, a2, b2]: number[]): number {
  const DEG = Math.PI / 180, seven = (c: number) => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)), G = 1.5 - 0.5 * seven((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2)
  const p1 = a1 * G, p2 = a2 * G, C1 = Math.hypot(p1, b1), C2 = Math.hypot(p2, b2), hue = (b: number, a: number) => (a || b ? (Math.atan2(b, a) / DEG + 360) % 360 : 0), h1 = hue(b1, p1), h2 = hue(b2, p2)
  const both = C1 * C2 !== 0, turn = both ? ((h2 - h1 + 540) % 360) - 180 : 0, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((turn / 2) * DEG)
  const L = (L1 + L2) / 2 - 50, C = (C1 + C2) / 2, H = !both ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2
  const T = 1 - 0.17 * Math.cos((H - 30) * DEG) + 0.24 * Math.cos(2 * H * DEG) + 0.32 * Math.cos((3 * H + 6) * DEG) - 0.2 * Math.cos((4 * H - 63) * DEG)
  const l = (L2 - L1) / (1 + (0.015 * L * L) / Math.sqrt(20 + L * L)), c = (C2 - C1) / (1 + 0.045 * C), d = dH / (1 + 0.015 * C * T)
  return Math.sqrt(l * l + c * c + d * d - Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * DEG) * 2 * seven(C) * c * d)
}
// The published test data: if these are wrong, so is everything below.
for (const [one, two, want] of [[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 2.5, 0], [73, 25, -18], 27.1492], [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644]] as const)
  if (Math.abs(difference([...one], [...two]) - want) > 1e-4) throw new Error(`CIEDE2000 gives ${difference([...one], [...two])} and not ${want}`)

/** Least squares by the normal equations, on points close together near the ends. */
function solve(rows: number[][], values: number[]): number[] {
  const n = rows[0].length, A = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0)), rows.reduce((s, r, k) => s + r[i] * values[k], 0)])
  for (let i = 0; i < n; i++) {
    const p = A.slice(i).reduce((best, row, k) => (Math.abs(row[i]) > Math.abs(A[best][i]) ? k + i : best), i)
    ;[A[i], A[p]] = [A[p], A[i]]
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c] }
  }
  return A.map((row, i) => row[n] / row[i])
}
if (!process.argv.includes('--check')) {
  const N = 40, ends = Array.from({ length: N }, (_, i) => -Math.cos((Math.PI * (i + 0.5)) / N)), points = ends.flatMap((t) => ends.map((u) => [t, u]))
  const rows = points.map(([t, u]) => Array.from({ length: (T + 1) * (U + 1) }, (_, k) => t ** (k % (T + 1)) * u ** Math.floor(k / (T + 1))))
  const seen = points.map(([t, u]) => exact(((t + 1) / 2) * 1.08, MIDDLE + HALF * u))
  const colour = [0, 1, 2].map((k) => { const c = solve(rows, seen.map((rgb) => Math.log(rgb[k]))); return Array.from({ length: U + 1 }, (_, u) => c.slice(u * (T + 1), (u + 1) * (T + 1)).map((v) => +v.toFixed(5))) })

  writeFileSync(new URL('../../src/skin/tone/colour.ts', import.meta.url), `// Written by tools/skin/fit.ts from the face spectra of the International Skin Spectra Archive (doi:10.6084/m9.figshare.28228571, CC BY 4.0).
// Logarithm of linear sRGB: for red, green and blue, one row for each power of blood, in it one number for each power of melanin, both from -1 to 1.
export const MIDDLE = ${MIDDLE}, HALF = ${HALF}
export const colour = [
${colour.map((rows) => `  [\n${rows.map((r) => `    [${r.join(', ')}],`).join('\n')}\n  ],`).join('\n')}
]
`)
  // a process of its own, because this one has already read the old file
  execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--check'], { stdio: 'inherit' })
} else {
  let worst = [0, 0, 0], bare = 0, sum = 0, count = 0
  for (let i = 0; i <= 450; i++) for (let j = 0; j <= 450; j++) {
    const m = M[0] + ((M[1] - M[0]) * i) / 450, b = B[0] + ((B[1] - B[0]) * j) / 450, one = skinColor({ melanin: m, blood: b }), two = exact(m, bloodOf(m, b))
    bare = Math.max(bare, difference(lab(one, 0), lab(two, 0)))
    const d = difference(lab(one, 0.028), lab(two, 0.028))
    sum += d; count++
    if (d > worst[0]) worst = [d, m, b]
  }
  console.log(`CIEDE2000 over ${count} skins: worst ${worst[0].toFixed(3)} at melanin ${worst[1].toFixed(2)}, blood ${worst[2].toFixed(2)}, mean ${(sum / count).toFixed(3)}; without the shine of the surface, worst ${bare.toFixed(3)}`)
  if (!(sum >= 0 && Math.max(worst[0], bare) <= WORST)) throw new Error(`more than ${WORST}: the fit is not good enough`)
}
