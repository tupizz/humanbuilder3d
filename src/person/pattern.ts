/** Where the fat goes: how the sizes of people of one height, weight and age part between hips and belly. */
import { mix, type Person } from './person.ts'

/** how far waist by hip goes from the middle to each end, women and men */
const HIPS = [0.185, 0.122], BELLY = [0.045, 0.027]

/** What goes with a waist by hip that is 1 larger, metres, women and men: ANSUR II, less what height, weight and age say. Its middle woman is 1.63 m tall, its middle man 1.76. */
const WITH = {
  waist: [0.82, 0.832], seat: [-0.252, -0.208], thigh: [-0.199, -0.171], lowerThigh: [-0.161, -0.094], calf: [-0.119, -0.096], chest: [0.34, 0.191], chestDeep: [0.1, 0.066], upperArm: [-0.014, -0.147], forearm: [-0.015, -0.097], wrist: [-0.001, -0.02], ankle: [-0.039, -0.039],
  waistWide: [0.244, 0.237], waistDeep: [0.222, 0.252], seatWide: [-0.088, -0.038],
}

/** What this person's pattern adds to a size, metres; nothing at 0.5. */
export function patternAdds({ fatPattern, sex, height }: Person, size: keyof typeof WITH): number {
  const way = 2 * fatPattern - 1, end = way < 0 ? HIPS : BELLY
  return (height / mix(1.63, 1.76, sex)) * way * mix(end[0], end[1], sex) * mix(WITH[size][0], WITH[size][1], sex)
}
