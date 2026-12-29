/** What a file of levels was made for. The levels are lists of points, so on another net of as many points they would tear it. */
import type { SkinData } from '../body/skin.ts'
import type { Anchor } from '../clothes/cut.ts'
import type { Cut } from '../clothes/outfit.ts'
import type { Base } from '../head/base/face.ts'
import type { NeckPlan } from '../person/join.ts'
import { SHEETS, type Sheet } from './thin.ts'

export interface Sign {
  /** all triangles in their order, as one number */
  joined: number
  /** where the points lie at rest on the average body: the middle of each stretch of them, in hundredths of a millimeter */
  rest: number[]
}
export type Signs = Record<Sheet, Sign>

const STRETCHES = 64
/** Another browser may round the last digit otherwise; a net that really changed is further off. */
const SAME = 2

function sign(triangles: ArrayLike<number>, count: number, place: (point: number, k: number) => number): Sign {
  let joined = 0x811c9dc5
  for (let i = 0; i < triangles.length; i++) joined = Math.imul(joined ^ triangles[i], 0x01000193) >>> 0
  const long = Math.ceil(count / STRETCHES), rest: number[] = []
  for (let from = 0; from < count; from += long) for (let k = 0; k < 3; k++) {
    let sum = 0
    const to = Math.min(count, from + long)
    for (let v = from; v < to; v++) sum += place(v, k)
    rest.push(Math.round((sum / (to - from)) * 1e5))
  }
  return { joined, rest }
}

export function signed(data: Pick<SkinData, 'columns' | 'worn'>, base: Pick<Base, 'surfaces' | 'tables'>, plan: Pick<NeckPlan, 'indices'>, cut: Cut): Signs {
  const [body] = data.columns, { vertices } = base.surfaces.skin, head = base.tables.template.data
  const cloth = ({ anchors, corners }: { anchors: Anchor[]; corners: number[] }) => sign(corners, anchors.length, (a, k) => anchors[a].reduce((sum, [v, share]) => sum + share * body[v * 3 + k], 0))
  return {
    body: sign(data.worn.indices, body.length / 3, (v, k) => body[v * 3 + k]),
    head: sign(plan.indices, vertices.length, (v, k) => head[vertices[v] * 3 + k]),
    shirt: cloth(cut.shirt.pattern), trousers: cloth(cut.trousers.pattern),
  }
}

/** The surfaces that a file does not fit. */
export const misfits = (file: Signs, now: Signs): Sheet[] => SHEETS.filter((name) => file[name].joined !== now[name].joined || file[name].rest.length !== now[name].rest.length || file[name].rest.some((v, i) => Math.abs(v - now[name].rest[i]) > SAME))
