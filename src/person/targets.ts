import { female, male, type Measure } from './anthropometry.ts'
import { growthShare } from './growth.ts'
import { clamp, mix, weightOf, type Person } from './person.ts'
import { PULL, WAIST_GROWS, YEARS } from './years.ts'
import { add, lerp, scale, type Vec3 } from './vec.ts'

/** Siri's two-compartment densities, kg/m3. */
export function bodyDensity(fat: number): number {
  return 1 / (fat / 900.7 + (1 - fat) / 1100)
}

/** Fat share that the ANSUR II regressions already carry at a given body mass index (assumption, see SOURCES). */
export function usualFat(bmi: number, sex: number): number {
  return clamp(mix(0.3 + 0.012 * (bmi - 25.6), 0.21 + 0.012 * (bmi - 27.7), sex), 0.05, 0.5)
}

type Key = Exclude<keyof typeof male, 'stature' | 'weight'>

export interface Measures {
  stature: number
  weight: number
  density: number
  volume: number
  bmi: number
  /** fat above or below what usually comes with this height and weight */
  fatExtra: number
  heights: Record<'acromion' | 'axilla' | 'chest' | 'suprasternale' | 'cervicale' | 'tenthRib' | 'waist' | 'iliocristale' | 'trochanter' | 'crotch' | 'buttock' | 'knee' | 'malleolus', number>
  length: Record<'upperArm' | 'forearm' | 'hand' | 'palm' | 'foot' | 'span' | 'sitting', number>
  breadth: Record<'biacromial' | 'bideltoid' | 'chest' | 'waist' | 'hip' | 'bicristal' | 'hand' | 'foot' | 'heel', number>
  depth: Record<'chest' | 'waist' | 'buttock', number>
  girth: Record<'neck' | 'neckBase' | 'shoulder' | 'chest' | 'waist' | 'buttock' | 'thigh' | 'lowerThigh' | 'calf' | 'ankle' | 'biceps' | 'forearm' | 'wrist' | 'head' | 'hand' | 'ballOfFoot', number>
  head: { length: number; breadth: number; height: number; chinY: number; tragionY: number; eyeY: number; centreZ: number; bizygomatic: number }
  /** rest-pose joint centres, left side is +x */
  joints: Joints
  /** the learned body only: rest place of every bone, in the order of BONES */
  rest?: readonly Vec3[]
}

export interface Joints {
  pelvis: Vec3
  spine_01: Vec3
  spine_02: Vec3
  spine_03: Vec3
  neck_01: Vec3
  neck_02: Vec3
  head: Vec3
  jaw: Vec3
  eye: Vec3
  clavicle: Vec3
  scapula: Vec3
  shoulder: Vec3
  elbow: Vec3
  wrist: Vec3
  hip: Vec3
  knee: Vec3
  ankle: Vec3
  ball: Vec3
  toe: Vec3
  heel: Vec3
}

