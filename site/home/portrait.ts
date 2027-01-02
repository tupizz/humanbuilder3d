/** Where the camera of the start stands: a portrait on the first screen, and the whole person once the panel has come up over their legs. */

/**
 * How somebody is framed on the first screen: how much of them the picture shows from top to bottom, how far down it their crown is, both as shares, from which side they are seen, and how many meters before their feet the middle of them is: arms hang before the body, so whoever is seen from the side would stand beside the middle of the picture.
 * site/media.ts draws the pictures of the cast through the same window, a little larger on all sides, as `.figure` in home.css says.
 */
export const FRAME = { shows: 0.8, crown: 0.14, side: 20, middle: 0.06 }
/** How wide somebody is from hand to hand, for the root of their weight in kilos over their height in meters: measured on the eight of the cast, 0.079 to 0.089. And the pixels that a narrow screen keeps free on both sides. */
const BROAD = { each: 0.085, free: 26 }
/**
 * How wide the arms of somebody who walks and stops swing, seen from the side that needs the most: this much of their height, and this much for their weight as above. Measured on the eight of the cast, as they are and as heavy as they can be.
 * The feet go further out, but they are low: the panel or the edge of the picture is over them from where the button can be pressed.
 */
const SWING = { height: 0.36, each: 0.04, free: 8 }
/** Below the first screen: meters that stand between the bar and the feet, so that a tall person is seen to be taller, and the pixels kept free above and below. */
const WHOLE = { meters: 2.04, above: 60, below: 34 }

/** The canvas, and how much of it the panel covers once it is up, in pixels. */
interface Place { wide: number; tall: number; covered: number }
/** `height` in meters, and `girth`, the root of their weight over it. */
interface Figure { height: number; girth: number }

/** `share` goes from the first screen to the whole person, and `stride` from standing to walking. Sizes are pixels of a meter. */
export function portrait({ wide, tall, covered }: Place, { height, girth }: Figure, share: number, stride: number) {
  const most = tall / (FRAME.shows * height), near = Math.min(most, (wide - 2 * BROAD.free) / (BROAD.each * girth))
  const floor = tall - covered - WHOLE.below, far = Math.max(1, floor - WHOLE.above) / WHOLE.meters
  const standing = near * (far / near) ** share
  const pixels = standing * Math.min(1, (wide - 2 * SWING.free) / ((SWING.height * height + SWING.each * girth) * standing)) ** stride
  // Whoever begins to walk keeps their crown where it is, under the title, and the room for their hands comes from below.
  const crown = (FRAME.crown * tall + height * near) * (1 - share) + floor * share - height * standing
  return {
    at: [0, height + (crown - tall / 2) / pixels, FRAME.middle] as const,
    /** meters from top to bottom, and from side to side where a walk needs more than somebody who stands */
    shows: tall / standing, width: pixels < standing ? wide / pixels : undefined,
    crown, size: pixels / most,
  }
}
