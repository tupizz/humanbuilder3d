/**
 * How far the numbers of hair lie on the graphics card from those the core made, and the range of each: every cut on every kind of hair it suits, all beards, a child, an old man and a heavy woman.
 *   node tools/hair-lists.ts [which] [of]    `0 3`, `1 3` and `2 3` share the people out, for three at once; ends with 1 when a hair draws another lot, loses its side or leaves its column
 */
import { readFileSync } from 'node:fs'
import type * as THREE from 'three/webgpu'
import { readSkin } from '../src/body/skin.ts'
import { buildHair } from '../src/hair/build.ts'
import { BEARDS, type Curl } from '../src/hair/spec.ts'
import { STYLES, type StyleName } from '../src/hair/styles.ts'
import { prepareBase } from '../src/head/base/face.ts'
import { unpack } from '../src/head/base/file.ts'
import { refineNeck } from '../src/person/band.ts'
import { planNeck } from '../src/person/join.ts'
import { createPerson, type Person } from '../src/person/person.ts'
import { shapeWhole, underHair } from '../src/person/whole.ts'
import { ribboned } from '../src/render/ribboned.ts'

const [which, of] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 1)], file = (path: string) => new Uint8Array(readFileSync(path)), f = Math.fround
const base = prepareBase(await unpack(file('src/head/data/head-2.bin'))), skin = await readSkin(file('src/body/data/person-2.bin')), plan = refineNeck(planNeck(await unpack(file('src/person/data/neck-1.bin')), base.surfaces.skin, skin), skin)
let seed = 100
const people: [string, Person][] = (Object.keys(STYLES) as StyleName[]).flatMap((style) => { const { curls, men, women } = STYLES[style] as { curls: Curl[]; men: number; women: number }; return curls.map((type): [string, Person] => [`${type} ${style}`, createPerson(++seed, { sex: women > men ? 0 : 1, age: 20 + (seed * 7) % 60, hair: { style, type, beard: women > men ? 'none' : BEARDS[seed % BEARDS.length] } })]) })
for (const beard of BEARDS) for (const type of ['straight', 'curly', 'coily']) people.push([`${type}, beard ${beard}`, createPerson(++seed, { sex: 1, age: 30 + seed % 40, hair: { type, beard } })])
people.push(['bald', createPerson(++seed, { sex: 1, age: 60, hair: { length: 'bald' } })], ['child', createPerson(++seed, { sex: 0, age: 5 })], ['old', createPerson(++seed, { sex: 1, age: 88 })], ['heavy', createPerson(++seed, { sex: 0, age: 50, fat: 0.5, hair: { style: 'long' } })])

/** What a number may be: its name, and what the difference is told in. */
const HAIR = ['half width, m', 'column', 'place in the picture, repeats', 'share of the length'], DEPTH = ['hair crossed, mean', 'hair crossed, less', 'shine lost']
const rows: Record<string, { least: number; most: number; off: number; who: string }> = {}, bad = { lots: 0, sides: 0, columns: 0 }
let hairs = 0, points = 0, taken = 0
const lots = (own: number) => [43.7, 7.31, 97.31].map((by) => Math.floor(f(f(own) * f(by)))).join()
const mine = people.filter((_, i) => i % of === which)
for (const [name, person] of mine) {
  const whole = shapeWhole(skin, base, plan, person), hair = buildHair(person, whole.head, underHair(plan, whole))
  for (const [part, r] of Object.entries(hair.parts)) {
    if (!r.indices.length) continue
    const { geometry, spans } = ribboned(r, part === 'lashes'), get = (list: string, v: number, k: number, span = 1) => f(f((geometry.getAttribute(list) as THREE.BufferAttribute).getComponent(v, k)) * f(span)), count = r.hair.length / 4
    const note = (what: string, was: number, is: number) => {
      const row = (rows[`${part}: ${what}`] ??= { least: Infinity, most: -Infinity, off: 0, who: '' })
      row.least = Math.min(row.least, was)
      row.most = Math.max(row.most, was)
      if (Math.abs(was - is) > row.off) (row.off = Math.abs(was - is)), (row.who = name)
    }
    points += count
    for (const a of Object.values(geometry.attributes)) taken += a.array.byteLength
    for (let v = 0, last = -1; v < count; v++) {
      for (let k = 0; k < 3; k++) note('way of the hair', r.tangents[v * 3 + k], get('normal', v, k)), note('way out', r.mass[v * 4 + k], get('tangent', v, k)), note(DEPTH[k], r.depth[v * 3 + k], get('depth', v, k, spans.depth[k]))
      for (let k = 0; k < 4; k++) note(HAIR[k], r.hair[v * 4 + k], get('hair', v, k, spans.hair[k]))
      bad.sides += +(Math.sign(r.hair[v * 4]) !== Math.sign(get('hair', v, 0)))
      bad.columns += +(r.hair[v * 4 + 1] !== Math.fround(Math.round(get('hair', v, 1, spans.hair[1]) * 1000) / 1000))
      const own = r.mass[v * 4 + 3]
      if (own === last) continue
      last = own
      hairs++
      bad.lots += +(lots(own) !== lots(f(get('tangent', v, 3) + get('depth', v, 3, spans.depth[3]))))
    }
  }
}
console.log(`${mine.length} of ${people.length} people, ${hairs} hairs and locks, ${points} points of ${(taken / points).toFixed(2)} bytes; ${bad.lots} draw another lot, ${bad.sides} points lose their side, ${bad.columns} leave their column`)
for (const [what, { least, most, off, who }] of Object.entries(rows)) console.log(what.padEnd(40), `${least.toFixed(6)} to ${most.toFixed(6)}`.padEnd(26), off ? `off by ${off.toExponential(1)} at most (${who})` : 'exact')
process.exitCode = bad.lots || bad.sides || bad.columns ? 1 : 0
