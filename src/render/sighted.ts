/** Whether a picture shows anything of somebody: themselves, or a shadow of theirs that falls into it. */
import * as THREE from 'three/webgpu'

/** From the hips to the furthest point of somebody, in body heights: the fingertips of an arm held up are 0.72 away. */
const REACH = 0.85

const through = new THREE.Matrix4(), chart = new THREE.Frustum(), from = new THREE.Vector3(), along = new THREE.Vector3(), way = new THREE.Vector3(), around = new THREE.Sphere(), last = new THREE.Sphere()

/** A headset takes a picture for each eye, and a shadow map in tiles one for each tile. */
const eyesOf = (camera: THREE.Camera): THREE.Camera[] => ((camera as THREE.ArrayCamera).isArrayCamera ? (camera as THREE.ArrayCamera).cameras : [camera])
/** What an eye has in its picture. */
const view = (eye: THREE.Camera, to = new THREE.Frustum()) => to.setFromProjectionMatrix(through.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse), eye.coordinateSystem, eye.reversedDepth)
/** Whether a ball, or anything on its way to where it is as `end`, may be in the picture. At a corner it may say so when nothing is. Like three.js it asks who is outside: a plane too far away to be worked out leaves nobody out. */
const meets = ({ planes }: THREE.Frustum, { center, radius }: THREE.Sphere, end: THREE.Sphere): boolean => !planes.some((plane) => plane.distanceToPoint(center) < -radius && plane.distanceToPoint(end.center) < -end.radius)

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
  /** Asked when a camera looks through the scene: whether they are in its picture. `drawn` says whether that camera draws anything of them at all: their shadow may be in its picture all the same. With `always` they are, wherever they stand. */
  looks(camera: THREE.Camera, drawn?: boolean, always?: boolean): boolean
  /** Asked when a lamp draws them into its map, with the camera that does it: whether their shadow may fall into any picture since the last step. Which of them the map is for three.js does not say, and a mirror may look in between. */
  shades(lamp: THREE.Camera): boolean
  /** Asked once in every step: whether anybody saw them or their shadow since the last one. As long as nobody has looked it stays as it was, and it begins with yes. */
  seen(): boolean
}

/** For one person: `hips` is the bone, and `tall` says how many meters they are. */
export function sighted(hips: THREE.Object3D, tall: () => number): Sighted {
  const views = new Map<THREE.Camera, THREE.Frustum[]>()
  let before = true, asked = false, now = false
  const ball = () => {
    around.center.setFromMatrixPosition(hips.matrixWorld)
    around.radius = REACH * tall() * hips.matrixWorld.getMaxScaleOnAxis()
    return around
  }
  return {
    looks(camera, drawn = true, always = false) {
      asked = true
      const here = ball(), eyes = eyesOf(camera).map((eye) => view(eye)), sees = always || (drawn && eyes.some((eye) => meets(eye, here, here)))
      views.set(camera, eyes)
      now ||= sees
      return sees
    },
    shades(lamp) {
      asked = true
      // seen already, or drawn for nobody who looked
      if (now || !views.size) return (now = true)
      const here = ball()
      return (now = eyesOf(lamp).some((tile) => meets(view(tile, chart), here, here) && (!thrown(here, tile as THREE.OrthographicCamera, last) || [...views.values()].flat().some((eye) => meets(eye, here, last)))))
    },
    seen() {
      if (asked) before = now
      asked = now = false
      views.clear()
      return before
    },
  }
}
