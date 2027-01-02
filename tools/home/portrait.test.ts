/** The camera of the start page, through the lens of the studio, for everybody of the cast. */
import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { CAST } from '../../site/home/cast.ts'
import { FRAME, portrait } from '../../site/home/portrait.ts'
import { changePerson, personOf, weigh } from '../../src/index.ts'
import { LENS } from '../../src/render/light.ts'

const people = CAST.map(({ id, character }) => [id, personOf(character)] as const)
people.push(['the first of them pulled to 1.92 m', changePerson(people[0][1], { height: 1.92 })])
/** What home.css gives the canvas and the panel in a window of this size. */
const place = (wide: number, high: number) => ({ wide, tall: Math.round(Math.min(high - Math.min(148, Math.max(88, high * 0.14)), 2 * wide)), covered: wide < 700 ? 232 : 116 })

function seen({ wide, tall }: ReturnType<typeof place>, { at: [x, y, z], shows, width = shows / 2 }: ReturnType<typeof portrait>, degrees = FRAME.side) {
  const camera = new PerspectiveCamera(shows < 2.7 ? LENS.person : LENS.group, wide / tall, 0.05, 60), side = degrees * Math.PI / 180
  const far = Math.max(shows, width / camera.aspect) / (2 * Math.tan(camera.fov * Math.PI / 360))
  camera.position.set(x + Math.sin(side) * far, y + 0.07 * far, z + Math.cos(side) * far)
  camera.lookAt(x, y, z)
  camera.updateMatrixWorld()
  return camera
}

test.each([[360, 640], [390, 664], [390, 844], [430, 932], [820, 1180], [1280, 800]])('a walk leaves every head where it stands at %i x %i, wherever the page is', (wide, high) => {
  const room = place(wide, high)
  for (const [id, person] of people) {
    const figure = { height: person.height, girth: Math.sqrt(weigh(person) / person.height) }
    const top = (share: number, stride: number) => (1 - new Vector3(0, person.height, 0).project(seen(room, portrait(room, figure, share, stride))).y) / 2 * room.tall
    for (let share = 0; share <= 1; share += 0.1) {
      const stands = top(share, 0)
      for (const stride of [0.5, 1]) expect(Math.abs(top(share, stride) - stands), `${id}, ${share.toFixed(1)} of the way down`).toBeLessThan(1.5)
    }
  }
})
