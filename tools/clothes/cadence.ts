/** Compare the actual skinned front and sides on every displayed frame
 * with the same instant at 60 Hz. Run with node tools/clothes/cadence.ts
 * <seed> <plain|short|long|both> [crouch|box|up|down|run ...]. */
import { createCharacter } from '../../src/character/character.ts'
import * as pieces from '../../src/character/lists.ts'
import { unseen } from '../../src/three/testing.ts'
import type { People, Human } from '../../src/three/people.ts'
import { box, models, panel, type Combination } from './steps.ts'

export const scenes = ['crouch', 'box', 'up', 'down', 'run'] as const
export type Scene = typeof scenes[number]
export const cadences = { '60': [1], '30': [2], '20': [3], '10': [6], pause: [15], irregular: [1, 2, 3] }
export type Rate = keyof typeof cadences

export async function play(people: People, seed: number, cut: Combination, scene: Scene, rate: Rate,
  frame: (human: Human, tick: number) => void, end?: number) {
  const person = models.find(p => p.seed === seed)!
  const options = cut === 'plain' ? {} : { clothes: { pieces: createCharacter({ person, clothes: {
    top: cut === 'short' ? {} : { piece: pieces.LONG }, bottom: cut === 'long' ? {} : { piece: pieces.SHORT },
  } }).clothes } }
  const human = await people.add(person, options)
  try {
    await human.ready
    people.step(0)
    frame(human, 0)
    // Give each job time to finish. Issue each command on an instant
    // shared by all clocks, even when the job finished between pictures.
    const lengths = { box: 612, up: 348, down: 348, run: 270, crouch: 270 }
    let job = scene === 'crouch' ? human.do('crouch', { depth: 1 }) : scene === 'run' ? human.do('run') :
      scene === 'box' ? human.do('take', { thing: box }) : human.do('stairs', { count: 4, direction: scene })
    const advance = cadences[rate]
    for (let t = 0, i = 0; t < (end ?? lengths[scene]); i++) {
      if (t === 150 && (scene === 'run' || scene === 'crouch')) human.stop()
      if (t === 312 && scene === 'box') {
        if (job.status !== 'done') throw new Error('Pickup ' + job.status)
        job = human.do('put')
      }
      const n = rate === 'pause' && t !== 30 ? 1 : advance[i % advance.length]
      people.step(n / 60)
      t += n
      frame(human, t)
    }
    if (!end && scene !== 'run' && scene !== 'crouch' && job.status !== 'done') throw new Error(scene + ' ' + job.status)
  } finally { people.remove(human) }
}

export async function compare(seed: number, cut: Combination, which: readonly Scene[], end?: number,
  contact?: (human: Human, tick: number, scene: Scene, rate: '30' | '20') => void) {
  const people = await unseen(), rows = []
  try {
    await people.bring('crouch')
    await people.bring('stairs')
    for (const scene of which) {
      const samples: Float32Array[] = [], roots: ReturnType<typeof panel>['origin'][] = []
      for (const rate of ['60', '30', '20', '10', 'pause', 'irregular'] as const) {
        let peak = 0, when = 0, vertex = 0, pelvis = 0, frames = 0
        let shirt: ReturnType<typeof panel>
        await play(people, seed, cut, scene, rate, (human, tick) => {
          if (rate === '30' || rate === '20') contact?.(human, tick, scene, rate)
          if (!tick) { shirt = panel(human); return }
          shirt.measure()
          const { positions: p, origin } = shirt
          if (rate === '60') {
            samples[tick] = p.slice()
            roots[tick] = origin.clone()
            return
          }
          const q = samples[tick]
          frames++
          pelvis = Math.max(pelvis, 1000 * roots[tick].distanceTo(origin))
          for (let i = 0; i < p.length; i += 3) {
            const d = (p[i] - q[i]) ** 2 + (p[i + 1] - q[i + 1]) ** 2 + (p[i + 2] - q[i + 2]) ** 2
            if (!Number.isFinite(d)) throw new Error('Non-finite comparison')
            if (d > peak) { peak = d; when = tick; vertex = shirt.vertices[i / 3] }
          }
        }, end)
        if (rate === '60') continue
        const row = { seed, cut, scene, rate, frames, mm: 1000 * Math.sqrt(peak), when, vertex, pelvis }
        rows.push(row)
        if (import.meta.main) console.log(Object.values(row).join(','))
      }
    }
    return rows
  } finally { people.dispose() }
}

if (import.meta.main) {
  const [id, cut, ...actions] = process.argv.slice(2)
  await compare(Number(id), cut as Combination, actions.length ? actions as Scene[] : scenes)
}
