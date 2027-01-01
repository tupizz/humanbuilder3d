import { expect, test } from 'vitest'
import { compare } from '../../tools/clothes/cadence.ts'
import { models, panel } from '../../tools/clothes/steps.ts'
import { createCharacter } from '../character/character.ts'
import { LONG, SHORT } from '../character/lists.ts'
import { unseen } from '../three/testing.ts'
import type { OnStage } from '../viewer/person/figure.ts'

test('the same bend fits at the same time, including frames of unequal length', async () => {
  for (const { rate, mm, when, pelvis } of await compare(7, 'both', ['crouch'], 90)) {
    expect(pelvis).toBeLessThan(0.01)
    expect.soft(mm, rate + ' at tick ' + when).toBeLessThanOrEqual(10)
  }
}, 120_000)

test.each(['short', 'long', 'both'] as const)('a pause in view follows the bend, unlike a cut to %s', async (cut) => {
  const people = await unseen()
  try {
    await people.bring('crouch')
    async function arrive(path: 'cut' | 'hidden' | 'pause' | 'continuous') {
      const human = await people.add(createCharacter({ person: models[0], clothes: {
        top: cut === 'short' ? {} : { piece: LONG }, bottom: cut === 'long' ? {} : { piece: SHORT },
      } }))
      await human.ready
      people.step(0)
      human.do('crouch', { depth: 1 })
      if (path === 'cut') people.step(55 / 60)
      else {
        for (let t = 0; t < 50; t++) people.step(1 / 60)
        if (path === 'hidden') {
          human.object.visible = false
          for (let t = 0; t < 4; t++) people.step(1 / 60)
          human.object.visible = true
          people.step(1 / 60)
        } else if (path === 'pause') people.step(5 / 60)
        else for (let t = 0; t < 5; t++) people.step(1 / 60)
      }
      const { positions, vertices } = panel(human)
      const { built } = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[human.person.seed]
      const { shirt, hips } = built.outfit!
      people.remove(human)
      return positions.filter((_, i) => shirt.positions[3 * vertices[Math.floor(i / 3)] + 1] < hips + 0.2)
    }
    for (const path of ['hidden', 'pause'] as const) {
      const now = await arrive(path), reference = await arrive(path === 'hidden' ? 'cut' : 'continuous')
      let peak = 0
      for (let i = 0; i < now.length; i += 3) {
        peak = Math.max(peak, Math.hypot(now[i] - reference[i], now[i + 1] - reference[i + 1], now[i + 2] - reference[i + 2]))
      }
      expect.soft(peak * 1000, path).toBeLessThan(1)
    }
  } finally { people.dispose() }
}, 120_000)
