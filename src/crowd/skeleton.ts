/** The skeleton of the far person: the bones of docs/contract.md without helpers, fingers, jaw and eyes. The order is the skin index. */
const side = (s: 'l' | 'r'): [string, string][] => [
  [`clavicle_${s}`, 'spine_03'], [`upperarm_${s}`, `clavicle_${s}`], [`lowerarm_${s}`, `upperarm_${s}`], [`hand_${s}`, `lowerarm_${s}`],
  [`thigh_${s}`, 'pelvis'], [`calf_${s}`, `thigh_${s}`], [`foot_${s}`, `calf_${s}`], [`ball_${s}`, `foot_${s}`],
]
const LIST: [string, string | null][] = [
  ['root', null], ['pelvis', 'root'], ['spine_01', 'pelvis'], ['spine_02', 'spine_01'], ['spine_03', 'spine_02'],
  ['neck_01', 'spine_03'], ['neck_02', 'neck_01'], ['head', 'neck_02'], ...side('l'), ...side('r'),
]
export const FAR_BONES: readonly string[] = LIST.map(([name]) => name)
export const FAR_PARENTS: readonly number[] = LIST.map(([, parent]) => (parent === null ? -1 : FAR_BONES.indexOf(parent)))
