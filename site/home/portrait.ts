/** Where the camera of the start stands: a portrait on the first screen, and the whole person once the panel has come up over their legs. */

/**
 * How somebody is framed on the first screen: how much of them the picture shows from top to bottom, how far down it their crown is, both as shares, from which side they are seen, and how many meters before their feet the middle of them is: arms hang before the body, so whoever is seen from the side would stand beside the middle of the picture.
 * site/media.ts draws the pictures of the cast through the same window, a little larger on all sides, as `.figure` in home.css says.
 */
export const FRAME = { shows: 0.8, crown: 0.14, side: 20, middle: 0.06 }
/** How wide somebody is from hand to hand, for the root of their weight in kilos over their height in meters: measured on the eight of the cast, 0.079 to 0.089. And the pixels that a narrow screen keeps free on both sides. */
const BROAD = { each: 0.085, free: 26 }
/**
 * How wide the arms of somebody who walks and stops swing, seen from the side that needs the most: this much of their height, and this much for their weight as above. Arms swing further back than ahead, so the middle of the picture goes back by `behind` meters. Somebody short and heavy holds their arms further from the body: from `usual` on, `stout` more for the girth in each meter of their height. Measured on the eight of the cast, as they are and as short, tall, light and heavy as they can be.
 * A foot that is left behind goes further out than any hand, in the lowest `foot` of their height. On the first screen that much stays under the edge of the picture: with the foot in it, they would be half as large.
 */
const SWING = { height: 0.31, each: 0.047, stout: 0.12, usual: 4.6, free: 8, behind: 0.03, foot: 0.2 }
/** Share of the panel that has come up just before its button for walking comes into sight on a phone. From there on a walk begins with the head where it was. */
const PRESSED = 0.4
/** Milliseconds in which whoever walks goes down until their feet are under the edge of the first screen, and in which they come up again: from `still` after they were asked to stop, when their steps get shorter. */
const SINK = { down: 1000, still: 400, up: 1800 }
/** Below the first screen: meters that stand between the bar and the feet, so that a tall person is seen to be taller, and the pixels kept free above and below. */
const WHOLE = { meters: 2.04, above: 60, below: 34 }

/** The canvas, how much of it the panel covers once it is up, and how far the page has gone down, in pixels. */
interface Place { wide: number; tall: number; covered: number; gone: number }
/** `height` in meters, and `girth`, the root of their weight over it. */
interface Figure { height: number; girth: number }

/** How far down somebody has gone after `ms` more milliseconds, from 0 to 1. `stopping` says for how long they have been asked to stop, and is 0 while they walk. */
export const sinking = (sink: number, ms: number, stopping: number) => (stopping < SINK.still ? Math.min(1, sink + ms / SINK.down) : Math.max(0, sink - ms / SINK.up))

/** `share` goes from the first screen to the whole person, `stride` from standing to walking, and `sink` from where somebody stands to where a walk hides their feet. Sizes are pixels of a meter. */
export function portrait({ wide, tall, covered, gone }: Place, { height, girth }: Figure, share: number, stride: number, sink: number) {
  const most = tall / (FRAME.shows * height), near = Math.min(most, (wide - 2 * BROAD.free) / (BROAD.each * girth))
  const floor = tall - covered - WHOLE.below, far = Math.max(1, floor - WHOLE.above) / WHOLE.meters
  const standing = near * (far / near) ** share
  const swinging = (wide - 2 * SWING.free) / (SWING.height * height + SWING.each * girth + SWING.stout * Math.max(0, girth / height - SWING.usual)), pixels = standing * Math.min(1, swinging / standing) ** stride
  // Back at the top of the page, whoever walks stands as much lower as it takes to keep their feet under the edge.
  const low = sink * sink * (3 - 2 * sink) * Math.max(0, (1 - FRAME.crown) * tall - (1 - SWING.foot) * height * Math.min(near, swinging)) * Math.max(0, 1 - gone / (PRESSED * covered))
  // Whoever begins to walk keeps their crown where it is, under the title, and the room for their hands comes from below.
  const crown = (FRAME.crown * tall + height * near) * (1 - share) + floor * share - height * standing + low
  return {
    at: [0, height + (crown - tall / 2) / pixels, FRAME.middle - SWING.behind * stride] as const,
    /** meters from top to bottom, and from side to side where a walk needs more than somebody who stands */
    shows: tall / standing, width: pixels < standing ? wide / pixels : undefined,
    crown, size: pixels / most,
  }
}
