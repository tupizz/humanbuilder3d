/** The clothes in every picture around a change: nobody is ever seen with their neck bare above a shirt that has still to arrive. */
import type { Mesh } from 'three/webgpu'
import { expect, test } from 'vitest'
import type { Human } from './people.ts'
import { threaded, unseen } from './testing.ts'

/** where the clothes lie on somebody, metres, as the page draws them before the bones bend them */
const clothes = ({ object }: Human) => {
  const out: Float32Array[] = []
  object.traverse((o) => { const g = (o as Mesh).geometry; if (g?.hasAttribute('rest') && g.hasAttribute('cut')) out.push((g.getAttribute('position').array as Float32Array).slice()) })
  return out
}
/** the furthest that a point of the clothes is from where it comes to lie, millimetres */
const furthest = (now: Float32Array[], end: Float32Array[]) => {
  let most = 0
  now.forEach((g, i) => { for (let v = 0; v < g.length; v += 3) most = Math.max(most, Math.hypot(g[v] - end[i][v], g[v + 1] - end[i][v + 1], g[v + 2] - end[i][v + 2])) })
  return 1000 * most
}

/*
 * What could go wrong when a body takes the place of another: its clothes begin where those of the old one were, and climb or sink to it while the skin they hide is not drawn;
 * they do so only after somebody has learnt to move, or only before; they stay there until the new ones have learnt; or they jump once they have.
 */
test('the clothes of a new body lie on it from its first picture on, whether the old ones had learnt to move or not', { timeout: 240_000 }, async () => {
  const all = await unseen({ worker: threaded() }), ana = await all.add({ seed: 7, sex: 'female', height: 1.6, weight: 64 })
  const step = async () => { all.step(1 / 60); await new Promise((next) => setTimeout(next, 5)) }
  await step()
  for (const [what, learnt] of [[{ height: 1.8 }, false], [{ height: 1.6 }, true], [{ weight: 88 }, true], [{ weight: 50 }, false]] as const) {
    if (learnt) await ana.ready
    const pictures: Float32Array[][] = []
    let over = false
    const end = all.change(ana, what).then(() => void (over = true))
    while (!over) await step()
    await end
    // how they arrive, and how they go over to what they learn
    const keep = async () => { await step(); pictures.push(clothes(ana)) }
    pictures.push(clothes(ana))
    for (let i = 0; i < 40; i++) await keep()
    if (learnt) { await ana.ready; await keep() }
    const last = pictures.at(-1)!
    for (const now of pictures) expect(furthest(now, last), JSON.stringify(what)).toBeLessThan(20)
  }
  all.dispose()
})
