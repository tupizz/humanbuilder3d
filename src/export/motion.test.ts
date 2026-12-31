import { expect, test } from 'vitest'
import { createCharacter, personOf } from '../character/character.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { forward } from '../body/pose.ts'
import { restJoints } from '../body/rig.ts'
import { measure } from '../person/measure.ts'
import { boneMaps } from './maps.ts'
import { allowed } from './data.ts'
import { requested } from './licences.ts'
import { motions } from './motion.ts'

const who = createCharacter({ person: { seed: 41, sex: 'female' } })

test('the entire walk is possible with only gait.json, even at the limits', async () => {
  const person = personOf(who), m = measure(person)
  for (const speed of [0.2, 2.5]) {
    const opened: string[] = []
    const [clip] = await motions(person, m, requested(await allowed(), { name: 'walk', speed }, []), async name => {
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

