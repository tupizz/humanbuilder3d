/** Clay subject for the body: `npm run preview -- --subject src/body/preview.ts --pose squat`. */
import type { PreviewMesh } from '../../tools/preview/raster.ts'
import type { Subject } from '../../tools/preview/subject.ts'
import { vertexNormals } from '../person/part.ts'
import { joinPerson } from '../person/join.ts'
import { buildBody, type Body } from './build.ts'
import { headStandin } from './headStandin.ts'

const SKIN = [0.52, 0.47, 0.43]
const CLOTH = [0.19, 0.21, 0.25]

/** The body and the stand-in head as one skin mesh and one cloth mesh sharing vertices. */
export function clay(body: Body, positions?: Float32Array, mode = 'clay'): PreviewMesh[] {
  const joined = joinPerson(body, headStandin(body.measures))
  const p = positions ?? joined.positions
  const n = p.length / 3
  const skin = new Float32Array(n * 3), cloth = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    let color = SKIN
    if (mode === 'weights') {
      color = [0, 0, 0]
      for (let k = 0; k < 4; k++) {
        const hue = (joined.skinIndex[i * 4 + k] * 0.618034) % 1
        for (let c = 0; c < 3; c++) color[c] += joined.skinWeight[i * 4 + k] * (0.5 + 0.45 * Math.cos(2 * Math.PI * (hue + c / 3)))
      }
    }
    skin.set(color, i * 3)
    cloth.set(mode === 'weights' ? color : CLOTH, i * 3)
  }
  const bare: number[] = [], worn: number[] = []
  joined.indices.forEach((v, i) => (body.cloth[(i / 3) | 0] ? worn : bare).push(v))
  const normals = vertexNormals(p, joined.indices)
  return [
    { positions: p, normals, indices: new Uint32Array(bare), colors: skin, edges: body.edges },
    { positions: p, normals, indices: new Uint32Array(worn), colors: cloth, edges: new Uint32Array() },
  ]
}

export const FOCUS: Record<string, (b: Body) => { target: [number, number, number]; span: number }> = {
  hand: (b) => {
    const w = b.measures.joints.wrist
    return { target: [w[0] + 0.06, w[1] - 0.06, w[2] + 0.02], span: 0.27 }
  },
  foot: (b) => ({ target: [b.measures.joints.ankle[0], 0.07, 0.07], span: 0.34 }),
  shoulder: (b) => ({ target: [b.measures.joints.shoulder[0] * 0.7, b.measures.joints.shoulder[1] - 0.06, 0], span: 0.56 }),
  knee: (b) => ({ target: [b.measures.joints.knee[0], b.measures.joints.knee[1], 0], span: 0.46 }),
  neck: (b) => ({ target: [0, b.measures.heights.suprasternale + 0.05, 0], span: 0.36 }),
  torso: (b) => ({ target: [0, b.measures.heights.chest - 0.08, 0], span: 0.85 }),
}

const subject: Subject = (person, { mode, focus }) => {
  const body = buildBody(person)
  const frame = focus ? FOCUS[focus](body) : { target: [0, person.height / 2, 0] as [number, number, number], span: person.height * 1.06 }
  return { meshes: clay(body, undefined, mode), frame }
}
export default subject
