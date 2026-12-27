/**
 * node tools/regions.ts <tag> [region ...]  -  one clay page per body region into out/<tag>/, for lean, average,
 * heavy and muscular adults of both sexes. With `before` cells on disk, also before and after pairs.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { buildBody, type Body } from '../src/body/build.ts'
import { clay, posed } from '../src/body/preview.ts'
import { POSES } from '../src/body/poses.ts'
import { fromQuery } from '../src/person/url.ts'
import { writePng } from './preview/png.ts'
import { render, type Picture } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'

export const BUILDS: [string, string][] = [
  ['M LEAN', 's=1&sx=1&a=28&h=1.77&f=0.11&m=20'],
  ['M AVERAGE', 's=1&sx=1&a=30&h=1.756&f=0.21&m=21.9'],
  ['M HEAVY', 's=1&sx=1&a=45&h=1.74&f=0.36&m=22.5'],
  ['M MUSCLE', 's=1&sx=1&a=29&h=1.78&f=0.13&m=25.5'],
  ['F LEAN', 's=1&sx=0&a=26&h=1.66&f=0.18&m=15.5'],
  ['F AVERAGE', 's=1&sx=0&a=30&h=1.63&f=0.3&m=17.6'],
  ['F HEAVY', 's=1&sx=0&a=45&h=1.62&f=0.43&m=18.5'],
  ['F MUSCLE', 's=1&sx=0&a=28&h=1.67&f=0.18&m=19.5'],
]

/** azimuth, pose */
type View = [number, string]
interface Region { views: View[]; frame(b: Body): { target: [number, number, number]; span: number } }

const s = (b: Body) => b.measures.stature / 1.7
export const REGIONS: Record<string, Region> = {
  leg: {
    views: [[90, 'stand'], [0, 'stand'], [180, 'stand'], [35, 'stand']],
    frame: (b) => ({ target: [b.measures.joints.knee[0], b.measures.heights.crotch * 0.54, 0], span: b.measures.heights.crotch * 1.12 }),
  },
  foot: {
    views: [[90, 'stand'], [30, 'stand'], [180, 'stand'], [-50, 'stand']],
    frame: (b) => ({ target: [b.measures.joints.ankle[0], 0.085 * s(b), 0.035], span: 0.33 * s(b) }),
  },
  pelvis: {
    views: [[90, 'stand'], [180, 'stand'], [35, 'stand'], [90, 'kneeUp'], [145, 'squat']],
    frame: (b) => ({ target: [0, b.measures.heights.crotch + 0.06, 0], span: 0.6 * s(b) }),
  },
  trunk: {
    views: [[0, 'stand'], [90, 'stand'], [180, 'stand'], [35, 'stand'], [90, 'trunk']],
    frame: (b) => ({ target: [0, b.measures.heights.chest - 0.07, 0], span: 0.92 * s(b) }),
  },
  shoulder: {
    views: [[0, 'stand'], [180, 'stand'], [35, 'stand'], [0, 'armsUp'], [150, 'armsForward']],
    frame: (b) => ({ target: [b.measures.joints.shoulder[0] * 0.6, b.measures.joints.shoulder[1] - 0.04, 0], span: 0.68 * s(b) }),
  },
  hand: {
    views: [[0, 'rest'], [90, 'rest'], [-60, 'rest'], [40, 'fist']],
    frame: (b) => {
      const w = b.measures.joints.wrist
      return { target: [w[0] + 0.05, w[1] - 0.06, w[2] + 0.015], span: 0.27 * s(b) }
    },
  },
}

const [tag = 'now', ...wanted] = process.argv.slice(2)
const names = wanted.length ? wanted : Object.keys(REGIONS)
const bodies = BUILDS.map(([name, query]) => ({ name, body: buildBody(fromQuery(query)) }))
const WIDTH = 360, HEIGHT = 440
for (const name of names) {
  const region = REGIONS[name]
  mkdirSync(`out/${tag}/cells`, { recursive: true })
  const shapes = new Map<string, Float32Array>()
  const rows = bodies.map(({ name: who, body }, r) =>
    region.views.map(([azimuth, pose], v) => {
      const key = `${r}:${pose}`
      if (pose !== 'rest' && !shapes.has(key)) shapes.set(key, posed(body, POSES[pose]))
      const frame = region.frame(body)
      // the fist is seen with the forearm raised, so the camera follows the hand
      if (pose === 'fist') {
        const p = shapes.get(key)!
        let best = 0
        const hand = body.skinIndex
        for (let i = 0; i < body.positions.length / 3; i++) if (body.positions[i * 3] > body.positions[best * 3] && hand[i * 4] !== undefined) best = i
        frame.target = [p[best * 3], p[best * 3 + 1] + 0.03, p[best * 3 + 2]]
      }
      const picture = render(clay(body, shapes.get(key)), { azimuth, elevation: 6, ...frame }, { width: WIDTH, height: HEIGHT, floor: false })
      if (v === 0) label(picture, who, 8, 8, 2)
      if (r === 1 || r === 5) writeFileSync(`out/${tag}/cells/${name}-${r}-${v}.bin`, picture.rgb)
      return picture
    }),
  )
  const page = sheet(rows)
  writePng(`out/${tag}/${name}.png`, page.width, page.height, page.rgb)
  // before and after, average man and woman at the same angles
  if (tag !== 'before' && existsSync(`out/before/cells/${name}-1-0.bin`)) {
    const load = (r: number, v: number): Picture => ({ width: WIDTH, height: HEIGHT, rgb: new Uint8Array(readFileSync(`out/before/cells/${name}-${r}-${v}.bin`)) })
    const pair = sheet(
      [1, 5].flatMap((r) => {
        const old = region.views.map((_, v) => load(r, v))
        label(old[0], 'BEFORE', 8, HEIGHT - 20, 2)
        const now = rows[r].map((c) => ({ ...c, rgb: c.rgb.slice() }))
        label(now[0], 'AFTER', 8, HEIGHT - 20, 2)
        return [old, now]
      }),
    )
    writePng(`out/${tag}/pair-${name}.png`, pair.width, pair.height, pair.rgb)
  }
  console.log(`out/${tag}/${name}.png ${page.width}x${page.height}`)
}
