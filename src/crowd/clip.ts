/** What a clip of one's own is made with (docs/crowd.md, "Adding a clip"). */
import type { Frame } from './format.ts'

type Vec = [number, number, number]
type Turn = [number, number, number, number]

const times = ([ax, ay, az, aw]: Turn, [bx, by, bz, bw]: Turn): Turn => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
const moved = (q: Turn, [x, y, z]: Vec): Vec => { const [a, b, c] = times(times(q, [x, y, z, 0]), [-q[0], -q[1], -q[2], q[3]]); return [a, b, c] }

/** Turns a bone, with all that hangs from it, around its own joint: `axis` is a direction of the world of length 1, `angle` is in radians, against the clock for whoever the axis points at. */
export function turned(frame: Frame, parents: readonly number[], bone: number, axis: Vec, angle: number): Frame {
  const s = Math.sin(angle / 2), q: Turn = [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)], [x, y, z] = frame.place[bone]
  const under = (b: number): boolean => b === bone || (b >= 0 && under(parents[b]))
  return {
    turn: frame.turn.map((t, b) => (under(b) ? times(q, t) : t)),
    place: frame.place.map((p, b) => { if (!under(b)) return p; const [a, c, d] = moved(q, [p[0] - x, p[1] - y, p[2] - z]); return [x + a, y + c, z + d] }),
  }
}
