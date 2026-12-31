import assert from 'node:assert/strict'
import { chmod, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { cast } from '../../src/character/cast/index.ts'
import { writeCharacter } from '../../src/index.ts'
import { session, teacher } from './client.ts'

test('smiling portraits wait for both eyes to open', async (t) => {
  const { root, ok, capture } = await session(t, true)
  await writeFile(join(root, 'eyes'), '')
  for (const seed of [32, 77]) {
    await ok('create', { person: { seed }, mood: { name: 'smile' } })
    await capture('photo', { view: 'face' }, 'smile-' + seed)
  }
  const events = await readFile(join(root, 'browser.log'), 'utf8')
  assert.deepEqual(events.trim().split('\n').slice(2), ['eyes 0 0', 'eyes 0 0'])
})

test('the default running pose matches the first frame of the run', async (t) => {
  const { root, ok, capture } = await session(t, true)
  await writeFile(join(root, 'timing'), '')
  await ok('create', { ...teacher, move: { name: 'run' } })
  const pose = await capture('photo', { view: 'pose' }, 'default-run')
  await capture('play', { frames: 2 }, 'play-run', 2)
  const early = await capture('photo', { view: 'pose', seconds: 1.2 }, 'early-run')
  assert(early !== pose)
  const move = { name: 'walk' }
  await capture('photo', { view: 'pose', move }, 'default-walk')
  await capture('play', { move, frames: 2 }, 'play-walk', 2)
  const events = await readFile(join(root, 'browser.log'), 'utf8')
  const times = events.trim().split('\n').slice(2).map((line) => Number(line.slice(5)).toFixed(1))
  assert.deepEqual(times, ['3.4', '3.4', '3.7', '1.2', '1.2', '0.3', '0.6'])
})

test('the full cast keeps its eyes open in portraits and full-length photos', async (t) => {
  const { root, ok, capture } = await session(t, true)
  await writeFile(join(root, 'eyes'), '')
  for (const { id, character } of cast) {
    const file = id + '.json'
    await writeFile(join(root, file), writeCharacter(character))
    await ok('open', { file })
    for (const view of ['face', 'body']) await capture('photo', { view }, id + '-' + view)
  }
  const events = await readFile(join(root, 'browser.log'), 'utf8')
  assert.deepEqual(events.trim().split('\n').slice(2), cast.flatMap(() => ['eyes 0 0', 'eyes 0 0']))
})

test('a PNG can replace a file and keep its permissions', async (t) => {
  const { root, ok, capture } = await session(t)
  const file = 'portrait.png', path = join(root, file)
  await writeFile(path, 'previous picture')
  await chmod(path, 0o640)
  await ok('create', teacher)
  await capture('photo', { view: 'face', file }, 'replaced')
  assert.equal((await stat(path)).mode & 0o777, 0o640)
})

test('a default walking pose after a body photo waits for both eyes to open', async (t) => {
  const { root, ok, capture } = await session(t, true)
  await writeFile(join(root, 'eyes'), '')
  const seeds = [32, 23]
  for (const seed of seeds) {
    await ok('create', { person: { seed } })
    await capture('photo', { view: 'body' }, 'before-walk-' + seed)
    await capture('photo', { view: 'pose', move: { name: 'walk' } }, 'default-walk-' + seed)
  }
  const events = await readFile(join(root, 'browser.log'), 'utf8')
  assert.deepEqual(events.trim().split('\n').slice(2), seeds.flatMap(() => ['eyes 0 0', 'eyes 0 0']))
})

test('a standing portrait after a walk waits for a blink to finish, even without a mood', async (t) => {
  const { root, ok, capture } = await session(t, true)
  await writeFile(join(root, 'eyes'), '')
  const seeds = [23, 32]
  for (const seed of seeds) {
    await ok('create', { person: { seed } })
    await capture('photo', { view: 'body' }, 'body-' + seed)
    await capture('photo', { view: 'pose', move: { name: 'walk' }, seconds: 1.2 }, 'walk-' + seed)
    await capture('photo', { view: 'face' }, 'after-walk-' + seed)
    await capture('photo', { view: 'face' }, 'repeat-' + seed)
  }
  const events = await readFile(join(root, 'browser.log'), 'utf8')
  const eyes = events.trim().split('\n').slice(2)
  for (const [i, seed] of seeds.entries()) {
    const [body, pose, portrait, repeat] = eyes.slice(4 * i, 4 * i + 4)
    t.diagnostic(JSON.stringify({ seed, body, pose, portrait, repeat }))
    assert.notEqual(pose, 'eyes 0 0', 'the walk should catch a blink')
  }
  assert.deepEqual(eyes.filter((_, i) => i % 4 !== 1), seeds.flatMap(() => ['eyes 0 0', 'eyes 0 0', 'eyes 0 0']))
})

test('a photo returns the saved PNG on a volume without hard links', async (t) => {
  const { root, ok, capture } = await session(t, 'no-links')
  await writeFile(join(root, 'link-error'), 'ENOTSUP')
  await ok('create', teacher)
  await capture('photo', { view: 'face', file: 'card.png' }, 'card')
})
