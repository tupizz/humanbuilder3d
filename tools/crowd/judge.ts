/** Holds the clips of people against the rules of the near engine, as a game plays them: `node tools/crowd/judge.ts 1,14 [30]`, places in the street. */
import { BONES, PARENTS } from '../../src/body/skeleton.ts'
import type { Frame } from '../../src/crowd/format.ts'
import { FAR_BONES } from '../../src/crowd/skeleton.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { mixed, moves, type Made } from './moves.ts'
import { near, type Near } from './near.ts'
import { STREET } from './street.ts'

const from = (path: string) => import(new URL(path, `file://${process.env.CROWD_ENGINE}/`).href)
const { judge, FASTEST } = await from('src/motion/rules.ts'), { createRig } = await from('src/motion/solver.ts')
void FASTEST
const FPS = 60, index = BONES.map((_, b) => { let i = b; while (!FAR_BONES.includes(BONES[i])) i = PARENTS[i]; return FAR_BONES.indexOf(BONES[i]) })

/** Where a clip is after `t` seconds, with the ground it covered. */
export function playing(c: Made, when: number): Frame {
  const t = Math.max(0, when)
  const n = c.frames, turns = c.loops ? Math.floor(t / (c.seconds || 1) + 1e-9) : 0, u = c.seconds ? (c.loops ? Math.max(0, t / c.seconds - turns) * n : Math.min(n - 1, (t / c.seconds) * (n - 1))) : 0, i = Math.min(n - 1, Math.floor(u)), w = u - i
  const f = mixed(c.list[i], c.list[c.loops ? (i + 1) % n : Math.min(n - 1, i + 1)], w), way = c.gone ? c.gone[i] + (c.gone[Math.min(n - 1, i + 1)] - c.gone[i]) * w : (turns + u / n) * c.metres, up = ((c.rise ?? 0) * (turns * n + u)) / n
  return { turn: f.turn, place: f.place.map(([x, y, z]) => [x, y + up, z + way] as Vec3) }
}
/** Clips one after the other, each loop for so many turns. */
export function row(list: [Made, number][]): Frame[] {
  const out: Frame[] = []
  let t = 0, begin = 0, way = 0, up = 0
  for (const [c, turns] of list) {
    const long = c.seconds * turns
    for (; t < begin + long - 1e-9; t += 1 / FPS) { const f = playing(c, t - begin); out.push({ turn: f.turn, place: f.place.map(([x, y, z]) => [x, y + up, z + way] as Vec3) }) }
    begin += long; way += c.metres * turns; up += (c.rise ?? 0) * turns
  }
  return out
}
const posed = (f: Frame) => ({ position: index.map((i) => f.place[i]), rotation: index.map((i) => f.turn[i]) })

export function judged(who: Near, made: Made[]) {
  const rig = createRig(who.whole.measures), of = (name: string) => made.find((m) => m.name === name)!, out: { name: string; findings: { check: string; value: number; limit: number; at: string }[] }[] = []
  const see = (name: string, list: [string, number][], like?: string) => out.push({ name, findings: judge(rig, row(list.map(([n, k]) => [of(n), k])).map(posed), { fps: FPS, like }) })
  see('stand', [['stand', 2]])
  for (const n of ['walk-slow', 'walk', 'walk-fast']) see(n, [[n, 4]], 'walk')
  see('run', [['run', 5]], 'run')
  for (const n of ['start-left', 'start-right']) see(n, [['stand', 1], [n, 1], ['walk', 2]], 'walk')
  see('stop', [['walk', 2], ['stop', 1], ['stand', 1]], 'walk')
  see('stop-run', [['run', 3], ['stop-run', 1], ['stand', 1]], 'run')
  for (const n of ['stairs-up', 'stairs-down']) {
    const c = of(n), tread = c.metres / 2, ground = (_: number, z: number) => (c.rise! / 2) * Math.floor((z - c.edge!) / tread + 1e-6)
    out.push({ name: n, findings: judge(rig, row([[c, 4]]).map(posed), { fps: FPS, ground }) })
  }
  see('crouch', [['stand', 1], ['crouch-down', 1], ['crouch', 1], ['crouch-up', 1], ['stand', 1]])
  see('lift', [['stand', 1], ['lift', 1]])
  see('put-down', [['put-down', 1], ['stand', 1]])
  return out
}
if (import.meta.main) {
  const [list = '1', rate = '30'] = process.argv.slice(2)
  for (const i of list.split(',')) {
    const who = near(STREET[+i]), t0 = performance.now(), made = moves(who, +rate), frames = made.reduce((s, m) => s + m.frames, 0)
    console.log(`person ${i}: ${made.length} clips, ${frames} frames, ${frames * 14 * FAR_BONES.length} bytes, ${(performance.now() - t0).toFixed(0)} ms`)
    console.log(made.map((m) => `${m.name} ${m.frames}f ${m.seconds}s ${m.metres}m${m.rise ? ` ${m.rise}m up` : ''}`).join('; '))
    for (const { name, findings } of judged(who, made)) console.log(' ', name.padEnd(12), findings.map((f) => `${f.value > f.limit ? '** ' : ''}${f.check} ${f.value.toFixed(1)}${f.value > f.limit ? ` (${f.limit}) at ${f.at}` : ''}`).join(', '))
  }
}
