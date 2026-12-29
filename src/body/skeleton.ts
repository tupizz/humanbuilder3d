/** Names, parents and order of the bones (docs/contract.md, section 5). The order is the skin index. */
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const

function hand(side: 'l' | 'r'): [string, string][] {
  const out: [string, string][] = [
    [`thumb_01_${side}`, `hand_${side}`],
    [`thumb_02_${side}`, `thumb_01_${side}`],
    [`thumb_03_${side}`, `thumb_02_${side}`],
  ]
  for (const f of FINGERS) {
    out.push([`${f}_metacarpal_${side}`, `hand_${side}`])
    out.push([`${f}_01_${side}`, `${f}_metacarpal_${side}`])
    out.push([`${f}_02_${side}`, `${f}_01_${side}`])
    out.push([`${f}_03_${side}`, `${f}_02_${side}`])
  }
  return out
}

function side(s: 'l' | 'r'): [string, string][] {
  return [
    [`clavicle_${s}`, 'spine_03'],
    [`scapula_${s}`, `clavicle_${s}`],
    [`upperarm_${s}`, `scapula_${s}`],
    [`upperarm_twist_01_${s}`, `upperarm_${s}`],
    [`lowerarm_${s}`, `upperarm_${s}`],
    [`lowerarm_twist_01_${s}`, `lowerarm_${s}`],
    [`lowerarm_twist_02_${s}`, `lowerarm_${s}`],
    [`hand_${s}`, `lowerarm_${s}`],
    ...hand(s),
    [`thigh_${s}`, 'pelvis'],
    [`thigh_twist_01_${s}`, `thigh_${s}`],
    [`calf_${s}`, `thigh_${s}`],
    [`calf_twist_01_${s}`, `calf_${s}`],
    [`foot_${s}`, `calf_${s}`],
    [`ball_${s}`, `foot_${s}`],
  ]
}

const LIST: [string, string | null][] = [
  ['root', null],
  ['pelvis', 'root'],
  ['spine_01', 'pelvis'],
  ['spine_02', 'spine_01'],
  ['spine_03', 'spine_02'],
  ['neck_01', 'spine_03'],
  ['neck_02', 'neck_01'],
  ['head', 'neck_02'],
  ['jaw', 'head'],
  ['eye_l', 'head'],
  ['eye_r', 'head'],
  ...side('l'),
  ...side('r'),
  // helpers: half the turn of the joint beside them, never driven by movement
  ['hip_half_l', 'pelvis'],
  ['hip_half_r', 'pelvis'],
  ['shoulder_half_l', 'scapula_l'],
  ['shoulder_half_r', 'scapula_r'],
  // helpers of the learned body: its skin shares the turn of a limb about itself between more places
  ...(['l', 'r'] as const).flatMap((s): [string, string][] => [
    ...['02', '03', '04'].map((n): [string, string] => [`upperarm_twist_${n}_${s}`, `upperarm_${s}`]),
    ...['03', '04', '05'].map((n): [string, string] => [`lowerarm_twist_${n}_${s}`, `lowerarm_${s}`]),
    ...['02', '03'].map((n): [string, string] => [`thigh_twist_${n}_${s}`, `thigh_${s}`]),
  ]),
]

export const BONES: readonly string[] = LIST.map(([name]) => name)
export const PARENTS: readonly number[] = LIST.map(([, parent]) => (parent === null ? -1 : BONES.indexOf(parent)))

const AT = new Map<string, number>(BONES.map((name, i) => [name, i]))

export function bone(name: string): number {
  const i = AT.get(name) ?? -1
  if (i < 0) throw new Error(`no bone ${name}`)
  return i
}
