// The template head, left half, drawn once by hand in millimetres for a typical young man.
// Frame: origin between the ear canals, y = 0 on the Frankfurt plane, +z forward, +x the person's left.
// Rows run top to bottom; columns run from the front midline, round the left side, to the back midline.
import type { V3 } from './math.ts'

// Columns 0..6 of each row: front midline to the side of the face.
export const front: V3[][] = [
  [[0, 92, 78], [14, 92, 77], [27, 90, 74], [39, 87, 68], [49, 83, 60], [57, 78, 49], [62.5, 72, 36]],
  [[0, 68, 91], [14, 68, 90], [28, 68, 87], [40, 67, 81], [51, 65, 72], [60, 62, 58], [66.5, 60, 42]],
  [[0, 45, 96.5], [12, 47, 96.5], [26, 49, 95], [40, 49, 90], [52, 46, 80], [62, 43, 62], [70, 42, 45]],
  [[0, 30, 93], [9, 34, 94.5], [20, 37, 96], [31, 38, 95], [43, 36, 90], [54, 31, 77], [69, 28, 49]],
  [[0, 17, 101], [8.5, 18, 92], [20, 18, 86], [31, 18, 86], [42, 18, 84], [55, 18, 73], [70, 15, 47]],
  [[0, 3, 110], [9, 3, 100], [19, 1, 90], [32, -1, 89], [45, 2, 84], [55, 5, 74], [69, 0, 47]],
  [[0, -8, 119.5], [7.5, -8.5, 114], [13.5, -8, 100], [27, -13, 89], [40, -14, 82], [54, -12, 70], [68, -14, 45]],
  [[0, -17, 116], [6, -15.5, 112], [18.5, -14.5, 101.5], [20.5, -17, 92], [39, -25, 82], [53, -26, 68], [66, -27, 43]],
  [[0, -22.6, 104.5], [5, -22.5, 99], [13.5, -20, 95], [21, -25, 93], [38, -34, 83], [52, -36, 68], [64, -38, 43]],
  [[0, -31, 104], [11, -31, 102.5], [23, -33, 98.5], [33, -37, 90.5], [42, -41, 81], [52, -44, 66], [62, -46, 42]],
  [[0, -47, 100], [11, -47, 100], [23, -47, 97], [34, -48, 88], [43, -50, 78], [52, -52, 64], [61, -54, 40]],
  [[0, -64, 99], [11, -64, 97.5], [23, -63, 92.5], [33, -61, 85], [42, -62, 75], [51, -63, 61], [59, -63, 38]],
  [[0, -78, 101], [11, -78, 98.5], [22, -77, 91], [32, -76, 81], [41, -75, 68], [50, -73, 52], [57, -69, 33]],
  [[0, -89.5, 94], [11, -89.5, 91], [22, -88, 83], [32, -85, 70], [42, -80, 55], [51, -73, 38], [58, -65, 21]],
  [[0, -95, 80], [10, -95, 77], [20, -93.5, 69], [30, -91, 58], [39, -87, 45], [48, -80, 31], [55, -72, 16]],
  [[0, -99, 54], [10, -99.5, 53], [19, -100, 48], [28, -99, 40], [37, -96, 30], [45, -91, 20], [52, -83, 9]],
  [[0, -122, 40], [10, -122, 39], [20, -121, 35], [29, -118, 28], [38, -114, 19], [46, -108, 9], [53, -101, 0]],
  [[0, -148, 34], [11, -147, 33], [22, -145, 29], [32, -141, 22], [41, -136, 12], [49, -129, 2], [55, -122, -8]],
]

// Per row: side height, side half width, back depth, back height.
export const cranium: [number, number, number, number][] = [
  // Widest on the parietal bones, well above the ears, and still wide where the vault starts to turn over.
  [70, 75.5, -97, 72], [58, 76.5, -102, 56], [43, 75.5, -103, 40], [29, 72, -101, 24], [16, 68.5, -97, 12],
  [2, 66, -91, 0], [-13, 64.5, -82, -14], [-26, 63.5, -74, -27], [-36, 63, -68, -39], [-46, 61, -64, -49],
  [-55, 60, -62, -58], [-64, 59, -61, -66], [-72, 57, -61, -75], [-78, 55, -61, -83], [-87, 53, -62, -91],
  [-96, 52, -64, -99], [-108, 53, -66, -108], [-124, 55, -69, -118],
]

// Sagittal curve from the hairline over the crown to the back, same count as the side columns minus one.
export const crown: V3[] = [[0, 114, 68], [0, 132.3, 28], [0, 131.2, -26], [0, 110, -80]]

export const COLUMNS = 18
export const SIDE = 5
export const FRONT = 6

export function sidePoint(row: number, k: number): V3 {
  const [y, width] = cranium[row]
  const face = front[row][FRONT]
  const t = k / SIDE
  const even: number[] = [0, 26, 6, -10, -26, -44]
  // Upper rows keep the ear columns at fixed depth; under the jaw they follow the neck.
  const neck = Math.min(1, Math.max(0, (row - 10) / 4))
  const z = (1 - neck) * even[k] + neck * (face[2] + (-44 - face[2]) * t)
  // The vault is widest above and behind the ears and narrows towards the temples.
  const upper = Math.max(0, Math.min(1, (y + 5) / 35))
  // Lower down the arch of the cheekbone stays inside the line of the cheekbone itself.
  const bulge = [0, 0.93, 0.965, 0.99, 0.99, 0.955][k] * (1 - upper) + [0, 0.93, 0.975, 1, 1.025, 1.01][k] * upper
  const high = row >= 12 ? face[1] + (y - face[1]) * Math.min(1, t * 1.6) : face[1] + (y - face[1]) * Math.min(1, t * 2)
  return [width * bulge, high, z]
}

export function backPoint(row: number, k: number): V3 {
  const [y, , back, backY] = cranium[row]
  const [x, sideY, z] = sidePoint(row, SIDE)
  const t = k / (COLUMNS - 1 - FRONT - SIDE)
  const c = Math.cos((t * Math.PI) / 2), s = Math.sin((t * Math.PI) / 2)
  return [k === COLUMNS - 1 - FRONT - SIDE ? 0 : x * Math.pow(c, 0.75), sideY + (backY - y) * t, z + (back - z) * Math.pow(s, 0.75)]
}
