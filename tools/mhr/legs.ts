/** What makes one pair of legs differ from another: knees out or in, calf high or low, calf round or wide, thigh full in front or behind. Metres. */
import type { V3 } from './algebra.ts'
import { line } from './forms.ts'

export function legs(skin: Float32Array, at: (joint: string) => V3, arm: Float32Array) {
  const n = skin.length, bow = new Float32Array(n), calfUp = new Float32Array(n), calfBack = new Float32Array(n), thighFront = new Float32Array(n), kneeFore = new Float32Array(n)
  const [hip, knee, ankle] = ['l_upleg', 'l_lowleg', 'l_foot'].map((j) => at(j)), thigh = hip[1] - knee[1], shin = knee[1] - ankle[1]
  // from hip to knee and from knee to ankle nearly straight, as the bones are, and round at the knee
  const out = line([-0.95, 0], [-0.8, 0.13], [-0.4, 0.62], [-0.08, 0.98], [0.06, 1], [0.4, 0.66], [0.72, 0.18], [0.9, 0])
  for (let v = 0; v < n / 3; v++) {
    const x = skin[v * 3], y = skin[v * 3 + 1] - knee[1], z = skin[v * 3 + 2] - knee[2], t = y > 0 ? y / thigh : y / shin, side = Math.sign(x), held = 1 - arm[v]
    if (t < -1 || t > 1 || held <= 0) continue
    bow[v * 3] = side * held * out(t)
    calfUp[v * 3 + 1] = held * line([-0.88, 0], [-0.55, 1], [-0.25, 1], [-0.02, 0])(t) * line([-0.02, 1], [0.05, 0.4])(z)
    // what the calf gains behind it loses at its sides, and the other way round
    const belly = line([-0.62, 0], [-0.32, 1], [-0.08, 0])(t), across = (Math.abs(x) - knee[0]) / 0.05
    calfBack[v * 3 + 2] = -held * belly * line([0, 1], [0.03, 0])(z + 0.02)
    calfBack[v * 3] = -held * belly * side * Math.max(-1, Math.min(1, across)) * 0.6
    // the whole knee with the top of the shin and the calf: people do not stand on knees pressed back
    kneeFore[v * 3 + 2] = held * line([-0.9, 0], [-0.45, 0.6], [-0.15, 1], [0.08, 1], [0.45, 0.45], [0.85, 0])(t)
    thighFront[v * 3 + 2] = held * line([0.1, 0], [0.42, 1], [0.6, 0.9], [0.84, 0])(t)
  }
  return { bow, calfUp, calfBack, thighFront, kneeFore }
}
