/** Several changes one after the other, and changes that need not wait. */
import { expect, test } from 'vitest'
import { weigh } from '../index.ts'
import { soon, somebody, steps, takes, follows, changed } from './testing-box.ts'

test('of several changes that wait for the box only the last shows, and all of them end', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some
  takes(some)
  const seen = new Set<unknown>([ana.person]), first = changed(some, 95)
  await first.ready()
  const second = changed(some, 50)
  await second.ready()
  steps(all, 0.5, follows(some))
  expect(seen).toContain(ana.person)
  ana.do('put')
  steps(all, 15, () => seen.add(ana.person))
  await Promise.all([first.end, second.end])
  seen.add(ana.person)
  expect(seen.size).toBe(2)
  expect(weigh(ana.person)).toBeLessThan(60)
  all.dispose()
})

test('somebody with empty hands is changed at once, and somebody removed with a box ends the wait', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some, old = ana.person
  await all.change(ana, { weight: 80 })
  expect(ana.person).not.toBe(old)
  takes(some)
  const now = ana.person, { end, ready } = changed(some, 60)
  await ready()
  all.remove(ana)
  expect(await soon(end)).toBe('came')
  expect(ana.person).toBe(now)
  expect(ana.object.children).toHaveLength(0)
  all.dispose()
})
