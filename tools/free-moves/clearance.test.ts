import { expect, test } from 'vitest'
import { figure } from '../preview/subjects/learned.ts'
import { here } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'
import { sensor } from './clothing.ts'

test.each([[13, 0, 96], [0, 18, 114], [8, 2, 34]])('the talking hands and the free hand of a walker clear clothes on body %i', (index, n, tick) => {
  const p = sample[index], body = figure(p), check = sensor(body)
  const one = move(createRig(body.measures), p, here)
  for (let i = 0; i <= tick + 5; i++) {
    if (i === 12 + n * 3) one.command(index === 13 ? { action: 'talk' } : { action: 'wave', side: 'r', speed: 1.31 })
    const frame = one.advance(1 / 60, { breath: { depth: 1, phase: (i / 240 + index / 24) % 1 } })
    if (i >= tick - 5) for (const depths of check(frame.world)) expect(depths, 'tick ' + i).toEqual({ skin: 0, shirt: 0, trousers: 0 })
  }
}, 30000)

test.each([[4, 8, 160], [5, 4, 476]])('the lowering wrist clears the hem on body %i', (index, n, tick) => {
  const p = sample[index], body = figure(p), check = sensor(body)
  const one = move(createRig(body.measures), p, here)
  for (let i = 0; i <= tick + 5; i++) {
    if (i === 12 + n * 3) one.command(index === 4 ? { action: 'wave', width: 0 } : { action: 'wave', speed: 1.31 })
    if (i === 346) one.command({ action: 'stop' })
    const frame = one.advance(1 / 60, { breath: { depth: 1, phase: (i / 240 + index / 24) % 1 } })
    if (i >= tick - 5) for (const depths of check(frame.world)) expect(depths, 'tick ' + i).toEqual({ skin: 0, shirt: 0, trousers: 0 })
  }
}, 30000)

test('a tall person with narrow shoulders clears the trouser leg after the arms have settled', () => {
  const index = 16, p = sample[index], body = figure(p), check = sensor(body)
  const one = move(createRig(body.measures), p, here)
  for (let i = 0; i < 434; i++) {
    if (i === 63) one.command({ action: 'talk' })
    if (i === 348) one.command({ action: 'stop' })
    const frame = one.advance(1 / 60, { breath: { depth: 1, phase: (i / 240 + index / 24) % 1 } })
    if (i >= 389) for (const depths of check(frame.world)) expect(depths, 'tick ' + i).toEqual({ skin: 0, shirt: 0, trousers: 0 })
  }
}, 30000)

test('a resting hand beside a turning chest clears the trousers on a broad hip', () => {
  const index = 11, p = sample[index], body = figure(p), check = sensor(body)
  const one = move(createRig(body.measures), p, here)
  for (let i = 0; i <= 240; i++) {
    if (i === 39) one.command({ action: 'talk' })
    const frame = one.advance(1 / 60, { breath: { depth: 1, phase: (i / 240 + index / 24) % 1 } })
    if (i >= 190) for (const depths of check(frame.world)) expect(depths, 'tick ' + i).toEqual({ skin: 0, shirt: 0, trousers: 0 })
  }
}, 30000)
