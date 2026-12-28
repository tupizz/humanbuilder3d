/** A published table of faces, for the tests of every head. */
import type { V3 } from './math.ts'

export type Marks = Record<string, V3>
const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const width = (name: string) => (m: Marks) => 2 * Math.abs(m[name][0])
const between = (a: string, b: string) => (m: Marks) => d(m[a], m[b])

// Ribeirao Preto, adults of 18 to 30, 30 men and 30 women, millimetres: [male mean, SD, female mean, SD].
// scielo.br/j/rounesp/a/yjRhH3XwLjpZsvBh6v7Fgbp
export const brazil: Record<string, [(m: Marks) => number, number, number, number, number]> = {
  'face width Zy-Zy': [width('zy'), 144.47, 8.16, 137.03, 6.38],
  'jaw width Go-Go': [width('go'), 120.06, 8.2, 114.85, 7.38],
  'forehead width Ft-Ft': [width('ft'), 119.12, 5.1, 113.25, 5.58],
  'inner eye corners En-En': [width('en'), 32.85, 2.91, 32.26, 1.84],
  'outer eye corners Ex-Ex': [width('ex'), 88.85, 3.72, 85.98, 3.46],
  'mouth width Ch-Ch': [width('ch'), 51.76, 3.31, 49.1, 2.73],
  'nose width Al-Al': [width('al'), 37.0, 3.42, 32.68, 2.44],
  'philtrum width Cph-Cph': [width('cph'), 13.07, 1.75, 11.21, 1.52],
  'nose height N-Sn': [between('n', 'sn'), 52.65, 3.17, 51.21, 3.45],
  'nose length N-Prn': [between('n', 'prn'), 46.69, 3.86, 44.75, 3.2],
  'lower face Sn-Gn': [between('sn', 'gn'), 67.69, 5.03, 60.64, 4.71],
  'upper lip Sn-Sto': [between('sn', 'sto'), 23.82, 2.14, 21.67, 1.97],
  'upper vermilion Ls-Sto': [between('ls', 'sto'), 8.77, 1.8, 8.3, 1.48],
  'lower vermilion Sto-Li': [between('stoLow', 'li'), 10.73, 3.09, 10.47, 1.66],
  'chin and mouth Sto-Gn': [between('stoLow', 'gn'), 44.1, 3.96, 39.29, 4.43],
  'depth N-T': [between('n', 't'), 122.31, 5.22, 113.52, 3.89],
  'depth Sn-T': [between('sn', 't'), 129.73, 4.77, 118.39, 4.41],
  'depth Pg-T': [between('pg', 't'), 146.64, 6.16, 132.44, 6.23],
}
