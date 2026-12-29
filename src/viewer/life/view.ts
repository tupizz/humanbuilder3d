/** The life tab: three people waiting, and a ball that rolls where the floor is tapped. */
import * as THREE from 'three/webgpu'
import { bone } from '../../body/skeleton.ts'
import { RADIUS } from '../../life/ball.ts'
import { cast, crowd, type Member } from '../../life/cast.ts'
import { shared } from '../../motion/files.ts'
import { TICK, Waiting, type Someone } from '../../life/waiting.ts'
import { choices } from '../shell/controls.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import type { Sight } from '../../head/gaze.ts'
import { LENS } from '../../render/light.ts'
import { leave, take, type Stood } from '../person/bench.ts'
import { ballMesh } from './ball.ts'
import { figure, type Figure } from './figure.ts'
import { measureBar } from './measure.ts'
import { proof } from './proof.ts'

/** seconds the group has already waited when it is first seen */
const BEFORE = 6

/** milliseconds of work between two pictures */
const SLICE = 8
const pause = () => new Promise((yes) => setTimeout(yes))

/** degrees round the group that the camera starts from, and metres beside the outermost person */
const AZIMUTH = 12, ROOM = 0.45
/** metres of height that three people fill well. A screen higher than wide needs more, or the ball rolls out at the sides. */
const CLOSE = 3.2
/** how much wider the picture gets for every metre away from the camera, on a screen half as wide as high */
const SPREAD = 0.5 * Math.tan((LENS.group * THREE.MathUtils.DEG2RAD) / 2)

