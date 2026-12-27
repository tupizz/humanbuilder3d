/** The life tab: three people waiting, and a ball that rolls where the floor is tapped. */
import * as THREE from 'three/webgpu'
import { cast, crowd, type Member } from '../../life/cast.ts'
import type { Fit } from '../../life/touch.ts'
import { TICK, Waiting } from '../../life/waiting.ts'
import { people as workshop, type Shown } from '../body/builder.ts'
import { choices } from '../shell/controls.ts'
import type { View } from '../shell/view.ts'
import { ballMesh } from './ball.ts'
import { figure, type Figure } from './figure.ts'
import { fits } from './fits.ts'
import { measureBar } from './measure.ts'
import { proof } from './proof.ts'

/** seconds the group has already waited when it is first seen */
const BEFORE = 6

export const view: View = {
  id: 'life',
  label: 'Vida',
  order: 3,
  mount({ stage, panel }) {
    const query = new URLSearchParams(location.search)
    const measuring = query.has('measure'), blind = query.has('prova'), frozen = query.has('t')
    let number = Number(query.get('n') ?? 0), alive = query.get('lado') !== 'antes'
    let members: Member[] = [], waiting: Waiting, figures: Figure[] = [], hands: Fit[] = [], groups: THREE.Group[] = []
    const world = new THREE.Group()
    const ball = ballMesh()
    world.add(ball.object)
    world.visible = false
    stage.scene.add(world)
    const factory = workshop()
    let gone = false, asked = 0, running = false, spare = 0
    const page = window as unknown as { PERSON: boolean; STATS: Record<string, unknown>; LIFE: () => Waiting }
    const clock = measuring ? () => performance.now() : undefined

    /** The same people from the start, on one side or the other. */
    const again = (story = 0) => {
      waiting = new Waiting(story ? members.map((m) => ({ ...m, id: `${m.id}${story}` })) : members, alive, clock, hands)
      while (waiting.time < BEFORE - TICK / 2) waiting.step()
      spare = 0
    }

    const gather = async (people: Member[]) => {
      const mine = ++asked
      let shown: Shown[], fitted: Fit[]
      try {
        shown = await Promise.all(people.map((m) => factory.build(m.person)))
        fitted = await fits(shown)
      } catch (error) {
        console.error(error)
        if (!gone) panel.replaceChildren('Os corpos não carregaram.')
        return
      }
      const built = shown.map(figure)
      if (gone || mine !== asked) return built.forEach((f) => f.dispose())
      clear()
      members = people
      figures = built
      hands = fitted
      groups = people.map(({ spot }, i) => {
        const group = new THREE.Group()
        group.position.set(spot.x, 0, spot.z)
        group.rotation.y = spot.turn
        group.add(built[i].object)
        world.add(group)
        return group
      })
      again()
      world.visible = running = true
      test?.begin()
      page.PERSON = true
    }
    const clear = () => {
      for (const g of groups) world.remove(g)
      for (const f of figures) f.dispose()
      figures = []
    }

    const side = (now: boolean, story = 0) => {
      alive = now
      if (figures.length) again(story)
    }
    const test = blind ? proof(panel, { side, roll: (x, z) => waiting.roll(x, z), run: (on) => (running = on), marked: () => waiting.time - BEFORE }) : undefined
    if (!blind) {
      choices(panel, [{ id: 'antes', label: 'Antes' }, { id: 'depois', label: 'Depois' }], alive ? 'depois' : 'antes', (id) => side(id === 'depois'))
      const other = document.createElement('button')
      other.type = 'button'
      other.textContent = 'Outras três'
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
      waiting.people.forEach((p, i) => figures[i].pose(p.before, p.frame, share))
      const { at, velocity } = waiting.ball
      const late = (1 - share) * TICK
      ball.move(at[0] - velocity[0] * late, at[1] - velocity[1] * late)
      test?.tick(waiting.time - BEFORE)
      bar?.tick(waiting.cost, delta)
      page.STATS = { seconds: waiting.time - BEFORE, frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles }
    })

    page.LIFE = () => waiting
    stage.look([0, 0.88, 0], 3.8, 12)
    void gather(measuring ? crowd(Number(query.get('measure')) || 3) : cast(number))

    return () => {
      gone = true
      stop()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', lift)
      factory.stop()
      clear()
      ball.dispose()
      stage.scene.remove(world)
      panel.replaceChildren()
    }
  },
}
