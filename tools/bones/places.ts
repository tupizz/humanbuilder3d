/**
 * How far the bones carry every point of somebody dressed from where the full weights would, with the joints and weights that the meshes hand to the graphics card.
 *   node tools/bones/places.ts [people] [films]    names with commas between, or none for all; writes out/bones-places-<people>.json and ends with 1 above 0.2 mm
 * The meshes are those of the page, with their folds and with cloth as it lies, so what the CPU corrects by the full weights is in it.
 * docs/move-baseline.json holds no poses but the names of the movement checks that fail: `named` plays each of those, tick by tick. The other films
 * are what the rest of the movement checks are made with, five poses a second, and `limits` turns every joint as far as it goes, alone and with others.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import * as THREE from 'three/webgpu'
import { breaths } from '../../src/body/breath.ts'
import { LIMITS, localRotations, type Angles } from '../../src/body/joints.ts'
import { forward, skinMatrices, type Pose } from '../../src/body/pose.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { restJoints } from '../../src/body/rig.ts'
import { MARK } from '../../src/body/skin.ts'
import { learning } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { atOnce } from '../../src/clothes/ride.ts'
import { usual } from '../../src/clothes/usual.ts'
import { readLevels } from '../../src/levels/file.ts'
import { here, known, moves } from '../../src/motion/analyse.ts'
import type { Command } from '../../src/motion/mover.ts'
import { drawOf } from '../../src/motion/real/gait.ts'
import { People } from '../../src/motion/real/people.ts'
import { FIVE, SCENARIOS, SCENES, type Scenario } from '../../src/motion/scenarios.ts'
import { createRig } from '../../src/motion/solver.ts'
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'
import { shapeWhole, type Whole } from '../../src/person/whole.ts'
import { skinMesh } from '../../src/render/bodyMesh.ts'
import { clothe } from '../../src/render/cloth.ts'
import { headMesh } from '../../src/render/headMesh.ts'
import { base, cut, data, folds, mark, plan } from '../levels/people.ts'

const { levels } = await readLevels(readFileSync(new URL('../../src/levels/data/levels-1.bin', import.meta.url)))
type Weights = ArrayLike<number>
/** One mesh as it is drawn, and the bones and weights it was made from. */
export interface Drawn { name: string; mesh: THREE.SkinnedMesh; skinIndex: Weights; skinWeight: Weights; points: Uint32Array }

/** Somebody as the page builds them: skin, head, shirt and trousers. `learnt` spares every pose a fit of the clothes. */
export function dressed(person: Person, learnt = false) {
  const shape = shapeWhole(data, base, plan, person), { body: joined, measures } = shape, worn = outfit(cut, joined, measures), covered = worn.hidden.map((h, t) => h | plan.hidden[t]), rest = restJoints(measures)
  const bare = skinMesh(joined, mark.map((k) => (k === MARK.shirt || k === MARK.shorts ? MARK.body : k)), measures, folds, shape.scale, { ...breaths(joined, rest, person) }, levels.map((l) => l.body), [...plan.cut, ...plan.neck.flatMap((n) => Array.from(n.ids))], covered)
  const body = clothe(bare, { ...worn, hidden: covered }, joined, measures, undefined, undefined, levels), head = headMesh(shape as Whole, plan, body, new THREE.MeshBasicNodeMaterial(), {}, worn.hidden, levels.map((l) => l.head))
  if (learnt) body.learn(atOnce(learning(worn, joined, measures, folds, shape.scale, usual(measures, person, here))))
  const [shirt, trousers] = body.object.children.filter((c): c is THREE.SkinnedMesh => c instanceof THREE.SkinnedMesh && c !== body.mesh)
  const drawn: Drawn[] = ([['skin', body.mesh, joined], ['head', head.mesh, plan], ['shirt', shirt, worn.shirt], ['trousers', trousers, worn.trousers]] as const).map(([name, mesh, { skinIndex, skinWeight }]) => ({ name, mesh, skinIndex, skinWeight, points: Uint32Array.from(new Set(mesh.geometry.getIndex()!.array)) }))
  return {
    person, measures, drawn, outer: { shirt: worn.shirt.outer, trousers: worn.trousers.outer },
    /** the bones that carry it all in this pose */
    pose(pose: Pose, breath = 0): Float64Array {
      body.pose(pose, 0, { belly: breath, ribs: breath })
      head.follow()
      return skinMatrices(rest, forward(rest, pose))
    },
    dispose() { head.mesh.geometry.dispose(); body.dispose() },
  }
}