export const view: View = {
  people: () => cast(0).map((m) => m.person),
  mount({ stage, panel, arrived }) {
    const query = new URLSearchParams(location.search)
    const measuring = query.has('measure'), blind = query.has('prova'), frozen = query.has('t')
    // ?roupa=pintada: clothes that cost nothing, for measuring
    const painted = query.get('roupa') === 'pintada'
    let number = Number(query.get('n') ?? 0), alive = query.get('lado') !== 'antes'
    let members: Member[] = [], waiting: Waiting, figures: Figure[] = [], groups: THREE.Group[] = [], standing: Stood[] = []
    const world = new THREE.Group()
    const ball = ballMesh()
    world.add(ball.object)
    world.visible = false
    stage.scene.add(world)
    let gone = false, asked = 0, running = false, spare = 0
    const page = window as unknown as { PERSON: boolean; STATS: Record<string, unknown>; LIFE: () => Waiting }
    const clock = measuring ? () => performance.now() : undefined

    const early = (one: Waiting) => one.time < BEFORE - TICK / 2
    /** The same people from the start, on one side or the other. */
    const again = (story = 0) => {
      waiting = new Waiting(story ? members.map((m) => ({ ...m, id: `${m.id}${story}` })) : members, alive, clock)
      while (early(waiting)) waiting.step()
      spare = 0
    }

    /** The camera looks at the middle of the group, from as far as shows all of them on a narrow screen. */
    const frame = (people: Member[]) => {
      const deep = people.map(({ spot }) => spot.z), z = (Math.min(...deep) + Math.max(...deep)) / 2
      const angle = AZIMUTH * THREE.MathUtils.DEG2RAD, sin = Math.sin(angle), cos = Math.cos(angle)
      // whoever stands nearer to the camera takes more of the width
      const edge = (side: number) => Math.max(...people.map(({ spot: { x, z: at } }) => side * (x * cos - (at - z) * sin) + (x * sin + (at - z) * cos) * SPREAD))
      const left = edge(-1), right = edge(1), half = (left + right) / 2, x = (right - left) / 2 / cos
      if (people.length !== members.length) stage.reframe()
      // the stage fits half of the height it is given into the width
      const wide = stage.camera.aspect >= 1 && people.length <= 3
      stage.look([x, 0.88, z], wide ? CLOSE : Math.max(3.8, 4 * (half + ROOM)), AZIMUTH)
    }

    const gather = async (people: Member[]) => {
      const mine = ++asked
      frame(people)
      let came
      try {
        // without the curves they are shown standing, and the page says why
        const curves = shared().bring('walk').catch((why: Error) => { console.error(why); if (!gone) panel.replaceChildren(`${say('O movimento não carregou')} (${why.message}).`) })
        came = await Promise.all(people.map((m) => take(m.person, painted)))
        await curves
      } catch (error) {
        console.error(error)
        if (!gone) panel.replaceChildren(`${say('As pessoas não carregaram')}.`)
        return
      }
      // the wait before they are seen, and the first pose, in pieces: whoever is on the stage goes on moving
      const was = alive, next = new Waiting(people, was, clock), late = () => gone || mine !== asked, drop = () => came.forEach((one) => leave(one, painted))
      while (!late() && early(next)) {
        for (const until = performance.now() + SLICE; early(next) && performance.now() < until; ) next.step()
        await pause()
      }
      if (late()) return drop()
      const stand = came.map((one) => figure(one.built, one.figure))
      for (const [i, p] of next.people.entries()) {
        stand[i].pose(p.before, p.frame, 1, 0, {})
        await pause()
      }
      if (late()) return drop()
      clear()
      members = people
      standing = came
      figures = stand
      groups = people.map(({ spot }, i) => {
        const group = new THREE.Group()
        group.position.set(spot.x, 0, spot.z)
        group.rotation.y = spot.turn
        group.add(figures[i].object)
        world.add(group)
        return group
      })
      if (alive === was) [waiting, spare] = [next, 0]
      else again()
      world.visible = running = true
      test?.begin()
      arrived()
      page.PERSON = true
    }
    const clear = () => {
      for (const g of groups) world.remove(g)
      for (const one of standing) leave(one, painted)
      figures = []
      standing = []
    }

    /** What this person was told to watch, in the frame they move in. */
    const sight = ({ life }: Someone, group: THREE.Group): Sight => {
      const id = life?.now.looking, other = waiting.people.findIndex((p) => p.id === id)
      if (id === 'ball') return { finger: group.worldToLocal(new THREE.Vector3(waiting.ball.at[0], RADIUS, waiting.ball.at[1])).toArray() }
      if (other < 0) return {}
      const eyes = new THREE.Vector3(...waiting.people[other].frame.world.position[bone('head')]).add(new THREE.Vector3(0, 0.06, 0))
      return { finger: group.worldToLocal(groups[other].localToWorld(eyes)).toArray() }
    }

    const side = (now: boolean, story = 0) => {
      alive = now
      if (figures.length) again(story)
    }
    const test = blind ? proof(panel, { side, roll: (x, z) => waiting.roll(x, z), run: (on) => (running = on), marked: () => waiting.time - BEFORE }) : undefined
    if (!blind) {
      choices(panel, [{ id: 'antes', label: 'Paradas' }, { id: 'depois', label: 'Vivas' }], alive ? 'depois' : 'antes', (id) => side(id === 'depois'))
      const other = document.createElement('button')
      other.type = 'button'
      other.textContent = say('Outras três')
      other.addEventListener('click', () => void gather(cast(++number)))
      panel.querySelector('.choices')!.append(other)
    }
    const bar = measuring ? measureBar(panel, stage, (count) => void gather(crowd(count))) : undefined

    // a tap, not a drag of the camera
    const canvas = stage.renderer.domElement
    let down: { x: number; y: number; at: number } | undefined
    const press = (e: PointerEvent) => (down = e.isPrimary ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : undefined)
    const lift = (e: PointerEvent) => {
      const tap = down && e.isPrimary && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && e.timeStamp - down.at < 500
      down = undefined
      if (!tap || !running) return
      if (test) return test.mark()
      const box = canvas.getBoundingClientRect()
      const ray = new THREE.Raycaster()
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), stage.camera)
      const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
      // above the horizon or far away, the ball goes to the edge of the lit floor in that direction
      const to = at ?? ray.ray.direction.clone().setY(0).multiplyScalar(10)
      const far = Math.hypot(to.x, to.z)
      const k = Math.min(1, 1.9 / far)
      waiting.roll(to.x * k, to.z * k)
    }
    canvas.addEventListener('pointerdown', press)
    canvas.addEventListener('pointerup', lift)

    const frames = Number(query.get('t') ?? 0)
    let posing = 0
    const stop = stage.onFrame((_, delta) => {
      if (!figures.length) return
      if (frozen) while (waiting.time < BEFORE + frames) waiting.step()
      else if (running) {
        spare += delta
        for (let i = 0; i < 5 && spare >= TICK; i++, spare -= TICK) waiting.step()
        // a long pause is dropped, never caught up with
        if (spare >= TICK) spare = 0
      }
      const share = frozen ? 1 : spare / TICK
      const before = performance.now()
      waiting.people.forEach((p, i) => figures[i].pose(p.before, p.frame, share, frozen ? 0 : delta, sight(p, groups[i])))
      posing += (performance.now() - before - posing) * 0.05
      const { at, velocity } = waiting.ball
      const late = (1 - share) * TICK
      ball.move(at[0] - velocity[0] * late, at[1] - velocity[1] * late)
      test?.tick(waiting.time - BEFORE)
      bar?.tick(waiting.cost, delta)
      page.STATS = { poseMs: posing, seconds: waiting.time - BEFORE, frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles }
    })

    page.LIFE = () => waiting
    void gather(measuring ? crowd(Number(query.get('measure')) || 3) : cast(number))

    return () => {
      gone = true
      stop()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', lift)
      clear()
      ball.dispose()
      stage.scene.remove(world)
      panel.replaceChildren()
    }
  },
}
