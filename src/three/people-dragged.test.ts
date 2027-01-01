/** The clothes of somebody who follows a finger: in every picture they are as smooth as those they would really wear. */
import type { Mesh } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { clothesOf, createCharacter, weigh } from '../index.ts'
import type { Human } from './people.ts'
import { threaded, unseen, type Made } from './testing.ts'

test('the body follows a weight drag while a different cut is on the way', { timeout: 120_000 }, async () => {
  const workers: Made[] = [], people = await unseen({ worker: threaded(workers), hold: true })
  try {
    const human = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
    people.hold(human)
    await human.ready
    const outfit = clothesOf(createCharacter({ person: human.person, clothes: { top: { piece: 'turtleneck' } } }))
    const shown = new Set<number>(), changes: Promise<void>[] = []
    for (let i = 0; i <= 60; i++) {
      changes.push(people.change(human, { weight: 65 + i / 2 }, outfit))
      await new Promise(resolve => setTimeout(resolve, 40))
      if (human.shown !== human.person) shown.add(Math.round(weigh(human.shown) * 2))
    }
    await Promise.all(changes)
    expect(shown.size, 'distinct approximate weights during 61 inputs').toBeGreaterThan(3)
    expect(human.shown).toBe(human.person)
    expect(weigh(human.person)).toBeCloseTo(95, 1)
    expect(human.character.clothes.top.piece).toBe('turtleneck')
  } finally { people.dispose() }
})

/** How sharply the clothes that are drawn bend from one triangle to the next, degrees: what the sharpest twentieth of all edges has at least. Cloth that is pressed together has about twice of what lies. */
function sharp({ object }: Human): number {
  const all: number[] = []
  object.traverse((o) => {
    const g = (o as Mesh).geometry
    if (!g?.hasAttribute('rest') || !g.hasAttribute('cut')) return
    const p = g.getAttribute('position').array, cut = g.getAttribute('cut'), index = g.getIndex()!.array.slice(g.drawRange.start, g.drawRange.start + Math.min(g.drawRange.count, g.getIndex()!.count)), beside = new Map<number, number[]>()
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.subarray(i, i + 3)
      // the hems that are turned in cannot be seen
      if (!cut.getZ(a) || !cut.getZ(b) || !cut.getZ(c)) continue
      const [ux, uy, uz, vx, vy, vz] = [b, c].flatMap((v) => [0, 1, 2].map((k) => p[v * 3 + k] - p[a * 3 + k])), n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1
      for (const [from, to] of [[a, b], [b, c], [c, a]]) {
        const other = beside.get(to * 1e5 + from)
        if (other) all.push((Math.acos(Math.min(1, Math.max(-1, n.reduce((sum, x, k) => sum + (x / l) * other[k], 0)))) * 180) / Math.PI)
        beside.set(from * 1e5 + to, n.map((x) => x / l))
      }
    }
  })
  return all.sort((a, b) => a - b)[Math.floor(all.length * 0.95)]
}

/*
 * What could go wrong while a finger goes from heavy to light: the clothes only go along with the skin and are pressed together, because nobody has made any for this person yet, because
 * those that were made are thrown away with every new body, or because another height or age counts as somebody else; or nobody answers the finger at all, which would be smooth as well.
 */
test('clothes stay smooth from heavy to light, as soon as somebody is held, right after another height and another age, and on somebody else', { timeout: 300_000 }, async () => {
  const all = await unseen({ worker: threaded() }), ana = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 100 })
  all.hold(ana)
  /** goes to a weight as a finger does, and says how many pictures showed about them, and how sharp the clothes were in the worst, when the exact body came and when it had learnt to move, against the exact ones */
  const drag = async (to: number) => {
    const from = weigh(ana.person), worst: number[] = []
    let about = 0
    let end!: Promise<void>, over = false
    for (let i = 1; !over; i++) {
      if (i <= 20) (end = all.change(ana, { weight: from + ((to - from) * i) / 20 })), i === 20 && void end.then(() => (over = true))
      all.step(1 / 30)
      if (ana.shown !== ana.person) about++, worst.push(sharp(ana))
      await new Promise((next) => setTimeout(next, 33))
    }
    // what they really wear is seen on somebody who came as they are now, and never followed anybody
    const same = await all.add(ana.person)
    all.step(0)
    const exact = sharp(same)
    all.remove(same)
    worst.push(sharp(ana))
    await ana.ready
    all.step(1 / 30)
    return { about, sharp: Math.max(sharp(ana), ...worst) / exact }
  }
  expect((await drag(52)).sharp, 'at once').toBeLessThan(1.25)
  await all.change(ana, { weight: 100 })
  for (const what of [{ height: 1.8 }, { age: 70 }]) {
    await all.change(ana, what)
    const { about, sharp } = await drag(60)
    expect(about, `after ${JSON.stringify(what)}`).toBeGreaterThan(3)
    expect(sharp, `after ${JSON.stringify(what)}`).toBeLessThan(1.25)
    await all.change(ana, { weight: 105 })
  }
  await all.change(ana, { ...ana.person, seed: 8 })
  expect((await drag(60)).sharp, 'somebody else').toBeLessThan(1.25)
  // and by then they answer the finger as well
  await all.change(ana, { weight: 95 })
  const again = await drag(60)
  expect(again.about, 'somebody else, soon after').toBeGreaterThan(3)
  expect(again.sharp, 'somebody else, soon after').toBeLessThan(1.25)
  all.dispose()
})