/** The joints and weights of a mesh as the graphics card reads them. */
export function onCard({ mesh: { geometry } }: Drawn): { skinIndex: Weights; skinWeight: Weights } {
  const read = (name: string) => { const a = geometry.getAttribute(name) as THREE.BufferAttribute; return Float64Array.from({ length: a.count * 4 }, (_, i) => a.getComponent(i >> 2, i & 3)) }
  return { skinIndex: read('skinIndex'), skinWeight: read('skinWeight') }
}
/** What `weights` would be in whole steps of `1 / top`, what is left over on the largest: for comparing one size of number with another. */
export function inSteps(weights: Weights, top: number): Float64Array {
  const out = Float64Array.from(weights, (w) => Math.round(w * top))
  for (let v = 0; v < out.length; v += 4) {
    let most = v
    for (let k = v + 1; k < v + 4; k++) if (weights[k] > weights[most]) most = k
    out[most] += top - out[v] - out[v + 1] - out[v + 2] - out[v + 3]
  }
  return out.map((n) => n / top)
}
/** Where the bones take the points of a mesh by these joints and weights, metres; NaN for what nobody draws. */
export function places({ mesh: { geometry: g }, points }: Drawn, { skinIndex, skinWeight }: { skinIndex: Weights; skinWeight: Weights }, m: Float64Array): Float64Array {
  const at = g.getAttribute('position'), live = g.getAttribute('liveOffset') as THREE.InterleavedBufferAttribute | undefined, out = new Float64Array(at.count * 3).fill(NaN), rest = at.array, moved = live?.data.array
  for (const v of points) {
    const x = rest[v * 3] + (moved?.[v * 6] ?? 0), y = rest[v * 3 + 1] + (moved?.[v * 6 + 1] ?? 0), z = rest[v * 3 + 2] + (moved?.[v * 6 + 2] ?? 0)
    let a = 0, b = 0, c = 0
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const w = skinWeight[k], j = skinIndex[k] * 12
      a += w * (m[j] * x + m[j + 1] * y + m[j + 2] * z + m[j + 3])
      b += w * (m[j + 4] * x + m[j + 5] * y + m[j + 6] * z + m[j + 7])
      c += w * (m[j + 8] * x + m[j + 9] * y + m[j + 10] * z + m[j + 11])
    }
    out[v * 3] = a, out[v * 3 + 1] = b, out[v * 3 + 2] = c
  }
  return out
}
/** The largest way between two sets of places, metres, and the point that goes it. */
export function apart(a: Float64Array, b: Float64Array): { off: number; point: number } {
  let most = 0, point = -1
  for (let i = 0; i < a.length; i += 3) { const d = (a[i] - b[i]) ** 2 + (a[i + 1] - b[i + 1]) ** 2 + (a[i + 2] - b[i + 2]) ** 2; if (d > most) (most = d), (point = i / 3) }
  return { off: Math.sqrt(most), point }
}

/** Points of the neck that head and body both draw: the vertex of the head, then that of the body. */
const SHARED = [...plan.cut.map((v, i) => [i, v]), ...plan.neck.filter((n) => n.vertex >= plan.cut.length + plan.own.length && n.ids.length === 1).map((n) => [n.vertex, n.ids[0]])]
/** the widest gap between them, metres */
const gap = (head: Float64Array, skin: Float64Array) => Math.max(...SHARED.map(([h, b]) => Math.hypot(head[h * 3] - skin[b * 3], head[h * 3 + 1] - skin[b * 3 + 1], head[h * 3 + 2] - skin[b * 3 + 2])).filter((d) => !Number.isNaN(d)))

