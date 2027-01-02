/** node tools/export/clearance.ts 3-summer [...]. Read the *written* positions,
 * weights and animation keys. Unwrap atlas seams back to the page's triangle
 * order so its visible-surface ruler can identify the two sides of a hem.
 * --armsUp measures the other initial pose without repeating the walk.
 * --still checks the bind shape of shorts in a file without a walk. */
import { readFileSync, writeFileSync } from 'node:fs'
import { fold } from '../../src/body/folds.ts'
import { forward, skin, skinMatrices, type Pose } from '../../src/body/pose.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { LAST_SHAPE, SHOE_VERTICES } from '../../src/body/shoe.ts'
import { bone } from '../../src/body/skeleton.ts'
import { MARK } from '../../src/body/skin.ts'
import { clothesOf, personOf, readCharacter } from '../../src/character/character.ts'
import { separate, underShorts } from '../../src/clothes/bend.ts'
import { everyShare } from '../../src/clothes/drape.ts'
import { legOpening, neckFold } from '../../src/clothes/finish.ts'
import { upperRows } from '../../src/clothes/footwear.ts'
import { underCollar } from '../../src/clothes/layers.ts'
import { closeShirt, garmentLevels, layerLevels, loadClothLevels, reducedCloth } from '../../src/clothes/levels.ts'
import { fitter } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { styleOf } from '../../src/clothes/style.ts'
import { assets } from '../../src/export/data.ts'
import { exportJoints } from '../../src/export/glb.ts'
import { thinned } from '../../src/levels/thin.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { gapBetween, ruler, type Hit, type Surface } from '../clothes/ruler.ts'

interface Part { indices: number; attributes: Record<string, number> }
interface Track { sampler: number; target: { node: number; path: string } }
function read(path: string, rest: Vec3[]) {
  const bytes = readFileSync(path), n = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + n))
  // The writer uses one packed accessor per view, without interleaving.
  const array = (i: number) => {
    const a = doc.accessors[i], view = doc.bufferViews[a.bufferView]
    if (view.byteStride || a.byteOffset) throw new Error('Expected a packed accessor')
    const T = a.componentType === 5126 ? Float32Array : a.componentType === 5121 ? Uint8Array : a.componentType === 5123 ? Uint16Array : Uint32Array
    return new T(bytes.buffer, bytes.byteOffset + n + 28 + view.byteOffset, view.byteLength / T.BYTES_PER_ELEMENT)
  }
  function part(name: string, rest: Float32Array, indices: Uint32Array, order = 0) {
    const p: Part = doc.meshes.find((m: { name: string }) => m.name === name).primitives[order]
    const ids = array(p.indices), pos = array(p.attributes.POSITION), bones = array(p.attributes.JOINTS_0), shares = array(p.attributes.WEIGHTS_0)
    if (indices.length !== ids.length) throw new Error('Different topology for ' + name)
    const bind = new Float32Array(rest.length), joints = new Uint16Array(rest.length / 3 * 4), weights = new Float32Array(joints.length)
    const seen = new Uint8Array(rest.length / 3)
    for (const [i, v] of indices.entries()) {
      const j = ids[i]
      for (let k = 0; k < 3; k++) {
        if (seen[v] && bind[3 * v + k] !== pos[3 * j + k]) throw new Error('Open UV seam in ' + name)
        bind[3 * v + k] = pos[3 * j + k]
      }
      for (let k = 0; k < 4; k++) {
        const joint = bones[4 * j + k], weight = Math.fround(shares[4 * j + k] / 65535)
        if (seen[v] && (joints[4 * v + k] !== joint || weights[4 * v + k] !== weight)) throw new Error('Split weights in ' + name)
        joints[4 * v + k] = joint
        weights[4 * v + k] = weight
      }
      seen[v] = 1
    }
    return (m: Float64Array): Surface => ({ indices, rest, positions: skin(bind, joints, weights, m) })
  }
  function poses(name: string): Pose[] {
    const clip = doc.animations.find((a: { name: string }) => a.name === name)
    const keys = clip.samplers.map((s: { output: number }) => array(s.output))
    const pelvis = bone('pelvis'), shift = rest[pelvis]
    const translations = keys[clip.channels.find((c: Track) => c.target.path === 'translation').sampler]
    const rotations = doc.skins[0].joints.map((j: number) => keys[clip.channels.find((c: Track) => c.target.path === 'rotation' && c.target.node === j).sampler])
    return Array.from({ length: translations.length / 3 }, (_, f) => ({
      rotations: rotations.map((q: Float32Array) => Array.from(q.subarray(f * 4, f * 4 + 4))),
      translation: shift.map((_: number, k: number) => translations[3 * f + k] - shift[k] + rest[0][k]) as Vec3,
    }))
  }
  return { part, poses }
}

