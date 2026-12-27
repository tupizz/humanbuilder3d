/** The rules of src/motion/rules.ts on both sides, the engine and what was learned from people, body by body.
 *  node judged.ts <body> [scene]     -> out/base-movimento/judged/<body>[-scene].json      node judged.ts table: all bodies as one table */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { Frame } from '../../src/motion/mover.ts'
import { failed, JOINS, judge, seam, type Finding, type Posed } from '../../src/motion/rules.ts'
import { FIVE, SCENES } from '../../src/motion/scenarios.ts'
import { ball, box, BOXES } from './acts.ts'
import { CURVES, PIECES, someone, type Someone } from './body.ts'
import { performer, type Moving } from './film.ts'
import { drawOf } from './learned.ts'
import { People } from './pieces.ts'

const OUT = 'out/base-movimento/judged', KINDS = ['engine', 'learned'] as const
type Kind = (typeof KINDS)[number]
type Row = { movement: string; kind: Kind; findings: Finding[] }

const pose = ({ world, angles, contact, feet }: Frame): Posed => structuredClone({ ...world, angles, plan: { l: contact.l ? feet.l.ankle : undefined, r: contact.r ? feet.r.ankle : undefined } })

function play(m: Moving, script: (typeof SCENES)[number]['script'], seconds: number, fps = 60): Posed[] {
  let next = 0
  return Array.from({ length: Math.round(seconds * fps) }, (_, i) => {
    while (next < script.length && script[next].at <= i / fps + 1e-9) m.command(script[next++].command)
    return pose(m.advance(1 / fps))
  })
}

function scenes(s: Someone, only?: string): Row[] {
  const rows: Row[] = []
  for (const { script, stretches } of SCENES) {
    if (only && !Object.keys(stretches).includes(only)) continue
    // stairs are not learned yet
    for (const kind of KINDS) {
      if (kind === 'learned' && 'stairs up' in stretches) continue
      const m = performer(kind, s, 1), poses = play(m, script, Math.max(...Object.values(stretches).map((x) => x.to!)))
      for (const [movement, stretch] of Object.entries(stretches)) rows.push({ movement, kind, findings: judge(s.rig, poses, { ...stretch, ground: (x, z) => m.ground(x, z) }) })
    }
  }
  return rows
}

/** what is done standing, every recording of it; the engine only crouches */
function acts(s: Someone): Row[] {
  const rows: Row[] = [], of = (kind: string) => PIECES.pieces.filter((p: { kind: string }) => p.kind === kind).length
  for (const [movement, kind, things, up] of [
    ['a box from the floor', 'lift', BOXES.map(box), false], ['a box onto the shoulder', 'lift', BOXES.map(box), true], ['something light, one arm', 'pick', [ball()], false],
  ] as const) {
    const all: Finding[] = []
    for (let piece = 0; piece < of(kind); piece++) for (const thing of things) {
      const m = new People(s.rig, s.person, CURVES, PIECES, drawOf(1)), poses: Posed[] = []
      m.only = { piece }
      for (let i = 0; i < 6; i++) poses.push(pose(m.advance(1 / 60)))
      const act = m.prepare(kind, structuredClone(thing), up)
      m.act()
      while (poses.length < 9 * 60 && !(act.done && (!up || act.on > 2.3))) poses.push(pose(m.advance(1 / 60)))
      const name = things.length > 1 ? `${piece}, ${thing.mass} kg, ` : `${piece}, `
      all.push(...judge(s.rig, poses, { still: { start: true } }).map((f) => ({ ...f, at: name + f.at })))
    }
    rows.push({ movement, kind: 'learned', findings: worst(all) })
  }
  return rows
}
const worst = (all: Finding[]) => [...new Set(all.map((f) => f.check))].map((c) => all.filter((f) => f.check === c).reduce((a, b) => (b.value > a.value ? b : a)))

/** one cycle against the next, as findings */
function joins(s: Someone): Row[] {
  return (['walk', 'run'] as const).flatMap((action) => KINDS.map((kind): Row => {
    const got = seam(s.rig, play(performer(kind, s, 1), [{ at: 0.3, command: { action } }], 8.5, 240).slice(5 * 240))
    return { movement: `one ${action} cycle into the next`, kind, findings: Object.entries(JOINS).map(([check, limit]) => ({ check: check as Finding['check'], value: got[check as keyof typeof JOINS], limit, at: `${got.cycles} cycles` })) }
  }))
}

const NAMES = Object.keys(FIVE), [who = 'man', part] = process.argv.slice(2)
if (who === 'table') {
  const rows = readdirSync(OUT).filter((f) => f.endsWith('.json')).flatMap((f) => (JSON.parse(readFileSync(`${OUT}/${f}`, 'utf8')) as Row[]).map((r) => ({ ...r, who: f.split(/[-.]/)[0] })))
  const cell = (movement: string, kind: Kind) => {
    const mine = rows.filter((r) => r.movement === movement && r.kind === kind)
    if (!mine.length) return kind === 'engine' ? 'does not do it' : 'not learned yet'
    const bad = mine.flatMap((r) => failed(r.findings).map((f) => ({ ...f, who: r.who }))), checks = [...new Set(bad.map((f) => f.check))]
    const say = checks.map((c) => { const all = bad.filter((f) => f.check === c), top = all.reduce((a, b) => (b.value > a.value ? b : a)); return `${c.replace(/ (mm|g|x|deg|m\/s|twice)$/, (u) => (u === ' twice' ? u : ''))} ${top.value.toFixed(c === 'trembles' || top.value > 20 ? 0 : 1)}${/ (mm|g|x|deg|m\/s)$/.exec(c)?.[0] ?? ''} (${top.who}, ${new Set(all.map((f) => f.who)).size} of ${mine.length})` })
    return say.join('; ') || (mine.length < NAMES.length ? `nothing (${mine.length} bodies)` : 'nothing')
  }
  console.log('| Movement | Engine fails | Learned fails |\n| --- | --- | --- |')
  for (const m of new Set(rows.map((r) => r.movement))) console.log(`| ${m} | ${cell(m, 'engine')} | ${cell(m, 'learned')} |`)
} else {
  const s = someone(FIVE[who as keyof typeof FIVE])
  const rows = part === 'acts' ? acts(s) : part === 'joins' ? joins(s) : part ? scenes(s, part) : [...scenes(s), ...acts(s), ...joins(s)]
  mkdirSync(OUT, { recursive: true })
  writeFileSync(`${OUT}/${who}${part ? '-' + part.replaceAll(/\W+/g, '_') : ''}.json`, JSON.stringify(rows))
  for (const r of rows) console.log(who.padEnd(6), r.movement.padEnd(28), r.kind.padEnd(8), failed(r.findings).map((f) => `${f.check} ${f.value.toFixed(1)} of ${f.limit} (${f.at})`).join(' | ') || 'ok')
}