const CELL = 0.015
/** For each point of the skin in sight the one of the outer side of the cloth that is nearest, or -1 away from cloth. */
function beside(skin: Float64Array, cloth: Float64Array, outer: number): Int32Array {
  const cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512
  for (let v = 0; v < outer * 3; v += 3) if (!Number.isNaN(cloth[v])) { const k = key(cloth[v], cloth[v + 1], cloth[v + 2]); (cells.get(k) ?? cells.set(k, []).get(k)!).push(v) }
  return Int32Array.from({ length: skin.length / 3 }, (_, i) => {
    const [x, y, z] = skin.subarray(i * 3, i * 3 + 3)
    let best = CELL ** 2, at = -1
    if (Number.isNaN(x)) return at
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const v of cells.get(key(x + a * CELL, y + b * CELL, z + c * CELL)) ?? []) { const d = (cloth[v] - x) ** 2 + (cloth[v + 1] - y) ** 2 + (cloth[v + 2] - z) ** 2; if (d < best) (best = d), (at = v) }
    return at
  })
}
/** The way out of the cloth at each point of its outer side. */
function outward(cloth: Float64Array, outer: number, indices: ArrayLike<number>): Float64Array {
  const out = new Float64Array(cloth.length)
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3], u = [0, 1, 2].map((k) => cloth[b + k] - cloth[a + k]), w = [0, 1, 2].map((k) => cloth[c + k] - cloth[a + k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    if (a < outer * 3 && b < outer * 3 && c < outer * 3) for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[v + k] += n[k]
  }
  for (let v = 0; v < out.length; v += 3) { const long = Math.hypot(out[v], out[v + 1], out[v + 2]) || 1; for (let k = 0; k < 3; k++) out[v + k] /= long }
  return out
}
/** How far each point of the skin is under that point of the cloth, metres: less than nothing is skin that comes through. */
const under = (skin: Float64Array, cloth: Float64Array, out: Float64Array, pairs: Int32Array) => Float64Array.from(pairs, (at, i) => (at < 0 ? NaN : [0, 1, 2].reduce((sum, k) => sum + (cloth[at + k] - skin[i * 3 + k]) * out[at + k], 0)))

