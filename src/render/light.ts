/**
 * The one light. Every number of the picture that is not a person stands here, and nobody else writes a lamp,
 * a window, a backdrop or a lens. Places are told as the photographer sees them: `turn` in degrees to the right
 * of the camera, `up` above the horizon. `rigTurn` turns all of it about the vertical at once.
 */
import * as THREE from 'three/webgpu'
import { cameraWorldMatrix, cross, float, mix, positionWorld, smoothstep, uniform, vec3, vec4 } from 'three/tsl'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>
export type Triple = [number, number, number]

export interface Lamp { turn: number; up: number; color: number; intensity: number }
/** A bright pane of the painted room: size in metres, how far away it hangs, how bright it is. */
export interface Window { turn: number; up: number; away: number; size: [number, number]; color: number; radiance: number }

/** Share of the toe of Khronos Neutral that is kept: all of it makes black hair a hole. */
export const TOE = 0.5
export const EXPOSURE = 1.2
/** Share of the colour that reaches the screen: skin in warm light runs to orange with all of it. */
export const COLOUR = 0.88

export const KEY: Lamp = { turn: -40, up: 38, color: 0xfff7ee, intensity: 2.7 }
export const RIM: Lamp = { turn: 156, up: 35, color: 0xe4eeff, intensity: 2.4 }

export const WINDOWS: Window[] = [
  { turn: -40, up: 38, away: 7, size: [4, 4], color: 0xfff6ec, radiance: 3.4 },
  { turn: 62, up: 12, away: 6, size: [5, 4], color: 0xecf0f9, radiance: 1 },
  { turn: 180, up: 40, away: 7, size: [6, 2], color: 0xf2f5ff, radiance: 2.6 },
]
/** What the walls between the windows give back, below, level and above. */
export const ROOM = { floor: 0x9a8a7a, wall: 0x8d8a88, sky: 0xc3ccd8, radiance: 0.48 }

/** Colours as they shall look on the screen: behind the head and in the corners. */
export const BACKDROP = { middle: '#46423e', corner: '#2b2826', at: [0.5, 0.36] as [number, number], reach: [0.85, 1] as [number, number] }

/** Degrees from top to bottom of the picture. */
export const LENS = { face: 14, person: 14, group: 20 }

/** Half the width that the shadow map covers and how far a point is pushed off its own skin, metres. */
export const SHADOW = {
  head: { half: 0.22, offset: 0.0015, bias: -0.0001 },
  person: { half: 1.2, offset: 0.004, bias: -0.0002 },
  group: { half: 2.2, offset: 0.007, bias: -0.0002 },
}
/**
 * The key is a window, so its shadow is crisp where things touch and wide where they are apart: `wide` is half the edge
 * that something at least `from` away casts, metres, and `taps` how often the map is read for it.
 */
export const EDGE = [
  { from: 0, wide: 0.0022, taps: 6 },
  { from: 0.012, wide: 0.007, taps: 10 },
  { from: 0.035, wide: 0.022, taps: 20 },
]
/** The finger turns this far, in degrees, before the light comes along. */
export const SLACK = 30

/** Radians about the vertical, the same way round as the azimuth of the camera. */
export const rigTurn = uniform(0)
/** What eyes make of the two lamps of the studio: the key is a window too wide for anybody to stand before, and the one from behind is never seen in an eye. Any other lamp is looked at as it is. */
export const mirrored = new WeakMap<THREE.Light, boolean>()

const RAD = Math.PI / 180
/** Towards a lamp or window, before the rig is turned. */
export function towards({ turn, up }: { turn: number; up: number }): Triple {
  const a = turn * RAD, e = up * RAD
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]
}
/** The same direction in the world, for shaders. */
export function turned([x, y, z]: Triple): V3 {
  const c = rigTurn.cos(), s = rigTurn.sin()
  return vec3(c.mul(x).add(s.mul(z)), y, c.mul(z).sub(s.mul(x))) as V3
}
/** What falls from a window on a point in the middle that faces it. */
export const windowLight = (w: Window) => (w.radiance * w.size[0] * w.size[1]) / w.away ** 2

