/** Bake extra collapse maps for the new cuts and make room for footwear in the normal trouser budget. */
import { signature } from './sign.ts'
import { writeFileSync } from 'node:fs'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { rings } from '../../src/clothes/cut.ts'
import { dressLayers } from '../../src/clothes/layers.ts'
import type { Style } from '../../src/clothes/style.ts'
import { outside } from '../../src/levels/thin.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { createPerson } from '../../src/person/person.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { reduce } from '../crowd/reduce.ts'
import { base, cut, data, plan } from '../levels/people.ts'

const design = patterns(data, cut)
const shapes = [0, 1].flatMap((sex) => [0.16, 0.42].map((fat) => shapeWhole(data, base, plan, createPerson(17, { sex, fat, age: 36 }))))
function collapse(name: string, positions: Float32Array[], lists: Uint32Array[], targets: number[], hems: number[][] = [], folds: number[][] = [], full?: Uint32Array, band?: Uint8Array) {
  const count = positions[0].length / 3
  return targets.map((target, level) => {
    const idx = lists[level]
    const tri = Array.from({ length: idx.length / 3 }, (_, t) => [...idx.subarray(t * 3, t * 3 + 3)])
    // Keep each row of the rolled edge on its own chain. In particular
    // a stitch on the outside cannot slide onto the turned-in lining.
    const loops = rings(idx)
    if (level === targets.length - 1) loops.push(...folds)
    const chains = loops.flatMap((ring) => ring.map((v, i): [number, number] => [v, ring.at(i - 1)!]))
    const sock = name !== 'long' && name !== 'short' && name !== 'legs'
    // Keep both sock openings at normal distance. Farther away pin a few
    // evenly spaced stitches so the reduction cannot cut a corner off the cuff.
    const preserve = name === 'long' && level <= 1 || name === 'legs' && level === 0 || sock && level === 1
    const ends = sock && level === 2 ? loops.flatMap(r => r.filter((_, i) => i % 4 === 0)) : []
    const keep = new Set(preserve ? chains.flat() : level === 0 ? hems.flat() : ends)
    const extra = level === targets.length - 1 && folds.length
      ? [0, 1].flatMap(sex => [1.4, 2.08].map(height => {
        const { body, measures } = shapeWhole(data, base, plan, createPerson(17, { sex, age: 55, height }))
        return outfit(design({ long: true, short: false, shoe: 'plain', sock: undefined }), body, measures).shirt.positions
      })) : []
    const normals: Float32Array[] = []
    if (extra.length && full) {
      // A tight turn can also reverse the normal within a single row.
      // Check the full normals used by the renderer, including the lining.
      const probes = [7, 76, 101].map(seed => {
        const { body, measures } = shapeWhole(data, base, plan, createPerson(seed))
        return outfit(design({ long: true, short: false, shoe: 'plain', sock: undefined }), body, measures).shirt.positions
      })
      for (const p of [...positions, ...extra, ...probes]) normals.push(vertexNormals(p, full))
    }
    // Pin opposing stitches and retry with the same triangle budget.
    for (;;) {
      const { onto, left } = reduce({ tri, count, shapes: [...positions, ...extra], weight: new Float64Array(count).fill(1), chains, chainWeight: 0.8, keep, target, slim: 0.012, turn: 0.02, long: level === targets.length - 1 ? 0.16 : 0.078 })
      const root = (v: number): number => onto[v] === v ? v : root(onto[v])
      const map = Uint16Array.from({ length: count }, (_, v) => root(v))
      const prior = keep.size
      if (normals.length && band) for (let v = 0; v < band.length; v++) {
        if (!band[v] || v === map[v]) continue
        const a = 3 * v, b = 3 * map[v]
        if (normals.some(n => n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2] < 0)) keep.add(v)
      }
      if (prior === keep.size) {
        console.log(name, level, left)
        return map
      }
    }
  })
}

/** The plain leg uses the same signed, versioned binary as the body. */
export function trouserMaps() {
  const garments = shapes.map(({ body, measures }) => outfit(cut, body, measures).trousers)
  const g = garments[0]
  return collapse('legs', garments.map((g) => g.positions), [1, 2].map((i) => outside(g, g.indices, i)), [2070, 680])
}

// Signed distances, short ones in one byte, trailing identity entries omitted.
function packed(onto: Uint16Array) {
  const bytes: number[] = []
  let end = onto.length
  while (end && onto[end - 1] === end - 1) end--
  for (let i = 0; i < end; i++) {
    const step = onto[i] - i
    let n = step < 0 ? -2 * step - 1 : 2 * step
    while (n >= 128) { bytes.push((n & 127) | 128); n >>>= 7 }
    bytes.push(n)
  }
  return Buffer.from(bytes).toString('base64')
}

if (import.meta.main) {
  const result: Record<string, string[]> = {}, signatures: Record<string, string> = {}
  function bake(...args: Parameters<typeof collapse>) {
    result[args[0]] = collapse(...args).map(packed)
  }
  for (const [name, targets] of [['long', [9600, 2200, 990]], ['short', [1640, 410]]] as const) {
    const pattern = design({ long: name === 'long', short: name === 'short', shoe: 'plain', sock: undefined })
    signatures[name] = signature(name === 'long' ? pattern.shirt.pattern : pattern.trousers.pattern)
    const garments = shapes.map(({ body, measures }) => outfit(pattern, body, measures)[name === 'long' ? 'shirt' : 'trousers'])
    const g = garments[0]
    const folds: number[][] = []
    if (name === 'long') {
      // The overlay is sewn in concentric rows at a fixed offset from
      // the cut. Only the outermost row of each slice is new.
      const depth = (v: number) => v >= g.outer && g.band[v] ? g.turnedIn.inward[v - g.outer] : Infinity
      const seen = new Set<number>()
      for (const d of [...new Set([...g.indices].map(depth))].sort((a, b) => a - b)) {
        if (!Number.isFinite(d)) continue
        const band = g.indices.filter((_, i) => {
          const t = i - i % 3
          return depth(g.indices[t]) <= d && depth(g.indices[t + 1]) <= d && depth(g.indices[t + 2]) <= d
        })
        for (const ring of rings(band)) if (!seen.has(ring[0])) {
          folds.push(ring)
          ring.forEach(v => seen.add(v))
        }
      }
    }
    bake(name, garments.map((g) => g.positions), targets.map((_, i) => outside(g, g.indices, name === 'long' ? Math.min(1, i) : i + 1)), [...targets], name === 'long' ? g.hems : [], folds, g.indices, g.band)
  }
  for (const [name, short, shoe, sock] of [['ankles', false, 'plain', 'low'], ['calves', true, 'plain', 'high'], ['covered', false, 'plain', 'high'], ['above', true, 'boot', 'high']] as const) {
    const style: Style = { long: false, shoe, short, sock }
    const layer = design(style).layers!
    signatures[name] = signature(layer.sock!)
    const socks = shapes.map(({ body, measures }) => dressLayers(layer, { joined: body, rest: measures.rest as Vec3[], notch: measures.heights.suprasternale })[0])
    bake(name, socks.map((s) => s.positions), socks[0].lists, short ? [1000, 490, 310] : [720, 370, 240], rings(layer.sock!.corners))
  }
  writeFileSync(new URL('../../src/clothes/maps.ts', import.meta.url), '// Generated by tools/clothes/levels.ts.\nexport const signatures = ' + JSON.stringify(signatures, null, 2) + '\nexport const maps = ' + JSON.stringify(result, null, 2) + '\n')
}
