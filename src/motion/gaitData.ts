/**
 * Mean sagittal angles of 42 adults walking overground at their slow, comfortable and fast speeds, degrees,
 * every 5 % of the stride from heel strike. Computed from Fukuchi, Fukuchi and Duarte, PeerJ 6:e4640 (2018),
 * public data set, see docs/SOURCES.md.
 */
export const SPEEDS = [0.88, 1.26, 1.58]

export const HIP = [
  [29, 27, 25, 20, 16, 11, 7, 4, 1, -2, -5, -6, -4, 3, 12, 20, 26, 29, 30, 29, 28],
  [31, 30, 29, 24, 19, 13, 8, 3, -1, -5, -8, -9, -6, 3, 13, 22, 28, 31, 32, 31, 30],
  [34, 33, 33, 28, 22, 15, 8, 2, -3, -7, -10, -11, -7, 2, 13, 22, 29, 33, 34, 33, 33],
]

export const KNEE = [
  [1, 5, 9, 9, 7, 6, 5, 4, 4, 4, 7, 12, 23, 40, 55, 58, 51, 36, 18, 3, 1],
  [1, 7, 14, 15, 13, 10, 7, 5, 4, 4, 7, 15, 28, 47, 60, 62, 55, 40, 21, 3, 1],
  [2, 9, 18, 20, 17, 13, 8, 4, 3, 3, 7, 16, 31, 50, 61, 63, 55, 40, 21, 4, 1],
]

export const ANKLE = [
  [1, -5, -3, 1, 4, 6, 8, 10, 12, 14, 14, 11, 2, -8, -5, 2, 6, 7, 4, 1, 0],
  [2, -4, -2, 3, 6, 8, 9, 11, 12, 13, 13, 8, -5, -12, -6, 1, 6, 7, 5, 2, 2],
  [3, -3, -1, 4, 7, 9, 10, 11, 12, 12, 10, 3, -10, -13, -5, 2, 6, 7, 5, 3, 3],
]

/** Standard deviations between people, same samples. */
export const HIP_SD = [
  [7.1, 7.6, 8.2, 8.1, 8.2, 8.0, 7.6, 7.5, 7.4, 7.2, 7.2, 7.3, 7.5, 7.7, 7.5, 7.1, 6.8, 6.7, 6.7, 6.8, 7.1],
  [7.0, 7.3, 7.9, 7.9, 8.0, 7.7, 7.4, 7.4, 7.4, 7.3, 7.3, 7.4, 7.8, 7.9, 7.4, 6.9, 6.6, 6.7, 6.8, 6.6, 6.9],
  [7.1, 7.2, 7.8, 8.0, 8.0, 7.6, 7.3, 7.2, 7.3, 7.3, 7.1, 7.3, 7.7, 7.7, 7.2, 6.7, 6.5, 6.7, 7.0, 7.0, 7.0],
]

export const KNEE_SD = [
  [4.7, 6.2, 7.9, 8.1, 7.9, 7.3, 6.4, 5.7, 5.4, 5.0, 4.8, 5.0, 6.2, 6.6, 4.7, 4.9, 6.9, 8.3, 7.9, 4.9, 4.8],
  [4.5, 5.3, 6.6, 7.0, 7.1, 6.6, 6.0, 5.4, 5.1, 4.9, 5.0, 5.6, 6.7, 6.3, 4.6, 4.3, 5.6, 7.2, 7.0, 4.8, 4.6],
  [4.3, 5.1, 6.3, 6.7, 7.2, 6.8, 6.5, 5.8, 5.3, 5.1, 5.0, 5.5, 6.3, 5.9, 4.6, 4.3, 5.1, 6.2, 6.3, 5.1, 4.2],
]

export const ANKLE_SD = [
  [3.3, 3.5, 3.8, 3.8, 3.6, 3.3, 3.0, 2.9, 2.8, 2.9, 3.0, 3.7, 4.8, 4.3, 6.5, 5.0, 3.5, 2.4, 2.4, 3.2, 3.7],
  [3.0, 3.2, 3.2, 3.3, 3.3, 3.1, 2.9, 2.8, 3.0, 3.1, 3.4, 4.3, 5.3, 5.2, 5.6, 4.4, 3.5, 2.6, 2.2, 2.7, 2.9],
  [3.3, 3.3, 2.9, 3.0, 3.1, 3.0, 3.0, 3.1, 3.6, 4.3, 5.0, 6.1, 5.9, 5.6, 4.7, 3.8, 3.1, 2.6, 2.6, 3.2, 3.4],
]

/** The same laboratory reads this much pelvic tilt on everyone; hip flexion above is counted from it. */
export const PELVIS_TILT = 10

/** Value at a speed and a share of the stride, linear between samples and between speeds. */
export function curve(table: number[][], speed: number, phase: number): number {
  const at = (row: number[]) => {
    const x = (((phase % 1) + 1) % 1) * 20
    const i = Math.floor(x)
    return row[i] + (row[(i + 1) % 21] - row[i]) * (x - i)
  }
  const s = Math.max(SPEEDS[0], Math.min(SPEEDS[2], speed))
  const k = s < SPEEDS[1] ? 0 : 1
  const t = (s - SPEEDS[k]) / (SPEEDS[k + 1] - SPEEDS[k])
  return at(table[k]) * (1 - t) + at(table[k + 1]) * t
}
