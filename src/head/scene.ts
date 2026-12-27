// All meshes of one head, ready to draw.
import { buildHead, type Head } from './head.ts'
import { brows, eyeballs, lashes, mouthParts, type Part } from './parts.ts'
import type { HeadPerson } from './shape.ts'
import type { V3 } from './math.ts'

export type HeadScene = { head: Head; parts: Record<string, Part> }

export function buildHeadScene(person: HeadPerson, ring?: V3[]): HeadScene {
  const head = buildHead(person, ring)
  const eyes = eyeballs(head), mouth = mouthParts(head)
  return { head, parts: { ...eyes, ...mouth, brows: brows(head, person), lashes: lashes(head, person) } }
}
