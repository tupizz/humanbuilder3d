/** The legs of both sides against the measured cycles the engine already carries (other laboratories than ours here). */
import { against, legAngles, stride, type Moment } from '../../src/motion/analyse.ts'
import { runCycle, sampleCurve, walkCycle } from '../../src/motion/curves.ts'
import { bone } from '../../src/body/skeleton.ts'
import { someone } from './body.ts'
import { performer } from './film.ts'

const s = someone({ sex: 1, age: 30, fat: 0.2, height: 1.78 })
for (const action of ['walk', 'run'] as const)
  for (const kind of ['engine', 'learned'] as const) {
    const m = performer(kind, s, 1), moments: Moment[] = []
    m.command({ action })
    let lift = 0, step = 0, time = 0, arm = [9, -9]
    for (let i = 0; i < 60 * 9; i++) {
      const frame = m.advance(1 / 60)
      moments.push({ frame, leg: { l: legAngles(frame, 'l'), r: legAngles(frame, 'r') } } as Moment)
      if (i < 240) continue
      if (!frame.contact.l) lift = Math.max(lift, frame.world.position[bone('foot_l')][1])
      const [a, b] = [frame.step.l, frame.step.r]
      ;[step, time] = [Math.hypot(a.x - b.x, a.z - b.z), a.time]
      arm = [Math.min(arm[0], frame.angles.l!.arm!.flex!), Math.max(arm[1], frame.angles.l!.arm!.flex!)]
    }
    const speed = moments.at(-1)!.frame.speed, cycle = action === 'walk' ? walkCycle(speed) : runCycle(speed), c = stride(moments), r = against(c, cycle)
    console.log(action, kind.padEnd(8), 'speed', speed.toFixed(2), 'step', step.toFixed(2), 'm', time.toFixed(2), 's; arm', arm.map((v) => (v * 57.3).toFixed(0)).join(' to '),
      ...(['thigh', 'knee', 'ankle'] as const).map((k) => `| ${k} inside ${(r[k].inside * 100).toFixed(0)} % rms ${r[k].rms.toFixed(1)}`))
    if (process.argv[2]) for (const p of [0, 4, 8, 12, 16, 20, 24, 28, 32, 36]) console.log('   ', p / 40, 'knee', c.knee[p].toFixed(0), 'study', sampleCurve(cycle.knee, p / 40).toFixed(0), ' thigh', c.thigh[p].toFixed(0), sampleCurve(cycle.thigh, p / 40).toFixed(0))
  }
