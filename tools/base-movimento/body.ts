/** The learned body of src, dressed, for any person of ours and any frame of movement. */
import { readFileSync } from 'node:fs'
import type { Pose } from '../../src/body/pose.ts'
import { createRig, type Rig } from '../../src/motion/solver.ts'
import type { Measures } from '../../src/person/measure.ts'
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'
import { clay, figure } from '../preview/subjects/learned.ts'
import type { PreviewMesh } from '../preview/raster.ts'

export interface Someone {
  person: Person
  measures: Measures
  rig: Rig
  /** the skin of a posed frame, where the movement puts it */
  skin(pose: Pose): Float32Array
  /** the same in clay and clothes, moved aside by so much */
  mesh(pose: Pose, aside?: number): PreviewMesh[]
}

export function someone(patch: PersonPatch, seed = 1): Someone {
  const person = createPerson(seed, patch), body = figure(person), skin = (pose: Pose) => body.pose(pose).positions
  return {
    person, measures: body.measures, rig: createRig(body.measures), skin,
    mesh(pose, aside = 0) {
      const p = skin(pose)
      if (aside) for (let k = 0; k < p.length; k += 3) p[k] += aside
      return clay(p)
    },
  }
}

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const REAL = '../../src/motion/real/data/', steps = read(`${REAL}steps.json`), done = read('./data/pieces.json')
export const CURVES = { ...read(`${REAL}gait.json`), ...read('./data/stairs.json') }
export const PIECES = { names: done.names, pieces: [...steps.pieces, ...done.pieces] }