// ---------------------------------------------------------------------------------------------------------------- the films
/** ticks from one pose of a film to the next */
const EACH = 12
interface Shot { at: number; pose: Pose }
type Film = (person: Person, measures: ReturnType<typeof dressed>['measures']) => Iterable<Shot>
/** every `each`-th tick of somebody who gets these orders */
function* played({ script, seconds }: Scenario, person: Person, measures: Parameters<Film>[1], each: number): Generator<Shot> {
  const mover = moves(createRig(measures), person)
  let next = 0
  for (let i = 0; i < seconds * 60; i++) {
    while (next < script.length && script[next].at <= i / 60 + 1e-9) mover.command(script[next++].command)
    const { pose } = mover.advance(1 / 60)
    if (i % each === 0) yield { at: i / 60, pose }
  }
}
/** up from the floor, a walk with it, a stop, and down again */
const carrying = (kind: 'lift' | 'pick', side?: 'l' | 'r'): Film => function* (person, measures) {
  const m = new People(createRig(measures), person, known, drawOf(person.seed)), size = kind === 'pick' ? [0.08, 0.12, 0.08] : [0.32, 0.24, 0.24], orders: [number, () => void][] = [[11, () => m.command({ action: 'walk' })], [14, () => m.command({ action: 'stop' })], [17, () => void m.putDown()]]
  m.advance(1 / 60)
  m.prepare(kind, { size: size as [number, number, number], mass: kind === 'pick' ? 1 : 6, at: [0, 0, 0], yaw: 0, roll: 0 }, side)
  m.act()
  for (let i = 0; i < 27 * 60; i++) {
    while (orders.length && orders[0][0] * 60 <= i) orders.shift()![1]()
    const { pose } = m.advance(1 / 60)
    if (i % EACH === 0) yield { at: i / 60, pose }
  }
}
/** the poses made by hand, each joint to either end with the rest of the body at ease, and 80 bodies with every joint somewhere on its way */
const limits: Film = function* (_, measures) {
  let at = 0, seed = 7
  const free = (angles: Angles): Shot => ({ at: at++, pose: { rotations: localRotations(measures, angles), translation: [0, 0, 0] } }), random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (const angles of Object.values(POSES)) yield { at: at++, pose: grounded(measures, angles) }
  for (const [part, joints] of Object.entries(LIMITS)) for (const [joint, ends] of Object.entries(joints)) for (const end of ends) { const v = joint === 'fist' ? end : (end * Math.PI) / 180, one = { [joint]: v }; yield free(part === 'arm' || part === 'leg' ? { l: { [part]: one }, r: { [part]: one } } : { [part]: one }) }
  const anywhere = (part: keyof typeof LIMITS) => Object.fromEntries(Object.entries(LIMITS[part]).map(([joint, [low, high]]) => { const v = low + (high - low) * random(); return [joint, joint === 'fist' ? v : (v * Math.PI) / 180] }))
  for (let i = 0; i < 80; i++) yield free({ l: { arm: anywhere('arm'), leg: anywhere('leg') }, r: { arm: anywhere('arm'), leg: anywhere('leg') }, spine: anywhere('spine'), neck: anywhere('neck'), head: anywhere('head') })
}
/** The checks of docs/move-baseline.json, by name; one that says something else stops the tool. */
const NAMED = (JSON.parse(readFileSync(new URL('../../docs/move-baseline.json', import.meta.url), 'utf8')) as { failures: { name: string }[] }).failures.map(({ name }) => {
  const [, who, direction, riser] = /^(man|woman) stairs (up|down) joints with a riser of ([\d.]+) m$/.exec(name) ?? (() => { throw new Error(`docs/move-baseline.json names a check that this tool cannot play: ${name}`) })()
  return { who, name: `${direction} ${riser}`, script: { seconds: 9, script: [{ at: 0.2, command: { action: 'stairs', direction, riser: Number(riser), count: 8 } as Command }] } }
})
const PEOPLE: Record<string, { patch: PersonPatch; films: Record<string, Film> }> = {}
for (const [who, patch] of [['man of the checks', { sex: 1, age: 30, fat: 0.2 }], ['woman of the checks', { sex: 0, age: 30, fat: 0.29 }]] as const) PEOPLE[who] = { patch, films: Object.fromEntries(NAMED.filter((n) => who.startsWith(`${n.who} `)).map((n) => [`named: ${n.name}`, (person, measures) => played(n.script, person, measures, 1)])) }
for (const [who, patch] of Object.entries(FIVE)) PEOPLE[who] = {
  patch, films: {
    ...Object.fromEntries(Object.entries(SCENARIOS).map(([name, s]): [string, Film] => [name, (person, measures) => played(s, person, measures, EACH)])),
    ...Object.fromEntries(SCENES.map(({ script, stretches }): [string, Film] => [`scene: ${Object.keys(stretches)[0]}`, (person, measures) => played({ script, seconds: Math.max(...Object.values(stretches).map((s) => s.to ?? 0)) }, person, measures, EACH)])),
    'pick l': carrying('pick', 'l'), 'pick r': carrying('pick', 'r'), lift: carrying('lift'), 'shoulder l': carrying('lift', 'l'), 'shoulder r': carrying('lift', 'r'), limits,
  },
}

