import { expect, test } from 'vitest'
import { figure } from '../preview/subjects/learned.ts'
import { known, mobile, record } from '../../src/motion/analyse.ts'
import { Known } from '../../src/motion/real/known.ts'
import { createRig } from '../../src/motion/solver.ts'
import { sample } from './check.ts'
import { sensor } from './clothing.ts'

test.each([[1, 3.5, 0.25, 4.8], [23, 4.5, 0.2, 6]])('fingers clear the hip and both garments on body %i', (index, speed, start, contact) => {
  const p = sample[index], body = figure(p), check = sensor(body)
  const film = record(createRig(body.measures), p, [{ at: start, command: { action: 'run', speed } }], contact + 0.2, 60, mobile(Known.running(known.curves)))
  for (let i = Math.round((contact - 0.2) * 60); i < film.length; i++) {
    for (const depth of check(film[i].frame.world)) expect(depth, 'tick ' + i).toEqual({ skin: 0, shirt: 0, trousers: 0 })
  }
}, 30000)
