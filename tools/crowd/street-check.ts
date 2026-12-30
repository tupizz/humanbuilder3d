/**
 * Reads the package of a street as a WebGL 2 page does and holds it against the readers that were there before: `node tools/crowd/street-check.ts <package>`.
 * Five points of everybody at ten moments, three ways: out of the lists for the textures, word by word as `GLSL` in src/crowd/street.ts takes them;
 * out of check.json; and out of the files of build.ts, where each has clips of their own (`written`).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rolldown } from 'rolldown'
import { carried, readNets, readPerson, type CrowdFile } from '../../src/crowd/format.ts'
import { clipsOf, Player, type Part, type Spot } from '../../src/crowd/play.ts'
import { openStreet, VERSION } from '../../src/crowd/street.ts'

const folder = process.argv[2], bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const pack = bytes('street.bin'), check = JSON.parse(readFileSync(join(folder, 'check.json'), 'utf8')) as { points: number[]; times: number[]; people: { parts: [string, number][]; spot: Spot; places: number[][][] }[] }
let wrong = 0
const say = (what: string, good: boolean) => { console.log(`${good ? 'ok   ' : 'WRONG'} ${what}`); if (!good) wrong++ }

// ---- what is not a street of this version is refused, with a reason
const refuses = (what: string, change: (b: Uint8Array) => Uint8Array) => { try { openStreet(change(new Uint8Array(pack.slice(0))).slice().buffer); say(`${what} is read`, false) } catch (e) { say(`${what} is refused: ${(e as Error).message}`, true) } }
refuses(`version ${VERSION + 1}`, (b) => { b[4] = VERSION + 1; return b })
refuses('version 0', (b) => { b[4] = 0; return b })
refuses('another file', () => new Uint8Array(readFileSync(join(folder, 'mhr.txt'))))
refuses('an empty file', () => new Uint8Array(0))
refuses('a file cut in its text', (b) => b.subarray(0, 5000))
refuses('a file cut in its clips', (b) => b.subarray(0, b.length - 336))

// ---- the lists
const street = openStreet(pack), { file, nets, rows, paints } = street, N = file.people.length, bones = street.bones(N), size = bones.width * 4
say(`${N} people, rows ${rows.width} x ${rows.height} R32UI, bones ${bones.width} x ${bones.height} RGBA32F, paints ${paints.width} x ${paints.height} RGBA32F, who ${street.who(N).width} x ${street.who(N).height} RG32UI: ${((rows.data.byteLength + bones.data.byteLength + paints.data.byteLength + street.who(N).data.byteLength) / 1e6).toFixed(2)} MB`, [rows, bones, paints].every((t, i) => t.data.length === t.width * t.height * [1, 4, 4][i] && Math.max(t.width, t.height) <= 2048))
/** as the shader has it: one word of the row after the other, and three texels for each of two bones */
const f = Math.fround
function point(line: number, person: number, v: number): number[] {
  const { carried: of, first } = nets[0], at = person * (file.row / 4) + first + v * 2, xy = rows.data[at] | 0, q = [(xy << 16) >> 16, xy >> 16, (rows.data[at + 1] << 16) >> 16].map((w) => f(w / 4096)), share = f(((of[v] >> 16) & 255) / 255)
  return [0, 1, 2].map((r) => { const [one, two] = [of[v] & 255, (of[v] >> 8) & 255].map((b) => { const m = line * size + b * 12 + r * 4, d = bones.data; return f(d[m] * q[0] + d[m + 1] * q[1] + d[m + 2] * q[2] + d[m + 3]) }); return f(one * share + two * (1 - share)) })
}
const old: CrowdFile = JSON.parse(readFileSync(join(folder, 'written/crowd.json'), 'utf8')), oldNet = readNets(old, bytes('written/net.bin'))[0], oldRows = bytes('written/people.bin'), oldMoves = new Int16Array(bytes('written/moves.bin')), m = new Float32Array(size), far = { table: 0, written: 0 }, play = (i: number, of: CrowdFile) => { const by = clipsOf(of, i); return check.people[i].parts.map(([n, turns]): Part => ({ clip: by.get(n)!, turns })) }
let compared = 0
check.people.forEach(({ spot, places }, i) => {
  const who = street.player(i, play(i, file), spot), own = readPerson(old, oldRows, i), before = new Player(oldMoves, own.joints, play(i, old), spot)
  check.times.forEach((t, k) => {
    who.write(t, bones.data, i * size)
    before.write(t, m, 0)
    const seen = carried(oldNet, old.carry, own.points[0].positions, m)
    check.points.forEach((v, n) => {
      const here = point(i, i, v), off = (o: ArrayLike<number>) => Math.hypot(...here.map((c, r) => c - o[r]))
      compared++
      far.table = Math.max(far.table, off(places[k][n]))
      far.written = Math.max(far.written, off(seen.subarray(v * 3, v * 3 + 3)))
    })
  })
})
say(`${compared} places out of the lists against check.json: largest distance ${(far.table * 1000).toFixed(4)} mm`, compared === N * 50 && far.table < 1e-5)
say(`the same against clips written out for each of them and rounded to 1/4096 m once more: ${(far.written * 1000).toFixed(3)} mm`, far.written < 5e-4)

// ---- what a page has to load of this repository for it
const made = await rolldown({ input: new URL('../../src/crowd/street.ts', import.meta.url).pathname }), { output } = await made.generate({ minify: true }), code = output.reduce((s, o) => s + ('code' in o ? o.code : ''), ''), from = output.flatMap((o) => ('moduleIds' in o ? o.moduleIds : [])).map((n) => n.split('/').slice(-2).join('/'))
say(`the reader is ${from.join(', ')}: ${(code.length / 1000).toFixed(1)} KB, and does not import three.js`, !from.some((n) => /three/.test(n)) && !/from\s*["']three/.test(code))
if (wrong) process.exitCode = 1
