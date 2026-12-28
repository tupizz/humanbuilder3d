// GNM_DIR=... node tools/gnm/clay.ts <name> [round] [size] : the twelve in bare clay, from three sides.
import { render, type Picture } from '../preview/raster.ts'
import { sheet } from '../preview/sheet.ts'
import { writePng } from '../preview/png.ts'
import { readModel, readSampler, shape, twelve, VERTICES } from './model.ts'

const [name, round = '1', size = '330', from = '0', to = '12'] = process.argv.slice(2)
const model = readModel(), sample = readSampler()
const cornea = model.group('eye_exteriors'), iris = model.group('irises'), pupil = model.group('pupils'), sock = model.group('mouth_sock')
const triangles: number[] = []
for (let t = 0; t < model.triangles.length; t += 3) if (!cornea[model.triangles[t]]) triangles.push(...model.triangles.subarray(t, t + 3))
const indices = Uint32Array.from(triangles)
const colors = new Float32Array(VERTICES * 3)
for (let i = 0; i < VERTICES; i++) colors.set(iris[i] || pupil[i] ? [0.2, 0.19, 0.18] : sock[i] ? [0.12, 0.08, 0.07] : [0.5, 0.47, 0.44], i * 3)

const rows: Picture[][] = []
twelve(+round).slice(+from, +to).forEach((who) => {
  const identity = sample(who), positions = shape(model, identity)
  console.log(who.seed, who.sex ? 'M' : 'F', who.age, who.blend.map((b) => b.toFixed(2)).join(' '), 'largest', Math.max(...identity.map(Math.abs)).toFixed(2))
  rows.push([0, 38, 90].map((azimuth) => render([{ positions, indices, colors }], { azimuth, elevation: 0, target: [0, 0.27, 0.03], span: 0.36 }, { width: +size, height: Math.round(+size * 1.15), floor: false })))
})
const picture = sheet(rows)
writePng(`out/${name}.png`, picture.width, picture.height, picture.rgb)
