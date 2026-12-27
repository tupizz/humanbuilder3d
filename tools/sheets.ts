/**
 * node tools/sheets.ts [people|poses|close|walk ...]  -  the review pictures, into out/.
 */
import { FOCUS, clay, posed } from '../src/body/preview.ts'
import { buildBody } from '../src/body/build.ts'
import { computeCorrectives, correctiveWeights } from '../src/body/correctives.ts'
import { headStandin } from '../src/body/headStandin.ts'
import { skin, skinMatrices } from '../src/body/pose.ts'
import { neighbours } from '../src/body/smooth.ts'
import { createRig } from '../src/motion/solver.ts'
import { gait, walk } from '../src/motion/walk.ts'
import { joinPerson } from '../src/person/join.ts'
import { POSES } from '../src/body/poses.ts'
import { fromQuery } from '../src/person/url.ts'
import { writePng } from './preview/png.ts'
import { render, type Camera, type Picture, type PreviewMesh, type RenderOptions } from './preview/raster.ts'
import { label, sheet } from './preview/sheet.ts'

export const EIGHT: [string, string][] = [
  ['A', 's=11&sx=1&a=24&h=1.86&f=0.1&m=21.5&p.legs=1'],
  ['B', 's=12&sx=0&a=31&h=1.56&f=0.24&m=16&fp=0.2'],
  ['C', 's=13&sx=1&a=52&h=1.7&f=0.36&m=21&fp=0.9'],
  ['D', 's=14&sx=0&a=27&h=1.78&f=0.18&m=15&p.legs=1.6&p.shoulders=-0.5'],
  ['E', 's=15&sx=1&a=29&h=1.74&f=0.13&m=25&p.shoulders=1.5'],
  ['F', 's=16&sx=0&a=58&h=1.62&f=0.44&m=18.5&fp=0.35'],
  ['G', 's=17&sx=1&a=70&h=1.64&f=0.24&m=17&fp=0.85'],
  ['H', 's=18&sx=0&a=22&h=1.68&f=0.2&m=18.5&fp=0.3&p.hips=1'],
]
const THREE: [string, string][] = [
  ['LEAN', 's=1&sx=1&h=1.78&f=0.1&m=21'],
  ['AVERAGE', 's=1&sx=0&h=1.63&f=0.29&m=17'],
  ['HEAVY', 's=1&sx=1&h=1.72&f=0.38&m=22'],
]

function cell(name: string, meshes: PreviewMesh[], camera: Camera, options: RenderOptions, scale = 3): Picture {
  const picture = render(meshes, camera, options)
  if (name) label(picture, name, 8, 8, scale)
  return picture
}

const save = (name: string, rows: Picture[][]) => {
  const s = sheet(rows)
  writePng(`out/${name}.png`, s.width, s.height, s.rgb)
  console.log(`out/${name}.png ${s.width}x${s.height}`)
}

const makers: Record<string, () => void> = {
  people() {
    const bodies = EIGHT.map(([name, query]) => {
      const person = fromQuery(query)
      return { name, person, meshes: clay(buildBody(person)) }
    })
    const tallest = Math.max(...bodies.map((b) => b.person.height))
    // one scale for everybody, so that heights compare
    for (const [view, azimuth] of [['front', 0], ['side', 90], ['back', 180], ['three', 35]] as const) {
      const cells = bodies.map(({ name, person, meshes }) =>
        cell(`${name} ${person.height.toFixed(2)}`, meshes, { azimuth, elevation: 3, target: [0, tallest / 2, 0], span: tallest * 1.05 }, { width: 400, height: 900 }),
      )
      save(`people-${view}`, [cells.slice(0, 4), cells.slice(4)])
    }
  },
  poses() {
    const bodies = THREE.map(([name, query]) => ({ name, body: buildBody(fromQuery(query)) }))
    const names = ['armsUp', 'armsForward', 'squat', 'trunk', 'kneeUp', 'forearm', 'fist']
    for (const [part, chosen] of [['a', names.slice(0, 4)], ['b', names.slice(4)]] as const) {
      save(`poses-${part}`, chosen.map((pose) =>
        bodies.flatMap(({ name, body }) => {
          const positions = posed(body, POSES[pose])
          const h = body.measures.stature
          let hi = 0
          for (let i = 1; i < positions.length; i += 3) hi = Math.max(hi, positions[i])
          const span = Math.max(h, hi) * 1.07
          return [35, 90].map((azimuth, k) => cell(k ? '' : `${name} ${pose}`, clay(body, positions), { azimuth, elevation: 6, target: [0, Math.max(h, hi) / 2, 0.05], span }, { width: 360, height: 560 }, 2))
        }),
      ))
    }
  },
  walk() {
    const person = fromQuery(THREE[1][1] + '&a=30&h=1.7&f=0.24&m=18')
    const body = buildBody(person)
    const rig = createRig(body.measures)
    const joined = joinPerson(body, headStandin(body.measures))
    const triangles = Array.from({ length: body.indices.length / 3 }, (_, t) => [body.indices[t * 3], body.indices[t * 3 + 1], body.indices[t * 3 + 2]])
    const morphs = computeCorrectives(body, body.measures, neighbours(triangles, body.positions.length / 3), ['hip_flexion_l', 'hip_flexion_r', 'knee_flexion_l', 'knee_flexion_r'])
    const speed = 1.3
    const period = gait(person, rig, speed).period
    let previous: ReturnType<typeof walk> | undefined
    const moments = Array.from({ length: 8 }, (_, i) => {
      const frame = (previous = walk(rig, person, speed, (i / 8) * period, previous?.angles))
      const weights = correctiveWeights(frame.angles)
      const shape = joined.positions.slice()
      for (const [name, delta] of Object.entries(morphs)) for (let v = 0; v < delta.length; v++) shape[v] += delta[v] * weights[name]
      const positions = skin(shape, joined.skinIndex, joined.skinWeight, skinMatrices(rig.rest, frame.world))
      return { frame, meshes: clay(body, positions) }
    })
    for (const [view, azimuth] of [['side', 90], ['front', 0]] as const) {
      const cells = moments.map(({ frame, meshes }, i) =>
        cell(`${i}/8`, meshes, { azimuth, elevation: 3, target: [0, person.height / 2, frame.travelled], span: person.height * 1.08 }, { width: view === 'side' ? 480 : 400, height: 820 }),
      )
      save(`walk-${view}`, [cells.slice(0, 4), cells.slice(4)])
    }
  },
  close() {
    const rows = THREE.map(([name, query]) => {
      const body = buildBody(fromQuery(query))
      const w = body.measures.joints.wrist
      const views: [string, number, number][] = [['hand', 0, 10], ['hand', 90, 10], ['foot', 55, 25], ['shoulder', 30, 10], ['shoulder', 160, 10], ['knee', 25, 5]]
      return views.map(([focus, azimuth, elevation], i) => {
        const frame = focus === 'hand' ? { target: [w[0] + 0.055, w[1] - 0.06, w[2] + 0.015] as [number, number, number], span: 0.26 } : FOCUS[focus](body)
        return cell(i ? '' : name, clay(body), { azimuth, elevation, ...frame }, { width: 440, height: 440, floor: false }, 2)
      })
    })
    save('close', rows)
  },
}

const wanted = process.argv.slice(2)
for (const name of wanted.length ? wanted : Object.keys(makers)) makers[name]?.()
