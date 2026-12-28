/** One mesh in three versions: a list of triangles for each, one after the other in one buffer, over the same points. */
import * as THREE from 'three/webgpu'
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

/** Folds and cloth of whoever is small may lie this many pixels from where they belong before they are worked out again. */
const SLACK = 0.5
/** Everybody has a turn once in so many frames, in which they already go at three quarters of that: people in step would otherwise all need it in the same frame. */
const TURNS = 4
let people = 0
/** For one person: how many meters folds and cloth may be off in this frame. Close by that is nothing. */
export function patience(height: number): (level: Level, pixels: number) => number {
  let frame = people++
  return (level, pixels) => (level ? ((SLACK * height) / pixels) * (frame++ % TURNS ? 1 : 0.75) : 0)
}

export function levelAt(pixels: number, now: Level): Level {
  let level: number = now
  while (level < 2 && pixels < SWITCH[level].under) level++
  while (level > 0 && pixels > SWITCH[level - 1].over) level--
  return level as Level
}