/** A ball in the head and a column in the neck, in the coordinates the mesh was made in, metres. */
export interface Skull { ball: Triple; radius: number; neck: [x: number, z: number]; breadth: number; top: number }

/** Where the ball and the column of a built head stand. */
export function skullOf({ origin: [, y, z], positions: p, landmarks }: { origin: Triple; positions: Float32Array; landmarks: Record<string, Triple> }): Skull {
  const top = landmarks.go[1]
  let wide = 0
  // the neck is where it is narrowest: higher up stands the jaw, lower down the trapezius
  const rows = [0.025, 0.035, 0.045, 0.055].map((below) => ({ below, half: 0, at: 0 }))
  for (let i = 0; i < p.length; i += 3) {
    for (const row of rows) if (Math.abs(p[i + 1] - top + row.below) < 0.005 && p[i] > row.half) [row.half, row.at] = [p[i], p[i + 2]]
    if (Math.abs(p[i + 1] - y - 0.05) < 0.01) wide = Math.max(wide, p[i])
  }
  const { half: breadth, at } = rows.filter((row) => row.half).reduce((a, b) => (b.half < a.half ? b : a))
  return { ball: [0, y + 0.03, z], radius: wide, neck: [0, at], breadth, top }
}

const carried = new THREE.Matrix4()
/** From the rest place of a mesh to where the bone, or the mesh without bones, has brought it. */
function carry(object: THREE.Object3D, name: string): THREE.Matrix4 {
  if (!(object instanceof THREE.SkinnedMesh)) return object.matrixWorld
  const i = object.skeleton.bones.findIndex((b) => b.name === name)
  return i < 0 ? object.matrixWorld : carried.multiplyMatrices(object.skeleton.bones[i].matrixWorld, object.skeleton.boneInverses[i])
}

/** A direction that lighting models have in view space, in the world. */
const rayOf = (direction: V3) => cameraWorldMatrix.mul(vec4(direction, 0)).xyz.normalize().toVar() as V3
/** 1 for the lamp behind the person, 0 for any other */
export const behind = (direction: V3) => smoothstep(0.9, 0.99, rayOf(direction).dot(turned(towards(RIM)))) as F

/**
 * How much of the rim gets past the trunk of whoever wears the mesh, 1 all of it. The trunk is a card between the shoulders
 * that goes on down for ever: what lies in front of it, such as the crease between chest and sleeve, has it in the way.
 */
export function pastTrunk() {
  const at = new THREE.Vector3(), whole = new THREE.Matrix4()
  const card = (tell: (rest: THREE.Vector3, chest: THREE.Matrix4) => THREE.Vector3) => uniform(new THREE.Vector3()).onObjectUpdate(({ object }, self) => {
    const { bones, boneInverses } = (object as THREE.SkinnedMesh).skeleton, i = bones.findIndex((b) => b.name === 'upperarm_l')
    self.value.copy(tell(at.setFromMatrixPosition(whole.copy(boneInverses[i]).invert()), carry(object!, 'spine_03')))
  })
  const middle = card((rest, chest) => rest.setX(0).applyMatrix4(chest)), across = card((rest, chest) => rest.setFromMatrixColumn(chest, 0)), up = card((rest, chest) => rest.setFromMatrixColumn(chest, 1))
  const wide = uniform(0).onObjectUpdate(({ object }, self) => {
    const { bones, boneInverses } = (object as THREE.SkinnedMesh).skeleton
    self.value = Math.abs(boneInverses[bones.findIndex((b) => b.name === 'upperarm_l')].elements[12])
  })
  return (direction: V3): F => {
    const ray = rayOf(direction), ahead = cross(across, up).toVar(), from = positionWorld.sub(middle).toVar(), near = from.dot(ahead).toVar()
    const there = from.add(ray.mul(near.div(ray.dot(ahead).negate().max(0.2)))).toVar()
    // its upper edge climbs from the shoulders to the neck; the far side of an arm looks past it
    const aside = there.dot(across).abs().toVar(), top = wide.sub(aside).max(0).mul(0.6).add(0.07)
    const inside = smoothstep(wide.add(0.065), wide.add(0.035), aside).mul(smoothstep(top.add(0.04), top, there.dot(up)))
    return smoothstep(0.02, 0.06, near).mul(smoothstep(0.2, 0.4, ray.dot(ahead).negate())).mul(inside).oneMinus() as F
  }
}