/*
 * What could go wrong: the finger gets no answer before the light and the heavy clothes are there, which takes a second; or the clothes are pressed together until then, or are those of the one before; or they are
 * elsewhere in one picture once those are there; or they stay too wide, because the finger rests and nobody asks again.
 */
test('somebody new answers at once, and clothes become right by and by while the finger rests', { timeout: 200_000 }, async () => {
  const workers: Made[] = [], all = await unseen({ worker: threaded(workers) }), ana = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 100 }), first = ana.person, ends = () => workers.flatMap(({ said }) => said).filter(({ what }) => what === 'ends').length
  const lay = () => { const places: Float32Array[] = []; ana.object.traverse((o) => { const g = (o as Mesh).geometry; if (g?.hasAttribute('rest') && g.hasAttribute('cut')) places.push((g.getAttribute('position').array as Float32Array).slice()) }); return places }
  /** how far the twentieth of the cloth that is furthest apart is, millimeters */
  const apart = (a: Float32Array[], b: Float32Array[]) => { const all = a.flatMap((p, g) => Array.from({ length: p.length / 3 }, (_, v) => 1000 * Math.hypot(p[v * 3] - b[g][v * 3], p[v * 3 + 1] - b[g][v * 3 + 1], p[v * 3 + 2] - b[g][v * 3 + 2]))); return all.sort((a, b) => a - b)[Math.floor(all.length * 0.95)] }
  all.hold(ana)
  while (!ends()) await new Promise((next) => setTimeout(next, 20))
  for (const [seed, what] of [[8, { height: 1.8 }], [9, { age: 70 }], [10, { weight: 52 }]] as const) {
    const how = JSON.stringify(what)
    await all.change(ana, { ...first, seed })
    const before = ends()
    let over = false, early = false, last: Float32Array[] | undefined, step = 0, worst = 0
    const end = all.change(ana, what).then(() => (over = true))
    while (!over) {
      all.step(1 / 60)
      if (ana.shown !== ana.person) {
        early ||= ends() === before
        const now = lay()
        // the first of them has another body
        if (last) step = Math.max(step, apart(now, last))
        last = now
        worst = Math.max(worst, sharp(ana))
      }
      await new Promise((next) => setTimeout(next, 8))
    }
    await end
    expect(early, `${how} before the ends`).toBe(true)
    expect(ends(), `${how}: the ends come first`).toBeGreaterThan(before)
    expect(worst / sharp(ana), how).toBeLessThan(1.25)
    expect(step, `${how}: millimeters in one picture`).toBeLessThan(20)
    expect(apart(lay(), last!), `${how}: millimeters from the last guess to what they wear`).toBeLessThan(25)
  }
  all.dispose()
})

// Delay only delivery. A preview for trousers can arrive after shorts have
// replaced them, with a new weight request already waiting for a preview.
test('a late preview cannot put trouser vertices into shorts', { timeout: 240_000 }, async () => {
  const workers: Made[] = [], people = await unseen({ worker: threaded(workers), hold: true })
  try {
    const human = await people.add({ seed: 7 })
    await human.ready
    people.hold(human)
    const holder = () => workers.find(w => w.said.some(m => m.what === 'holds'))
    await vi.waitFor(() => expect(holder()).toBeDefined(), { timeout: 30_000 })
    const { worker } = holder()!, receive = worker.onmessage!
    let release!: () => void
    const sent = new Promise<void>(resolve => {
      worker.onmessage = event => {
        if (!('near' in event.data)) return receive.call(worker, event)
        worker.onmessage = receive
        release = () => receive.call(worker, event)
        resolve()
      }
    })
    const kg = weigh(human.person)
    const shorts = createCharacter({ person: human.person, clothes: { bottom: { piece: 'shorts' } } })
    await Promise.all([people.change(human, { weight: kg + 3 }, clothesOf(shorts)), sent])
    expect(human.character.clothes.bottom.piece).toBe('shorts')
    const before = sharp(human)
    const next = people.change(human, { weight: kg + 4 })
    release()
    await Promise.resolve()
    people.step(0)
    expect.soft(human.shown).toBe(human.person)
    expect.soft(sharp(human)).toBeLessThan(before * 1.25)
    await next
    expect(weigh(human.person)).toBeCloseTo(kg + 4, 1)
  } finally { people.dispose() }
})
