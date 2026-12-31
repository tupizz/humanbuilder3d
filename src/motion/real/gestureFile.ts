/** The same reader for downloaded curves and offline analysis. See docs/movement.md. */
import { validPoint, type PointMeasures } from './point.ts'
import type { Request, Take } from './gesture.ts'

export type Action = Request['action']
export interface GestureFile {
  source: string
  license: string
  pieces: Take[]
  point?: PointMeasures
}

const named = (s: unknown) => typeof s === 'string' && s.trim().length > 0
const rows = (table: number[][], width: number) => Array.isArray(table) &&
  table.every(row => Array.isArray(row) && row.length === width && row.every(Number.isFinite))

function valid(t: Take, action: Action) {
  return t && (t.kind === action || (action === 'talk' && t.kind === 'listen')) &&
    named(t.id) && (t.side === 'l' || t.side === 'r') && Number.isFinite(t.fps) && t.fps > 0 &&
    rows(t.body, 9) && t.body.length >= 2 && rows(t.rows, 14) &&
    t.rows.length === (t.kind === 'listen' ? 0 : t.body.length)
}

export function readGesture(action: Action, data: unknown): GestureFile {
  const file = data as GestureFile
  if (file && named(file.source) && named(file.license) && Array.isArray(file.pieces) && file.pieces.every(t => valid(t, action))) {
    const ready = action === 'point' ? validPoint(file.point, file.pieces.length) : file.pieces.some(t => t.kind === action)
    if (ready) return file
  }
  throw new Error('Invalid gesture data in ' + action + '.json')
}