/** The sizes a person of this record is asked to have, in metres. The learned body is solved for them; the drawn body is built from them. */
export function targets(person: Person): Measures {
  const { height: h, sex, proportions: p, age } = person
  const weight = weightOf(person)
  const bmi = weight / h ** 2
  const fatExtra = person.fat - usualFat(bmi, sex)
  const child = clamp((18 - age) / 12, 0, 1)

  // The adult tables are read at the stature an adult of this build would have; children rescale below.
  const share = growthShare(age, sex)
  const adultH = h / share
  const adultW = weight / share ** 2
  const shrink = h / adultH
  const root = Math.sqrt(adultW / adultH)

  const get = (key: Key, offset = 0): number => {
    const one = (t: typeof female | typeof male) => {
      const m = t[key] as Measure
      const fitted = m.fit[0] + m.fit[1] * adultH + (m.fit[2] ?? 0) * root
      return fitted + offset * m.res
    }
    return mix(one(female), one(male), sex) * shrink
  }

  // the limbs were made for the stature this person had before the years took some
  const lost = YEARS.lost(person), before = (key: Key) => lost * mix((female[key] as Measure).fit[1], (male[key] as Measure).fit[1], sex)

  // Legs trade length with the trunk; the stature stays.
  const legShift = (p.legs * mix(female.crotchheight.res, male.crotchheight.res, sex) - child * 0.05) * shrink + before('crotchheight')
  const crotch = get('crotchheight') + legShift
  const up = (y: number) => {
    // heights above the crotch keep their share of what is left below the fixed top of the head
    const base = get('crotchheight')
    return crotch + ((y - base) * (h - crotch)) / (h - base)
  }
  const leg = crotch / get('crotchheight')

  const headScale = 1 + 0.04 * p.head + child * 0.22
  const headHeight = mix(0.218, 0.232, sex) * (adultH / mix(female.stature.mean, male.stature.mean, sex)) ** 0.3 * shrink * headScale
  const heights: Measures['heights'] = {
    acromion: Math.min(up(get('acromialheight')), h - headHeight - 0.045),
    axilla: up(get('axillaheight')),
    chest: up(get('chestheight')),
    suprasternale: Math.min(up(get('suprasternaleheight')), h - headHeight - 0.045),
    cervicale: Math.min(up(get('cervicaleheight')), h - headHeight + 0.015),
    tenthRib: up(get('tenthribheight')),
    waist: up(get('waistheightomphalion')),
    iliocristale: up(get('iliocristaleheight')),
    trochanter: get('trochanterionheight') * leg,
    crotch,
    buttock: get('buttockheight') * leg,
    knee: get('kneeheightmidpatella') * leg,
    malleolus: get('lateralmalleolusheight'),
  }

  const armScale = (1 - child * 0.04) * (1 + 0.035 * p.arms)
  const handScale = 1 + 0.045 * p.hands
  const footScale = 1 + 0.045 * p.feet
  const length = {
    upperArm: (get('acromionradialelength') + before('acromionradialelength')) * armScale,
    forearm: (get('radialestylionlength') + before('radialestylionlength')) * armScale,
    hand: (get('handlength') + before('handlength')) * handScale,
    palm: get('palmlength') * handScale,
    foot: (get('footlength') + before('footlength')) * footScale,
    span: get('span') * armScale,
    sitting: get('sittingheight') - before('crotchheight'),
  }

  const shoulderScale = 1 + 0.045 * p.shoulders
  const hipScale = 1 + 0.05 * p.hips
  const grown = YEARS.waist(person) + PULL.waist(person)
  const muscleBonus = -fatExtra
  const belly = fatExtra * mix(0.6, 1.4, person.fatPattern)
  const low = fatExtra * mix(1.4, 0.6, person.fatPattern)
  const breadth = {
    biacromial: get('biacromialbreadth') * shoulderScale + YEARS.shoulders(person),
    bideltoid: get('bideltoidbreadth') * (1 + 0.035 * p.shoulders) * (1 + 0.12 * muscleBonus) + YEARS.shoulders(person),
    chest: get('chestbreadth') * (1 + 0.1 * fatExtra),
    waist: get('waistbreadth') * (1 + 0.55 * belly) + grown * mix(...WAIST_GROWS.wide, sex),
    hip: get('hipbreadth') * hipScale * (1 + 0.2 * low),
    bicristal: get('bicristalbreadth') * hipScale + YEARS.hipBones(person),
    hand: get('handbreadth') * handScale,
    foot: get('footbreadthhorizontal') * footScale,
    heel: get('heelbreadth') * footScale,
  }
  const depth = {
    chest: get('chestdepth') * (1 + 0.15 * fatExtra),
    waist: get('waistdepth') * (1 + 1.0 * belly) + grown * mix(...WAIST_GROWS.deep, sex),
    buttock: get('buttockdepth') * (1 + 0.35 * low),
  }
  const girth = {
    neck: get('neckcircumference') * (1 + 0.25 * muscleBonus),
    neckBase: get('neckcircumferencebase') * (1 + 0.2 * muscleBonus),
    shoulder: get('shouldercircumference') * (1 + 0.2 * muscleBonus) * (1 + 0.02 * p.shoulders),
    chest: get('chestcircumference') * (1 + 0.1 * muscleBonus),
    waist: get('waistcircumference') * (1 + 0.6 * belly),
    buttock: get('buttockcircumference') * (1 + 0.2 * low) * (1 + 0.02 * p.hips),
    thigh: get('thighcircumference') * (1 + 0.15 * low),
    lowerThigh: get('lowerthighcircumference'),
    calf: get('calfcircumference') * (1 + 0.1 * muscleBonus),
    ankle: get('anklecircumference'),
    biceps: get('bicepscircumferenceflexed') * (1 + 0.28 * muscleBonus),
    forearm: get('forearmcircumferenceflexed') * (1 + 0.2 * muscleBonus),
    wrist: get('wristcircumference'),
    head: get('headcircumference') * headScale,
    hand: get('handcircumference') * handScale,
    ballOfFoot: get('balloffootcircumference') * footScale,
  }

  const chinY = h - headHeight
  const tragionY = h - get('tragiontopofhead') * headScale
  const head = {
    length: get('headlength') * headScale,
    breadth: get('headbreadth') * headScale,
    height: headHeight,
    chinY,
    tragionY,
    eyeY: h - headHeight * 0.485,
    centreZ: 0.022 * (h / 1.7),
    bizygomatic: get('bizygomaticbreadth') * headScale,
  }

  return {
    stature: h,
    weight,
    density: bodyDensity(person.fat),
    volume: weight / bodyDensity(person.fat),
    bmi,
    fatExtra,
    heights,
    length,
    breadth,
    depth,
    girth,
    head,
    joints: joints(person, heights, length, breadth, head),
  }
}

