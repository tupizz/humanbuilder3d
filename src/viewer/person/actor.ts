/** The one person on the stage: built off the main thread, standing or walking, with eyes that look and lids that blink. */
import * as THREE from 'three/webgpu'
import { shared } from '../../motion/files.ts'
import type { Command } from '../../motion/mover.ts'
import { move, type Moving } from '../../motion/moves.ts'
import { createRig } from '../../motion/solver.ts'
import type { Person } from '../../person/person.ts'
import type { Stage } from '../../render/stage.ts'
import { wholeBuilder, type Built } from './builder.ts'
import { figure, type Figure } from './figure.ts'
import { turnHead } from './presence.ts'
import { createSight } from './sight.ts'

interface Options {
  stage: Stage
  /** eyes follow one finger on the glass */
  finger?: boolean
  command: Command
  /** a new person is about to stand there; `middle` is where the head is between the ears, `before` the one who leaves */
  enter(built: Built, figure: Figure, middle: THREE.Vector3, before: Person | undefined): void
  failed(why: string): void
}

export function createActor({ stage, finger = false, command, enter, failed }: Options) {
  // For pictures: ?turn=degrees of the head, ?t= a still moment.
  const query = new URLSearchParams(location.search), turn = Number(query.get('turn') ?? 0), still = query.has('t')
  const world = new THREE.Group(), sight = createSight(stage, finger), report = { stats: stage.stats, buildMs: 0, hairMs: 0, clothesMs: 0, changeMs: 0, firstMs: 0, lidsMs: 0, movesMs: 0 }
  stage.scene.add(world)
  const from = shared()
  let shown: { figure: Figure; mover: Moving; person: Person } | undefined
  // somebody stands until the curves are here, and nobody moves in some other way when they cannot be had
  const tell = (mover: Moving) => void mover.command(command)?.catch((why: Error) => { if (shown?.mover === mover) failed(why.message) })
  // asked for now, so that they come while the first body is made
  from.bring('walk').catch(() => {})
  const drop = () => {
    if (!shown) return
    world.remove(shown.figure.object)
    shown.figure.dispose()
  }
  const build = wholeBuilder({
    ready(built, changeMs) {
      const { person, whole } = built, mover = move(createRig(whole.measures), person, from), next = figure(built)
      tell(mover)
      sight.meet(person, whole.head)
      drop()
      world.add(next.object)
      const frame = mover.advance(0)
      next.pose(frame.pose)
      world.position.set(-frame.com[0], 0, -frame.com[2])
      const middle = next.skull.localToWorld(new THREE.Vector3(...whole.head.origin))
      enter(built, next, middle, shown?.person)
      shown = { figure: next, mover, person }
      Object.assign(report, { built, figure: next })
      report.buildMs = built.buildMs
      report.hairMs = built.hairMs
      report.clothesMs = built.clothesMs
      report.changeMs = changeMs
      report.firstMs ||= performance.now()
    },
    lids(lids, buildMs) {
      shown?.figure.learn(lids)
      report.lidsMs = buildMs
    },
    moves(moves, buildMs) {
      shown?.figure.wear(moves)
      report.movesMs = buildMs
    },
    failed,
  })
  const stop = stage.onFrame((time, delta) => {
    if (!shown) return
    const { mover, figure } = shown
    let frame = mover.advance(still ? 0 : Math.min(delta, 0.05))
    if (still && from.known) while (mover.time < time) frame = mover.advance(1 / 60)
    world.position.set(-frame.com[0], 0, -frame.com[2])
    const look = sight.advance(delta, world.position), rotations = turnHead(frame.pose.rotations, turn ? { yaw: turn, pitch: 0, roll: 0 } : look.head)
    figure.pose({ ...frame.pose, rotations })
    figure.look(look)
  })
  return {
    report, sight,
    ask: build.ask,
    command(next: Command) {
      command = next
      if (shown) tell(shown.mover)
    },
    dispose() {
      stop()
      build.stop()
      sight.dispose()
      drop()
      stage.scene.remove(world)
    },
  }
}
