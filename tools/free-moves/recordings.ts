// Synthetic test input only. A package laid out like the real one, with nobody in it.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

type Bone = [name: string, offset: number[], under: Bone[]]
interface Motion { bones: Bone; fps: number; frames: number; order: string; turn: (bone: string, second: number) => number[] | undefined }

function bvh({ bones, fps, frames, order, turn }: Motion) {
  const names: string[] = [], axes = order.split('').map(a => a + 'rotation').join(' ')
  const write = ([name, offset, under]: Bone, root = false): string => {
    names.push(name)
    return `${root ? 'ROOT' : 'JOINT'} ${name} {\nOFFSET ${offset.join(' ')}\nCHANNELS ${root ? '6 Xposition Yposition Zposition' : 3} ${axes}\n` +
      (under.length ? under.map(b => write(b)).join('') : 'End Site {\nOFFSET 0 1 0\n}\n') + '}\n'
  }
  const tree = write(bones, true)
  const rows = Array.from({ length: frames }, (_, i) => [0, 95, 0, ...names.flatMap(n => turn(n, i / fps) ?? [0, 0, 0])].join(' '))
  return `HIERARCHY\n${tree}MOTION\nFrames: ${frames}\nFrame Time: ${1 / fps}\n${rows.join('\n')}\n`
}

/** Up from hanging and back between the two times, holding in the middle. */
export const lift = (t: number, a: number, b: number) => Math.min(1, Math.max(0, Math.min(t - a, b - t) / 0.4))

/** Bones in centimetres with the arms out, as both libraries store them. The arm hangs when its shoulder turns 90 degrees about Z. */
function person(kind: 'accad' | 'style'): Bone {
  const n = kind === 'accad' ? ['Shoulder', 'Arm', 'ForeArm', 'Hand'] : ['Collar', 'Shoulder', 'Elbow', 'Wrist']
  const arm = (side: string, s: number): Bone =>
    [side + n[0], [2 * s, 20, 0], [[side + n[1], [15 * s, 0, 0], [[side + n[2], [28 * s, 0, 0], [[side + n[3], [25 * s, 0, 0], []]]]]]]]
  const neck: Bone = ['Neck', [0, 25, 0], [['Head', [0, 10, 0], []]]]
  return ['Hips', [0, 0, 0], [[kind === 'accad' ? 'Spine1' : 'Chest4', [0, 25, 0], [neck, arm('Left', 1), arm('Right', -1)]]]]
}

/** Both forearms fold to 100 degrees and the hands come up together for the whole of each second pair, else everybody hangs. */
function moving(kind: 'accad' | 'style', seconds: number, fps: number) {
  const [shoulder, elbow] = kind === 'accad' ? ['Arm', 'ForeArm'] : ['Shoulder', 'Elbow']
  const order = 'ZYX'
  return bvh({
    bones: person(kind), fps, frames: Math.round(seconds * fps) + 1, order,
    turn: (bone, t) => {
      const s = bone.startsWith('Left') ? 1 : -1, up = lift(t % 4, 1, 3)
      if (bone.slice(s > 0 ? 4 : 5) === shoulder) return [-90 * s, 0, 0]
      if (bone.slice(s > 0 ? 4 : 5) === elbow) return [0, -100 * s * up, 0]
      if (bone === 'Head') return [0, 0, 10 * up]
    },
  })
}

