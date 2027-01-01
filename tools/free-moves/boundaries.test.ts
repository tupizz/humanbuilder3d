import { test, expect } from 'vitest'
import { bodies, depart, finish, knees, nearby, redirect, runners } from './boundaries.ts'

test.each(runners)('a wave stops a run at every stage of its route, seed %i', seed => {
  const rows = finish(seed)
  expect(rows.filter(r => r.state !== 'stand' || r.speed >= 0.08 || r.wave !== 'running')).toEqual([])
  // about a minute on a shared machine, and twice that on a slow one
}, 300000)

test.each(bodies)('a vertical or close point settles and holds the index, seed $seed', p => {
  const rows = nearby(p)
  const bad = rows.filter(r => r.turn > 250 || r.late > 5 || r.curl < 38 || (r.y === 3 && r.high < 0.82))
  expect(bad.length, JSON.stringify(bad.slice(0, 2))).toBe(0)
}, 120000)

test('leaving a standing wave costs at most one extra cm per frame in the other hand', () => {
  const rows = bodies.flatMap(depart)
  expect(rows.filter(r => r.excess > 0.01)).toEqual([])
}, 90000)

test('a target returning into reach redirects the feet before the arm rises', () => {
  const rows = bodies.flatMap(redirect)
  expect(rows.filter(r => r.away > 32 || r.premature > 0.68 || r.end > 16 || r.high < 0.7)).toEqual([])
})

test('hands reach the knees as in a crouch after an ordinary walk', () => {
  const rows = bodies.map(knees)
  expect(rows.filter(r => r.lower < 0 || r.gap > 0.035 || r.rest > 0.005 || r.jump > 0.09)).toEqual([])
})
