import assert from 'node:assert/strict'
import { readFile, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { MOVES } from '../../src/character/lists.ts'
import { MOODS } from '../../src/head/moods.ts'
import { session, teacher } from './client.ts'
import { createCharacter, writeCharacter } from '../../src/index.ts'

test('offline portraits, every move, simultaneous requests and a lost browser over stdio', async (t) => {
  const { client, root, ok, error, proof, capture } = await session(t, true)
  const events = () => readFile(join(root, 'browser.log'), 'utf8')
  await ok('create', teacher)
  await error(/walk/, 'play', { move: { name: 'walkk' } })
  await error(/move/i, 'play')
  await error(/frames/i, 'play', { frames: 100, move: { name: 'walk' } })
  await error(/face.*body.*back/i, 'photo', { view: 'sideways' })
  await symlink(join(root, '../outside.png'), join(root, 'alias.png'))
  for (const file of ['../outside.png', 'alias.png']) await error(/file/i, 'photo', { file })
  await writeFile(join(root, 'missing'), '')
  await error(/playwright install chromium/i, 'photo', { view: 'face' })
  await unlink(join(root, 'missing'))
  const face = await capture('photo', { view: 'face', file: 'head.png' }, 'face')
  const body = await capture('photo', { view: 'body' }, 'body')
  assert(face !== body)
  await ok('save', { file: 'original.json' })
  await ok('change', { clothes: { top: { color: '#167584' } } })
  assert(body !== await capture('photo', { view: 'body' }, 'shirt'))
  await ok('open', { file: 'original.json' })
  const [back, pose] = await Promise.all([
    capture('photo', { view: 'back' }, 'back'),
    capture('photo', { view: 'pose', move: { name: 'crouch' }, seconds: 1.6 }, 'pose'),
  ])
  assert(back !== pose && back !== body && pose !== body)
  for (const name of Object.keys(MOVES)) await capture('play', { move: { name }, frames: 4 }, name, 4)
  await ok('save', { file: 'before.json' })
  assert.equal(await readFile(join(root, 'before.json'), 'utf8'), writeCharacter(createCharacter(teacher)))
  assert.equal(await events(), 'launch\noffline\n')
  await writeFile(join(root, 'disconnect'), '')
  await error(/browser|chromium/i, 'photo', { view: 'body' })
  await ok('change', { clothes: { top: { color: '#167584' } } })
  await ok('save', { file: 'after.json' })
  for (const file of ['before.json', 'after.json']) await writeFile(join(proof, file), await readFile(join(root, file)))
  await capture('photo', { view: 'body' }, 'recovered')
  await ok('change', { mood: { name: 'grin' } })
  assert(face !== await capture('photo', { view: 'face' }, 'grin'))
  await client.close()
  assert.equal(await events(), 'launch\noffline\nclosed\nlaunch\noffline\nclosed\n')
})

test('closing the client while Chromium starts releases it without taking a photo', async (t) => {
  const { client, root, ok } = await session(t, true)
  await ok('create', teacher)
  await writeFile(join(root, 'slow'), '')
  const photo = ok('photo', { view: 'body' }).catch(() => {})
  const log = join(root, 'browser.log')
  for (let step = 0; step < 200; step++) {
    if (await readFile(log, 'utf8').catch(() => '')) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await client.close()
  await photo
  assert.equal(await readFile(log, 'utf8'), 'launch\nclosed\n')
})

test('every mood at zero, half and full strength in a portrait', async (t) => {
  const { ok, capture } = await session(t)
  await ok('create', teacher)
  const full = new Set<string>()
  for (const name of Object.keys(MOODS)) {
    const portraits = new Set<string>()
    for (const strength of [0, 0.5, 1]) {
      await ok('change', { mood: { name, strength } })
      const face = await capture('photo', { view: 'face' }, `mood-${name}-${strength}`)
      portraits.add(face)
      if (strength === 1) full.add(face)
    }
    assert.equal(portraits.size, 3, name)
  }
  assert.equal(full.size, Object.keys(MOODS).length)
})