if (process.argv[1].endsWith('places.ts')) {
  const [who, what] = process.argv.slice(2).map((s) => s.split(',').filter(Boolean)), LIMIT = 0.2, rows: Record<string, unknown>[] = [], mm = (v: number) => v * 1000
  let over = false, all = 0
  for (const [name, { patch, films }] of Object.entries(PEOPLE)) {
    if (who?.length && !who.includes(name)) continue
    const one = dressed(createPerson(1, patch), true)
    const how = one.drawn.map((d) => ({ d, full: d, card: onCard(d), eight: { skinIndex: d.skinIndex, skinWeight: inSteps(d.skinWeight, 255) } }))
    for (const [film, shots] of Object.entries(films)) {
      if (what?.length && !what.some((w) => film.startsWith(w))) continue
      const row = { poses: 0, off: {} as Record<string, number>, at: '', most: 0, eight: 0, gap: 0, gapFull: 0, near: 0, through: 0, throughFull: 0, clothOff: 0 }
      for (const { at, pose } of shots(one.person, one.measures)) {
        const m = one.pose(pose, row.poses % 2 ? 0.5 : -0.5), now: Record<string, Float64Array> = {}, was: Record<string, Float64Array> = {}
        for (const h of how) {
          const full = (was[h.d.name] = places(h.d, h.full, m)), card = (now[h.d.name] = places(h.d, h.card, m)), { off } = apart(full, card)
          row.off[h.d.name] = Math.max(row.off[h.d.name] ?? 0, mm(off))
          if (mm(off) > row.most) (row.most = mm(off)), (row.at = `${h.d.name} at ${at.toFixed(2)}`)
          row.eight = Math.max(row.eight, mm(apart(full, places(h.d, h.eight, m)).off))
        }
        row.gap = Math.max(row.gap, mm(gap(now.head, now.skin)))
        row.gapFull = Math.max(row.gapFull, mm(gap(was.head, was.skin)))
        if (row.poses++ % 10 === 0) for (const cloth of ['shirt', 'trousers'] as const) for (const skin of ['skin', 'head']) {
          const pairs = beside(was[skin], was[cloth], one.outer[cloth]), out = outward(was[cloth], one.outer[cloth], how.find((h) => h.d.name === cloth)!.d.mesh.geometry.getIndex()!.array), [a, b] = [was, now].map((p) => under(p[skin], p[cloth], out, pairs))
          for (let v = 0; v < a.length; v++) if (!Number.isNaN(a[v]) && !Number.isNaN(b[v])) { row.near++; row.throughFull += +(a[v] < 0); row.through += +(b[v] < 0); row.clothOff = Math.max(row.clothOff, mm(Math.abs(a[v] - b[v]))) }
        }
      }
      all += row.poses
      over ||= !(row.most <= LIMIT)
      rows.push({ person: name, film, ...row })
      console.log(`${name.padEnd(20)} ${film.padEnd(24)} ${String(row.poses).padStart(4)} poses | furthest off, mm: ${Object.entries(row.off).map(([n, v]) => `${n} ${v.toFixed(5)}`).join(' ')} (${row.at}) | in 8 bits ${row.eight.toFixed(3)} | gap at the neck ${row.gapFull.toFixed(5)} -> ${row.gap.toFixed(5)} | skin through cloth ${row.throughFull} -> ${row.through} of ${row.near}, moved ${row.clothOff.toFixed(5)}`)
    }
    one.dispose()
  }
  const most = (key: string) => Math.max(...rows.map((r) => r[key] as number))
  console.log(`${all} poses, the furthest point is ${most('most').toFixed(5)} mm off, may be ${LIMIT}; with weights in 8 bits it would be ${most('eight').toFixed(3)}`)
  mkdirSync('out', { recursive: true })
  writeFileSync(`out/bones-places-${who?.join('-').replaceAll(' ', '-') || 'all'}.json`, JSON.stringify(rows, null, 1))
  process.exitCode = over || !all ? 1 : 0
}
