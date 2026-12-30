/** The body of somebody with a box is changed only once the box is on the floor. */
import { expect, test } from 'vitest'
import { box, settled, somebody, steps, takes, follows, changed } from './testing-box.ts'

test('somebody with a box keeps their body and the box until it is on the floor, and only then has the new one', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some
  takes(some)
  const old = ana.person, [body] = ana.object.children, { is, ready } = changed(some, 95)
  await ready()
  steps(all, 3, follows(some))
  await settled()
  expect(ana.person).toBe(old)
  expect(ana.object.children[0]).toBe(body)
  expect(is.over).toBe(false)
  const down = ana.do('put')
  let last: readonly number[] = [], had = true
  for (let i = 0; i < 1500 && ana.person === old; i++) {
    const at = ana.at
    all.step(1 / 60)
    if (ana.has) { last = ana.has.at; expect(ana.person).toBe(old) }
    had = !!ana.has
    expect(Math.hypot(...ana.at.map((v, k) => v - at[k]))).toBeLessThan(0.02)
  }
  await settled()
  expect(had).toBe(false)
  expect(last[1]).toBeCloseTo(0.14, 2)
  await expect(down.done).resolves.toBe('done')
  expect(is.over).toBe(true)
  expect(ana.person).not.toBe(old)
  expect(ana.object.children).toHaveLength(1)
  // and they go on in it
  takes(some)
  all.dispose()
})

test('a box taken while the new body is being made is not lost, nor one that is taken again as soon as it is down', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some, old = ana.person, { is, ready } = changed(some, 95)
  takes(some)
  await ready()
  steps(all, 1, follows(some))
  await settled()
  expect(ana.person).toBe(old)
  expect(is.over).toBe(false)
  const down = ana.do('put'), again = down.done.then(() => ana.do('take', { thing: box }))
  for (let i = 0; i < 900 && down.status === 'running'; i++) { all.step(1 / 60); await Promise.resolve() }
  expect(down.status).toBe('done')
  const job = await again
  expect(ana.person).not.toBe(old)
  for (let i = 0; i < 1500 && job.status === 'running'; i++) all.step(1 / 60)
  await settled()
  expect(job.status).toBe('done')
  expect(ana.has?.thing).toBe(box)
  expect(is.over).toBe(true)
  all.dispose()
})