export interface Reach { person: string; column: number; hand: 'LEFT' | 'RIGHT'; rise: number; head: number; elbow?: number }
/** One reach: the head turns over 0.3 s from second 1, and the straight arm swings up `head` seconds later. */
function reaching({ column, hand, rise, head, elbow = 0 }: Reach) {
  const parts = ['pelvis', 'torso', 'head', 'l_uarm', 'l_larm', 'l_hand', 'r_uarm', 'r_larm', 'r_hand', 'l_foot', 'r_foot']
  const start = 1 + head, hold = start + rise, away = hold + 0.4, end = away + 1, frames = Math.round((end + 0.5) * 100)
  const aside = (2 - column) * 35 * Math.PI / 180, goal = [Math.sin(aside) * 2000, 1500, Math.cos(aside) * 2000]
  const header: string[] = [], rows: number[][] = Array.from({ length: frames }, () => [])
  const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
  for (const p of parts) {
    header.push(...'XYZ'.split('').map(k => `${p} ${k}`), ...Array.from({ length: 16 }, (_, k) => `${p} ${k}`))
    rows.forEach((row, i) => {
      const t = i / 100, side = p.startsWith('l') ? 1 : -1, own = p[0] === hand[0].toLowerCase()
      const by = own ? smooth((t - start) / rise) * (1 - smooth(t - away)) : 0
      const shoulder = [side * 180, 1400, 0], out = [goal[0] - shoulder[0], 0, goal[2]], far = Math.hypot(...out)
      const swing = (length: number, more = 0) => {
        const a = by * (Math.PI / 2 + more)
        return [out[0] / far * Math.sin(a) * length, -Math.cos(a) * length, out[2] / far * Math.sin(a) * length]
      }
      const bend = elbow * Math.PI / 180 * by, upper = swing(290), lower = swing(260, bend)
      const at = p === 'pelvis' ? [0, 950, 0] : p === 'torso' ? [0, 1250, 0] : p === 'head' ? [0, 1600, 0] :
        p.endsWith('foot') ? [side * 100, 50, 0] : shoulder.map((x, k) => x + (p.endsWith('uarm') ? 0 : upper[k]) + (p.endsWith('hand') ? lower[k] : 0))
      const yaw = p === 'head' ? aside / 2 * smooth((t - 1) / 0.3) : 0, c = Math.cos(yaw), s = Math.sin(yaw)
      const axis = ([x, y, z]: number[]) => [z, x, y]
      row.push(...axis(at), ...axis([-c, 0, s]), 0, ...axis([s, 0, c]), 0, ...axis([0, 1, 0]), 0, 0, 0, 0, 1)
    })
  }
  // Put the fingertip two degrees below the line from the glasses to the target.
  const side = hand[0], offset = 2 * Math.PI / 180
  header.push('CYCLOPS_X', 'CYCLOPS_Y', 'CYCLOPS_Z', ...['IndexTip', 'HandIn'].flatMap(n => ['X', 'Y', 'Z'].map(k => `${side}H_${side}${n} ${k}`)))
  const height = 1500 - 2000 / 3 * Math.tan(offset)
  for (const row of rows) row.push(0, 0, 1500, goal[2] / 3, goal[0] / 3, height, goal[2] / 4, goal[0] / 4, height)
  const phase = (a: number, b: number) => [Math.round(a * 100), Math.round(b * 100)]
  return {
    text: [header.join(), ...rows.map(r => r.join())].join('\n'),
    listed: {
      frames, box: { Row: 1, Column: column, X: 0, Y: 0, Z: 0 }, led: { X: goal[2], Y: goal[0], Z: goal[1] },
      gesture: { 'Pointing Hand': hand, 'Pointing Start Phase': phase(start, hold), 'Pointing Hold Phase': phase(hold, away), 'Pointing End Phase': phase(away, end) },
    },
  }
}

/** Writes the package and returns the files by name. */
export function recordings(dir: string, reaches: Reach[]) {
  const files: Record<string, string> = {
    'accad/Female1_D3_ConversationGestures.bvh': moving('accad', 50, 30),
    '100style/Waving_ID.bvh': moving('style', 22, 60),
  }
  const index = reaches.map((r, i) => {
    const file = `${r.person}-${i}.csv`, { text, listed } = reaching(r)
    files['bath/' + file] = text
    return { file, person: r.person, ...listed }
  })
  files['bath/index.json'] = JSON.stringify(index)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  writeFileSync(join(dir, 'SHA256.txt'), Object.entries(files).map(([n, t]) => createHash('sha256').update(t).digest('hex') + '  ' + n).join('\n') + '\n')
  return Object.keys(files)
}
