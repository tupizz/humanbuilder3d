/**
 * How age, build and sex change the way somebody moves. Where an amount comes from a study the comment names it;
 * the rest are our own choices (docs/movement.md, "Who changes what").
 */
import type { Measures } from '../person/measure.ts'
import { clamp, mix, type Person } from '../person/person.ts'

export interface Traits {
  /** hip joint height, metres: speeds and rhythms scale with it */
  leg: number
  /** speed the person picks, and the share of a young adult's step */
  comfortable: number
  /** speed of a run when nobody says how fast */
  running: number
  stepScale: number
  /** added to the share of the stride spent on the floor */
  stanceExtra: number
  /** half the distance between the two lines the feet walk on */
  halfWidth: number
  toeOut: number
  /** push of the ankle at toe-off and swing of knee, hip: share of a young lean adult's */
  ankle: number
  knee: number
  /** total ranges over a stride, degrees */
  pelvisTurn: number
  pelvisList: number
  chestTurn: number
  armSwing: number
  /** forward bend of the upper back, degrees, and knee bend when standing */
  stoop: number
  standKnee: number
  /** the least a knee bends on the way, degrees */
  softKnee: number
  /** degrees the neck is carried further ahead than in the body at rest */
  neck: number
  /** furthest the shin can lean over a planted foot, degrees */
  dorsi: number
  /** how fast the person changes posture, 1 a young adult */
  agility: number
}

/** Somebody standing. `over` is the place of the mass as a share of the way from the ankle to the ball of the foot, halfway
 *  between 136 adults on X-rays and a force plate (48 mm, PMC5382592) and 114 adults with markers (8.1 % of the leg).
 *  `back` is how far the trunk leans behind the hips so that ear and seventh vertebra come over the feet as theirs do, degrees. */
export const STANDS = { over: 0.36, back: 4.5 }

/** Piecewise line through (age, value) points. */
const byAge = (age: number, points: [number, number][]) => {
  if (age <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) if (age <= points[i][0]) return mix(points[i - 1][1], points[i][1], (age - points[i - 1][0]) / (points[i][0] - points[i - 1][0]))
  return points[points.length - 1][1]
}

export function traits(person: Person, m: Measures): Traits {
  const age = person.age
  const older = clamp((age - 55) / 30, 0, 1)
  const heavy = clamp(m.bmi - 25, 0, 20)
  const strong = clamp((person.muscle - mix(16.2, 19.8, person.sex)) / 4, -1, 1)
  const leg = m.joints.hip[1], agility = (1 - 0.35 * older) * (1 - 0.012 * heavy) * (1 + 0.1 * strong)
  return {
    leg,
    // Froude number of a comfortable walk; old adults about 14 % slower (PMC10828227), obese 11 % (PMC8434679)
    comfortable: 0.43 * Math.sqrt(9.81 * leg) * byAge(age, [[55, 1], [65, 0.95], [82, 0.83]]) * (1 - 0.006 * Math.max(0, m.bmi - 22)),
    running: 2.9 * Math.sqrt(leg / 0.87) * agility,
    // stride over height 1.44 to 1.28 with age (PMC10828227), 11 % shorter at BMI 40 (PMC8434679)
    stepScale: byAge(age, [[55, 1], [74, 0.95], [83, 0.89]]) * (1 - 0.005 * Math.max(0, m.bmi - 22)),
    // stance 59.2 to 61.9 % from BMI 22 to 40 (PMC8434679); 63 to 65 % from 70 to 85 (PMC3104090)
    stanceExtra: 0.0015 * Math.max(0, m.bmi - 22) + 0.025 * older,
    halfWidth: 0.047 * (m.stature / 1.7) + 0.0028 * heavy + 0.008 * older,
    toeOut: ((6 + 0.25 * heavy) * Math.PI) / 180,
    // ankle range 32 to 29 degrees with obesity (PMC8434679); less push with age is our own amount
    ankle: (1 - 0.006 * heavy) * (1 - 0.18 * older),
    knee: (1 - 0.005 * heavy) * (1 - 0.06 * older),
    // ranges by age and sex: PMC10828227; chest rotation with age also PMC4549059
    pelvisTurn: byAge(age, [[28, 9.9], [63, 8.1], [74, 6.3], [83, 6]]),
    pelvisList: byAge(age, [[28, 10.2], [50, 8.7], [63, 7.4], [74, 5.4]]) * mix(1.12, 0.86, person.sex),
    chestTurn: byAge(age, [[50, 6.8], [63, 6.6], [74, 5.5], [83, 4.9]]),
    // arm swing amplitude at usual speed by decade: PMC4549059 (dominant arm)
    armSwing: byAge(age, [[33, 50], [45, 42], [56, 42], [65, 37], [85, 30]]),
    // the body at rest already has the back and the neck of its age (src/person/posture.ts): a pose adds nothing to them
    neck: 0,
    stoop: clamp(-strong, 0, 1) * 3,
    // people stand on straight legs, 1.6 +- 4.5 degrees past straight at any age (PMC5382592); this much is left so that
    // the leg does not tremble as the weight sways
    standKnee: 2.5,
    softKnee: 3 + 5 * older + 0.12 * heavy,
    dorsi: 36 - 9 * older - 0.45 * heavy,
    agility,
  }
}
