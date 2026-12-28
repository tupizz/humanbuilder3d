// Person record -> named shape values in millimetres and degrees.
import { createRng } from '../person/rng.ts'
import { measure } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { clamp, lerp, smoothstep } from './math.ts'
import { tissue, type TissuePoint } from './form.ts'

// [female mean, female sd, male mean, male sd, loadings on size, breadth, length, fat]
type Row = [number, number, number, number, number?, number?, number?, number?]

export const table = {
  // ANSUR II (US Army, public release), head and ear
  headLength: [189.8, 7.45, 199.5, 7.02, 0.6, 0, 0.2, 0.15],
  headBreadth: [147.8, 5.19, 154.3, 5.53, 0.3, 0.75, 0, 0.2],
  headHeight: [126.5, 6.55, 131.1, 6.16, 0.5, 0.2, 0, 0],
  earLength: [59.4, 3.88, 64.2, 4.51, 0.35, 0, 0.1, 0.2],
  earBreadth: [33.2, 2.77, 36.1, 3.0, 0.2, 0, 0, 0.1],
  earProtrusion: [20.4, 2.66, 23.2, 3.0, 0, 0.1, 0, 0],
  // Brazilian adults 18-30, stereophotogrammetry (Ribeirao Preto, 30 + 30)
  faceBreadth: [137.03, 6.38, 144.47, 8.16, 0.35, 0.65, -0.1, 0.45],
  jawBreadth: [114.85, 7.38, 120.06, 8.2, 0.3, 0.45, -0.2, 0.55],
  foreheadBreadth: [113.25, 5.58, 119.12, 5.1, 0.35, 0.6, 0, 0.1],
  intercanthal: [32.26, 1.84, 32.85, 2.91, 0.2, 0.35, 0, 0],
  biocular: [85.98, 3.46, 88.85, 3.72, 0.4, 0.55, 0, 0],
  mouthWidth: [49.1, 2.73, 51.76, 3.31, 0.35, 0.3, 0, 0.15],
  noseWidth: [32.68, 2.44, 37.0, 3.42, 0.2, 0.25, -0.1, 0.25],
  noseHeight: [51.21, 3.45, 52.65, 3.17, 0.35, 0, 0.7, 0],
  noseLength: [44.75, 3.2, 46.69, 3.86, 0.3, 0, 0.65, 0],
  noseProtrusion: [18.86, 2.65, 19.62, 2.24, 0.2, -0.1, 0.1, 0],
  lowerFace: [60.64, 4.71, 67.69, 5.03, 0.3, 0, 0.6, 0.1],
  upperLip: [21.67, 1.97, 23.82, 2.14, 0.2, 0, 0.45, 0],
  upperVermilion: [8.3, 1.48, 8.77, 1.8],
  lowerVermilion: [10.47, 1.66, 10.73, 3.09],
  chinHeight: [21.98, 3.44, 24.98, 2.66, 0.2, 0, 0.45, 0],
  philtrumWidth: [11.21, 1.52, 13.07, 1.75],
  depthNasion: [113.52, 3.89, 122.31, 5.22, 0.75, 0, 0.1, 0.1],
  depthSubnasale: [118.39, 4.41, 129.73, 4.77, 0.7, 0, 0.1, 0.1],
  depthChin: [132.44, 6.23, 146.64, 6.16, 0.6, 0, 0.25, 0.15],
  // Forms that the sources above do not measure: means and spreads are our own, by sex.
  eyeHeight: [10.6, 1.1, 10.2, 1.1],
  canthalTilt: [5, 3, 3, 3],
  creaseHeight: [5.8, 1.7, 4.8, 1.6],
  lidHood: [0.2, 0.8, 0.5, 0.9],
  innerFold: [-0.3, 0.7, -0.3, 0.7],
  eyeSet: [-0.3, 1.6, 0.2, 1.7],
  browHeight: [14, 2.4, 10.5, 2.2],
  browArch: [1.3, 0.6, 0.3, 0.6],
  browRidge: [-0.7, 0.8, 2.6, 1.3],
  socket: [1.2, 1.4, 2, 1.5],
  orbitRim: [-0.3, 1.3, 1.2, 1.4],
  foreheadSlope: [-0.6, 1.8, 3.2, 2.4],
  foreheadRound: [2, 1.5, -0.2, 1.5],
  temple: [1.4, 1.6, 2, 1.7],
  cheekbone: [0.6, 2.8, 0.6, 2.8],
  buccal: [0.2, 2.2, 2.2, 2.4, 0, 0, 0, -1],
  cheekFullness: [1.9, 1.6, -0.2, 1.6, 0, 0, 0, 0.8],
  jawFlare: [-3, 2.4, 2.4, 2.8, 0, 0.4, 0, 0.3],
  jawDrop: [-1, 2.5, 2, 2.5],
  jawCrisp: [0.1, 1, 0.6, 1, 0, 0, 0, -0.8],
  chinProjection: [-0.6, 3, 1.2, 3.2],
  chinSquare: [-0.9, 0.6, 0.6, 0.6],
  chinCleft: [-0.4, 0.8, 0.1, 1],
  chinWidth: [31, 3.6, 43, 4.5, 0.2, 0.4, 0, 0.2],
  ramusHeight: [55, 5, 67, 5.8, 0.4, 0, 0.35, 0],
  occiput: [0, 4.5, 0, 4.5],
  vault: [0, 2.5, 0, 2.5],
  parietal: [0, 2.2, 0, 2.2],
  bridgeHeight: [-0.6, 2.2, 0.6, 2.4],
  bridgeWidth: [14, 2.2, 16, 2.4, 0.2, 0.2, 0, 0],
  noseHump: [-0.5, 1.4, 0.8, 1.7],
  tipRotation: [6, 7, -1, 7],
  tipWidth: [13.5, 2.8, 16.5, 3.2],
  alarFlare: [0, 1.4, 0.5, 1.6],
  wingHeight: [0, 1.5, 0, 1.5],
  lipProtrusion: [0, 2, 0, 2],
  cupidBow: [1.1, 0.55, 0.7, 0.5],
  cornerLift: [2.4, 0.9, 2.3, 0.9],
  earLean: [9, 5, 11, 5],
  earLobe: [0, 1, 0, 1],
  neckGirth: [329.8, 19.2, 397.6, 25.8, 0.3, 0.2, 0, 0.75],
} satisfies Record<string, Row>

