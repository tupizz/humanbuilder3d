import assert from 'node:assert/strict'
import { mkdir, readFile, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { session, teacher } from './client.ts'
import { createCharacter, writeCharacter } from '../../src/index.ts'

test('offline portraits, a move, simultaneous requests and a lost browser over stdio', async (t) => {
  const { client, root, ok, error } = await session(t, true)
  const proof = process.env.AGENT_PROOF ?? root
  await mkdir(proof, { recursive: true })
  const events = () => readFile(join(root, 'browser.log'), 'utf8')
  const capture = async (name: string, args: Record<string, unknown>, stem: string, count = 1) => {
    const start = performance.now()
    const images = (await ok(name, args)).filter((item) => item.type === 'image')
    console.log(stem, Math.round(performance.now() - start), 'ms')
    assert.equal(images.length, count)
    assert.equal(new Set(images.map((im) => im.data)).size, count)
    for (const [i, im] of images.entries()) {
      assert.equal(im.mimeType, 'image/png')
      const png = Buffer.from(im.data, 'base64')
      assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
      assert(png.length > 30000)
      if (typeof args.file === 'string') assert.deepEqual(await readFile(join(root, args.file)), png)
      await writeFile(join(proof, stem + (count > 1 ? '-' + i : '') + '.png'), png)
    }
    return images[0].data
  }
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
  await capture('play', { move: { name: 'walk' }, frames: 4 }, 'walk', 4)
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
  await ok('create', { person: { seed: 137, age: 90, sex: 1, height: 2.08, fat: 0.42, muscle: 24 } })
  await capture('photo', { view: 'body' }, 'tall')
  await ok('create', { person: { seed: 478, age: 18, sex: 0, height: 1.4, fat: 0.16, muscle: 14 } })
  await capture('photo', { view: 'body' }, 'short')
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
