/** The one person on the stage: built off the main thread, standing or walking, with eyes that look and lids that blink. */
import * as THREE from 'three/webgpu'
import type { Head } from '../../head/head.ts'
import { shared } from '../../motion/files.ts'
import type { Command } from '../../motion/mover.ts'
import type { Person } from '../../person/person.ts'
import { dye, type Colors } from '../../render/dye.ts'
import type { Stage } from '../../render/stage.ts'
import { waits } from '../shell/ready.ts'
import { feel, wholeBuilder } from './builder.ts'
import { choice, createFeelings, wishOf } from './feelings.ts'
import { figure, replace, type Figure } from './figure.ts'
import { createPace, type Pace } from './pace.ts'
import { turnHead } from './presence.ts'
import { createSight } from './sight.ts'

interface Options {
  stage: Stage
  /** eyes follow one finger on the glass */
  finger?: boolean
  command: Command
  /** the colors of their clothes, where they are not those of the seed */
  clothes?(): Colors | undefined
  /** a person is about to stand there, or the same one in another shape; `middle` is where the head is between the ears, `before` the one who leaves */
  enter(shown: { person: Person; head: Head; figure: Figure; middle: THREE.Vector3; before: Person | undefined }): void
  failed(why: string): void
}

export function createActor({ stage, finger = false, command, clothes, enter, failed }: Options) {
  // For pictures: ?turn=degrees of the head, ?t= a still moment.
  const query = new URLSearchParams(location.search), turn = Number(query.get('turn') ?? 0), still = query.has('t')
  // ?mood=laugh&force=0.5 is there from the start, until the visitor has chosen something else.
  const { mood, amount } = choice() ? { mood: null, amount: 1 } : wishOf(query), photo = still || query.get('ui') === '0', feelings = createFeelings(feel, (why) => console.error('This face stays at rest:', why))
  feelings.feel(mood, amount)
  const world = new THREE.Group(), sight = createSight(stage, finger), report: Record<string, unknown> & { person?: Person; firstMs: number } = { stats: stage.stats, buildMs: 0, hairMs: 0, clothesMs: 0, changeMs: 0, nearMs: 0, firstMs: 0 }
  stage.scene.add(world)
  // asked for now, so that they come while the first body is made
  shared().bring('walk').catch(() => {})
  let shown: { figure: Figure; pace: Pace; person: Person } | undefined
  const middleOf = (figure: Figure, origin: number[]) => figure.skull.localToWorld(new THREE.Vector3(...origin))
  const build = wholeBuilder({
    ready(built, changeMs, stood) {
      const { person, whole } = built, old = shown, again = !stood, pace = again && old ? old.pace : createPace(whole.measures, person, command, failed), next = stood ?? figure(built, old?.figure.handOver())
      dye(next.object, person.seed, clothes?.())
      if (again) pace.again(whole.measures, person)
      sight.meet(person, whole.head)
      replace(world, old?.figure, next)
      const frame = pace.advance(0)
      next.pose(frame.pose)
      world.position.set(-frame.com[0], pace.lift, -frame.com[2])
      enter({ person, head: whole.head, figure: next, middle: middleOf(next, whole.head.origin), before: old?.person })
      shown = { figure: next, pace, person }
      const first = !old || old.person.seed !== person.seed
      Object.assign(report, { person, built, figure: next, felt: false })
      feelings.wear(next, person, whole)
      void feelings.ready.then(() => {
        // whoever is looked at gets there by themselves
        if (first && (photo || waits())) feelings.settle()
        report.felt = true
      })
      report.buildMs = built.buildMs
      report.hairMs = built.hairMs
      report.clothesMs = built.clothesMs
      report.changeMs = changeMs
      report.firstMs ||= performance.now()
    },
    near(near, person, grey, changeMs) {
      if (!shown) return
      const before = shown.person
      shown.figure.reshape(near, grey)
      shown.pace.reshape(near.shape.measures)
      sight.meet(person, near.shape.head)
      shown.person = person
      enter({ person, head: near.shape.head, figure: shown.figure, middle: middleOf(shown.figure, near.shape.head.origin), before })
      report.person = person
      report.nearMs = changeMs
    },
    lids: (lids) => shown?.figure.learn(lids),
    moves: (moves) => shown?.figure.wear(moves),
    failed,
  })
  const stop = stage.onFrame((time, passed) => {
    if (!shown) return
    const delta = waits() ? 0 : passed
    const { pace, figure } = shown
    let frame = pace.advance(still ? 0 : Math.min(delta, 0.05))
    if (still && pace.ready) while (pace.mover.time < time) frame = pace.advance(1 / 60)
    world.position.set(-frame.com[0], pace.lift, -frame.com[2])
    const look = sight.advance(delta, world.position, feelings.advance(delta)), rotations = turnHead(frame.pose.rotations, turn ? { yaw: turn, pitch: 0, roll: 0 } : look.head)
    figure.pose({ ...frame.pose, rotations })
    figure.look(look)
  })
  return {
    report, sight,
    ask: (person: Person) => build.ask(person, clothes?.()?.pieces),
    feel: feelings.feel, settle() {
      feelings.settle()
      // long enough for the eyes to turn, and then until no blink is on its way
      let look = sight.advance(0.8, world.position, feelings.advance(0))
      for (let i = 0; look.shut && i < 40; i++) look = sight.advance(0.05, world.position, feelings.advance(0))
      return look
    },
    command(next: Command) {
      command = next
      shown?.pace.command(next)
    },
    dispose() {
      stop()
      feelings.end()
      build.stop(shown?.figure)
      shown = undefined
      sight.dispose()
      stage.scene.remove(world)
    },
  }
}
