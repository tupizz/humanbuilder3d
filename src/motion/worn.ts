/** What the clothes of a person tell the movement, once for each person and outfit. Until they do, the movement goes by the body and by trousers of a middling cut. */
export interface Worn {
  /** How high the cloth lies over a bent thigh, metres. With hips and knees bent as at the bottom of a crouch, how far whatever lies on top, cloth or
   *  bare skin, is from the line from the hip joint to the knee joint, straight above it: at 0.8, 0.9, 1 and 1.1 of the way to the knee,
   *  the highest point a palm there would meet. Without it, as in `wear({})`, nothing is worn there and the palm lies on the skin. */
  lap?: readonly [number, number, number, number]
}

/** Throws when what the clothes say cannot be, before any hand goes there. */
export function checked(worn?: Worn): Worn | undefined {
  if (worn?.lap && (worn.lap.length !== 4 || worn.lap.some((v, i) => !(v >= (i < 3 ? 0.03 : 0) && v < 0.35)))) throw new RangeError(`cloth cannot lie this high over a thigh: ${worn.lap.join(', ')} m`)
  return worn
}
