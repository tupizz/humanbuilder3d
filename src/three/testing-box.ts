/** Somebody made by the real workers who has a box, and what is asked of them meanwhile. */
import { expect } from 'vitest'
import { threaded, unseen, type Made } from './testing.ts'

export const soon = <T>(what: Promise<T>, ms = 30_000) => Promise.race([what.then(() => 'came', (why: Error) => why.message), new Promise<string>((no) => setTimeout(() => no('never settled'), ms))])

/*
 * What could go wrong when a body is changed while its owner has something: the box is gone with the old body, or jumps; the new body comes while the box is still in the air;
 * the promise ends before anything changed, or never; somebody who takes a box while their new body is being made loses it; setting it down counts as broken off, or the change
 * takes the box away from whoever takes it again at once; of several changes an older one shows; somebody who is removed meanwhile comes back or keeps the promise waiting.
 */
export const box = { size: [0.34, 0.28, 0.28], mass: 8 } as const, settled = () => new Promise((r) => setTimeout(r, 60))
export async function somebody() {
  const made: Made[] = [], all = await unseen({ worker: threaded(made) })
  await all.bring('crouch')
  return { made, all, ana: await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [2, 0, 1], facing: 1 }) }
}
export type Somebody = Awaited<ReturnType<typeof somebody>>
export const steps = (all: Somebody['all'], seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 60; i++) { all.step(1 / 60); each?.() } }
export const takes = ({ all, ana }: Somebody) => { const job = ana.do('take', { thing: box }); for (let i = 0; i < 1500 && job.status === 'running'; i++) all.step(1 / 60); expect(job.status).toBe('done') }
/** Sees to it that something never jumps from one picture to the next. */
export const follows = ({ ana }: Somebody) => { let was: readonly number[] | undefined; return () => { const { has } = ana; expect(has?.thing).toBe(box); if (was) expect(Math.hypot(...has!.at.map((v, k) => v - was![k]))).toBeLessThan(0.02); was = has!.at } }
/** of how many people the workers have said how their clothes hang */
export const hung = ({ made }: Somebody) => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'hung').length, 0)
/** Asks for another weight; `ready` waits until the workers have made that body and its clothes. */
export const changed = (some: Somebody, weight: number) => {
  const { all, ana } = some, is = { over: false }, count = () => hung(some), before = count(), end = all.change(ana, { weight }).then(() => void (is.over = true))
  return { is, end, ready: async () => { while (count() === before) await new Promise((next) => setTimeout(next, 5)); await settled() } }
}
