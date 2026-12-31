/** One person after the other in one studio, held still for pictures. look.ts opens this page and asks for them. */
import { Color, Vector3 } from 'three'
import { createStudio, fromLink, People, type Human } from '../../src/three/index.ts'

const studio = await createStudio(document.querySelector('canvas')!), people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
const behind = studio.scene.backgroundNode
let now = 0, human: Human | undefined
const pass = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) people.update((now += 1000 / 60)) }
const drawn = async (pictures = 3) => { for (let i = 0; i < pictures; i++) await new Promise(requestAnimationFrame) }

export type View = 'face' | 'cheek' | 'front' | 'side' | 'back' | 'walk' | 'nape' | 'scale' | 'shape'
/** what the camera shows from top to bottom, in heads or in heights, and from where */
const SHOWN: Record<View, [height: number, degrees: number]> = { face: [0.46, 12], cheek: [0.46, 62], nape: [0.56, 180], front: [1.14, 0], side: [1.14, 90], back: [1.14, 180], walk: [1.2, 40], scale: [2.3, 20], shape: [2.3, 20] }
// the head sways with the one who stands, so a picture from near asks where it is
const middle = () => {
  const place = new Vector3()
  human!.object.updateWorldMatrix(true, true)
  human!.object.getObjectByName('head')!.getWorldPosition(place)
  return place
}

const page = {
  async meet(link: string) {
    if (human) people.remove(human)
    const { move, ...character } = fromLink(link)
    human = await people.add(character)
    await human.ready
    // the mouth is made once somebody is seen from near, by a worker that keeps its own time
    studio.look([0, human.person.height - 0.1, 0.05], 0.46, 12)
    for (let i = 0; i < 4; i++) { pass(0.6); await new Promise((ok) => setTimeout(ok, 500)) }
    return { ms: human.character.person.seed }
  },
  async view(view: View) {
    const one = human!, [tall, degrees] = SHOWN[view], { height } = one.person, close = view === 'face' || view === 'cheek' || view === 'nape'
    if (view === 'walk') {
      const { move } = fromLink(page.link)
      if (move) { const { name, ...how } = move; one.do(name, how) } else one.do('walk')
      pass(2.35)
    }
    const same = view === 'scale' || view === 'shape'
    // everybody by the same measure in two of them, and as large as fits in the others
    const aim = () => { const at = middle(), [x, , z] = one.at; studio.look(close ? [at.x, height - 0.12, at.z] : [x, same ? 1 : height * 0.5, z], close || same ? tall : height * tall, degrees) }
    aim()
    // the camera is where the picture is taken from before the face and the hair are worked out for it
    pass(close ? 2 : 0.1)
    while ((globalThis as { SHUT?: number }).SHUT! > 0.02) pass(0.05)
    aim()
    // against one flat color look.ts can tell the person from what is behind them
    studio.scene.backgroundNode = view === 'shape' ? null : behind
    studio.scene.background = view === 'shape' ? new Color(0, 1, 0) : null
    await drawn()
  },
  link: '',
}
Object.assign(window, { CAST: page })
