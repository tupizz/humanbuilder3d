/**
 * KNOWN=off npx vitest run src/motion --reporter=json --outputFile=out/page.json
 * MOVES=engine KNOWN=off npx vitest run src/motion --reporter=json --outputFile=out/engine.json
 * git show body-real-2c:docs/move-baseline.json > out/list.json
 * node tools/move-table.ts out/list.json out/page.json out/engine.json
 *
 * Writes docs/move-failures.md: every name of a list of failures, with what the movement of the page and what our old
 * engine alone give for it.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { reading, type Failure } from './reading.ts'

interface Report { testResults: { assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] }
type Told = Map<string, Failure | undefined>

const [listAt, pageAt, engineAt] = process.argv.slice(2)
const json = (at: string) => JSON.parse(readFileSync(at, 'utf8'))
const told = (at: string): Told => new Map((json(at) as Report).testResults.flatMap((f) => f.assertionResults).map((t) => [t.fullName, t.status === 'failed' ? { name: t.fullName, ...reading(t.failureMessages[0]) } : undefined]))
const list = (json(listAt).failures as Failure[]).map((f) => f.name), page = told(pageAt), engine = told(engineAt)

/** what a check is about, in the order of what matters most on the page */
const KINDS: [title: string, of: RegExp][] = [
  ['Trembles', / trembles$/],
  ['Leaves its place, slides or sinks', / (leaves its place mm|slide mm|sinks mm|a planted foot stays put and nothing goes into the floor)$/],
  ['The floor only pushes, and from under the feet', / the floor only pushes, and from under the feet$/],
  ['Falls as a body falls, with both feet off the floor', / fall off g$/],
  ['Joints against the measured bands', /band|hip|knee|ankle|joint/],
  ['Jolts, speed and hurry', / (jolt g|speed x|hurries in the air %|speed carries over from one moment to the next)$/],
  ['One cycle into the next', / cycle into the next /],
  ['Everything else', /./],
]
/** what somebody in front of the screen would see of a check that still fails on the page */
const SEEN: [of: RegExp, seen: string][] = [
  [/^heavy adult run speed carries over/, 'When the heavy runner is told to stop, the first foot down ends the fall in one frame, a little harder than the hardest landing of a run.'],
  [/ stairs up joints with a riser of 0\.17 m$/, 'On a common step the thigh is lifted about 10 degrees less as the foot lands on the next tread, and the toes point up more.'],
  [/ stairs down joints with a riser of 0\.146 m$/, 'On a low step the knee of the leg that passes to the next tread comes up about 10 degrees higher than in people.'],
  [/ stairs down joints with a riser of 0\.17 m$/, 'On a common step the leg that passes bends some 15 degrees more at the knee, as if to clear a higher edge.'],
]
const short = (v: number) => String(Number(v.toPrecision(3)))
const cell = (from: Told, name: string) => {
  if (!from.has(name)) return 'not asked'
  const f = from.get(name)
  return f ? (f.value === null ? 'fails' : `fails: ${short(f.value)}, limit ${short(f.limit!)}`) : 'passes'
}
const fails = (from: Told, name: string) => !!from.get(name)
/** on stairs and kerbs, whatever the check */
const steps = (name: string) => /stairs|kerb|up at|down at|flight|riser|tread/i.test(name)
const row = (cells: (string | number)[]) => `| ${cells.map((c) => String(c).replaceAll('|', '\\|')).join(' | ')} |`
const table = (names: string[]) => [row(['check', 'page', 'old engine']), row(['---', '---', '---']), ...names.map((n) => row([n, cell(page, n), cell(engine, n)]))]

const groups = KINDS.map(([title, of], i) => ({ title, names: list.filter((n) => KINDS.findIndex(([, k]) => k.test(n)) === i && of.test(n)) }))
const count = (title: string, names: string[]) => {
  const p = names.filter((n) => fails(page, n)), e = names.filter((n) => fails(engine, n))
  return row([title, names.length, p.length, e.length, p.filter((n) => !fails(engine, n)).length])
}
// signatures say that something changed, not that it is wrong, and the engine has no recorded pieces to be judged on
const extra = [...page.keys()].filter((n) => fails(page, n) && !list.includes(n) && !n.startsWith('an empty wish')).sort()

const left = [...page.keys()].filter((n) => fails(page, n)).sort(), seen = left.map((n) => row([n, SEEN.find(([of]) => of.test(n))?.[1] ?? 'not described yet']))

writeFileSync('docs/move-failures.md', `${[
  '# What fails on the page, and what fails in the old engine',
  '',
  `The list of known failures held ${list.length} names at the tag \`body-real-2c\`.`,
  'It was recorded on the old engine alone.',
  'The page no longer moves by it: it plays measured movement, and asks the engine for footsteps, balance and whatever has not been measured.',
  'Here the same checks judge both, with the same people and the same orders.',
  'The limits are the same too, but for the joints of walk and run: the page is held to the band of the recorded people and the old engine to the published one. `src/motion/joints.test.ts` says why.',
  'The first lines of `tools/move-table.ts` say how to write this file again.',
  '',
  '"Passes" means within the limits of today: some of them now come from recordings of people, and `src/motion/safety.test.ts` and `src/motion/rules.ts` say which.',
  '"Not asked" means the check had nothing to judge: a fall is only measured when both feet are off the floor.',
  'Some names of the list pass in the old engine too by now: it was repaired after that tag, and the body and some limits changed.',
  'A test stops at its first miss, so a number can hide a second one behind it.',
  'Everything was measured on a computer, and nothing on a phone.',
  '',
  row(['kind', 'names', 'fail on the page', 'fail in the old engine', 'only on the page']),
  row(['---', '---:', '---:', '---:', '---:']),
  ...groups.map((g) => count(g.title, g.names)),
  count('All', list),
  '',
  `On stairs and kerbs, whatever the kind, the page fails ${list.filter((n) => steps(n) && fails(page, n)).length} of ${list.filter(steps).length} names and the old engine ${list.filter((n) => steps(n) && fails(engine, n)).length}.`,
  '',
  '## What still fails, and what somebody would see',
  '',
  row(['check', 'on the screen']),
  row(['---', '---']),
  ...seen,
  '',
  ...(extra.length ? ['## Fails on the page and was not in the list', '', ...table(extra), ''] : []),
  ...groups.flatMap((g) => [`## ${g.title}`, '', ...table(g.names), '']),
].join('\n')}`)
console.log(`${list.length} names: ${list.filter((n) => fails(page, n)).length} fail on the page, ${list.filter((n) => fails(engine, n)).length} in the old engine; ${extra.length} more on the page`)
