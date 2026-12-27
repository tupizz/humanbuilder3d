/** Measures both sides the same way: node tools/base-movimento/measure.ts [people,..] [scripts,..] */
import { bone } from '../../src/body/skeleton.ts'
import { intrusion } from '../../src/motion/analyse.ts'
import { sole } from '../../src/motion/feet.ts'
import type { Command, Frame } from '../../src/motion/mover.ts'
import type { PersonPatch } from '../../src/person/person.ts'
import { someone } from './body.ts'
import { performer } from './film.ts'

const WHO: Record<string, PersonPatch> = {
  man: { sex: 1, age: 30, fat: 0.2, height: 1.78 }, small: { sex: 0, age: 25, fat: 0.2, height: 1.5 }, tall: { sex: 1, age: 35, fat: 0.14, height: 2.0 },
  heavy: { sex: 1, age: 45, fat: 0.45, height: 1.72 }, old: { sex: 0, age: 75, fat: 0.33, height: 1.6 },
}
const WHAT: Record<string, [seconds: number, script: [number, Command][]]> = {
  walk: [8, [[0.3, { action: 'walk' }], [5.5, { action: 'stop' }]]],
  run: [8, [[0.3, { action: 'run' }], [5, { action: 'stop' }]]],
  turns: [9, [[0.3, { action: 'walk' }], [3, { action: 'turn', heading: Math.PI / 2 }], [6, { action: 'turn', heading: 0 }]]],
  gaits: [11, [[0.3, { action: 'walk' }], [3, { action: 'run' }], [7, { action: 'walk' }]]],
  up: [9, [[0.3, { action: 'stairs', direction: 'up', riser: 0.17, count: 6 }]]],
  down: [9, [[0.3, { action: 'stairs', direction: 'down', riser: 0.17, count: 6 }]]],
  crouch: [6, [[0.5, { action: 'crouch', depth: 1 }], [3.5, { action: 'stop' }]]],
}
const JOINTS = ['pelvis', 'spine_03', 'head', 'hand_l', 'hand_r', 'calf_l', 'calf_r']
const [names = Object.keys(WHO).join(), whats = 'walk,run,turns,gaits'] = process.argv.slice(2)
for (const name of names.split(',')) {
  const s = someone(WHO[name])
  for (const what of whats.split(',')) {
    for (const kind of ['engine', 'learned'] as const) {
      const [seconds, script] = WHAT[what], m = performer(kind, s, 1)
      let next = 0, slide = 0, sunk = 0, missed = 0, inside = 0, where = '', spent = 0
      const held: Record<string, number[]> = {}, track: number[][] = [], jerk: { by: number; at: number; joint: string } = { by: 0, at: 0, joint: '' }
      let deep = 0
      for (let i = 0; i < seconds * 60; i++) {
        while (next < script.length && script[next][0] <= i / 60 + 1e-9) m.command(script[next++][1])
        const t0 = performance.now(), f: Frame = m.advance(1 / 60)
        spent += performance.now() - t0
        for (const side of ['l', 'r'] as const) {
          const p = sole(s.rig, f.world, side), a = f.world.position[bone(`foot_${side}`)], g = f.feet[side].ankle
          if (f.contact[side]) missed = Math.max(missed, Math.hypot(a[0] - g[0], a[1] - g[1], a[2] - g[2]))
          for (const part of ['heel', 'ball', 'toe'] as const) {
            const q = p[part], over = q[1] - m.ground(q[0], q[2]), key = side + part
            sunk = Math.max(sunk, -over)
            if (!f.contact[side] || over > 0.004) delete held[key]
            else if (!held[key]) held[key] = q
            else slide = Math.max(slide, Math.hypot(q[0] - held[key][0], q[2] - held[key][2]))
          }
        }
        const x = intrusion(s.rig, f)
        if (x.depth > 0.005) deep++
        if (x.depth > inside) (inside = x.depth), (where = x.where)
        track.push(JOINTS.flatMap((j) => f.world.position[bone(j)]))
        const n = track.length
        if (n > 3) JOINTS.forEach((joint, j) => {
          // change of acceleration in one tick, against the weight of the body: what the eye reads as a snap
          const by = Math.hypot(...[0, 1, 2].map((k) => track[n - 1][j * 3 + k] - 3 * track[n - 2][j * 3 + k] + 3 * track[n - 3][j * 3 + k] - track[n - 4][j * 3 + k])) * 3600 / 9.81
          if (by > jerk.by) Object.assign(jerk, { by, at: i / 60, joint })
        })
      }
      const mm = (v: number) => (v * 1000).toFixed(0).padStart(3)
      console.log(`${name.padEnd(6)}${what.padEnd(7)}${kind.padEnd(8)} slide ${mm(slide)} sunk ${mm(sunk)} missed ${mm(missed)} inside ${mm(inside)} mm in ${((deep / track.length) * 100).toFixed(0).padStart(2)} % ${where.padEnd(20)} snap ${jerk.by.toFixed(1).padStart(5)} g ${jerk.joint} at ${jerk.at.toFixed(2)}  ${(spent / track.length).toFixed(2)} ms/tick`)
    }
  }
}
