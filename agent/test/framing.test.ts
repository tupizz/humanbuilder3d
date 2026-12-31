import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { PIECES, type Place } from '../../src/character/lists.ts'
import { readCharacter } from '../../src/index.ts'
import { session } from './client.ts'

const tall = { person: { seed: 137, age: 90, sex: 1, height: 2.08, fat: 0.42, muscle: 24 } }
const short = {
  person: { seed: 478, age: 63, sex: 0, height: 1.4, fat: 0.26, muscle: 14 },
  mood: { name: 'smile', strength: 1 },
}

test('a 1.40 m smile after a 2.08 m body shot', async (t) => {
  const { ok, capture } = await session(t)
  await ok('create', tall)
  await capture('photo', { view: 'body' }, 'tall')
  await ok('create', short)
  await capture('photo', { view: 'body' }, 'short')
  await capture('photo', { view: 'face' }, 'short-face')
})

test('a 1.40 m smile in the first photo of a new session', async (t) => {
  const { ok, capture } = await session(t)
  await ok('create', short)
  await capture('photo', { view: 'body' }, 'first-short')
})

test('portraits and full-length photos with maximum curvature or high hair', async (t) => {
  const { ok, capture } = await session(t)
  await ok('create', { person: { seed: 35, sex: 1, height: 1.76, age: 90, posture: { back: 2.5, pelvis: 2.5, head: 2.5 } } })
  await capture('photo', { view: 'face' }, 'bent-face')
  await capture('photo', { view: 'body' }, 'bent')
  await ok('create', { person: { seed: 8, sex: 0, height: 1.68, age: 46, hair: { style: 'bigafro', type: 'coily' } } })
  await capture('photo', { view: 'face' }, 'bigafro-face')
  await capture('photo', { view: 'body' }, 'bigafro')
})

test('a canvas redraw during fitting cannot strand the next smile', async (t) => {
  const { root, ok, capture } = await session(t, true)
  await writeFile(join(root, 'redraw'), '')
  await ok('create', tall)
  await capture('photo', { view: 'body' }, 'redraw-tall')
  const [result] = await ok('create', short)
  assert(result.type === 'text')
  const { clothes } = readCharacter(JSON.parse(result.text).character)
  await capture('photo', { view: 'body' }, 'redraw-short')
  await ok('change', { clothes: { top: { color: '#167584' } } })
  await capture('photo', { view: 'face' }, 'redraw-dye')
  const events = () => readFile(join(root, 'browser.log'), 'utf8')
  let expected = 'launch\noffline\nredraw\nredraw\nmouth\n'
  assert.equal(await events(), expected, 'a dye must keep the fitted face')
  // Exercise an actual replacement as soon as a slot offers another piece.
  for (const slot of Object.keys(PIECES) as Place[]) {
    const piece = Object.keys(PIECES[slot]).find((name) => name !== clothes[slot]?.piece)
    if (!piece) continue
    await ok('change', { clothes: { [slot]: { piece, color: '#167584' } } })
    await ok('photo', { view: 'face' })
    expected += 'redraw\nmouth\n'
    assert.equal(await events(), expected, slot)
  }
  t.diagnostic((await events()).trim().split('\n').join(', '))
})

test('a large hairstyle on a tall adult with maximum curvature', async (t) => {
  const { ok, capture } = await session(t)
  await ok('create', { person: {
    ...tall.person, posture: { back: 2.5, pelvis: 2.5, head: 2.5 },
    hair: { style: 'bigafro', type: 'coily', loss: 'none' },
  } })
  await capture('photo', { view: 'face' }, 'combined-face')
  await capture('photo', { view: 'body' }, 'combined')
})
