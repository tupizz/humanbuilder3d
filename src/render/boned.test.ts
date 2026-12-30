/**
 * Joints and weights in fewer bytes. Written before the code, from what could go wrong: weights that no longer make one whole, so that a point
 * shrinks towards the floor; a bone that gets another number; skin, neck or cloth that lies elsewhere, because the CPU went by the full weights;
 * and small numbers that three.js makes large again on their way to the graphics card.
 */
import * as THREE from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { apart, dressed, onCard, places } from '../../tools/bones/places.ts'
import { grounded, POSES } from '../body/poses.ts'
import { FIVE } from '../motion/scenarios.ts'
import { createPerson } from '../person/person.ts'
import { boned } from './boned.ts'

const read = (g: THREE.BufferGeometry, name: string) => { const a = g.getAttribute(name) as THREE.BufferAttribute; return Array.from({ length: a.count }, (_, v) => [0, 1, 2, 3].map((k) => a.getComponent(v, k))) }

describe('the bones of a mesh', () => {
  it('keep their numbers, and their shares make one whole to the last step', () => {
    const third = 1 / 3, shares = [[third, third, third, 0], [0.25, 0.25, 0.25, 0.25], [1, 0, 0, 0], [0.999995, 0.000005, 0, 0], [0.1, 0.2, 0.3, 0.4], [0.5, 0.5, 0, 0], [0.142857, 0.285714, 0.571429, 0], [1.0003, 0, -0.0001, -0.0002], [0.801, 0.2, -0.001, 0]]
    const bones = shares.map((_, i) => [96, i, 0, 95]), g = new THREE.BufferGeometry()
    boned(g, Uint16Array.from(bones.flat()), Float32Array.from(shares.flat()))
    expect(read(g, 'skinIndex')).toEqual(bones)
    const weights = g.getAttribute('skinWeight'), top = 2 ** (8 * weights.array.BYTES_PER_ELEMENT - 1) - 1
    read(g, 'skinWeight').forEach((w, v) => {
      expect(w.reduce((sum, one) => sum + Math.round(one * top), 0)).toBe(top)
      // a bone without a share gets none, and none gets more than one whole
      w.forEach((one, k) => (shares[v][k] ? expect(Math.abs(one - Math.min(1, shares[v][k]))).toBeLessThan(shares[v][0] > 1 ? 0.0003 : 2 / top) : expect(one).toBe(0)))
    })
  })

  const one = dressed(createPerson(1, FIVE.heavy))
  it('take 12 bytes a point in skin, head and clothes, and three.js sends them as they are', () => {
    for (const { name, mesh: { geometry } } of one.drawn) {
      const both = ['skinIndex', 'skinWeight'].map((n) => geometry.getAttribute(n) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute)
      expect(both.reduce((sum, a) => sum + a.array.byteLength, 0) / geometry.getAttribute('position').count, name).toBe(12)
      for (const a of both) expect(a.normalized || a instanceof THREE.InterleavedBufferAttribute, `${name}: three.js sends whole numbers of 8 and 16 bits as 32, unless they are normalized or interleaved`).toBe(true)
    }
  })
  it.each(['squat', 'armsUp', 'handsBehindHead', 'trunk', 'kneeUp'])('put no point 0.2 mm from where the full weights do: %s', (name) => {
    const bones = one.pose(grounded(one.measures, POSES[name]))
    for (const d of one.drawn) expect(1000 * apart(places(d, d, bones), places(d, onCard(d), bones)).off, d.name).toBeLessThan(0.2)
  })
})
