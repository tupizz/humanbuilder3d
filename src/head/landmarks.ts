// Shape values -> where the anatomical landmarks of this head sit, template and person side by side.
import type { V3 } from './math.ts'
import type { Shape } from './shape.ts'
import { lerp } from './math.ts'

export function landmarks(s: Shape) {
  const tx = s.headBreadth * 0.476
  const depth = (d: number, y: number) => Math.sqrt(Math.max(400, d * d - tx * tx - y * y))
  const yN = s.noseHeight * 0.57
  const n: V3 = [0, yN, depth(s.depthNasion, yN)]
  let ySn = yN - s.noseHeight + 1.5
  let zSn = 0
  for (let i = 0; i < 4; i++) {
    zSn = depth(s.depthSubnasale, ySn)
    ySn = yN - Math.sqrt(Math.max(900, s.noseHeight ** 2 - (zSn - n[2]) ** 2))
  }
  const sn: V3 = [0, ySn, zSn]
  // Tip: meets both published distances, to the nasion and to the base of the nose.
  const dy = sn[1] - n[1], dz = sn[2] - n[2], d = Math.hypot(dy, dz)
  const a = (s.noseLength ** 2 - s.noseProtrusion ** 2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(64, s.noseLength ** 2 - a * a))
  const prn: V3 = [0, n[1] + (dy * a) / d + (dz * h) / d, n[2] + (dz * a) / d - (dy * h) / d]

  const gnY = ySn - s.lowerFace
  const pgY = gnY + 0.165 * s.lowerFace
  const pg: V3 = [0, pgY, depth(s.depthChin, pgY)]
  const dzGn = pg[2] - 5 - sn[2]
  const gn: V3 = [0, ySn - Math.sqrt(Math.max(900, s.lowerFace ** 2 - dzGn ** 2)), pg[2] - 5]
  const sto: V3 = [0, ySn - s.upperLip, sn[2] + 1 + s.lipProtrusion + (pg[2] - sn[2]) * 0.2]
  // The tip turns up or down on top of the published distances.
  prn[1] += Math.tan(((s.tipRotation - 2) * Math.PI) / 180) * s.noseProtrusion * 0.6
  // Profile of the bridge: its departure from the straight line between nasion and tip.
  const bridge = (t: number, offset: number): V3 => [0, lerp(n[1], prn[1], t), lerp(n[2], prn[2], t) + offset]
  const upperBridge = bridge(0.34, -1 + s.bridgeHeight + s.noseHump * 0.5)
  const lowerBridge = bridge(0.71, -1.8 + s.bridgeHeight * 0.6 + s.noseHump * 1.6)
  const bridgeSide = (x: number, mid: V3): V3 => [x * (s.bridgeWidth / 15), mid[1] + 0.5, mid[2] - 9.5 - s.bridgeHeight * 0.4]
  const glabella: V3 = [0, yN + 14, n[2] + 2.5 + s.browRidge * 0.5 - s.foreheadSlope * 0.1]
  const t: V3 = [tx, 0, 0]
  const enY = yN - 12.2
  const en: V3 = [s.intercanthal / 2, enY, n[2] - 9 - s.eyeSet]
  const exX = s.biocular / 2
  const ex: V3 = [exX, enY + Math.tan((s.canthalTilt * Math.PI) / 180) * (exX - en[0]), n[2] - 13.5 - s.eyeSet]
  const al: V3 = [s.noseWidth / 2, ySn + 6.5, sn[2] - 3]
  const sl: V3 = [0, gn[1] + s.chinHeight, sto[2] - 6 + (pg[2] - sto[2]) * 0.3]
  const go: V3 = [s.jawBreadth / 2, -s.ramusHeight * 0.93, 14 * (s.depthChin / 146.6)]
  const zy: V3 = [s.faceBreadth / 2, -2, depth(s.depthSubnasale, 0) * 0.37]
  const ft: V3 = [s.foreheadBreadth / 2, yN + 16, n[2] * 0.66]
  const top: V3 = [0, s.headHeight, -3]
  const op: V3 = [0, 38, glabella[2] - s.headLength]
  const jawZ = (gn[2] - 93) * 0.6

  // [name, template position, person position]
  const list: [string, V3, V3][] = [
    ['n', [0, 30, 93], n], ['prn', [0, -8, 119.5], prn], ['sn', [0, -22.6, 104.5], sn],
    ['pg', [0, -78, 101], pg], ['gn', [0, -89.5, 94], gn], ['g', [0, 45, 96.5], glabella],
    ['sto', [0, -46.5, 107], sto], ['sl', [0, -64, 99], sl],
    ['tr', [0, 92, 78], [0, 92 * (0.5 + s.headHeight / 262), glabella[2] - 18 - s.foreheadSlope * 1.2]],
    ['v', [0, 132.5, 0], top], ['op', [0, 39, -103], op],
    ['inion', [0, -39, -68], [0, -39, op[2] + 33]],
    ['crownFront', [0, 118, 48], [0, 118 * (top[1] / 132.5), (glabella[2] - 49)]],
    ['crownBack', [0, 108, -82], [0, 108 * (top[1] / 132.5), op[2] + 20]],
    ['t', [73.8, 0, 0], t], ['eu', [76.5, 40, -20], [s.headBreadth / 2, 40, -20 + (op[2] + 103) * 0.4]],
    ['zy', [72, -2, 42], zy], ['go', [60, -62, 15], go], ['ft', [59.5, 45, 63], ft],
    ['al', [18.5, -15, 102], al],
    ['upperBridge', [0, 17, 101], upperBridge], ['lowerBridge', [0, 3, 110], lowerBridge],
    ['upperBridgeSide', [8.5, 18, 92], bridgeSide(8.5, upperBridge)], ['lowerBridgeSide', [9, 3, 100], bridgeSide(9, lowerBridge)],
    ['tipSide', [7.5, -8, 113], [s.tipWidth / 2, prn[1], prn[2] - 6.5]],
    ['malar', [42, -12, 81], [42 * (s.faceBreadth / 144.5) + s.cheekbone * 0.7, -12 + s.cheekbone * 0.3, 81 + (zSn - 104.5) * 0.7 + s.cheekbone]],
    ['en', [16.4, 18, 85], en], ['ex', [44.4, 19, 80], ex],
    ['brow', [31, 38, 95], [(en[0] + ex[0]) / 2 + 0.5, enY + 7 + s.browHeight * 0.9, glabella[2] - 2]],
    ['ch', [26, -47, 92], [s.mouthWidth / 2, sto[1] - 0.5, sto[2] - 13]],
    ['cheek', [40, -26, 83], [40 * (s.faceBreadth / 144.5), -26 + (ySn + 22.6) * 0.8, 83 + (zSn - 104.5) * 0.8 + s.cheekFullness]],
    ['chinSide', [22, -89, 84], [s.chinWidth * 0.52, gn[1] + 1.5, gn[2] - 10]],
    ['jaw', [42, -80, 55], [go[0] * 0.7, (go[1] + gn[1]) * 0.53, 55 + jawZ]],
    ['submental', [0, -99, 54], [0, gn[1] - 9.5, 54 + jawZ]],
    ['ear', [73, 28, -10], [s.headBreadth * 0.474, 28, -10]],
  ]
  return { list, n, prn, sn, pg, gn, g: glabella, sto, sl, t, en, ex, al, go, zy, ft, top, op }
}