// Kinds of ear, drawn apart from the rest: how broad the top is, how far the rim rolls, how high the inner ridge stands.
const earKinds = {
  earTop: [0, 1, 0, 1], helixRoll: [0, 1, 0, 1], antihelix: [0, 1, 0, 1], conchaDepth: [0, 1, 0, 1], tragus: [0, 1, 0, 1],
  // how much the seam of the lips waves, and how low the upper lip hangs in the middle
  seamWave: [0, 1, 0, 1], tubercle: [0, 1, 0, 1],
  // how strongly age shows under the eyes and on the throat
  bags: [0, 1, 0, 1], bands: [0, 1, 0, 1],
} satisfies Record<string, Row>

export type ShapeName = keyof typeof table | keyof typeof earKinds
export type Shape = Record<ShapeName, number> & Record<`depth_${TissuePoint}`, number> & {
  maleness: number
  ageing: number // 0 at 28 and younger, 1 at 76
  nasolabial: number // depth of the fold, mm
}

// What a person may set by hand, in standard deviations.
export const faceControls = {
  width: { faceBreadth: 1, headBreadth: 0.7, foreheadBreadth: 0.7, headLength: -0.3, lowerFace: -0.5, noseHeight: -0.3 },
  jaw: { jawFlare: 0.8, chinSquare: 0.6, jawBreadth: 1.2, chinWidth: 0.8, depthChin: 0.5, chinHeight: 0.5, ramusHeight: 0.5 },
  cheeks: { cheekbone: 1.2, cheekFullness: 0.4, buccal: -0.3 },
  forehead: { socket: 0.5, browRidge: 1, foreheadSlope: 0.8, foreheadBreadth: 0.3 },
  noseWidth: { noseWidth: 1.2, bridgeWidth: 0.7 },
  noseProfile: { bridgeHeight: 0.8, noseHump: 0.9, noseProtrusion: 0.7, tipRotation: -0.6 },
  eyes: { eyeHeight: 1, biocular: 0.4, canthalTilt: 0.8, creaseHeight: 0.5 },
  mouth: { mouthWidth: 0.6, upperVermilion: 1.1, lowerVermilion: 1.1, lipProtrusion: 0.8 },
} satisfies Record<string, Partial<Record<ShapeName, number>>>

