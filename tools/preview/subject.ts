import type { Person } from '../../src/person/person.ts'
import type { Camera, PreviewMesh } from './raster.ts'

/** A file passed to `--subject` default-exports one of these. */
export type Subject = (person: Person, options: { pose: string; mode: string; focus?: string }) => {
  meshes: PreviewMesh[]
  frame: Pick<Camera, 'target' | 'span'>
}
