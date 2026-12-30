/** How far the feet of somebody slide and how deep they go into the floor, read from the shoes that are drawn and not from the bones (tools/crowd/pack.ts). */
import { carried, type Clip, type CrowdFile, type FarPerson, type Net } from '../../src/crowd/format.ts'
import type { Part, Player, Spot } from '../../src/crowd/play.ts'

/** What people do on a pavement, one clip after the other, with every clip in it and every place where a loop begins again. */
export const WALKS: [string, number][][] = [
  [['stand', 1], ['start-left', 1], ['walk', 2], ['stop', 1], ['stand', 1]], [['stand', 1], ['start-right', 1], ['walk', 1], ['stop', 1], ['stand', 1]], [['walk-slow', 3]], [['walk-fast', 3]],
]
/** Points of a sole this much over the lowest one bear the weight too, meters. */
const BEARS = 0.004
const FPS = 60, HERE: Spot = { x: 0, z: 0, yaw: 0 }

export interface Ground { /** meters that a foot goes while it stands */ slide: number; /** meters of the shoe under the floor, at any moment */ sinks: number; /** meters of air under a foot that stands */ floats: number; at: { slide: string; sinks: string } }
export function ground(file: CrowdFile, net: Net, { points: [{ positions }] }: FarPerson, clips: Clip[], player: (parts: Part[], spot: Spot) => Player): Ground {
  const out: Ground = { slide: 0, sinks: 0, floats: 0, at: { slide: '', sinks: '' } }, matrices = new Float32Array(file.bones.length * 12)
  // the shoes alone, as a small net of their own: left, then right
  const shoes = ['shoe', 'sole'].map((z) => file.zones.indexOf(z)), sides = [1, -1].map((s) => [...net.zone].flatMap((z, v) => (shoes.includes(z) && positions[v * 3] * s > 0 ? [v] : [])))
  const feet = sides.map((list) => ({ at: Float32Array.from(list.flatMap((v) => [...positions.subarray(v * 3, v * 3 + 3)])), net: { indices: net.indices, zone: net.zone, bone: Uint8Array.from(list.flatMap((v) => [...net.bone.subarray(v * file.carry, (v + 1) * file.carry)])), share: Uint8Array.from(list.flatMap((v) => [...net.share.subarray(v * file.carry, (v + 1) * file.carry)])) } }))
  for (const walk of WALKS) {
    const parts = walk.map(([name, turns]): Part => ({ clip: clips.find((c) => c.name === name)!, turns })), who = player(parts, HERE), frames = Math.floor(who.seconds * FPS), begins = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + p.clip.seconds * p.turns, 0))
    const seen = Array.from({ length: frames }, (_, i) => { who.write(i / FPS, matrices, 0); return feet.map((f) => { const p = carried(f.net, file.carry, f.at, matrices); let low = Infinity; for (let v = 1; v < p.length; v += 3) low = Math.min(low, p[v]); return { p, low } }) })
    const stands = (i: number, side: number) => { const t = i / FPS, k = begins.findLastIndex((b) => b <= t), { clip } = parts[k], inside = (t - begins[k]) % clip.seconds; return (side ? clip.right : clip.left).some(([a, b]) => inside >= a && inside <= b) }
    const name = (i: number) => `${parts[begins.findLastIndex((b) => b <= i / FPS)].clip.name} ${(i / FPS - begins.findLast((b) => b <= i / FPS)!).toFixed(2)}`
    for (const side of [0, 1]) for (let i = 0, x = 0, z = 0; i < frames; i++) {
      const { p, low } = seen[i][side]
      if (-low > out.sinks) { out.sinks = -low; out.at.sinks = name(i) }
      // `left` and `right` end where the next frame of the clip begins, and by then the foot is on its way: a thirtieth of a second at both ends is no rest
      if (i < 3 || i + 2 >= frames || ![-3, -2, -1, 0, 1, 2].every((d) => stands(i + d, side))) { x = z = 0; continue }
      out.floats = Math.max(out.floats, low)
      // what bears the weight now and did so before: a foot that rolls stands on another part of its sole
      const was = seen[i - 1][side]
      let n = 0, dx = 0, dz = 0
      for (let v = 0; v < p.length; v += 3) if (p[v + 1] < low + BEARS && was.p[v + 1] < was.low + BEARS) { n++; dx += p[v] - was.p[v]; dz += p[v + 2] - was.p[v + 2] }
      if (n) { x += dx / n; z += dz / n }
      if (Math.hypot(x, z) > out.slide) { out.slide = Math.hypot(x, z); out.at.slide = name(i) }
    }
  }
  return out
}
