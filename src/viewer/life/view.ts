/** The life tab: three people waiting, and a ball that rolls where the floor is tapped. */
import * as THREE from 'three/webgpu'
import { RADIUS } from '../../life/ball.ts'
import { cast, crowd, type Member } from '../../life/cast.ts'
import type { Fit } from '../../life/touch.ts'
import { TICK } from '../../life/waiting.ts'
import { choices } from '../shell/controls.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import type { Sight } from '../../head/gaze.ts'
import { build, lidsOf, movesOf, type Built } from '../person/builder.ts'
import { ballMesh } from './ball.ts'
import { figure, type Figure } from './figure.ts'
import { fitted } from './fits.ts'
import { Group } from './group.ts'
import type { Shot } from './group.worker.ts'
import { measureBar } from './measure.ts'
import { proof } from './proof.ts'

/** seconds the group has already waited when it is first seen */
const BEFORE = 6

/** degrees round the group that the camera starts from, and metres beside the outermost person */
const AZIMUTH = 12, ROOM = 0.45

export const view: View = {
  id: 'life',
  label: 'Vida',
  order: 3,
  mount({ stage, panel }) {
    const query = new URLSearchParams(location.search)
    const measuring = query.has('measure'), blind = query.has('prova'), frozen = query.has('t')
    // ?roupa=pintada: clothes that cost nothing, for measuring
    const clothes = query.get('roupa') === 'pintada' ? 'painted' : 'fitted'
    let number = Number(query.get('n') ?? 0), alive = query.get('lado') !== 'antes'
    let members: Member[] = [], waiting: Group | undefined, figures: Figure[] = [], hands: (Fit | undefined)[] = [], places: THREE.Group[] = []
    const world = new THREE.Group()
    const ball = ballMesh()
    world.add(ball.object)
    world.visible = false
    stage.scene.add(world)
    let gone = false, asked = 0, shown = 0, running = false
    const page = window as unknown as { PERSON: boolean; STATS: Record<string, unknown>; LIFE: () => Group | undefined }
    const frames = Number(query.get('t') ?? 0)

    /** People from the start, on one side or the other. Those on screen go on until these are there. */
    let next: Group | undefined
    const start = (people: Member[], story = 0): Group => {
      next?.stop()
      next = new Group({
        members: story ? people.map((m) => ({ ...m, id: `${m.id}${story}` })) : people,
        alive, from: BEFORE + (frozen ? frames : 0), dressed: clothes === 'fitted', measuring,
      })
      hands.forEach((fit, i) => fit && next!.hands(i, fit, true))
      return next
    }
    const show = (group: Group) => {
      waiting?.stop()
      waiting = group
      next = undefined
    }

    /** The camera looks at the middle of the group, from as far as shows all of them on a narrow screen. */
    const frame = (people: Member[]) => {
      const middle = (key: 'x' | 'z') => (Math.min(...people.map((p) => p.spot[key])) + Math.max(...people.map((p) => p.spot[key]))) / 2
      const x = middle('x'), z = middle('z'), side = AZIMUTH * THREE.MathUtils.DEG2RAD
      const half = Math.max(...people.map(({ spot }) => Math.abs((spot.x - x) * Math.cos(side) - (spot.z - z) * Math.sin(side))))
      if (people.length !== members.length) stage.reframe()
      // the stage fits half of the height it is given into the width
      stage.look([x, 0.88, z], Math.max(3.8, 4 * (half + ROOM)), AZIMUTH)
    }

    const gather = async (people: Member[]) => {
      const mine = ++asked
      frame(people)
      hands = []
      let built: Built[]
      let group = start(people)
      try {
        built = await Promise.all(people.map(async (m, i) => {
          const one = await build(m.person, clothes)
          // they are there with loose arms before anybody knows how their hands lie
          void fitted(one).then(({ fit, known }) => {
            if (gone || mine !== asked) return
            hands[i] = fit
            group.hands(i, fit, known)
            if (shown === mine) for (const g of [waiting, next]) if (g !== group) g?.hands(i, fit, known)
          }).catch(console.error)
          return one
        }))
        // the other side may have been asked for meanwhile
        if (group.start.alive !== alive) group = start(people)
        await group.ready
      } catch (error) {
        console.error(error)
        if (!gone) panel.replaceChildren(`${say('As pessoas não carregaram')}.`)
        return
      }
      if (gone || mine !== asked) return
      show(group)
      shown = mine
      clear()
      members = people
      figures = built.map(figure)
      places = people.map(({ spot }, i) => {
        const group = new THREE.Group()
        group.position.set(spot.x, 0, spot.z)
        group.rotation.y = spot.turn
        group.add(figures[i].object)
        world.add(group)
        return group
      })
      world.visible = running = true
      test?.begin()
      page.PERSON = true
      for (const [i, b] of built.entries()) {
        const { lids } = await lidsOf(b)
        if (gone || mine !== asked) return
        figures[i].learn(lids)
      }
      for (const [i, b] of built.entries()) {
        const worn = await movesOf(b)
        if (gone || mine !== asked) return
        if (worn?.moves) figures[i].wear(worn.moves)
      }
    }
    const clear = () => {
      for (const g of places) world.remove(g)
      for (const f of figures) f.dispose()
      figures = []
    }

    /** What this person was told to watch, in the frame they move in. */
    const sight = ({ looking }: Shot, { before, now, share }: Group, place: THREE.Group): Sight => {
      if (looking === undefined) return {}
      if (looking === 'ball') return { finger: place.worldToLocal(new THREE.Vector3(now.ball.at[0], RADIUS, now.ball.at[1])).toArray() }
      const eyes = new THREE.Vector3(...before.people[looking].head).lerp(new THREE.Vector3(...now.people[looking].head), share).add(new THREE.Vector3(0, 0.06, 0))
      return { finger: place.worldToLocal(places[looking].localToWorld(eyes)).toArray() }
    }

    const side = async (now: boolean, story = 0) => {
      alive = now
      // people on their way come on the side asked for last
      if (shown !== asked || !figures.length) return
      const group = start(members, story)
      await group.ready
      if (!gone && next === group) show(group)
    }
    const marked = () => (waiting ? waiting.now.time - BEFORE : 0)
    const test = blind ? proof(panel, { side, roll: (x, z) => waiting?.roll(x, z), run: (on) => (running = on), marked }) : undefined
    if (!blind) {
      choices(panel, [{ id: 'antes', label: 'Antes' }, { id: 'depois', label: 'Depois' }], alive ? 'depois' : 'antes', (id) => void side(id === 'depois'))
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
      waiting?.roll(to.x * k, to.z * k)
    }
    canvas.addEventListener('pointerdown', press)
    canvas.addEventListener('pointerup', lift)

    let posing = 0
    const stop = stage.onFrame((_, delta) => {
      if (!figures.length || !waiting) return
      if (running && !frozen) waiting.step(delta)
      const { before, now } = waiting, share = frozen ? 0 : waiting.share, started = performance.now()
      now.people.forEach((p, i) => figures[i].pose(before.people[i], p, share, frozen ? 0 : delta, sight(p, waiting!, places[i])))
      posing += (performance.now() - started - posing) * 0.05
      const { at, velocity } = now.ball, late = (1 - share) * TICK
      ball.move(at[0] - velocity[0] * late, at[1] - velocity[1] * late)
      test?.tick(marked())
      bar?.tick(now.cost, delta)
      page.STATS = { poseMs: posing, seconds: marked(), frameMs: stage.stats.frameMs, drawCalls: stage.stats.drawCalls, triangles: stage.stats.triangles }
    })

    page.LIFE = () => waiting
    void gather(measuring ? crowd(Number(query.get('measure')) || 3) : cast(number))

    return () => {
      gone = true
      stop()
      waiting?.stop()
      next?.stop()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', lift)
      clear()
      ball.dispose()
      stage.scene.remove(world)
      panel.replaceChildren()
    }
  },
}
