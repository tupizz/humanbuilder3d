/**
 * Which recordings each move is made of, held to the engine and not to the names of the files: a file that is a little different has to show in the moves that name it, and in no other.
 * Whoever hands a movement on has to know this, because each file has terms of its own (docs/SOURCES.md).
 */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Command } from '../motion/mover.ts'
import { CURVE_FILES, curves, move, type CurveFile } from '../motion/moves.ts'
import { createRig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { MOVES } from './lists.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`../motion/real/data/${name}`, import.meta.url), 'utf8')) as Record<string, unknown>
/** every curve in it a hundredth larger; what says how the curves are written stays */
const larger = (value: unknown): unknown => (typeof value === 'number' ? value * 1.01 : Array.isArray(value) ? value.map(larger) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, larger(v)])) : value)
const changed = (name: string) => {
  const file = read(name)
  if (Array.isArray(file.pieces)) return { ...file, pieces: file.pieces.map((p: { rows: number[][] }) => ({ ...p, rows: larger(p.rows) })) }
  return { ...file, ...Object.fromEntries(Object.entries(file).filter(([key]) => ['walk', 'run', 'up', 'down'].includes(key)).map(([key, v]) => [key, larger(v)])) }
}
/** From standing, through the move, and back to standing. */
async function played(command: Command, other?: CurveFile): Promise<{ whole: string; steady: string }> {
  const from = curves(Object.fromEntries(CURVE_FILES.map((n) => [n, n])) as Record<CurveFile, string>, async (n) => (n === other ? changed(n) : read(n)))
  await from.bring('walk')
  await from.bring('crouch')
  await from.bring('stairs')
  const person = createPerson(3, { sex: 1, age: 30 }), one = move(createRig(measure(person)), person, from), said: string[] = []
  const go = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { const { rotations, translation } = one.advance(1 / 60).pose; if (i % 6 === 0) said.push(JSON.stringify([rotations, translation[1]])) } }
  go(1)
  await one.command(command)
  go(6)
  const from6 = said.length - 10
  go(1)
  const steady = said.slice(from6).join()
  await one.command({ action: 'stop' })
  go(4)
  return { whole: said.join(), steady }
}

test.each(Object.keys(MOVES) as (keyof typeof MOVES)[])('%s is made of the files that it names, and of no other', { timeout: 240_000 }, async (name) => {
  const command: Command = { action: name }, own = await played(command), used: string[] = [], onward: string[] = []
  for (const file of CURVE_FILES) {
    const other = await played(command, file)
    if (other.whole !== own.whole) used.push(file)
    if (other.steady !== own.steady) onward.push(file)
  }
  console.log(name, used, 'once under way', onward)
  expect([...MOVES[name].data].sort()).toEqual(used.sort())
})
