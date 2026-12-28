/** Rule 7 on stairs, the changes into and out of them included, by the rules of src/motion/rules.ts.
 *  node checks-stairs.ts <body> [learned|engine]      every check first has to catch a version broken on purpose: node checks-stairs.ts broken */
import { bone } from '../../src/body/skeleton.ts'
import type { Command, Frame } from '../../src/motion/mover.ts'
import { failed, judge, type Check, type Posed } from '../../src/motion/rules.ts'
import { FIVE } from '../../src/motion/scenarios.ts'
import { someone, type Someone } from './body.ts'
import { performer, type Moving } from './film.ts'

const up = (riser = 0.17, count = 6): Command => ({ action: 'stairs', direction: 'up', riser, count }), down = (riser = 0.17, count = 6): Command => ({ action: 'stairs', direction: 'down', riser, count })
const SCENES: Record<string, { script: [number, Command][]; parts: Record<string, [number, number]> }> = {
  flight: { script: [[0.3, up()], [9, down()]], parts: { 'stand to stairs up': [0.3, 2.5], 'stairs up': [2.5, 6], 'the top, to a stand': [6, 9], 'stand to stairs down': [9, 11.5], 'stairs down': [11.5, 14], 'the foot, to a stand': [14, 17] } },
  walking: { script: [[0.3, { action: 'walk' }], [3, up()], [10, { action: 'walk' }], [13, down()]], parts: { 'walk to stairs up': [3, 7], 'walks on at the top': [10, 13], 'walk to stairs down': [13, 17] } },
  steep: { script: [[0.3, up(0.2, 4)], [8, down(0.2, 4)]], parts: { 'steps of 20 cm, up': [0.3, 7.5], 'steps of 20 cm, down': [8, 14] } },
  kerb: { script: [[0.3, up(0.14, 1)], [6, down(0.14, 1)]], parts: { 'a kerb, up': [0.3, 5.5], 'a kerb, down': [6, 11] } },
}
const pose = ({ world, angles, contact, feet }: Frame): Posed => structuredClone({ ...world, angles, plan: { l: contact.l ? feet.l.ankle : undefined, r: contact.r ? feet.r.ankle : undefined } })
function play(m: Moving, script: [number, Command][], seconds: number): Posed[] {
  let next = 0
  return Array.from({ length: Math.round(seconds * 60) }, (_, i) => {
    while (next < script.length && script[next][0] <= i / 60 + 1e-9) m.command(script[next++][1])
    return pose(m.advance(1 / 60))
  })
}
const say = (s: Someone, m: Moving, poses: Posed[], [from, to]: [number, number]) => judge(s.rig, poses, { from, to, ground: (x, z) => m.ground(x, z) })

const [who = 'man', kind = 'learned'] = process.argv.slice(2)
if (who === 'broken') {
  const s = someone(FIVE.man), { script } = SCENES.flight, part: [number, number] = [2.5, 14]
  const m = performer('learned', s, 1), good = play(m, script, 14), whole = say(s, m, good, part), i0 = 300
  const value = (all: typeof whole, check: Check) => all.find((x) => x.check === check)?.value ?? 0
  const caught = (name: string, check: Check, poses: Posed[]) => {
    const bad = value(say(s, m, poses, part), check), limit = whole.find((x) => x.check === check)!.limit, was = value(whole, check)
    console.log(bad > limit && bad > was + 1e-6 ? 'caught ' : 'MISSED ', name.padEnd(40), `${check}: ${bad.toFixed(1)}, whole ${was.toFixed(1)}, limit ${limit}`)
  }
  const broken = (change: (p: Posed, i: number) => void) => { const all = structuredClone(good); all.forEach(change); return all }
  const move = (p: Posed, by: number, axis = 1) => p.position.forEach((v) => (v[axis] += by))
  // nothing keeps the foot out of the edges
  const blind = performer('learned', s, 1), gait = (blind as unknown as { walking: { gait: { clearEdges: () => void; mover: { ground: (x: number, z: number) => number } } } }).walking.gait
  gait.clearEdges = () => {}
  gait.mover.ground = () => -1
  caught('a foot that does not see the edges', 'sinks mm', play(blind, script, 14))
  caught('the body 1 cm low', 'sinks mm', broken((p) => move(p, -0.01)))
  caught('a floor that slips by', 'slide mm', broken((p, i) => move(p, i * 0.002, 2)))
  caught('a hand jumps one frame', 'jolt g', broken((p, i) => i === i0 && (p.position[bone('hand_l')][1] += 0.06)))
  caught('an elbow trembles', 'trembles', broken((p, i) => i > i0 && i < i0 + 12 && (p.position[bone('hand_l')][2] += i % 2 ? 0.01 : -0.01)))
  caught('a pose played twice', 'same pose twice', good.map((p, i) => (i === i0 ? good[i0 - 1] : p)))
  caught('the foot 2 cm from its place', 'leaves its place mm', broken((p, i) => i > i0 && i < i0 + 30 && (['l', 'r'] as const).forEach((k) => (p.position[bone(`foot_${k}`)][2] += 0.02))))
  caught('a knee bends forwards', 'knee forwards deg', broken((p, i) => i === i0 && (p.position[bone('calf_l')][2] -= 0.35)))
} else {
  const s = someone(FIVE[who as keyof typeof FIVE])
  for (const { script, parts } of Object.values(SCENES)) {
    const m = performer(kind as 'learned', s, 1), poses = play(m, script, Math.max(...Object.values(parts).map((x) => x[1])))
    for (const [name, part] of Object.entries(parts)) {
      const all = say(s, m, poses, part), of = (c: Check) => all.find((x) => x.check === c)?.value ?? 0
      console.log(who.padEnd(6), name.padEnd(22), `slide ${of('slide mm').toFixed(1)} | sinks ${of('sinks mm').toFixed(1)} | jolt ${of('jolt g').toFixed(0)} | trembles ${of('trembles')}`, '|', failed(all).map((f) => `FAILS ${f.check} ${f.value.toFixed(1)} (${f.at})`).join(', ') || 'ok')
    }
  }
}
