/** A T-shirt: the skin under it, let hang from what stands out. No simulation, once per person. */
import { SEAM, shirtFolds, type Folds } from './relief.ts'
import type { Vec3 } from '../person/vec.ts'
import { cut, largest, refine, rings, whole, type Anchor, type Pattern } from './cut.ts'
import { ARM, at, curtain, dots, everyShare, GAP, HEAD, HEM, LEG, mean, NT, NY, read, round, sew, shareOf, smooth, spanned, turnOf, under, type Body, type Garment } from './drape.ts'

/** How much further than off the skin a shirt hangs off trousers, metres. */
const OVER = 0.022
/** How much of the hollow of a waist still shows through it. */
const SINK = 0.2
export const CUTOFF = { sleeve: 0.52, hem: 0.03, collar: 0.02, proud: 0.003 }
const Part = { cloth: 0, band: 1 } as const

export interface Shirt {
  long: boolean
  pattern: Pattern
  /** vertices of each open edge */
  edge: { hem: number[]; neck: number[]; sleeves: number[][]; seam: number[] }
  seam: Uint8Array
}

/** Cut once, on a person of middle size. */
export function shirtPattern({ joined, rest, notch }: Body, full = false): Shirt {
  const p = joined.positions, arm = shareOf(joined, ARM), head = shareOf(joined, HEAD)
  const S = rest[at('upperarm_l')], E = rest[at('lowerarm_l')], neck = rest[at('neck_01')], long = Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2])
  const place = (a: Anchor) => [0, 1, 2].map((k) => a.reduce((s, [v, w]) => s + w * p[v * 3 + k], 0)) as Vec3
  const weigh = (a: Anchor, w: Float32Array) => a.reduce((s, [v, q]) => s + q * w[v], 0)
  const hip = rest[at('thigh_l')][1]
  let m = whole(joined.indices, (a, b, c) => [a, b, c].every((v) => head[v] < 0.6 && p[v * 3 + 1] > hip - 0.12) && (full || [a, b, c].some((v) => arm[v] < 0.98 || Math.abs(p[v * 3]) < E[0] + 0.02)))
  const apart = (a: Anchor, b: Anchor) => { const [u, v] = [place(a), place(b)]; return Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) }
  const hand = rest[at('hand_l')], forearm = hand.map((c, k) => c - E[k]), length = Math.hypot(...forearm)
  const sleeve = (a: Anchor) => {
    const q = place(a)
    if (full) return ((hand[0] - Math.abs(q[0])) * forearm[0] + (hand[1] - q[1]) * forearm[1] + (hand[2] - q[2]) * forearm[2]) / length - 0.014
    return 1 - smooth(0, 0.1, weigh(a, arm)) + CUTOFF.sleeve * long - ((Math.abs(q[0]) - S[0]) * (E[0] - S[0]) + (q[1] - S[1]) * (E[1] - S[1]) + (q[2] - S[2]) * (E[2] - S[2])) / long
  }
  m = cut(refine(m, (a, b) => Math.min(Math.abs(sleeve(a)), Math.abs(sleeve(b))) < 0.03 && apart(a, b) > 0.011), sleeve)
  // points along the stitches of each hem keep them in line
  m = cut(m, (a) => sleeve(a) - SEAM, Part.cloth)
  // the shoulder is an outline from every side: more points wherever the skin there bends
  const way = (a: Anchor) => { const n = [0, 1, 2].map((k) => a.reduce((s, [v, w]) => s + w * joined.normals[v * 3 + k], 0)), l = Math.hypot(...n); return n.map((c) => c / l) }
  const cap = (a: Anchor) => { const q = place(a), n = way(a); return q[1] > S[1] - 0.05 && Math.abs(q[0]) > 0.09 && Math.sign(q[0]) * n[0] + n[1] > 0.3 }
  const bends = (a: Anchor, b: Anchor) => { const n = way(b); return way(a).reduce((s, c, k) => s + c * n[k], 0) < Math.cos(Math.PI / 18) }
  m = refine(m, (a, b) => cap(a) && cap(b) && apart(a, b) > 0.0135 && bends(a, b))
  // an oval through a point under the notch, whose pit it spans, and the seventh vertebra
  let front = 0
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.04 && Math.abs(p[i + 1] - notch) < 0.02) front = Math.max(front, p[i + 2])
  const F = [notch - 0.018, front - 0.004], N = [neck[1] + 0.018, neck[2] - 0.065], mid = [(F[0] + N[0]) / 2, (F[1] + N[1]) / 2], half = Math.hypot(N[0] - F[0], N[1] - F[1]) / 2, ty = (N[0] - mid[0]) / half, tz = (N[1] - mid[1]) / half
  const collar = (a: Anchor) => {
    const [x, y, z] = place(a), t = ((y - mid[0]) * ty + (z - mid[1]) * tz) / half, up = (z - mid[1]) * ty - (y - mid[0]) * tz
    if (full) return neck[1] + 0.074 - 0.12 * (z - neck[2]) - y
    return Math.min(Math.max((Math.hypot(x / 0.074, t) - 1) * 0.07, -up - 0.05), 0.002 + 0.028 * smooth(-1, -0.4, t) + 0.03 * Math.max(0, t) + 0.45 * Math.abs(x) - up)
  }
  m = refine(m, (a, b) => Math.min(Math.abs(collar(a)), Math.abs(collar(b))) < 0.03 && apart(a, b) > 0.011)
  m = cut(m, collar)
  m = largest(cut(m, (a) => place(a)[1] - (hip - CUTOFF.hem)))
  m = cut(m, (a) => place(a)[1] - (hip - CUTOFF.hem + SEAM), Part.cloth)
  // the band is as wide everywhere, measured from the neckline
  const height = (ring: Vec3[]) => ring.reduce((s, q) => s + q[1], 0) / ring.length
  const line = rings(m.corners).map((r) => r.map((v) => place(m.anchors[v]))).sort((a, b) => height(b) - height(a))[0]
  m = cut(m, (a) => {
    const q = place(a)
    return Math.min(...line.map((u, i) => {
      const w = line[(i + 1) % line.length], e = [w[0] - u[0], w[1] - u[1], w[2] - u[2]], d = [q[0] - u[0], q[1] - u[1], q[2] - u[2]]
      const s = Math.min(1, Math.max(0, (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 + 1e-12)))
      return Math.hypot(d[0] - e[0] * s, d[1] - e[1] * s, d[2] - e[2] * s)
    })) - (full ? 0.045 : CUTOFF.collar)
  }, Part.band)
  const open = rings(m.corners).map((ring) => ({ ring, c: [0, 1, 2].map((k) => ring.reduce((s, v) => s + place(m.anchors[v])[k], 0) / ring.length) }))
  const sleeves = open.filter(({ c }) => Math.abs(c[0]) > 0.1), rest_ = open.filter(({ c }) => Math.abs(c[0]) <= 0.1).sort((a, b) => a.c[1] - b.c[1])
  const cloth = new Uint8Array(m.anchors.length), band = new Uint8Array(m.anchors.length)
  m.corners.forEach((v, i) => ((m.part[(i / 3) | 0] === Part.band ? band : cloth)[v] = 1))
  const neckline = new Set(rest_[rest_.length - 1].ring), seam = rings(m.corners.filter((_, i) => m.part[(i / 3) | 0] === Part.band)).find((r) => !neckline.has(r[0]))!
  return { long: full, pattern: m, edge: { hem: rest_[0].ring, neck: rest_[rest_.length - 1].ring, sleeves: sleeves.map((s) => s.ring), seam }, seam: cloth.map((c, v) => c & band[v]) }
}

