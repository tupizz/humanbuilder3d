/**
 * node tools/faces/hair.ts <other checkout> [first seed] [last seed] : is the hair of these people the same as there, hair by hair, and are their moles where they were?
 * It also counts the points of hair that lie more than half a millimetre under the skin between chin and brow, here and there: a cheek that rests another way could swallow a lock. Ends with 1 when the hair differs or a mole is more than 2 mm away.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { V3 } from '../../src/head/math.ts'

const HERE = resolve(import.meta.dirname, '../..'), [other, from = '1', to = '60'] = process.argv.slice(2), mm = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 1000
type Strands = { points: number[] }[]
const checkout = async (root: string) => {
  const from = <T>(path: string) => import(join(root, 'src', path)) as Promise<T>, file = (path: string) => new Uint8Array(readFileSync(join(root, 'src', path)))
  const [skins, face, files, band, join_, people, wholes, hair, surface, paint] = await Promise.all([from<typeof import('../../src/body/skin.ts')>('body/skin.ts'), from<typeof import('../../src/head/base/face.ts')>('head/base/face.ts'), from<typeof import('../../src/head/base/file.ts')>('head/base/file.ts'), from<typeof import('../../src/person/band.ts')>('person/band.ts'), from<typeof import('../../src/person/join.ts')>('person/join.ts'), from<typeof import('../../src/person/person.ts')>('person/person.ts'), from<typeof import('../../src/person/whole.ts')>('person/whole.ts'), from<typeof import('../../src/hair/build.ts')>('hair/build.ts'), from<typeof import('../../src/hair/surface.ts')>('hair/surface.ts'), from<typeof import('../../src/skin/paint.ts')>('skin/paint.ts')])
  const skin = await skins.readSkin(file('body/data/person-2.bin')), base = face.prepareBase(await files.unpack(file(`head/data/${readdirSync(join(root, 'src/head/data')).find((name) => /^head-\d+\.bin$/.test(name))}`))), plan = band.refineNeck(join_.planNeck(await files.unpack(file('person/data/neck-1.bin')), base.surfaces.skin, skin), skin)
  return (seed: number) => {
    const person = people.createPerson(seed), start = performance.now(), shape = wholes.shapeWhole(skin, base, plan, person), under = wholes.underHair(plan, shape), ms = performance.now() - start, { strands, parts } = hair.buildHair(person, shape.head, under), { positions, landmarks: l } = shape.head
    const whole = wholes.painted(skin, plan, person, shape, strands.head), near = surface.closeTo({ ...shape.worn, indices: plan.indices }, l.b2[1], l.gn[1])
    let sunk = 0
    for (const { points: p } of strands.head) for (let i = 6; i < p.length; i += 3) if (p[i + 1] > l.gn[1] && p[i + 1] < l.b2[1] && p[i + 2] > shape.head.origin[2] && (near.over([p[i], p[i + 1], p[i + 2]])?.height ?? 0) < -0.0005) sunk++
    // checkouts from before the moles were kept with the person drew them on the page
    const moles = (whole.moles ?? paint.moles(shape.head, person)) as unknown as { on?: number; by?: V3; place?: V3 }[]
    return { strands, parts, ms, sunk, positions, stubble: whole.paint.head.stubble, cavity: whole.paint.head.cavity, moles: moles.map(({ on, by, place }) => place ?? ([0, 1, 2].map((k) => positions[on! * 3 + k] + by![k]) as V3)) }
  }
}
const [there, here] = await Promise.all([checkout(resolve(other)), checkout(HERE)])
const unlike = (a: Strands, b: Strands) => { let n = Math.abs(a.length - b.length), most = n ? Infinity : 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { const p = a[i].points, q = b[i].points, same = p.length === q.length; let far = same ? 0 : Infinity; if (same) for (let k = 0; k < p.length; k += 3) far = Math.max(far, mm(p.slice(k, k + 3), q.slice(k, k + 3))); if (far) n++; most = Math.max(most, far) } return { n, most } }
const equal = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i])
const sum = { people: 0, hairs: 0, unlike: 0, drawn: 0, roots: 0, shade: 0, beards: 0, beardOff: 0, beardMost: 0, moles: 0, moved: 0, moleMost: 0, sunkThere: 0, sunkHere: 0 }, times: number[][] = [[], []]
for (let seed = +from; seed <= +to; seed++) {
  const [a, b] = seed % 2 ? [there(seed), here(seed)] : ((y) => [there(seed), y])(here(seed)), head = unlike(a.strands.head, b.strands.head), beard = unlike(a.strands.beard, b.strands.beard)
  sum.people++, (sum.hairs += a.strands.head.length), (sum.unlike += head.n), (sum.drawn += +!equal(a.parts.head.positions, b.parts.head.positions)), (sum.roots += +!equal(a.stubble, b.stubble)), (sum.shade += +!equal(a.cavity, b.cavity))
  if (a.strands.beard.length) sum.beards++, (sum.beardOff += Math.abs(a.strands.beard.length - b.strands.beard.length)), (sum.beardMost = Math.max(sum.beardMost, beard.most))
  a.moles.forEach((p, i) => { const far = b.moles[i] ? mm(p, b.moles[i]) : Infinity; sum.moles++, (sum.moved += +(far > 2)), (sum.moleMost = Math.max(sum.moleMost, far)) })
  sum.sunkThere += a.sunk, (sum.sunkHere += b.sunk), times[0].push(a.ms), times[1].push(b.ms)
  if (head.n || beard.most === Infinity) console.log(`seed ${seed}: ${head.n} hairs differ, beard ${beard.n} by ${beard.most.toFixed(1)} mm`)
}
const middle = (all: number[]) => all.slice(all.length >> 2).sort((x, y) => x - y)[(all.length * 3) >> 3]
console.log(JSON.stringify({ ...sum, msThere: +middle(times[0]).toFixed(1), msHere: +middle(times[1]).toFixed(1) }))
process.exitCode = sum.unlike || sum.moved ? 1 : 0
