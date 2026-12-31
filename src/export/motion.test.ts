import { expect, test } from 'vitest'
import { createCharacter, personOf } from '../character/character.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { forward } from '../body/pose.ts'
import { restJoints } from '../body/rig.ts'
import { sole } from '../motion/feet.ts'
import { createRig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { boneMaps } from './maps.ts'
import { allowed, curve } from './data.ts'
import { requested } from './licences.ts'
import { motions } from './motion.ts'

const who = createCharacter({ person: { seed: 41, sex: 'female' } })

test('the entire walk is possible with only gait.json, even at the limits', async () => {
  const person = personOf(who), m = measure(person)
  for (const speed of [0.2, 2.5]) {
    const opened: string[] = []
    const [clip] = await motions(person, m, requested(await allowed(), { name: 'walk', speed }, []).selections, async name => {
      opened.push(name)
      if (name !== 'gait.json') throw new Error(name)
      const { readFile } = await import('node:fs/promises')
      return JSON.parse(await readFile(new URL('../motion/real/data/gait.json', import.meta.url), 'utf8'))
    })
    expect(opened).toEqual(['gait.json'])
    expect(clip.metres).toBeGreaterThan(0)
    expect(clip.poses.at(-1)).toEqual(clip.poses[0])
    const feet = clip.poses.map(p => {
      const { position } = forward(restJoints(m), p)
      return position[bone('foot_l')][2] - position[bone('foot_r')][2]
    })
    expect(Math.max(...feet)).toBeGreaterThan(0.04)
    expect(Math.min(...feet)).toBeLessThan(-0.04)
  }
})

test('the fastest requested walk keeps a foot on the ground throughout the saved stride', async () => {
  for (const height of [1.45, 1.65, 1.78, 2.08]) {
    const person = personOf(createCharacter({ person: { seed: 41, height, sex: height < 1.78 ? 'female' : 'male' } }))
    const m = measure(person), rig = createRig(m)
    const [clip] = await motions(person, m, requested(await allowed(), { name: 'walk', speed: 2.5 }, []).selections, curve)
    // Check the closed loop itself, including the corrected frames at the seam.
    const heights = clip.poses.map(p => {
      const world = forward(rig.rest, p)
      const low = (side: 'l' | 'r') => Math.min(...Object.values(sole(rig, world, side)).map(point => point[1]))
      return Math.min(low('l'), low('r')) * 1000
    })
    expect.soft(Math.max(...heights.map(Math.abs)), height + ' m, support error in mm').toBeLessThan(1)
  }
}, 30_000)

test('target slots name bones that actually exist', () => {
  const maps = boneMaps()
  expect(Object.keys(maps).sort()).toEqual(['blender', 'godot', 'unity', 'unreal'])
  expect(maps.godot).toMatchObject({ Hips: 'pelvis', LeftUpperLeg: 'thigh_l', RightHand: 'hand_r', LeftThumbMetacarpal: 'thumb_01_l' })
  expect(maps.unity).toMatchObject({ LeftLittleDistal: 'pinky_03_l', RightToes: 'ball_r' })
  expect(maps.unreal).toMatchObject({ upperarm_l: 'upperarm_l', pelvis: 'pelvis' })
  expect(Object.values(maps.blender)).toEqual(BONES)
  for (const map of Object.values(maps)) {
    expect(new Set(Object.values(map)).size).toBeGreaterThanOrEqual(50)
    expect(Object.values(map).every(n => BONES.includes(n))).toBe(true)
  }
})

test('closing the loop preserves ground speed through the right foot roll', async () => {
  const { cc0Walk } = await import('../motion/moves.ts')
  const { RATE } = await import('./motion.ts')
  const gait = await curve('gait.json')
  for (const [seed, height, speed] of [[41, 1.65, 1.2], [7, 2.05, 1.4], [9, 1.45, 1.4], [41, 1.65, 2.5]]) {
    const person = personOf(createCharacter({ person: { seed, height, sex: seed === 7 ? 'male' : 'female' } }))
    const m = measure(person), rest = restJoints(m), toe = bone('ball_r')
    const original = cc0Walk(createRig(m), person, gait, speed)
    const ground: number[] = [], stance: boolean[] = []
    let down = false
    for (let i = 0; i < 14 * RATE; i++) {
      const frame = original.advance(1 / RATE), start = frame.contact.l && !down
      down = frame.contact.l
      if (i >= 4 * RATE && (start || ground.length)) {
        stance.push(frame.contact.r)
        ground.push(forward(rest, frame.pose).position[toe][2])
        if (start && ground.length > 1) break
      }
    }
    const [clip] = await motions(person, m, requested(await allowed(), { name: 'walk', speed }, []).selections, curve)
    const saved = clip.poses.map((pose, i) => forward(rest, pose).position[toe][2] + clip.metres * i / (clip.poses.length - 1))
    expect(saved).toHaveLength(ground.length)
    // At high speeds the foot lifts before the end of the stride. Compare the two peaks during contact.
    const speeds = (z: number[]) => z.slice(1).map((v, i) => stance[i] && stance[i + 1] ? (v - z[i]) * RATE : 0).slice(-11)
    const raw = speeds(ground), exported = speeds(saved)
    const peak = (v: number[]) => Math.max(...v.map(Math.abs))
    expect(peak(exported), height + ' m at ' + speed + ' m/s').toBeLessThan(peak(raw) + 0.15)
    if (speed < 2) expect(peak(exported.map((v, i) => v - raw[i]))).toBeLessThan(0.1)
  }
}, 30_000)
