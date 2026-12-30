/**
 * Packs the twenty-four people of the street into one file for a WebGL 2 page (docs/crowd.md, "The package of a street"):
 *   CROWD_ENGINE=. node tools/crowd/build.ts --street --walking --out <folder>
 *   node tools/crowd/pack.ts <folder> <package> [families]
 * People share the clips of the one in their family that they are most like. Whoever would slide or sink more than LIMIT with
 * them is kept out of that family, and where nobody is left to lend, there is one family more. `<package>/written` holds the same
 * people with those clips written out for each of them, in the files of build.ts, for everything that reads those.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { carried, readFrame, readNets, readPerson, writeFrames, type Clip, type CrowdFile, type Frame } from '../../src/crowd/format.ts'
import { borrowed, clipsOf, Player, type Fit, type Part, type Spot } from '../../src/crowd/play.ts'
import { openStreet, writeStreet, type StreetText } from '../../src/crowd/street.ts'
import { ground, WALKS, type Ground } from './ground.ts'
import { WALKING } from './walking.ts'

/** Meters that a foot may slide or sink with the clips of another body. */
const LIMIT = 0.02
/** Meters between two poses that a year between two people weighs as much as: the walk of somebody of 80 is not lent to somebody of 20. */
const YEAR = 0.0003
/** What the package cannot go without: body and head, the open data, and the recordings. */
const NOTICES = { 'mhr.txt': 'docs/licences', 'gnm-head.txt': 'docs/licences', 'data.txt': 'docs/licences', 'LICENSE-CMU.txt': 'src/motion/real/data' }

const [folder, out, least = '6'] = process.argv.slice(2)
if (!out) throw new Error('usage: node tools/crowd/pack.ts <folder of build.ts --street --walking> <package> [families]')
const bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), netBin = bytes('net.bin'), rows = bytes('people.bin'), moveBin = bytes('moves.bin'), moves = new Int16Array(moveBin), [net] = readNets(file, netBin)
const people = file.people.map((_, i) => readPerson(file, rows, i)), all = people.map((_, i) => i), clips = all.map((i) => WALKING.map((n) => { const c = clipsOf(file, i).get(n); if (!c) throw new Error(`person ${i} has no clip ${n}: make the folder with --walking`); return c }))

// ---- who could wear whose clips
const lend = (a: number, i: number): { moves: Clip[]; fit?: Fit } => (a === i ? { moves: clips[i] } : borrowed(file, clips[a], people[i].joints, people[a].joints))
const feet = (a: number, i: number): Ground => { const { moves: list, fit } = lend(a, i); return ground(file, net, people[i], list, (parts, spot) => new Player(moves, people[i].joints, parts, spot, fit)) }
/** Mean distance between the joints of `i` in clips lent by `a` and in their own, at the same share of the way, over standing and the three gaits. */
const POSES = 16, steady = WALKING.filter((n) => clips[0].find((c) => c.name === n)!.loops), one = new Float32Array(file.bones.length * 12), two = new Float32Array(one.length)
function apart(a: number, i: number): number {
  const lent = lend(a, i), here = { x: 0, z: 0, yaw: 0 }, j = people[i].joints
  let sum = 0
  for (const name of steady) for (let k = 0; k < POSES; k++) {
    for (const [list, fit, to] of [[lent.moves, lent.fit, one], [clips[i], undefined, two]] as const) { const clip = list.find((c) => c.name === name)!, { way } = new Player(moves, j, [{ clip, turns: 1 }], here, fit).write((k / POSES) * clip.seconds, to, 0); for (let b = 0; b < file.bones.length; b++) to[b * 12 + 11] -= way }
    for (let b = 1; b < file.bones.length; b++) sum += Math.hypot(...[0, 1, 2].map((r) => { const m = b * 12 + r * 4; return (one[m] - two[m]) * j[b * 3] + (one[m + 1] - two[m + 1]) * j[b * 3 + 1] + (one[m + 2] - two[m + 2]) * j[b * 3 + 2] + one[m + 3] - two[m + 3] }))
  }
  return sum / (steady.length * POSES * (file.bones.length - 1))
}
const NEVER = 1, on = all.map((a) => all.map((i) => (file.people[a].sex === file.people[i].sex ? feet(a, i) : undefined)))
const cost = all.map((a) => all.map((i) => { const g = on[a][i]; return !g || (a !== i && Math.max(g.slide, g.sinks) > LIMIT) ? NEVER : apart(a, i) + YEAR * Math.abs(file.people[a].age - file.people[i].age) }))

