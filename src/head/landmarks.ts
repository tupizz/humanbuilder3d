// Shape values -> where the anatomical landmarks of this head sit, in the head frame, mm.
import type { V3 } from './math.ts'
import type { Shape } from './shape.ts'
import { clamp, lerp, smoothstep } from './math.ts'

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
  const sto: V3 = [0, ySn - s.upperLip, sn[2] - 1 + s.lipProtrusion + (pg[2] - sn[2]) * 0.2]
  // The tip turns up or down on top of the published distances.
  prn[1] += Math.tan(((s.tipRotation - 2) * Math.PI) / 180) * s.noseProtrusion * 0.6
  // However the distances add up, no tip droops into a beak or looks at the sky.
  const reach = Math.hypot(prn[1] - sn[1], prn[2] - sn[2]), rises = clamp(Math.atan2(prn[1] - sn[1], prn[2] - sn[2]), 0.36 - 0.14 * s.ageing, 0.62 - 0.1 * s.ageing)
  prn[1] = sn[1] + reach * Math.sin(rises)
  // Nor does the bridge stand off the face like a stick: it leaves it at up to 39 degrees.
  prn[2] = Math.min(sn[2] + reach * Math.cos(rises), n[2] + (n[1] - prn[1]) * 0.8)
  // Profile of the bridge: its departure from the straight line between nasion and tip.
  const bridge = (t: number, offset: number): V3 => [0, lerp(n[1], prn[1], t), lerp(n[2], prn[2], t) + offset]
  const upperBridge = bridge(0.34, Math.max(-2, -0.4 + s.bridgeHeight + s.noseHump * 0.5))
  const lowerBridge = bridge(0.71, Math.max(-0.8, -0.5 + s.bridgeHeight * 0.6 + s.noseHump * 1.6))
  const glabella: V3 = [0, yN + 14, n[2] + 2.5 + s.browRidge * 0.5 - s.foreheadSlope * 0.1]
  const t: V3 = [tx, 0, 0]
  const enY = yN - 12.2
  const en: V3 = [s.intercanthal / 2, enY, n[2] - 9 - s.eyeSet]
  const exX = s.biocular / 2
  const ex: V3 = [exX, enY + Math.tan((s.canthalTilt * Math.PI) / 180) * (exX - en[0]), n[2] - 13.5 - s.eyeSet]
  const al: V3 = [s.noseWidth / 2, ySn + 6.5, sn[2] - 3]
  // The fold under the lower lip stays under the lip, however full.
  const sl: V3 = [0, Math.min(gn[1] + s.chinHeight, sto[1] - 1.16 * s.lowerVermilion - 5.5), sto[2] - 6 + 4 * smoothstep(8.5, 3.5, s.lowerVermilion) + (pg[2] - sto[2]) * 0.3]
  const go: V3 = [s.jawBreadth / 2, -s.ramusHeight * 0.93, 14 * (s.depthChin / 146.6)]
  const zy: V3 = [s.faceBreadth / 2, -2, depth(s.depthSubnasale, 0) * 0.37]
  const ft: V3 = [s.foreheadBreadth / 2, yN + 16, n[2] * 0.66]
  const top: V3 = [0, s.headHeight, -3]
  const op: V3 = [0, 38, glabella[2] - s.headLength]
  return { upperBridge, lowerBridge, n, prn, sn, pg, gn, g: glabella, sto, sl, t, en, ex, al, go, zy, ft, top, op }
}
