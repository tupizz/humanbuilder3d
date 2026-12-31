/** The eight who come with the library: whole characters, as far apart as was asked for, each with a color that text can be read on. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { describe as options, fromLink, readCharacter, toLink, weigh, writeCharacter } from '../../index.ts'
import { personOf } from '../character.ts'
import { cast } from './index.ts'

/*
 * What could go wrong: one of them is no character any more, or is another one by link than by file; a hair style that still looks rough gets in; two of them become alike, or all of them middling;
 * a color on which its text cannot be read, or two colors that look the same.
 */
const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: string, b: string) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05) }
const lab = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0815 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt)
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]
}
const pairs = <T>(all: readonly T[]) => all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b] as const))

test('are the same by file, by link and from the package', () => {
  for (const { id, character } of cast) {
    const file = readFileSync(new URL(`./${id}.json`, import.meta.url), 'utf8')
    expect(writeCharacter(readCharacter(file)), id).toBe(file)
    expect(character).toEqual(readCharacter(file))
    expect(fromLink(toLink(character))).toEqual(character)
  }
})

test('are eight adults as far apart as was asked for', () => {
  const people = cast.map(({ character }) => character.person), all = (key: 'age' | 'height') => people.map((p) => p[key]), bmi = cast.map(({ character }) => weigh(personOf(character)) / character.person.height ** 2)
  expect(people.map((p) => p.sex).sort()).toEqual([0, 0, 0, 0, 1, 1, 1, 1])
  expect([Math.min(...all('age')), Math.max(...all('age'))]).toEqual([19, 80])
  expect(Math.min(...all('height'))).toBeCloseTo(1.5, 1)
  expect(Math.max(...all('height'))).toBeCloseTo(1.95, 1)
  expect(Math.min(...bmi)).toBeLessThan(20.5)
  expect(Math.max(...bmi)).toBeGreaterThan(33)
  expect(Math.max(...people.map((p) => p.skin.melanin)) - Math.min(...people.map((p) => p.skin.melanin))).toBeGreaterThan(0.8)
  for (const p of people) expect(['bald', ...options().finishedStyles]).toContain(p.hair.style)
  expect(new Set(people.map((p) => p.hair.style)).size).toBe(8)
  // nobody is another one in other colors: in years, height, build, skin and origin any two are far apart in at least two ways
  for (const [a, b] of pairs(cast.map((one, i) => ({ id: one.id, ...one.character.person, bmi: bmi[i] })))) {
    const ways = [a.sex !== b.sex, Math.abs(a.age - b.age) > 12, Math.abs(a.height - b.height) > 0.09, Math.abs(a.bmi - b.bmi) > 5, Math.abs(a.skin.melanin - b.skin.melanin) > 0.2].filter(Boolean).length
    expect(ways, `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(2)
  }
})

test('have names, moods and ways of their own', () => {
  const names = cast.map(({ character }) => character.name!), moods = cast.map(({ character }) => JSON.stringify(character.mood)), moves = cast.map(({ character }) => JSON.stringify(character.move))
  expect(cast.map(({ id }) => id)).toEqual(names.map((name) => name.toLowerCase()))
  for (const list of [names, names.map((n) => n[0]), moods, moves]) expect(new Set(list).size).toBe(8)
})

test('have colors that text can be read on, and that stand beside each other', () => {
  for (const { id, color, text } of cast) expect(contrast(color, text), id).toBeGreaterThanOrEqual(4.5)
  for (const [a, b] of pairs(cast)) expect(Math.hypot(...lab(a.color).map((v, i) => v - lab(b.color)[i])), `${a.id} and ${b.id}`).toBeGreaterThan(0.1)
})
