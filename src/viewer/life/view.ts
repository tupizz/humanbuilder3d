/** The life tab: three people waiting, and a ball that rolls where the floor is tapped. */
import * as THREE from 'three/webgpu'
import { RADIUS } from '../../life/ball.ts'
import { cast, crowd, type Member } from '../../life/cast.ts'
import { markOf } from '../../life/kept.ts'
import type { Fit } from '../../life/touch.ts'
import { TICK } from '../../life/tick.ts'
import { choices } from '../shell/controls.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import type { Sight } from '../../head/gaze.ts'
import { LENS } from '../../render/light.ts'
import { leave, take, type Stood } from '../person/bench.ts'
import { ballMesh } from './ball.ts'
import { figure, type Figure } from './figure.ts'
import { fitted } from './fits.ts'
import { Group } from './group.ts'
import type { Shot } from './group.worker.ts'
import { measureBar } from './measure.ts'
import { proof } from './proof.ts'

/** seconds the group has already waited when it is first seen */
const BEFORE = 6

const pause = () => new Promise((yes) => setTimeout(yes)), picture = () => new Promise((yes) => requestAnimationFrame(yes))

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
    let members: Member[] = [], waiting: Group | undefined, figures: Figure[] = [], hands: (Fit | undefined)[] = [], places: THREE.Group[] = [], standing: Stood[] = []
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
      return (next = new Group({
        members: story ? people.map((m) => ({ ...m, id: `${m.id}${story}` })) : people,
        alive, from: BEFORE, later: frozen ? frames : 0, dressed: !painted, measuring, fits: [...hands],
      }))
    }
    /** The group just started, or another if the other side was asked for meanwhile, once it can be drawn. Nothing when nobody waits for it any more. */
    const ready = async (people: Member[], stood: Stood[], unwanted: AbortSignal, story = 0): Promise<Group | undefined> => {
      for (let group = next!; ; group = start(people, story)) {
        const missing = await group.ready
        if (gone || next !== group) return
        // without the curves they are shown standing, and the page says why
        if (missing) failed(`${say('O movimento não carregou')} (${missing}).`)
        if (group.start.alive !== alive) continue
        if (!frozen || !alive) return group
        // one moment is the same on every visit: with the hands that they will have then
        const made = await Promise.all(stood.map((one, i) => hands[i] ?? unknown(group, one, i).then((version) => (version === undefined ? undefined : worked(one, version, unwanted)))))
        if (gone || next !== group) return
        const more = made.some((fit, i) => fit && !hands[i])
        hands = made
        if (!more && group.start.alive === alive) return group
      }
    }
    const show = (group: Group) => {
      waiting?.stop()
      waiting = group
      next = undefined
    }
    /** The version to keep the hands of somebody by, or nothing when the group knows how they lie. */
    const unknown = (group: Group, { built }: Stood, i: number) => group.unknown(i, markOf(built.whole.body, built.outfit))
    /** ends with the people on the stage, and the work on their hands with it */
    let leaving = new AbortController()
    const worked = ({ built }: Stood, version: string, unwanted: AbortSignal): Promise<Fit | undefined> => fitted(built, version, unwanted).catch((error) => void console.error(error))
    /** Hands for those of whom nothing was kept, once they stand there with loose arms. */
    const making = new Set<Stood>()
    const settle = (group: Group) => {
      const mine = asked
      if (alive && !frozen) standing.forEach(async (one, i) => {
        if (hands[i] || making.has(one)) return
        const version = await unknown(group, one, i)
        if (version === undefined || making.has(one) || gone || mine !== asked) return
        making.add(one)
        const fit = await worked(one, version, leaving.signal)
        making.delete(one)
        if (!fit || gone || mine !== asked) return
        hands[i] = fit
        for (const g of [waiting, next]) g?.hands(i, fit)
      })
    }
    const failed = (why: string) => void (gone || panel.replaceChildren(why))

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

    /** whoever has come and does not stand on the stage yet, and what ends the work on their hands: those on the stage keep theirs */
    let coming: Stood[] = [], giving = new AbortController()
    const release = () => {
      giving.abort()
      giving = new AbortController()
      for (const one of coming) leave(one, painted)
      coming = []
    }

    const gather = async (people: Member[]) => {
      const mine = ++asked, late = () => gone || mine !== asked
      release()
      const { signal } = giving
      frame(people)
      hands = []
      start(people)
      const taken = await Promise.allSettled(people.map((m) => take(m.person, painted))), came = taken.flatMap((t) => (t.status === 'fulfilled' ? [t.value] : []))
      if (late()) return came.forEach((one) => leave(one, painted))
      coming = came
      const lost = taken.find((t) => t.status === 'rejected')
      if (lost) {
        console.error(lost.reason)
        release()
        return failed(`${say('As pessoas não carregaram')}.`)
      }
      let group: Group | undefined
      const stand: Figure[] = []
      try {
        group = await ready(people, came, signal)
        if (!group) return
        // the first pose, one at a time: whoever is on the stage goes on moving
        for (const [i, one] of came.entries()) {
          stand.push(figure(one.built, one.figure))
          await one.figure.prepared()
          if (late()) return
          stand[i].pose(group.before.people[i], group.now.people[i], 1, 0, {})
          await pause()
          if (late()) return
        }
        group = await ready(people, came, signal)
        if (!group) return
      } catch (error) {
        console.error(error)
        if (late()) return
        release()
        return failed(`${say('O movimento não carregou')} (${(error as Error).message}).`)
      }
      const first = !figures.length
      clear()
      show(group)
      shown = mine
      members = people
      standing = came
      coming = []
      figures = stand
      places = people.map(({ spot }, i) => {
        const place = new THREE.Group()
        place.position.set(spot.x, 0, spot.z)
        place.rotation.y = spot.turn
        place.add(figures[i].object)
        world.add(place)
        return place
      })
      world.visible = running = true
      // nobody sees the first group come: one of them in every picture holds the page up less than all three in one
      if (first) for (const place of places.slice(1)) place.visible = false
      for (const place of first ? places.slice(1) : []) {
        await picture()
        if (late()) return
        place.visible = true
      }
      if (first) await picture()
      if (late()) return
      test?.begin()
      arrived()
      page.PERSON = true
      settle(group)
    }
    const clear = () => {
      leaving.abort()
      leaving = new AbortController()
      for (const g of places) world.remove(g)
      for (const one of standing) leave(one, painted)
      figures = []
      standing = []
    }

    /** What this person was told to watch, in the frame they move in. */
    const sight = ({ looking }: Shot, { before, now, share }: Group, place: THREE.Group): Sight => {
      if (looking === undefined) return {}
      if (looking === 'ball') return { finger: place.worldToLocal(new THREE.Vector3(now.ball.at[0], RADIUS, now.ball.at[1])).toArray() }
      const eyes = new THREE.Vector3(...before.people[looking].head).lerp(new THREE.Vector3(...now.people[looking].head), share).add(new THREE.Vector3(0, 0.06, 0))
      return { finger: place.worldToLocal(places[looking].localToWorld(eyes)).toArray() }
    }

    /** True once the group asked for is on the stage. */
    const side = async (now: boolean, story = 0): Promise<boolean> => {
      alive = now
      // people on their way come on the side asked for last
      if (shown !== asked || !figures.length) return false
      start(members, story)
      try {
        const group = await ready(members, standing, leaving.signal, story)
        if (!group) return false
        show(group)
        settle(group)
        return true
      } catch (error) {
        console.error(error)
        failed(`${say('O movimento não carregou')} (${(error as Error).message}).`)
        return false
      }
    }
    const marked = () => (waiting ? waiting.now.time - BEFORE : 0)
    const test = blind ? proof(panel, { side, roll: (x, z) => waiting?.roll(x, z), run: (on) => (running = on), marked }) : undefined
    if (!blind) {
      choices(panel, [{ id: 'antes', label: 'Paradas' }, { id: 'depois', label: 'Vivas' }], alive ? 'depois' : 'antes', (id) => void side(id === 'depois'))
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
      now.people.forEach((p, i) => places[i].visible && figures[i].pose(before.people[i], p, share, frozen ? 0 : delta, sight(p, waiting!, places[i])))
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
      release()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', lift)
      clear()
      ball.dispose()
      stage.scene.remove(world)
      panel.replaceChildren()
    }
  },
}
