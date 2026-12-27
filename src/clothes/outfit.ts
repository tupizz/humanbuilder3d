/** A T-shirt and trousers for one person: cut from the net of the body, hung on the person once, then fitted frame by frame. */
import { skin, type World } from '../body/pose.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import { at, smooth, type Body, type Garment } from './drape.ts'
import type { Folds } from './relief.ts'
import { bent, rider, tucked } from './ride.ts'
import { drapeShirt, shirtPattern, type Shirt } from './shirt.ts'
import { drapeTrousers, trouserPattern, type Trousers } from './trousers.ts'

export interface Outfit {
  shirt: Garment & { folds: Folds }
  trousers: Garment
  /** the triangles of the trousers that the shirt does not hide */
  worn: Uint32Array
  /** the triangles of the body that the clothes hide */
  hidden: Uint8Array
  /** vertices of the neckline and height of the hips, which say where each garment gives way */
  neck: number[]
  hips: number
}

const bodyOf = (joined: JoinedPerson, measures: Measures): Body => ({ joined, rest: measures.rest as Vec3[], notch: measures.heights.suprasternale })

export interface Cut { shirt: Shirt; trousers: Trousers }
/**
 * Where the scissors go over the net that everybody shares; done once, on a body of middle size between woman and man.
 * How the cloth lies comes from each person alone. `length` 1 are trousers, 0 shorts that end above the knee.
 */
export const cutOut = (joined: JoinedPerson, measures: Measures, length = 1): Cut => ({ shirt: shirtPattern(bodyOf(joined, measures)), trousers: trouserPattern(bodyOf(joined, measures), length) })
export const MIDDLE = { sex: 0.5, age: 30, height: 1.7, fat: 0.25 }

export function outfit(cut: Cut, joined: JoinedPerson, measures: Measures): Outfit {
  const body = bodyOf(joined, measures), shirt = drapeShirt(cut.shirt, body), trousers = drapeTrousers(cut.trousers, body)
  let hem = Infinity
  for (let i = 1; i < shirt.outer * 3; i += 3) hem = Math.min(hem, shirt.positions[i])
  const under = tucked(trousers, hem)
  return { shirt, trousers, worn: trousers.indices.filter((_, i) => !under[(i / 3) | 0]), hidden: shirt.hidden.map((h, t) => h | trousers.hidden[t]), neck: cut.shirt.edge.neck, hips: body.rest[at('thigh_l')][1] }
}

/** Where shirt and trousers are, given the bent and skinned body: `offset` is what its folds added to each vertex at rest. */
export function wearing({ shirt, trousers, neck, hips }: Outfit, joined: JoinedPerson) {
  const P = shirt.positions, top = hips + 0.1
  const collar = neck.map((v) => P.subarray(v * 3, v * 3 + 3)), firm = Float32Array.from({ length: shirt.outer }, (_, v) => smooth(0.09, 0.03, Math.min(...collar.map((c) => Math.hypot(c[0] - P[v * 3], c[1] - P[v * 3 + 1], c[2] - P[v * 3 + 2])))))
  // over the trousers the shirt keeps room for both
  const room = Float32Array.from({ length: shirt.outer }, (_, v) => 0.005 + 0.017 * smooth(top + 0.02, top - 0.06, P[v * 3 + 1]))
  const fitShirt = rider(shirt, joined.positions, joined.normals, room, firm), fitTrousers = rider(trousers, joined.positions, joined.normals, new Float32Array(trousers.outer).fill(0.005), undefined, 0.01)
  const folded = [shirt, trousers].map((g) => new Float32Array(g.positions.length)), posed = folded.map((f) => new Float32Array(f.length))
  const put = (g: Garment, k: number, offset: Float32Array, matrices: Float64Array) => {
    const q = folded[k]
    q.set(g.positions)
    g.from.forEach((a, i) => { for (const [v, w] of a) for (let c = 0; c < 3; c++) q[i * 3 + c] += w * offset[v * 3 + c] })
    return skin(q, g.skinIndex, g.skinWeight, matrices, posed[k])
  }
  const [pelvis, chest] = [at('pelvis'), at('spine_03')], legs = ['l', 'r'].map((s) => [at(`thigh_${s}`), at(`calf_${s}`)])
  return (skinned: Float32Array, normals: Float32Array, offset: Float32Array, matrices: Float64Array, { position: J }: World) => {
    const down: [number, number, number] = [J[pelvis][0] - J[chest][0], J[pelvis][1] - J[chest][1], J[pelvis][2] - J[chest][2]], [l, r] = legs.map(([hip, knee]) => bent(J[hip], J[knee], down))
    return {
      shirt: fitShirt(put(shirt, 0, offset, matrices), skinned, normals, (v) => { const left = smooth(-0.06, 0.06, P[v * 3]); return smooth(top + 0.08, top - 0.08, P[v * 3 + 1]) * (left * l + (1 - left) * r) }),
      trousers: fitTrousers(put(trousers, 1, offset, matrices), skinned, normals, (v) => { const [x, y] = trousers.positions.subarray(v * 3); return Math.min(l, r) * smooth(0.12, 0.05, Math.abs(x)) * smooth(top - 0.35, top - 0.22, y) }),
    }
  }
}
