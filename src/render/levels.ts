/** One mesh in three versions: a list of triangles for each, one after the other in one buffer, over the same points. */
import * as THREE from 'three/webgpu'
import type { Pose } from '../body/pose.ts'
import { thinned } from '../levels/thin.ts'

/** 0 close by, 1 reduced, 2 far away */
export type Level = 0 | 1 | 2

/** `groups` holds the triangles of each material; `show` picks a version without touching the graphics card. */
export function stacked(geometry: THREE.BufferGeometry, groups: Uint32Array[], ontos: Uint16Array[]): (level: Level) => void {
  const all = [groups, ...ontos.map((onto) => groups.map((g) => thinned(g, onto)))], list = new Uint32Array(all.flat().reduce((sum, g) => sum + g.length, 0))
  let at = 0
  const spans = all.map((version) => version.map((g, material) => {
    list.set(g, at)
    at += g.length
    return { start: at - g.length, count: g.length, material }
  }))
  geometry.setIndex(new THREE.BufferAttribute(list, 1))
  const show = (level: Level) => {
    const own = spans[Math.min(level, spans.length - 1)]
    if (groups.length > 1) geometry.groups = own.filter(({ count }) => count).map(({ start, count, material }) => ({ start, count, materialIndex: material }))
    else geometry.setDrawRange(own[0].start, own[0].count)
  }
  show(0)
  return show
}

/** Height on the screen, in pixels, below which a person goes over to the next version, and above which they come back. */
export const SWITCH = [{ under: 560, over: 620 }, { under: 125, over: 145 }] as const

/** The cosine of half the angle that any joint may turn before folds and cloth are worked out again; in between they go with the bones. Close by they always are. */
const LOOSE = [1, 3, 8].map((degrees) => Math.cos((degrees * Math.PI) / 360))
export const holds = (level: Level, before: Pose, now: Pose): boolean =>
  level > 0 && now.rotations.every((q, i) => { const p = before.rotations[i]; return Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]) > LOOSE[level] })

export function levelAt(pixels: number, now: Level): Level {
  let level: number = now
  while (level < 2 && pixels < SWITCH[level].under) level++
  while (level > 0 && pixels > SWITCH[level - 1].over) level--
  return level as Level
}
