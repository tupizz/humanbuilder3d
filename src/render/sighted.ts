/** Whether a picture shows anything of somebody: themselves, or a shadow of theirs that falls into it. */
import * as THREE from 'three/webgpu'

/** From the hips to the furthest point of somebody, in body heights: the fingertips of an arm held up are 0.72 away. */
const REACH = 0.85

const through = new THREE.Matrix4(), from = new THREE.Vector3(), along = new THREE.Vector3(), way = new THREE.Vector3(), around = new THREE.Sphere(), last = new THREE.Sphere()

/** What a camera has in its picture, one for each eye of a headset. */
function views(camera: THREE.Camera, to: THREE.Frustum[]): void {
  const eyes = (camera as THREE.ArrayCamera).isArrayCamera ? (camera as THREE.ArrayCamera).cameras : [camera]
  to.length = eyes.length
  eyes.forEach((eye, i) => (to[i] ??= new THREE.Frustum()).setFromProjectionMatrix(through.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse), eye.coordinateSystem, eye.reversedDepth))
}
/** Whether a ball, or anything on its way to where it is as `end`, may be in the picture. At a corner it may say so when nothing is. */
const meets = ({ planes }: THREE.Frustum, { center, radius }: THREE.Sphere, end: THREE.Sphere): boolean => planes.every((plane) => plane.distanceToPoint(center) >= -radius || plane.distanceToPoint(end.center) >= -end.radius)

/** Where the shadow of a ball ends at the latest, which is where the map of the lamp does; false for a lamp so near that it may fall anywhere. */
function thrown(ball: THREE.Sphere, lamp: THREE.OrthographicCamera | THREE.PerspectiveCamera, to: THREE.Sphere): boolean {
  along.setFromMatrixColumn(lamp.matrixWorld, 2).negate().normalize()
  way.subVectors(ball.center, from.setFromMatrixPosition(lamp.matrixWorld))
  const deep = way.dot(along)
  if (lamp instanceof THREE.PerspectiveCamera) {
    if (deep <= ball.radius) return false
    to.radius = (ball.radius * lamp.far) / deep
    to.center.copy(from).addScaledVector(way, lamp.far / deep)
  } else {
    to.radius = ball.radius
    to.center.copy(ball.center).addScaledVector(along, Math.max(0, lamp.far - deep))
  }
  return true
}

export interface Sighted {
  /** Asked when a camera looks through the scene: whether they are in its picture. With `always` they are, wherever they stand. */
  looks(camera: THREE.Camera, always?: boolean): boolean
  /** Asked when a lamp draws them into its map, for the camera that looked last: whether their shadow may fall into that picture. */
  shades(lamp: THREE.Camera): boolean
  /** Asked once in every step: whether anybody saw them or their shadow since the last one. As long as nobody has looked it stays as it was, and it begins with yes. */
  seen(): boolean
}

/** For one person: `hips` is the bone, and `tall` says how many meters they are. */
export function sighted(hips: THREE.Object3D, tall: () => number): Sighted {
  const eyes: THREE.Frustum[] = [], own: THREE.Frustum[] = []
  let before = true, asked = false, now = false
  const ball = () => {
    around.center.setFromMatrixPosition(hips.matrixWorld)
    around.radius = REACH * tall() * hips.matrixWorld.getMaxScaleOnAxis()
    return around
  }
  return {
    looks(camera, always = false) {
      asked = true
      views(camera, eyes)
      const here = ball(), sees = always || eyes.some((eye) => meets(eye, here, here))
      now ||= sees
      return sees
    },
    shades(lamp) {
      asked = true
      // seen already, or drawn for a camera that is not to see them, but only their shadow
      if (now || !eyes.length) return (now = true)
      const here = ball()
      views(lamp, own)
      return (now = meets(own[0], here, here) && (!thrown(here, lamp as THREE.OrthographicCamera, last) || eyes.some((eye) => meets(eye, here, last))))
    },
    seen() {
      if (asked) before = now
      asked = now = false
      eyes.length = 0
      return before
    },
  }
}