// ---- the families: every choice of so many lenders is tried, 134,596 of them for six out of twenty-four
function choose(n: number): { lenders: number[]; sum: number } {
  let best = { lenders: [] as number[], sum: Infinity }
  const go = (from: number, lenders: number[], costs: number[]) => {
    const sum = costs.reduce((s, c) => s + c, 0)
    if (lenders.length === n) { if (sum < best.sum) best = { lenders, sum } }
    else for (let a = from; a <= all.length - n + lenders.length; a++) go(a + 1, [...lenders, a], costs.map((c, i) => Math.min(c, cost[a][i])))
  }
  go(0, [], all.map(() => Infinity))
  return best
}
let count = +least, chosen = choose(count)
while (chosen.sum >= NEVER) chosen = choose(++count)
const { lenders } = chosen, of = all.map((i) => lenders.reduce((x, a) => (cost[a][i] < cost[x][i] ? a : x)))
const family = of.map((a) => lenders.indexOf(a))

// ---- the file
const part: Uint8Array[] = []
let at = 0
const families = lenders.map((person) => ({ person, moves: clips[person].map((c): Clip => { const size = c.frames * file.bones.length * 14, here = at; part.push(new Uint8Array(moveBin, c.at, size)); at += size; return { ...c, at: here } }) }))
const { version: _, people: told, ...shared } = file, text: Omit<StreetText, 'parts'> = { ...shared, people: told.map(({ moves: _, ...p }, i) => ({ ...p, family: family[i] })), families, notices: Object.keys(NOTICES) }
const pack = writeStreet(text, new Uint8Array(netBin), new Uint8Array(rows), Buffer.concat(part))
mkdirSync(join(out, 'written'), { recursive: true })
writeFileSync(join(out, 'street.bin'), pack)
for (const [name, from] of Object.entries(NOTICES)) for (const to of ['', 'written']) copyFileSync(new URL(`../../${from}/${name}`, import.meta.url), join(out, to, name))

// ---- the same with every clip written out for whoever wears it, worked out here once more and not by the player
const long: Uint8Array[] = []
let end = 0
const written: CrowdFile = { ...file, people: told.map((p, i) => {
  const a = of[i], lent = lend(a, i), { fit } = lent
  return { ...p, moves: lent.moves.map((clip, c) => {
    const frames = Array.from({ length: clip.frames }, (_, k): Frame => {
      const f = readFrame(file, moveBin, clips[a][c], k), shift: number[][] = []
      if (!fit) return f
      return { turn: f.turn, place: f.place.map((q, b) => {
        const from = file.parents[b]
        if (from < 0) { shift.push([0, 0, 0]); return q }
        const [x, y, z, w] = f.turn[from], v = [...fit.off.subarray(b * 3, b * 3 + 3)], t = [y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]].map((s) => 2 * s)
        shift.push([v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]].map((s, r) => s + shift[from][r]))
        return q.map((s, r) => s * fit.scale + shift[b][r]) as Frame['place'][number]
      }) }
    }), size = writeFrames(frames), here = end
    long.push(size)
    end += size.length
    return { ...clip, at: here }
  }) }
}) }
for (const [name, b] of Object.entries({ 'crowd.json': Buffer.from(JSON.stringify(written)), 'net.bin': new Uint8Array(netBin), 'people.bin': new Uint8Array(rows), 'moves.bin': Buffer.concat(long) })) writeFileSync(join(out, 'written', name), b)

