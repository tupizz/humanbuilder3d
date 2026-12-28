/** The rest pose of our body on MHR's joints: its own arms, a relaxed hand, legs straight down, feet as they stand. */
import { EYE, frame, fromEuler, mulM, mulV, sub, transpose, type M3, type V3 } from './algebra.ts'
import { mhrState, type Mhr } from './mhr.ts'

export const SIZES = ['scale_spine_length', 'scale_neck_length', 'scale_shoulder_width', 'scale_uparms', 'scale_lowarms', 'scale_hip_width', 'scale_uplegs', 'scale_lowlegs', 'scale_foot_length']

/** Turns of MHR's own finger joints for a hand that hangs, radians: thumb beside the index finger, more bend towards the little one. */
export const HAND: Record<string, number> = {
  thumb0_ry: -0.35, thumb1_rz: 0.2, thumb2_rz: 0.15, thumb3_rz: 0.15, index1_ry: -0.06, ring1_ry: 0.05, pinky1_ry: 0.1,
  index1_rz: 0.22, index2_rz: 0.3, index3_rz: 0.18, middle1_rz: 0.3, middle2_rz: 0.38, middle3_rz: 0.22,
  ring1_rz: 0.36, ring2_rz: 0.44, ring3_rz: 0.25, pinky1_rz: 0.42, pinky2_rz: 0.48, pinky3_rz: 0.28,
}

export interface Rest { rotation: M3[]; position: V3[] }

export function restPose(m: Mhr, sizes: ArrayLike<number>): Rest {
  const parameters = new Float64Array(204), at = (name: string) => m.parameters.indexOf(name), J = (name: string) => m.joints.indexOf(name)
  SIZES.forEach((name, i) => (parameters[at(name)] = sizes[i]))
  for (const [name, turn] of Object.entries(HAND)) for (const side of 'lr') parameters[at(`${side}_${name}`)] = turn
  const zero = mhrState(m, parameters)
  const local = (j: number) => fromEuler(zero.joint[j * 7 + 3], zero.joint[j * 7 + 4], zero.joint[j * 7 + 5])
  const wanted = new Map<number, M3>()
  for (const side of 'lr') {
    const down = frame([0, -1, 0], [0, 0, 1])
    for (const [from, to] of [['upleg', 'lowleg'], ['lowleg', 'foot']]) {
      const j = J(`${side}_${from}`)
      wanted.set(j, mulM(mulM(down, transpose(frame(sub(zero.position[J(`${side}_${to}`)], zero.position[j]), [0, 0, 1]))), zero.rotation[j]))
    }
    wanted.set(J(`${side}_subtalar`), zero.rotation[J(`${side}_subtalar`)])
  }
  const rotation: M3[] = [], position: V3[] = [], twist: Record<string, number> = {}
  m.joints.forEach((name, j) => {
    const p = m.parents[j], side = name[0]
    const base = mulM(p < 0 ? EYE : rotation[p], m.pre[j])
    let turn = local(j)
    if (wanted.has(j)) turn = mulM(transpose(base), wanted.get(j)!)
    if (/_upleg$/.test(name)) twist[side] = Math.atan2(turn[7], turn[8])
    const helper = /_upleg_twist(\d)_proc$/.exec(name)
    if (helper) turn = fromEuler(-[1, 0.75, 0.5, 0.25, 0][Number(helper[1])] * twist[side], 0, 0)
    if (/_talocrural$/.test(name)) {
      const heel = J(`${side}_subtalar`), rest = mulM(transpose(base), mulM(wanted.get(heel)!, transpose(m.pre[heel])))
      turn = fromEuler(0, 0, Math.atan2(rest[3], rest[0]))
    }
    rotation.push(mulM(base, turn))
    const offset = [0, 1, 2].map((k) => zero.joint[j * 7 + k] + m.offsets[j * 3 + k])
    const moved = p < 0 ? offset : mulV(rotation[p], offset)
    position.push([0, 1, 2].map((k) => (p < 0 ? 0 : position[p][k]) + moved[k]) as V3)
  })
  return { rotation, position }
}

/** The turn each joint makes about its own axes, which is what the net of folds hears. */
export function localTurns(m: Mhr, rotation: M3[]): M3[] {
  return m.joints.map((_, j) => mulM(transpose(mulM(m.parents[j] < 0 ? EYE : rotation[m.parents[j]], m.pre[j])), rotation[j]))
}

/** Which of our bones carries each of MHR's joints. */
export function boneOf(name: string): string {
  const side = /^[lr]_/.test(name) ? `_${name[0]}` : '', part = name.replace(/^[lrc]_/, '')
  const plain: Record<string, string> = {
    body_world: 'pelvis', root: 'pelvis', spine0: 'pelvis', spine1: 'spine_01', spine2: 'spine_02', spine3: 'spine_03',
    neck: 'neck_02', neck_twist1_proc: 'neck_01', neck_twist0_proc: 'neck_01', clavicle: 'clavicle', uparm: 'upperarm', lowarm: 'lowerarm', wrist_twist: 'lowerarm_twist_05', wrist: 'hand', pinky0: 'hand', thumb0: 'hand',
    upleg: 'thigh', lowleg: 'calf', foot: 'calf', talocrural: 'foot', subtalar: 'foot', transversetarsal: 'foot', ball: 'ball',
    uparm_twist0_proc: 'upperarm_twist_01', uparm_twist1_proc: 'upperarm_twist_02', uparm_twist2_proc: 'upperarm_twist_03', uparm_twist3_proc: 'upperarm_twist_04', uparm_twist4_proc: 'upperarm',
    lowarm_twist1_proc: 'lowerarm_twist_01', lowarm_twist2_proc: 'lowerarm_twist_02', lowarm_twist3_proc: 'lowerarm_twist_03', lowarm_twist4_proc: 'lowerarm_twist_04',
    upleg_twist0_proc: 'thigh_twist_01', upleg_twist1_proc: 'thigh_twist_01', upleg_twist2_proc: 'thigh_twist_02', upleg_twist3_proc: 'thigh_twist_03', upleg_twist4_proc: 'thigh',
  }
  if (/^lowleg_twist/.test(part)) return `calf${side}`
  const finger = /^(thumb|index|middle|ring|pinky)(\d|_null)$/.exec(part)
  if (finger && !plain[part]) return `${finger[1]}_0${finger[2] === '_null' ? 3 : finger[2]}${side}`
  return plain[part] ? plain[part] + side : 'head'
}