export interface Tee extends Garment {
  folds: Folds
  /** how much each vertex belongs to the mouth of a sleeve, which turns with the arm as one ring, to the top of a shoulder, and to the hollow under it */
  mouth: Float32Array
  cap: Float32Array
  hollow: Float32Array
  /** the part of a sleeve that comes down on a raised arm, 0 to 1, and how far off the skin it lies there, metres */
  falls: Float32Array
  aloft: Float32Array
  /** the bones that the mouths of the left and the right sleeve turn with, and their shares */
  turns: number[][][]
}

/** `snug` cloth stays near the skin and shows the shape of the body. */
export function drapeShirt(shirt: Shirt, body: Body, snug = false): Tee {
  const { joined, rest } = body, full = shirt.long
  const { anchors, corners, part } = shirt.pattern, n = anchors.length, p = joined.positions
  const { skin, normal } = under(shirt.pattern, joined), armOf = shareOf(joined, ARM), arm = mean(shirt.pattern, armOf)
  const isBand = new Uint8Array(n); part.forEach((k, t) => { if (k === Part.band) for (let i = 0; i < 3; i++) isBand[corners[t * 3 + i]] = 1 })

  // the trunk hangs round the vertical, below the armpits
  const S = rest[at('upperarm_l')], E = rest[at('lowerarm_l')], hip = rest[at('thigh_l')][1]
  let pit = 0; for (let v = 0; v < armOf.length; v++) if (armOf[v] > 0.4 && armOf[v] < 0.6 && p[v * 3] > 0) pit = pit ? Math.min(pit, p[v * 3 + 1]) : p[v * 3 + 1]
  const y0 = hip - CUTOFF.hem - 0.04, y1 = pit + 0.09, dy = (y1 - y0) / (NY - 1)
  let zc = 0, many = 0; for (let v = 0; v < armOf.length; v++) if (armOf[v] < 0.1 && p[v * 3 + 1] > y0 && p[v * 3 + 1] < y1) (zc += p[v * 3 + 2]), many++
  zc /= many
  const spread = dots(joined, (v) => armOf[v] < 0.2 && p[v * 3 + 1] > y0 - 0.05 && p[v * 3 + 1] < y1 + 0.05, (x, y, z) => [turnOf(x, z - zc), (y - y0) / dy, Math.hypot(x, z - zc)])
  // who has a waist keeps some of it: cloth narrows faster on them
  const around = Float32Array.from({ length: NY }, (_, l) => { let s = 0; const body = new Float32Array(NT); for (let i = 0; i < spread.length; i += 3) if (spread[i + 1] === l) body[spread[i]] = Math.max(body[spread[i]], spread[i + 2]); for (const r of body) s += r / NT; return s })
  let slim = 0, wide = 0; for (let l = 0; l < NY; l++) { const y = y0 + l * dy; if (y > hip + 0.06 && y < hip + 0.55 * (pit - hip) && (!slim || around[l] < around[slim])) slim = l }
  for (let l = 0; l < slim; l++) wide = Math.max(wide, around[l])
  const waist = { y: y0 + slim * dy, radius: around[slim] }, shape = smooth(1.1, 1.36, wide / around[slim])
  // over the trousers it hangs as on anybody
  const close = (l: number) => shape * smooth(hip + 0.08, hip + 0.14, y0 + l * dy)
  const tight = (l: number) => +snug * smooth(hip + 0.1, hip + 0.16, y0 + l * dy)
  // the waistband of the trousers and the cloth under it carry the shirt as well
  const carried = (l: number) => (snug ? 0 : OVER * smooth(hip + 0.17, hip + 0.09, y0 + l * dy))
  const hung = curtain(spread, (_, l) => 0.012 - 0.004 * close(l) - 0.003 * tight(l) + carried(l), (l) => 0.05 + 0.15 * close(l) + 0.3 * tight(l), dy), trunk = snug ? hung : round(spanned(hung, SINK))

  // how far the cloth stands off the skin, and where the chest stands out
  const bare = new Float32Array(NT * NY); for (let i = 0; i < spread.length; i += 3) { const k = spread[i + 1] * NT + spread[i]; bare[k] = Math.max(bare[k], spread[i + 2]) }
  const loose = (turn: number, y: number) => { const l = Math.min(NY - 1, Math.max(0, (y - y0) / dy)), skin = read(bare, turn / 360, l); return skin > 0.05 ? read(trunk, turn / 360, l) - skin : 0 }
  let bust = pit; for (let y = pit - 0.12, far = 0; y < pit + 0.02; y += 0.01) { const out = read(bare, 0.06, (y - y0) / dy); if (out > far) (far = out), (bust = y) }

  // the sleeve hangs round the upper arm, on the left one; the right one is its mirror
  const long = Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2]), d: Vec3 = [(E[0] - S[0]) / long, (E[1] - S[1]) / long, (E[2] - S[2]) / long]
  const f: Vec3 = [-d[2] * d[0], -d[2] * d[1], 1 - d[2] * d[2]], fl = Math.hypot(...f); f.forEach((v, k) => (f[k] = v / fl))
  const g: Vec3 = [f[1] * d[2] - f[2] * d[1], f[2] * d[0] - f[0] * d[2], f[0] * d[1] - f[1] * d[0]]
  const inArm = (x: number, y: number, z: number) => { const q = [Math.abs(x) - S[0], y - S[1], z - S[2]], dot = (e: Vec3) => q[0] * e[0] + q[1] * e[1] + q[2] * e[2]; return { t: dot(d), a: dot(g), b: dot(f) } }
  const t0 = 0.1 * long, t1 = (full ? 1.05 : CUTOFF.sleeve + 0.06) * long, dt = (t1 - t0) / (NY - 1)
  const tube = round(curtain(dots(joined, (v) => armOf[v] > 0.5 && p[v * 3] > 0, (x, y, z) => { const { t, a, b } = inArm(x, y, z); return [turnOf(a, b), NY - 1 - (t - t0) / dt, Math.hypot(a, b)] }), () => full ? 0.008 : snug ? 0.006 : 0.015, full ? 0.155 : snug ? 0.2 : 0.04, dt))

  const onNeck = new Set(shirt.edge.neck)
  const nape = rest[at('neck_01')], chin = rest[at('head')], collarTop = chin[1] - 0.067
  const turn = shirt.edge.neck.map((v) => skin.subarray(v * 3, v * 3 + 3))
  const hand = rest[at('hand_l')], forearm = hand.map((c, k) => c - E[k]), length = Math.hypot(...forearm)
  const goal = new Float32Array(n * 3), hold = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const [x, y, z] = skin.subarray(i * 3, i * 3 + 3)
    for (let k = 0; k < 3; k++) (goal[i * 3 + k] = skin[i * 3 + k] + normal[i * 3 + k] * (shirt.seam[i] ? 0.0055 : isBand[i] ? 0.007 : 0.007))
    if (full && arm[i] > 0.45 && inArm(x, y, z).t > 0) {
      // A ribbed cuff catches the sleeve just above the wrist. Ease narrows over the last few centimetres.
      const wrist = ((hand[0] - Math.abs(x)) * forearm[0] + (hand[1] - y) * forearm[1] + (hand[2] - z) * forearm[2]) / length
      const ease = 0.006 + 0.005 * smooth(0.05, 0.12, wrist) + 0.002 * Math.sin(88 * wrist) * smooth(0.06, 0.12, wrist) * smooth(0.26, 0.15, wrist)
      for (let k = 0; k < 3; k++) goal[i * 3 + k] = skin[i * 3 + k] + normal[i * 3 + k] * ease
      // Bridge the hollow below the deltoid without reducing the clearance
      // over the elbow. The hanging tube ends as the forearm takes over.
      const q = inArm(x, y, z), along = q.t / long
      const fall = smooth(0.12, 0.3, along) * smooth(1.02, 0.9, along) * smooth(0.55, 0.95, arm[i])
      if (fall) {
        const radius = Math.hypot(q.a, q.b)
        const tubeRadius = read(tube, Math.atan2(q.a, q.b) / (2 * Math.PI), NY - 1 - (q.t - t0) / dt)
        const more = fall * Math.max(0, tubeRadius - radius - ease) / Math.max(0.001, radius)
        for (let k = 0; k < 3; k++) goal[i * 3 + k] += more * (g[k] * q.a + f[k] * q.b) * (k === 0 ? Math.sign(x) : 1)
      }
      hold[i] = 0.32
      continue
    }
    if (full && isBand[i]) {
      // Stand the folded band up on the neck. Its base has the outline of the neck, not the shoulder.
      const cz = nape[2] + (chin[2] - nape[2]) * 0.33, angle = Math.atan2(x, z - cz)
      let nearest = turn[0], best = -2
      for (const a of turn) {
        const cosine = Math.cos(angle - Math.atan2(a[0], a[2] - cz))
        if (cosine > best) { nearest = a; best = cosine }
      }
      const depth = Math.min(1, Math.hypot(x - nearest[0], y - nearest[1], z - nearest[2]) / 0.045)
      const r = Math.hypot(nearest[0], nearest[2] - cz) + 0.003 + 0.005 * depth
      goal[i * 3] = Math.sin(angle) * r
      goal[i * 3 + 1] = collarTop + 0.018 * smooth(0.08, -0.05, z - cz) - depth * 0.041
      goal[i * 3 + 2] = cz + Math.cos(angle) * r
      hold[i] = 0.11
      continue
    }
    if (isBand[i]) { hold[i] = onNeck.has(i) || shirt.seam[i] ? 0.006 : 0.02; continue }
    const hang = (1 - smooth(pit - 0.07, pit + 0.08, y)) * (1 - smooth(0.02, 0.3, arm[i])), r = Math.hypot(x, z - zc), R = Math.max(r + GAP, read(trunk, Math.atan2(x, z - zc) / (2 * Math.PI), (y - y0) / dy))
    const q = inArm(x, y, z), sleeve = +!full * smooth(0.55, 0.95, arm[i]) * smooth(0.12, 0.3, q.t / long), ra = Math.hypot(q.a, q.b), Ra = Math.max(ra + GAP, read(tube, Math.atan2(q.a, q.b) / (2 * Math.PI), NY - 1 - (q.t - t0) / dt)), k = Ra / ra
    const out = [(Math.sign(x) || 1) * (S[0] + d[0] * q.t + g[0] * q.a * k + f[0] * q.b * k), S[1] + d[1] * q.t + g[1] * q.a * k + f[1] * q.b * k, S[2] + d[2] * q.t + g[2] * q.a * k + f[2] * q.b * k], away = [(x * R) / r, y, zc + ((z - zc) * R) / r]
    for (let c = 0; c < 3; c++) goal[i * 3 + c] += hang * (away[c] - goal[i * 3 + c]) + sleeve * (out[c] - goal[i * 3 + c])
    hold[i] = 0.12 + 0.5 * Math.max(hang, sleeve)
  }
  // the hem is level
  const { hem, neck, sleeves } = shirt.edge, low = hem.reduce((s, v) => s + goal[v * 3 + 1], 0) / hem.length
  const lift = new Float32Array(NT).fill(0), hits = new Float32Array(NT); for (const v of hem) { const i = Math.round(((Math.atan2(goal[v * 3], goal[v * 3 + 2] - zc) / (2 * Math.PI) + 1) % 1) * NT) % NT; lift[i] += low - goal[v * 3 + 1]; hits[i]++ }
  const known = [...lift.keys()].filter((i) => hits[i]), liftAt = (turn: number) => { let s = 0, w = 0; for (const i of known) { const a = Math.abs(((turn * NT - i + NT * 1.5) % NT) - NT / 2), q = Math.exp(-a * a / 3); s += (q * lift[i]) / hits[i]; w += q } return w ? s / w : 0 }
  for (let i = 0; i < n; i++) { const w = 1 - smooth(low, low + 0.12, goal[i * 3 + 1]); if (w > 0 && !(full && arm[i] > 0.5)) goal[i * 3 + 1] += w * liftAt((Math.atan2(goal[i * 3], goal[i * 3 + 2] - zc) / (2 * Math.PI) + 1) % 1) }
  for (const v of hem) goal[v * 3 + 1] = low

  const PELVIS = at('pelvis')
  // no thigh ever pulls the shirt
  const all = corners.filter((_, i) => part[(i / 3) | 0] === Part.band)
  const garment = sew(shirt.pattern, body, goal, hold, skin, normal, [{ ring: hem, rows: HEM, seamed: true }, ...sleeves.map((ring) => ({ ring, rows: full ? [[0.002, 0.001], [0.002, 0.004], [-0.01, 0.005]] as [number, number][] : HEM, seamed: true }))], isBand, (b) => (LEG.has(b) ? PELVIS : b), undefined, [neck, shirt.edge.seam], { triangles: all, seam: shirt.edge.seam, edge: neck, proud: full ? 0.004 : CUTOFF.proud }, full)
  // the skin of the armpit stretches as the arm goes up, the hem of the sleeve does not
  const { positions, from, skinIndex, skinWeight } = garment, spot = (v: number) => positions.subarray(v * 3, v * 3 + 3)
  const onArm = new Float64Array(positions.length / 3)
  everyShare(from, (v, b, w) => (onArm[v] += w * armOf[b]))
  const mouth = Float32Array.from(onArm, (own, v) => { const [x, y, z] = spot(v); return full ? 0 : smooth(0.1, 0.5, own) * smooth(0.3, 0.44, inArm(x, y, z).t / long) })
  const cap = Float32Array.from(onArm, (_, v) => { const [x, y, z] = spot(v); return smooth(0.12, 0.06, Math.hypot(Math.abs(x) - S[0], y - S[1] - 0.03, z - S[2])) })
  const hollow = Float32Array.from(onArm, (_, v) => { const [x, y, z] = spot(v); return smooth(0.11, 0.05, Math.hypot(Math.abs(x) - S[0] - 0.01, y - S[1] + 0.09, z - S[2] - 0.065)) })
  // with the hand up the weight of the cloth draws it to the shoulder: it bags over the deltoid, and the hem lies round the arm, looser on the side that hung below
  const falls = new Float32Array(mouth.length), aloft = falls.slice()
  onArm.forEach((own, v) => {
    const q = inArm(...(spot(v) as unknown as Vec3)), t = q.t / long, below = 0.5 - 0.5 * (q.a / (Math.hypot(q.a, q.b) || 1)), bag = smooth(0.2, 0.32, t) * smooth(0.5, 0.36, t)
    falls[v] = full ? 0 : smooth(0.5, 0.9, own) * smooth(0.16, 0.34, t)
    aloft[v] = 0.005 + 0.003 * below + 0.016 * bag + 0.002 * Math.sin(3 * Math.atan2(q.a, q.b) + 0.8)
  })
  const turns = [1, -1].map((side) => {
    const sum = new Map<number, number>()
    for (const v of sleeves.find((ring) => positions[ring[0] * 3] * side > 0)!) for (let k = v * 4; k < v * 4 + 4; k++) if (ARM.has(skinIndex[k])) sum.set(skinIndex[k], (sum.get(skinIndex[k]) ?? 0) + skinWeight[k])
    const all = [...sum.values()].reduce((s, w) => s + w, 0)
    return [...sum].map(([b, w]) => [b, w / all])
  })
  mouth.forEach((own, v) => {
    if (!own) return
    const sum = new Map(turns[+(positions[v * 3] < 0)].map(([b, w]) => [b, w * own]))
    for (let k = v * 4; k < v * 4 + 4; k++) sum.set(skinIndex[k], (sum.get(skinIndex[k]) ?? 0) + (1 - own) * skinWeight[k])
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((s, [, w]) => s + w, 0)
    for (let k = 0; k < 4; k++) [skinIndex[v * 4 + k], skinWeight[v * 4 + k]] = best[k] ? [best[k][0], best[k][1] / all] : [0, 0]
  })
  return { ...garment, mouth, cap, hollow, falls, aloft, turns, folds: shirtFolds({ pit, waist: waist.y, bust, hem: low, axis: zc, radius: waist.radius, loose }) }
}
