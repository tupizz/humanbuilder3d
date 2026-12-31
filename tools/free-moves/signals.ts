/** Diagnostic only. A baked track can come from either keyframes or a capture session. */
import { writeFileSync } from 'node:fs'
import { AnimationMixer, LoopOnce, Vector3 } from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { readArms } from './fbx.ts'
import { inputs } from './reduce.ts'
import { deg } from '../../src/motion/real/legs.ts'

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
const rms = (v: number[]) => Math.sqrt(mean(v.map(x => x * x)))
const get = inputs(process.argv[2])
function profile(id: string) {
  const bytes = get(id), arms = readArms(bytes)
  const root = new FBXLoader().parse(bytes, ''), [clip] = root.animations, mixer = new AnimationMixer(root)
  const action = mixer.clipAction(clip)
  action.clampWhenFinished = true
  action.setLoop(LoopOnce, 1).play()
  const tracks = clip.tracks.filter(t => /_(UpperArm|Forearm|Hand|Foot|Thigh|Calf)\.quaternion$/.test(t.name))
  const keys = tracks.map(t => t.times.length)
  const feet = ['L', 'R'].map(side => {
    const toe = root.getObjectByName('Bip01_' + side + '_Toe0')!
    const path = arms.map((_, i) => {
      mixer.setTime(Math.min(clip.duration, i / 30))
      root.updateMatrixWorld(true)
      return new Vector3().setFromMatrixPosition(toe.matrixWorld).multiplyScalar(10)
    })
    const floor = Math.min(...path.map(p => p.y))
    const drifts: number[] = []
    for (let i = 0; i < path.length;) {
      let j = i
      while (j < path.length && path[j].y < floor + 3) j++
      // One continuous contact to within 3 mm of the lowest toe. No claim about a shoe sole.
      if (j - i >= 3) for (let k = i; k < j; k++) drifts.push(Math.hypot(path[k].x - path[i].x, path[k].z - path[i].z))
      i = j + 1
    }
    return drifts.length ? Math.max(...drifts) : null
  })
  const elbows = arms.map(f => f.r.elbow / deg)
  // One-frame residual at 30 Hz relative to the chord between the neighbours.
  const diff = elbows.slice(1, -1).map((v, i) => v - (elbows[i] + elbows[i + 2]) / 2)
  // Amplitude above 10 Hz, Hann-windowed to suppress leakage from the initial and final pose.
  const a = mean(elbows), w = elbows.map((v, i) => (v - a) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (elbows.length - 1))))
  let power = 0
  for (let k = Math.floor(w.length / 3) + 1; k <= w.length / 2; k++) {
    let x = 0, y = 0
    for (let i = 0; i < w.length; i++) {
      const q = 2 * Math.PI * k * i / w.length
      x += w[i] * Math.cos(q)
      y += w[i] * Math.sin(q)
    }
    power += (k * 2 === w.length ? 1 : 2) * (x * x + y * y)
  }
  const high = Math.sqrt(power / 0.375) / w.length
  const stats = { id, seconds: clip.duration, frames: elbows.length, keys, toeMm: feet, residualDeg: rms(diff), highDeg: high, endDegrees: Math.abs(elbows[0] - elbows.at(-1)!) }
  return { stats, elbows }
}

const at = (v: number[], i: number) => v[Math.round((v.length - 1) * i / 100)]
const results = ['wave_01', 'gestic_talk_neutral_01', 'run_neutral', 'run_neutral_02'].map(action => {
  const m = profile('m_' + action), f = profile('f_' + action)
  const differenceDeg = rms(Array.from({ length: 101 }, (_, i) => at(m.elbows, i) - at(f.elbows, i)))
  return { action, m, f, differenceDeg }
})
const cycles = (s: 'm' | 'f') => rms(Array.from({ length: 101 }, (_, i) => at(results[2][s].elbows, i) - at(results[3][s].elbows, i)))
const report = { runs: { m: cycles('m'), f: cycles('f') }, results: results.map(({ m, f, differenceDeg }) => ({ m: m.stats, f: f.stats, differenceDeg })) }
writeFileSync('out/pr/signals.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify(report))
