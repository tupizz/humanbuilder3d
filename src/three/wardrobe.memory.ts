/** node --expose-gc src/three/wardrobe.memory.ts. Measure in a fresh process, away from the test runner's own buffers. */
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { clothesOf, createCharacter } from '../index.ts'
import { threaded, unseen, type Made } from './testing.ts'

assert(global.gc, 'Run with --expose-gc')
const workers: Made[] = [], people = await unseen({ worker: threaded(workers) })
try {
  const human = await people.add(createCharacter({ person: { seed: 7 } })), samples: number[] = []
  for (let turn = 0; turn <= 20; turn++) {
    const piece = turn % 2 ? 'turtleneck' : 'tshirt'
    if (turn) {
      const clothes = clothesOf(createCharacter({ person: human.person, clothes: { top: { piece } } }))
      await people.prepare([human.person], { clothes, sooner: true, signal: new AbortController().signal })
      await people.change(human, human.person, clothes)
    }
    await human.ready
    assert.equal(human.character.clothes.top.piece, piece)
    // The last worker message and the delayed disposal both need to have run before counting.
    const until = performance.now() + 30_000
    while (workers[0].said.filter(m => m.what === 'lap').length < turn + 1) {
      assert(performance.now() < until, `Missing final worker message on change ${turn}`)
      await pause(10)
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    for (let i = 0; i < 3; i++) { await pause(10); global.gc() }
    const { arrayBuffers } = process.memoryUsage()
    samples.push(arrayBuffers)
    console.log(turn, piece, arrayBuffers)
  }
  // Both samples wear the same shirt, after warming both cuts.
  const growth = samples[20] - samples[4]
  assert(growth <= 3 * 1024 ** 2, `Array buffers grew by ${growth} bytes between changes 4 and 20`)
} finally { people.dispose() }