/**
 * The rim casts no shadow, so skin and hair would let it shine through the head. This tells how much of a lamp gets past
 * the head and neck of one person, 1 all of it. Each person's materials hold their own.
 */
export function blocker() {
  const skull: Skull = { ball: [0, 0, 0], radius: 1e-4, neck: [0, 0], breadth: 1e-4, top: 0 }
  const place = new THREE.Vector3()
  const ball = uniform(new THREE.Vector4()).onObjectUpdate(({ object }, self) => {
    place.set(...skull.ball).applyMatrix4(carry(object!, 'head'))
    self.value.set(place.x, place.y, place.z, skull.radius)
  })
  const neck = uniform(new THREE.Vector4()).onObjectUpdate(({ object }, self) => {
    place.set(skull.neck[0], skull.top, skull.neck[1]).applyMatrix4(carry(object!, 'neck_01'))
    self.value.set(place.x, place.y, place.z, skull.breadth)
  })
  const crown = smoothstep(0.12, 0.45, positionWorld.y.sub(ball.y).div(ball.w)) as F
  /** `direction` leads to the lamp, in view space as the lighting models have it */
  const open = (direction: V3): F => {
    const ray = rayOf(direction)
    const from = ball.xyz.sub(positionWorld), along = from.dot(ray)
    const head = smoothstep(ball.w.mul(1.1), ball.w.mul(0.75), from.sub(ray.mul(along)).length()).mul(smoothstep(0, ball.w.mul(0.6).add(1e-5), along))
    const flat = neck.xz.sub(positionWorld.xz), level = ray.xz.dot(ray.xz).max(1e-4), travel = flat.dot(ray.xz).div(level)
    const near = positionWorld.add(ray.mul(travel))
    const throat = smoothstep(neck.w.mul(1.1), neck.w.mul(0.6), near.xz.distance(neck.xz)).mul(smoothstep(0, 0.03, travel)).mul(smoothstep(neck.y.add(0.03), neck.y.sub(0.02), near.y))
    return head.oneMinus().mul(throat.oneMinus()) as F
  }
  return {
    /** whose head it is; until then nothing is blocked */
    wear: (worn: Skull) => void Object.assign(skull, worn),
    open,
    behind,
    /**
     * The same for skin. `facing` is the cosine to the lamp, `haired` 1 under standing hair, `scalp` 1 where hair grows,
     * `ear` 1 on the ears, `cavity` 1 deep in a nostril or a crease.
     */
    onSkin({ direction, facing, haired, scalp, ear, cavity }: { direction: V3; facing: F; haired: F; scalp: F; ear: F; cavity: F }): F {
      // hair takes the rim that comes in low over forehead and temples, and lets only what falls straight into a parting through
      const crowned = mix(float(1), smoothstep(0.2, 0.55, facing), crown.mul(haired))
      const parted = mix(float(1), smoothstep(0.55, 0.9, facing), scalp.mul(haired))
      // the ear keeps the light behind it out of its own shell: only the top of its edge catches it
      const shell = smoothstep(-0.1, -0.22, positionWorld.y.sub(ball.y).div(ball.w)).mul(ear).oneMinus().mul(smoothstep(0.4, 0.1, cavity))
      const shaved = crown.mul(haired.oneMinus()).mul(0.5).oneMinus()
      return open(direction).mul(parted).mul(mix(float(1), crowned.mul(shell).mul(shaved), behind(direction))) as F
    },
  }
}
