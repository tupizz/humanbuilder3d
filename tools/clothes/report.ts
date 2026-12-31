/** node tools/clothes/report.ts [directory with measure.ts outputs] */
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { bodies, outfits, sample } from './cases.ts'
import { fps } from './poses.ts'
import type { Results } from './measure.ts'

const dir = process.argv[2] ?? 'out/all'
export function readMeasurements() {
  return bodies.flatMap((person, body) => {
    const rows = JSON.parse(readFileSync(dir + '/' + body + '.json', 'utf8')) as Results
    const names = new Set(rows.map((r) => r.name))
    if (names.size !== 6 || rows.length < 36 * (4 * fps + 2)) throw new Error('Incomplete body ' + person.seed)
    return rows.map((r) => {
      const [panel, hit] = Object.entries(r.checks).sort((a, b) => b[1].mm - a[1].mm)[0]
      return { ...r, body, panel, ...hit }
    })
  })
}
type Entry = ReturnType<typeof readMeasurements>[number]
export function worstPerOutfit(all: Entry[]) {
  return outfits.map((_, i) => all.filter((r) => r.outfit === i).reduce((a, b) => a.mm >= b.mm ? a : b))
}
const csv = (name: string, rows: (string | number)[][]) => writeFileSync('out/pr/' + name + '.csv', rows.map((r) => r.join(',')).join('\n') + '\n')
const peak = (rows: Entry[]) => rows.reduce((a, b) => a.mm >= b.mm ? a : b)
function stats(rows: Entry[]) {
  let above = 0, run = 0, longest = 0, last: Entry | undefined
  for (const row of rows) {
    if (row.mm > 0.5) {
      above++
      run = last?.body === row.body && last.name === row.name && last.frame + 1 === row.frame ? run + 1 : 1
      longest = Math.max(longest, run)
      last = row
    }
  }
  const hit = peak(rows)
  return [rows.length, hit.body, hit.name, hit.frame, hit.panel, hit.mm.toFixed(3), above, (above / fps).toFixed(3), (longest / fps).toFixed(3)]
}
if (import.meta.main) {
  const all = readMeasurements()
  const fields = ['frames', 'body', 'action', 'frame', 'panel', 'depth_mm', 'over_0.5mm', 'seconds_over', 'longest_s']
  const outfitNames = outfits.map((_, i) => {
    const { top, bottom, socks, shoes } = sample(0, i).clothes
    return [i, top.piece, bottom.piece, socks?.piece ?? 'none', shoes.piece]
  })
  csv('outfits', [['outfit', 'top', 'bottom', 'socks', 'shoes', ...fields], ...outfitNames.map((name, i) => [...name, ...stats(all.filter((r) => r.outfit === i))])])
  csv('poses', [['outfit', 'pose', ...fields], ...outfits.flatMap((_, i) => [...new Set(all.map((r) => r.name))].map((name) => [i, name, ...stats(all.filter((r) => r.outfit === i && r.name === name))]))])
  csv('bodies', [['id', 'seed', 'sex', 'height', 'fat', 'muscle', 'age'], ...bodies.map(({ seed, sex, height, fat, muscle, age }, id) => [id, seed, sex, height, fat, muscle, age])])
  csv('candidates', [['outfit', 'body', 'action', 'frame', 'panel', 'mm', 'rest_x', 'rest_y', 'rest_z', 'x', 'y', 'z'], ...all.flatMap((r) => Object.entries(r.checks).filter(([, h]) => h.mm > 0.5).map(([key, h]) => [r.outfit, r.body, r.name, r.frame, key, h.mm.toFixed(4), ...h.where, ...h.point]))])
  const edges = [...new Set(all.flatMap((r) => Object.keys(r.edges)))]
  csv('edges', [['outfit', ...edges.map((e) => e + '_max_mm')], ...outfits.map((_, i) => [i, ...edges.map((e) => {
    const n = Math.max(...all.filter((r) => r.outfit === i).map((r) => r.edges[e] ?? 0))
    return n ? n.toFixed(3) : ''
  })])])
  const panels = [...new Set(all.flatMap((r) => Object.keys(r.checks)))]
  csv('panels', [['outfit', ...panels.map((e) => e + '_max_mm')], ...outfits.map((_, i) => [i, ...panels.map((e) => {
    const n = Math.max(...all.filter((r) => r.outfit === i).map((r) => Object.entries(r.checks).find(([k]) => k === e)?.[1].mm ?? -Infinity))
    return n > -20 ? n.toFixed(3) : ''
  })])])
  writeFileSync('out/pr/measurement.json', JSON.stringify({
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), node: process.version,
    fps, thresholdMM: 0.5, frameOutfits: all.length, candidates: all.filter((r) => r.mm > 0.5).length,
    baseline: stats(all.filter((r) => r.outfit === 0)), worst: peak(all),
    maxima: Object.fromEntries(edges.map((e) => [e, Math.max(...all.map((r) => r.edges[e] ?? 0))])),
  }, null, 2) + '\n')
  console.log(all.length, 'samples', all.filter((r) => r.mm > 0.5).length, 'above target', 'worst', peak(all))
}
