/** Where the flesh of heavy people hangs: lower belly, flank, back of the upper arm, inner thigh and the pad over the inner knee. Drawn by eye, metres. */
import { cross, dot, sub, unit, type V3 } from './algebra.ts'
import { line } from './forms.ts'

const bell = (v: number, wide: number) => Math.exp(-((v / wide) ** 2))

export function hanging(skin: Float32Array, at: (joint: string) => V3, share: (names: RegExp) => Float32Array): Float32Array {
  const n = skin.length, row = new Float32Array(n), hip = at('l_upleg')[1], anyArm = share(/uparm|lowarm|wrist|thumb|index|middle|ring|pinky/)
  for (let v = 0; v < n / 3; v++) {
    const x = skin[v * 3], y = skin[v * 3 + 1] - hip, z = skin[v * 3 + 2], wide = Math.abs(x), side = Math.sign(x), trunk = 1 - anyArm[v]
    if (trunk <= 0) continue
    const front = line([0, 0], [0.07, 1])(z) * line([0.09, 1], [0.18, 0.25])(wide), beside = line([0.06, 0], [0.13, 1])(wide) * line([0.02, 1], [0.12, 0.3])(z)
    // the belly is fullest under the navel and comes round to the groin in one curve
    row[v * 3 + 2] += trunk * front * 0.012 * line([-0.13, 0], [-0.07, 0.7], [-0.01, 1.15], [0.08, 1], [0.13, 0.3], [0.2, -0.7], [0.3, 0])(y)
    row[v * 3 + 1] -= trunk * front * 0.015 * line([0, 0], [0.07, 1], [0.14, 0.8], [0.25, 0])(y)
    // the flank lies over the band, with a second soft roll under the shoulder blade
    row[v * 3] += side * trunk * beside * (0.013 * line([0.045, 0], [0.12, 1], [0.17, 0.5], [0.225, -0.4], [0.27, 0])(y) + 0.005 * bell(y - 0.3, 0.03))
    row[v * 3 + 1] -= trunk * beside * 0.009 * line([0.05, 0], [0.13, 1], [0.24, 0])(y)
    // above the fork the skin of both sides is one
    const knee = at('l_lowleg'), up = (y + hip - knee[1]) / (hip - knee[1]), inside = line([-0.01, 0], [0.04, 1])(knee[0] - wide) * line([0.004, 0], [0.03, 1])(wide)
    if (up > -0.2 && up < 0.95) row[v * 3] -= side * trunk * inside * (0.008 * line([0.3, 0], [0.62, 1], [0.82, 0])(up) + 0.0085 * line([-0.02, 0], [0.13, 1], [0.3, 0])(up))
    if (up > -0.2 && up < 0.95) row[v * 3 + 1] -= trunk * inside * 0.008 * line([0.02, 0], [0.17, 1], [0.5, 0])(up)
  }
  for (const side of ['l', 'r']) {
    const s = side === 'l' ? 1 : -1, [shoulder, elbow, wrist] = ['uparm', 'lowarm', 'wrist'].map((j) => at(`${side}_${j}`)), upper = unit(sub(elbow, shoulder)), long = Math.hypot(...sub(elbow, shoulder))
    const across = unit(cross(upper, unit(sub(wrist, elbow)))), hinge = unit(cross(across, upper)), arm = share(new RegExp(`^${side}_(uparm|lowarm)`)), fold = dot(hinge, unit(sub(wrist, elbow))) > 0 ? -1 : 1
    const inner: V3 = across[0] * s > 0 ? [-across[0], -across[1], -across[2]] : across
    // behind and towards the ribs
    const down = unit([0, 1, 2].map((k) => fold * hinge[k] + 0.7 * inner[k]) as V3)
    for (let v = 0; v < n / 3; v++) {
      if (!arm[v]) continue
      const q = sub([skin[v * 3], skin[v * 3 + 1], skin[v * 3 + 2]], shoulder), t = dot(q, upper) / long, off = [0, 1, 2].map((k) => q[k] - t * long * upper[k]) as V3
      const h = arm[v] * 0.018 * line([0.15, 0], [0.62, 1], [0.8, 0.8], [0.97, 0])(t) * line([-0.1, 0], [0.8, 1])(dot(off, down) / (Math.hypot(...off) || 1))
      for (let k = 0; k < 3; k++) row[v * 3 + k] += down[k] * h
    }
  }
  return row
}