export type FaceControl = keyof typeof faceControls

// Four unnamed poles of the Brazilian mix; each person is a blend. Offsets are in standard
// deviations, guessed from the direction of published group differences.
const poles: Partial<Record<ShapeName, number>>[] = [
  { noseWidth: -0.5, bridgeHeight: 0.6, occiput: -0.4, chinProjection: 0.2, noseProtrusion: 0.5, upperVermilion: -0.5, lowerVermilion: -0.4, headLength: -0.1, lipProtrusion: -0.5 },
  { noseWidth: 1.1, bridgeHeight: -0.8, occiput: 0.8, tipWidth: 0.8, alarFlare: 0.6, bridgeWidth: 0.7, noseProtrusion: -0.6, upperVermilion: 1.1, lowerVermilion: 0.9, headLength: 0.4, lipProtrusion: 1.2, intercanthal: 0.5, mouthWidth: 0.4, foreheadSlope: -0.2, cheekbone: 0.1 },
  { faceBreadth: 0.5, innerFold: 1.6, lidHood: 0.7, occiput: -0.9, socket: -0.8, cheekbone: 0.8, bridgeHeight: -0.7, intercanthal: 0.6, creaseHeight: -1.3, canthalTilt: 0.8, browRidge: -0.5, headLength: -0.5, noseProtrusion: -0.5, eyeHeight: -0.5 },
  { noseWidth: 0.1, socket: 0.5, parietal: 0.5, noseHump: 0.8, noseLength: 0.3, browRidge: 0.3, biocular: 0.2, eyeHeight: 0.4, lowerVermilion: 0.2, creaseHeight: 0.4 },
]

export function poleWeights(seed: number): number[] {
  const random = createRng(seed, 'face.mix')
  const raw = [0.44, 0.22, 0.08, 0.26].map((share) => Math.pow(-Math.log(1 - random.next()), 2.2) * share)
  const sum = raw.reduce((a, b) => a + b)
  return raw.map((w) => w / sum)
}

