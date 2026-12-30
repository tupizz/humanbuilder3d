/** The person on the screen, pulled to the height that a finger asks for, until a body as tall as that is there. */
import type { Human, Person } from 'humanbuilder3d/three'
import type { Object3D, SkinnedMesh } from 'three'

/**
 * Whoever is taller is wider too, by this power of it: measured on 36 pairs of bodies of six people, 12 and 24 cm apart, whose skin then lies 6 mm from where it belongs, and 14 mm without any pull.
 * Weight has no such power. It goes on around every bone and moves none of them: whoever is pulled to the volume of a weight is 30 mm off, and 11 mm when nothing is done.
 */
const WIDER = 0.62

/** Meters from the floor to the bone that carries the head, on the body that is drawn now. */
function neckOf(human: Human): number {
  let high = 0
  human.object.traverse((part) => {
    const { skeleton } = part as SkinnedMesh
    if (!high && skeleton) high = -skeleton.boneInverses[skeleton.bones.findIndex(({ name }) => name === 'head')].elements[13]
  })
  return high
}

/**
 * Call what it returns in every picture with the height that is asked for, in meters: it pulls by what the body that is drawn lacks, and not at all once one of that height is there.
 * `group` holds the person and has its origin on the floor. The head stays as large as it is: it hardly differs between short and tall, and nobody gets a face that is not theirs.
 */
export function createStretch(group: Object3D, human: Human): (height: number) => void {
  let drawn: Person | undefined, body: Object3D | undefined, was = 0
  return (height) => {
    // a body that comes in brings bones of its own
    if (drawn === human.shown && body === human.object.children[0] && was === height) return
    drawn = human.shown
    body = human.object.children[0]
    was = height
    const up = 1 + (height - drawn.height) / neckOf(human), side = up ** WIDER
    group.scale.set(side, up, side)
    human.object.getObjectByName('head')!.scale.set(1 / side, 1 / up, 1 / side)
  }
}