const faces = (indices: Uint32Array, keep: (a: number, b: number, c: number) => boolean) => {
  const result = []
  for (let i = 0; i < indices.length; i += 3) if (keep(indices[i], indices[i + 1], indices[i + 2])) result.push(indices[i], indices[i + 1], indices[i + 2])
  return Uint32Array.from(result)
}
function difference(actual: Surface, expected: Float32Array) {
  let max = 0
  for (const v of actual.indices) {
    const i = 3 * v, p = actual.positions
    max = Math.max(max, 1000 * Math.hypot(p[i] - expected[i], p[i + 1] - expected[i + 1], p[i + 2] - expected[i + 2]))
  }
  return max
}

await loadClothLevels()
const { body: data, base, plan, design, levels, folds } = await assets()
const still = process.argv.includes('--still')
const start = process.argv.includes('--armsUp') ? 'armsUp' : 'stand'
if (still && start === 'armsUp') throw new Error('Pass --still or --armsUp separately.')
for (const name of process.argv.slice(2).filter(n => !n.startsWith('--'))) {
  const stem = 'out/pr/wardrobe/' + name, sheet = readCharacter(readFileSync(stem + '.character.json', 'utf8'))
  const custom = !!clothesOf(sheet).pieces
  const shape = shapeWhole(data, base, plan, personOf(sheet)), { body, measures, scale } = shape
  const rest = exportJoints(shape), style = styleOf(sheet.clothes), worn = outfit(design(style), body, measures)
  const { shirt, trousers } = worn, maps = garmentLevels(worn, levels)
  const knee = rest[bone('calf_l')][1], ankle = rest[bone('foot_l')][1]
  const fit = fitter(worn, body, measures), area = relaxed(body.positions, body.indices, rest, scale)
  const pressed = style.short ? underShorts(body, trousers) : body.positions.slice()
  underCollar(pressed, rest, worn.layers[0])
  const groups = [[], [], []] as number[][]
  data.worn.mark.forEach((m, t) => {
    if (m === MARK.hidden || plan.hidden[t] || worn.hidden[t]) return
    const [a, b, c] = body.indices.subarray(t * 3, t * 3 + 3)
    if (a !== b && b !== c && a !== c) groups[m === MARK.shoe ? 1 : m === MARK.sole ? 2 : 0].push(a, b, c)
  })
  const tops = [closeShirt(worn), ...reducedCloth(shirt, shirt.indices, maps.shirt, worn.long)]
  const bottoms = [worn.worn, ...reducedCloth(trousers, worn.worn, maps.trousers, false)]
  for (const [level, size] of ['close', 'medium', 'far'].entries()) {
    const path = stem + '-' + size, file = read(path + '-' + (still ? 'still' : start) + '.glb', rest)
    const ids = groups.map(g => level ? thinned(g, levels[level - 1].body) : Uint32Array.from(g))
    const skinOf = file.part('skin', body.positions, ids[0])
    const topOf = file.part('top', shirt.positions, tops[level]), legsOf = file.part('bottom', trousers.positions, bottoms[level])
    const layers = worn.layers.map(l => ({ ...l, read: file.part(l.slot, l.positions, layerLevels(l)[level]) }))
    const original = ids[1].length ? file.part('shoes', body.positions, ids[1]) : undefined
    const sole = ids[2].length ? file.part('shoes', body.positions, ids[2], 1) : undefined
    const outer = faces(tops[level], (a, b, c) => [a, b, c].every(v => v < shirt.outer) || [a, b, c].every(v => shirt.band[v]))
    const lower = faces(bottoms[level], (a, b, c) => a < trousers.outer && b < trousers.outer && c < trousers.outer)
    const sides = [-1, 1].map(s => faces(lower, (...tri) => tri.every(v => trousers.leg[v] === s && trousers.positions[v * 3 + 1] < trousers.fork - 0.025)))
    const shift = (pose: Pose) => {
      const world = forward(rest, pose), m = skinMatrices(rest, world)
      const off = fold(folds, world, scale, new Float32Array(body.positions.length))
      relax(area, body.positions, body.skinIndex, body.skinWeight, m, off)
      return { world, m, off }
    }
    const frames = [file.poses(start)[0], ...(!still && start === 'stand' ? file.poses('walk') : [])]
    const results: { frame: number; errors: Record<string, number>; hits: Record<string, Hit> }[] = []
    for (const [f, pose] of frames.entries()) {
      const { world, m, off } = shift(pose)
      const top = topOf(m), legs = legsOf(m), skinNow = skinOf(m)
      const errors: Record<string, number> = {}, hits: Record<string, Hit> = {}
      const expected = skin(pressed.map((p, i) => p + off[i]), body.skinIndex, body.skinWeight, m)
      errors.skin = difference(skinNow, expected)
      if (!f) {
        const cloth = fit(pose, off)
        neckFold(worn)(cloth, pose)
        const low = cloth.subarray(shirt.positions.length)
        if (style.short) separate(trousers)(low, world.position, m)
        else if (!original) legOpening(worn)(low, world.position)
        errors.top = difference(top, skin(cloth.slice(0, shirt.positions.length), shirt.skinIndex, shirt.skinWeight, m))
        errors.bottom = difference(legs, skin(low, trousers.skinIndex, trousers.skinWeight, m))
        if (original && sole) errors.shoes = Math.max(difference(original(m), expected), difference(sole(m), expected))
      }
      const trim = { ...top }
      top.indices = outer
      legs.indices = lower
      const over = ruler(top), below = ruler(legs)
      hits.top = over(skinNow, v => !!shirt.under[v], [trim])
      hits.bottom = below(skinNow, v => !!trousers.under[v] || (style.short && body.positions[v * 3 + 1] > knee && body.positions[v * 3 + 1] < worn.hips), [trim])
      hits.waist = over(legs, v => legs.rest[v * 3 + 1] > worn.relief.low, [skinNow, trim])
      if (style.short) {
        const panels = sides.map(indices => ({ ...legs, indices }))
        const pair = (b: string) => ['l', 'r'].map(s => world.position[bone(b + '_' + s)])
        hits.fork = gapBetween(panels, pair('thigh'), pair('calf')) ?? ruler({ ...panels[1], indices: sides[1].slice().reverse() })(panels[0], v => Math.abs(legs.rest[3 * v]) < 0.045)
      }
      let shoe = original?.(m), sock: Surface | undefined
      if (shoe) shoe.indices = faces(shoe.indices, a => (a - data.count) % SHOE_VERTICES < (LAST_SHAPE.collar + 1) * LAST_SHAPE.ring)
      for (const layer of layers) {
        const part = layer.read(m), p = layer.positions.slice()
        if (layer.from) everyShare(layer.from, (v, b, w) => { for (let k = 0; k < 3; k++) p[v * 3 + k] += w * off[b * 3 + k] })
        errors[layer.slot] = difference(part, skin(p, layer.skinIndex, layer.skinWeight, m))
        if (layer.slot === 'socks') sock = part
        else {
          shoe = part
          const rows = upperRows(!!layer.boot), each = layer.positions.length / 6
          shoe.indices = faces(part.indices, (...tri) => tri.every(v => v % each < rows * LAST_SHAPE.ring && v % each % rows < rows - 2))
        }
      }
      if (!shoe) throw new Error('No shoes')
      const bareLeg = { ...skinNow, indices: faces(ids[0], a => body.positions[3 * a + 1] < knee) }
      const upper = ruler({ ...shoe, paired: true })
      const line = ankle + (style.shoe === 'boot' ? (style.short ? 0.107 : 0.051) : 0.009)
      if (sock) hits.sock = ruler({ ...sock, paired: true })(bareLeg, v => body.positions[v * 3 + 1] < (style.sock === 'high' && style.short ? knee - 0.067 : ankle + 0.06), [shoe, legs])
      const inside = sock ?? bareLeg
      hits.instep = upper(inside, v => inside.rest[3 * v + 1] < line, [legs])
      if (!style.short) {
        const pants = ruler({ ...legs, paired: true }), foot = shoe
        if (sock) hits.cuff = pants(sock, v => sock!.rest[v * 3 + 1] > worn.ankle[0], [shoe])
        // Keep the clothing suite's ankle region for comparison, but also
        // check the padded tongue in front of that region during toe-off.
        hits.boot = pants(shoe, v => foot.rest[v * 3 + 1] > worn.ankle[0] && foot.rest[v * 3 + 2] < 0.075)
        hits.upper = pants(shoe, v => foot.rest[v * 3 + 1] > worn.ankle[0])
      }
      for (const [part, error] of Object.entries(errors)) {
        const spread = !still && style.short && part === 'bottom'
        const limit = part === 'skin' && level === 2 && custom ? 3.01 : 0.1
        if (!Number.isFinite(error) || (!f && !spread && error > limit))
          throw new Error(path + ' ' + part + ' differs by ' + error + ' mm')
      }
      results.push({ frame: f - 1, errors, hits })
    }
    writeFileSync(path + (still ? '.still.json' : start === 'stand' ? '.fit.json' : '.armsUp.json'), JSON.stringify(results))
    console.log(name, size, results.length, results[0].errors, Object.keys(results[0].hits).map(k => k + '=' + Math.max(...results.map(r => r.hits[k].mm)).toFixed(2)).join(' '))
  }
}