export function shapeOf(person: Person): Shape {
  const random = createRng(person.seed, 'face.shape')
  const size = random.normal(), breadth = random.normal(), long = random.normal()
  const weights = poleWeights(person.seed)
  const average = [0.44, 0.22, 0.08, 0.26]
  const male = clamp(person.sex, 0, 1)
  // Fat share against the typical share for the sex, in standard deviations.
  const fat = clamp((person.fat - lerp(0.29, 0.19, male)) / 0.07, -2, 3)
  const age = clamp(person.age, 18, 90)
  const old = clamp((age - 30) / 45, 0, 1)
  const shape = {} as Shape
  const body = measure(person)
  for (const name of Object.keys(table) as (keyof typeof table)[]) {
    const [fm, fs, mm, ms, ls = 0, lb = 0, ll = 0, lf = 0] = table[name] as Row
    const own = Math.sqrt(Math.max(0.15, 1 - ls * ls - lb * lb - ll * ll))
    let z = ls * size + lb * breadth + ll * long + own * random.normal()
    let pole = 0
    for (let p = 0; p < 4; p++) pole += (weights[p] - average[p]) * (poles[p][name] ?? 0)
    z = clamp(z * 0.95 + pole, -2.2, 2.2)
    const drawn = z
    z += lf * clamp(fat, -1.5, 2.5) * 0.75
    let byHand = 0
    for (const [control, effects] of Object.entries(faceControls)) {
      const amount = clamp(person.face[control] ?? 0, -2.5, 2.5)
      byHand += amount * ((effects as Partial<Record<ShapeName, number>>)[name] ?? 0)
    }
    shape[name] = lerp(fm, mm, male) + clamp(z + byHand, -3, 3) * lerp(fs, ms, male)
    // The body decides the size of the head; the face only varies around it.
    const sd = lerp(fs, ms, male)
    if (name === 'headLength') shape[name] = body.head.length * 1000 + clamp(drawn * 0.6 + byHand, -2, 2) * sd
    if (name === 'headBreadth') shape[name] = body.head.breadth * 1000 + clamp(drawn * 0.6 + byHand, -2, 2) * sd
  }
  const ear = createRng(person.seed, 'face.ear')
  for (const name of Object.keys(earKinds) as (keyof typeof earKinds)[]) shape[name] = clamp(ear.normal(), -1.8, 1.8)
  shape.bags = 1 + 0.3 * shape.bags
  shape.bands = 1 + 0.35 * shape.bands
  // Chin and nose base sit on the same skull: drawn apart, some chins fall far behind.
  const usualGap = lerp(table.depthChin[0] - table.depthSubnasale[0], table.depthChin[2] - table.depthSubnasale[2], male)
  shape.depthChin = shape.depthSubnasale + clamp(shape.depthChin - shape.depthSubnasale, usualGap - 4, usualGap + 4)
  // The skull is widest on the parietal bones, never just over the ears.
  shape.parietal = Math.max(shape.parietal, -0.8)
  shape.headHeight = (person.height - body.head.tragionY) * 1000
  shape.neckGirth = body.girth.neck * 1000
  // Long and narrow skulls to short and broad ones.
  const round = clamp(random.normal(), -2, 2)
  shape.headBreadth += 3.4 * round
  shape.headLength -= 4 * round
  // The cheekbones follow the skull and stay inside it: bizygomatic is about 0.93 of head breadth.
  const skull = lerp(table.headBreadth[0], table.headBreadth[2], male)
  shape.faceBreadth = Math.min(shape.faceBreadth + 0.5 * (shape.headBreadth - skull), shape.headBreadth * 0.955)
  // So does the jaw inside the cheekbones; as wide as they are it makes a box.
  shape.jawBreadth = Math.min(shape.jawBreadth, shape.faceBreadth * 0.87)
  shape.jawFlare = Math.min(shape.jawFlare, 2)
  // Young adult -> 41-65, Brazilian women (Tab. in docs/SOURCES.md); applied to both sexes.
  shape.eyeHeight -= 1.3 * old
  shape.noseWidth += 1.8 * old
  shape.mouthWidth += 1.8 * old
  shape.upperLip += 2.1 * old
  shape.upperVermilion -= 2.8 * old + 1.4 * smoothstep(55, 75, age)
  shape.lowerVermilion -= 3.6 * old + 1 * smoothstep(55, 75, age)
  shape.maleness = male
  shape.ageing = clamp((age - 28) / 48, 0, 1.1)
  shape.nasolabial = Math.max(0.25, 0.5 + 3.6 * shape.ageing + 0.3 * fat + 0.3 * random.normal())
  // With age the brow and the tip of the nose come down and the upper lid folds over.
  shape.browHeight -= 2 * shape.ageing
  shape.lidHood += 2 * shape.ageing
  shape.tipRotation -= 5 * shape.ageing
  shape.cornerLift -= 0.8 * shape.ageing
  shape.jawCrisp -= 1.6 * shape.ageing
  for (const [name, [, female, male_, sd, perFat]] of Object.entries(tissue)) {
    shape[`depth_${name as TissuePoint}`] = lerp(female, male_, male) + sd * 0.6 * clamp(random.normal(), -2, 2) + perFat * clamp(fat, -1.2, 2.5)
  }
  // Ears keep growing in adult life (ANSUR II correlation with age).
  shape.earLength += (age - 29) * 0.07
  return shape
}
