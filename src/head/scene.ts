// All meshes of one head, ready to draw.
import { buildHead, type Head } from './head.ts'
import { brows, eyeballs, lashes, mouthParts, type Part } from './parts.ts'
import type { Person } from '../person/person.ts'

export type HeadScene = { head: Head; parts: Record<string, Part> }

export function buildHeadScene(person: Person): HeadScene {
  const head = buildHead(person)
  const eyes = eyeballs(head), mouth = mouthParts(head)
  return { head, parts: { ...eyes, ...mouth, brows: brows(head, person), lashes: lashes(head, person) } }
}
