/** Reginaldo Fukuchi, Claudiane Fukuchi and Marcos Duarte, PeerJ 5:e3298 (2017).
 * https://doi.org/10.6084/m9.figshare.4543435, CC BY 4.0. Our mean hip, knee and ankle curves,
 * resampled from studies.ts at foot contact and release. No CMU gait or stopping piece. */
import { clamp, mix } from '../../person/person.ts'
import { sampleCurve } from '../curves.ts'
import { RUNNING } from '../studies.ts'
import type { Gait } from './gait.ts'
import { deg, G, type Side } from './legs.ts'

const easy = RUNNING['2.5'], fast = RUNNING['3.5']
const natural = Math.sqrt(0.9 * G)
export class Fukuchi {
  private readonly brisk: Gait
  private speed = 0
  private blend = 0
  private stance = 0
  constructor(brisk: Gait) {
    this.brisk = brisk.at(0.6)
  }
  at(froude: number) {
    this.speed = clamp(froude * natural, 2, 7)
    this.blend = clamp(this.speed - easy.speed, 0, 1)
    this.stance = mix(easy.contact[0] / easy.period[0], fast.contact[0] / fast.period[0], clamp(this.speed - easy.speed, 0, 1.95))
    return this
  }
  scale(name: string) {
    if (name === 'stance') return this.stance
    // Step length in units of leg length, including a leg shorter or longer than the reference leg.
    return this.speed * clamp(0.3675 - 0.0185 * (this.speed - 2.5), 0.32, 0.39) / 0.9
  }
  foot(name: string, u: number) {
    if (name === 'swingAside') return this.brisk.foot(name, u)
    // Shorter contacts compress the measured roll, without cutting off toe-off.
    const leaves = mix(easy.contact[0] / easy.period[0], fast.contact[0] / fast.period[0], this.blend)
    const sprint = clamp(this.speed - fast.speed, 0, 1)
    const roll = u + sprint * 0.55 * u * u * (1 - u)
    const phase = name === 'stancePitch' ? roll * leaves : mix(leaves, 1, u)
    const angle = (key: 'thigh' | 'knee' | 'ankle') => mix(sampleCurve(easy[key], phase), sampleCurve(fast[key], phase), this.blend)
    if (name === 'swingThigh') return angle('thigh') * deg
    if (name === 'swingKnee') return angle('knee') * deg * (1 + 0.06 * sprint)
    // Foot pitch in the laboratory is measured from the shin. Level it at mid-stance.
    return (angle('thigh') - angle('knee') + angle('ankle') + 4) * deg
  }
  mean(name: string) {
    return this.brisk.mean(name)
  }
  body(name: string, phase: number, swing: number, side: Side) {
    // These runners wore leg markers. Transfer the upper body of the CC0 brisk walk, keeping its
    // shoulder/elbow phase difference. The changes in mean elbow bend and amplitude are ours.
    const gait = this.brisk
    const offset = (key: string) => gait.body(key, phase, swing, side) - gait.mean(key)
    switch (name) {
      case 'height': return 0.92 - 0.025 * clamp(this.speed - fast.speed, 0, 1)
      case 'armFlex': return -16 * deg + 1.6 * offset(name)
      case 'elbow': return 105 * deg + 0.86 * offset(name)
      case 'armRot': return 3 * deg + 0.5 * offset(name) - 10 * deg * clamp(-offset('armFlex') / (10 * deg), 0, 1)
      case 'armAbd': return 18 * deg + 0.5 * offset(name)
      case 'twist': return 1.45 * gait.body(name, phase, swing, side)
      case 'tilt': return (4 + this.blend * 2) * deg + offset(name)
      default: return gait.body(name, phase, swing, side)
    }
  }
}