// ---- five points of everybody at ten moments, as the readers that were there before see them: any other reader of the file has to come to the same
const p = people[0].points[0].positions, most = (k: number, s: number, ok = (_: number) => true) => { let b = -1; for (let v = 0; v < net.zone.length; v++) if (ok(v) && (b < 0 || p[v * 3 + k] * s > p[b * 3 + k] * s)) b = v; return b }
const shoe = file.zones.indexOf('shoe'), foot = (s: number) => most(2, 1, (v) => net.zone[v] === shoe && p[v * 3] * s > 0), points = [most(1, 1, (v) => file.zones[net.zone[v]] === 'skin'), most(0, 1), most(0, -1), foot(1), foot(-1)]
const times = Array.from({ length: 10 }, (_, k) => +(0.7 + k * 1.53).toFixed(2)), street = openStreet(pack.buffer as ArrayBuffer)
const check = { version: 1, about: 'meters: people[i].places[k][n] is where point `points[n]` of the first net is at second `times[k]` for person i, who plays `parts` from `spot` on', points, times, people: all.map((i) => {
  const parts = [...(i % 2 ? WALKS[1] : WALKS[0]), i % 3 ? ['walk-slow', 2] : ['walk-fast', 2]] as [string, number][], spot: Spot = { x: (i % 6) * 1.5, z: -Math.floor(i / 6) * 2, yaw: i * 0.7 }, by = clipsOf(street.file, i), own = people[i].points[0].positions, m = new Float32Array(file.bones.length * 12)
  const who = street.player(i, parts.map(([n, turns]): Part => ({ clip: by.get(n)!, turns })), spot)
  return { parts, spot, places: times.map((t) => { who.write(t, m, 0); const here = carried(net, file.carry, own, m); return points.map((v) => [...here.subarray(v * 3, v * 3 + 3)].map((c) => +c.toFixed(6))) }) }
}) }
writeFileSync(join(out, 'check.json'), JSON.stringify(check))

// ---- what came out
const mm = (v: number) => (v * 1000).toFixed(1).padStart(5), size = (name: string, b: Uint8Array) => console.log(`${name.padEnd(22)} ${String(b.length).padStart(8)} bytes, gzip ${String(gzipSync(b, { level: 9 }).length).padStart(7)}, brotli ${String(brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length).padStart(7)}`)
const words = new Uint32Array(pack.buffer as ArrayBuffer, 0, 3)[2]
console.log(`${told.length} people in ${lenders.length} families, clips ${WALKING.join(' ')}`)
size('street.bin', pack)
size('  head and text', pack.subarray(0, 12 + words)); size('  nets', new Uint8Array(netBin)); size('  people', new Uint8Array(rows)); size('  clips', Buffer.concat(part))
size('the notices', Buffer.concat(Object.keys(NOTICES).map((n) => readFileSync(join(out, n)))))
console.log('\nperson  sex age height weight  family of   slides mm: own, lent   sinks mm: own, lent')
for (const i of all) { const q = told[i], a = of[i], own = on[i][i]!, g = on[a][i]!; console.log(`${String(i).padStart(6)}  ${q.sex ? 'man' : 'wom'} ${q.age} ${q.height.toFixed(2)} ${String(q.weight).padStart(6)}  ${String(a).padStart(9)}  ${mm(own.slide)} ${mm(g.slide)}  ${g.at.slide.padEnd(16)} ${mm(own.sinks)} ${mm(g.sinks)}  ${g.at.sinks}`) }
const worst = (f: (g: Ground) => number, lent: boolean) => mm(Math.max(...all.map((i) => f(on[lent ? of[i] : i][i]!)))).trim()
console.log(`worst: slides ${worst((g) => g.slide, true)} mm (own clips ${worst((g) => g.slide, false)}), sinks ${worst((g) => g.sinks, true)} mm (own ${worst((g) => g.sinks, false)}), air under a standing foot ${worst((g) => g.floats, true)} mm (own ${worst((g) => g.floats, false)}); limit ${LIMIT * 1000} mm`)
