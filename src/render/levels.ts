/** One mesh in three versions: a list of triangles for each, one after the other in one buffer, over the same points. */
import * as THREE from 'three/webgpu'

/** 0 close by, 1 reduced, 2 far away */
export type Level = 0 | 1 | 2

/**
 * Each version holds the triangles of each material; `show` picks one without touching the graphics card.
 * `change` puts other triangles in their place, in the same buffer: `room` is how many more corners than at first it can take. Says whether they fit.
 */
export function stacked(geometry: THREE.BufferGeometry, all: Uint32Array[][], room = 0): { show(level: Level): void; change(all: Uint32Array[][]): boolean } {
  const sum = (all: Uint32Array[][]) => all.flat().reduce((sum, g) => sum + g.length, 0), list = new Uint32Array(sum(all) + room), index = new THREE.BufferAttribute(list, 1)
  let spans: { start: number; count: number; material: number }[][] = []
  const fill = (all: Uint32Array[][]) => {
    let at = 0
    spans = all.map((version) => version.map((g, material) => {
      list.set(g, at)
      at += g.length
      return { start: at - g.length, count: g.length, material }
    }))
  }
  const show = (level: Level) => {
    const own = spans[Math.min(level, spans.length - 1)]
    if (own.length > 1) geometry.groups = own.filter(({ count }) => count).map(({ start, count, material }) => ({ start, count, materialIndex: material }))
    else geometry.setDrawRange(own[0].start, own[0].count)
  }
  fill(all)
  geometry.setIndex(index)
  show(0)
  return {
    show,
    change(all) {
      if (sum(all) > list.length) return false
      fill(all)
      index.needsUpdate = true
      return true
    },
  }
}

/** Height on the screen, in pixels, below which a person goes over to the next version, and above which they come back. */
export const SWITCH = [{ under: 560, over: 620 }, { under: 125, over: 145 }] as const

/** How many of the finest steps of `refold` each version folds the skin by at once: a sixth of a pixel at most, for half of the additions. One number for each version, because another step moves nearly every shape. */
export const GRAIN = [1, 8, 32] as const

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

/**
 * How long somebody stays as tall as they were seen last, milliseconds. A portrait or a second screen is often drawn less often than people move,
 * but hardly less than once a second. Whoever really goes away is drawn in the nearer version for a second or two more, which costs a little and shows nothing.
 */
const HELD = 1000
/** Takes every height that somebody is seen at, in pixels and by any camera, and gives the largest of the last second or two. */
export function sighting(): (pixels: number) => number {
  let since = -Infinity, before = 0, latest = 0
  return (pixels) => {
    const now = performance.now(), gone = now - since
    if (gone > HELD) {
      before = gone > 2 * HELD ? 0 : latest
      latest = 0
      since = now
    }
    latest = Math.max(latest, pixels)
    return Math.max(before, latest)
  }
}
/** Folds and cloth are worked out again for a picture in which somebody is this many times as tall as when that was done last, moving or not. */
export const GROWN = 1.25

export function levelAt(pixels: number, now: Level): Level {
  let level: number = now
  while (level < 2 && pixels < SWITCH[level].under) level++
  while (level > 0 && pixels > SWITCH[level - 1].over) level--
  return level as Level
}