function joints(person: Person, y: Measures['heights'], length: Measures['length'], breadth: Measures['breadth'], head: Measures['head']): Joints {
  const s = person.height / 1.7
  const hipX = mix(0.086, 0.084, person.sex) * s * (1 + 0.035 * person.proportions.hips)
  const hip: Vec3 = [hipX, y.trochanter + 0.012 * s, 0.028 * s]
  const knee: Vec3 = [mix(hipX * 0.98, hipX * 1.02, person.sex), y.knee, 0.03 * s]
  const ankle: Vec3 = [mix(0.078, 0.095, person.sex) * s, y.malleolus + 0.008 * s, 0]
  const heelZ = -0.205 * length.foot
  const ball: Vec3 = [ankle[0] + 0.012 * s, 0.022 * s, heelZ + 0.72 * length.foot]
  const toe: Vec3 = [ankle[0] + 0.012 * s, 0.014 * s, heelZ + length.foot]
  const heel: Vec3 = [ankle[0], 0.02 * s, heelZ]

  const shoulder: Vec3 = [breadth.biacromial / 2 - 0.022 * s, y.acromion - 0.037 * s, 0.012 * s]
  // Rest pose: arms about 45 degrees from the body, elbows slightly bent forward, palms towards the thighs.
  const upper: Vec3 = [Math.SQRT1_2, -Math.SQRT1_2, 0]
  const elbow = add(shoulder, scale(upper, length.upperArm * 0.97))
  const bend = (11 * Math.PI) / 180
  const fore: Vec3 = [upper[0] * Math.cos(bend), upper[1] * Math.cos(bend), Math.sin(bend)]
  const wrist = add(elbow, scale(fore, length.forearm))

  const neck_01: Vec3 = [0, y.cervicale - 0.012 * s, -0.012 * s]
  const top: Vec3 = [0, head.tragionY - 0.014 * s, head.centreZ - 0.012 * s]
  return {
    pelvis: [0, hip[1] + 0.035 * s, 0.002 * s],
    spine_01: [0, mix(y.iliocristale, y.waist, 0.25) - 0.01 * s, -0.028 * s],
    spine_02: [0, mix(y.waist, y.chest, 0.45), -0.032 * s],
    spine_03: [0, y.chest + 0.005 * s, -0.045 * s],
    neck_01,
    neck_02: lerp(neck_01, top, 0.5),
    head: top,
    jaw: [0, head.tragionY - 0.012 * s, head.centreZ],
    eye: [0.031 * s, head.eyeY, head.centreZ + head.length / 2 - 0.022],
    clavicle: [0.018 * s, y.suprasternale - 0.008 * s, 0.045 * s],
    scapula: [0.075 * s, y.acromion - 0.035 * s, -0.07 * s],
    shoulder,
    elbow,
    wrist,
    hip,
    knee,
    ankle,
    ball,
    toe,
    heel,
  }
}
