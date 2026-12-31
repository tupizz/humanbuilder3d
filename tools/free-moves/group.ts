/** The numbers of the whole group behind `point.json` and docs/movement.md. Prints nothing about a single person or trial.
 * node tools/free-moves/group.ts <folder with SHA256.txt> */
import { originals, trials } from './people.ts'
import { across, FOLDED, measure, quantile, type Measures } from './pointing.ts'

const all = trials(originals(process.argv[2])).map(({ person, trial }) => ({ person, ...measure(trial) }))
type Row = (typeof all)[number]
const people = (rows: Row[]) => new Set(rows.map(r => r.person)).size
const show = (name: string, rows: Row[], read: (m: Measures) => number | undefined) => {
  const known = rows.filter(r => read(r) !== undefined)
  if (known.length) console.log(' ', name.padEnd(14), across(known.map(r => ({ person: r.person, value: read(r) })), 2).map(x => x.toFixed(2).padStart(7)).join(' '), `  ${known.length} reaches, ${people(known)} people`)
}
const straight = all.filter(r => r.elbow < FOLDED), kept = all.filter(r => r.group !== 'across')
const sets: Record<string, Row[]> = { 'same side': kept, 'same side, straight arm': kept.filter(r => straight.includes(r)), ...Object.fromEntries((['centre', 'near', 'far', 'across'] as const).map(g => [g, all.filter(r => r.group === g)])) }
console.log('10%, median and 90% of the medians of the people. Degrees and seconds.')
for (const [name, rows] of Object.entries(sets)) {
  console.log(`${name}: ${rows.length} reaches, ${people(rows)} people`)
  for (const k of ['headLead', 'rise', 'hold', 'fall', 'elbow', 'pelvis', 'chest', 'clavicle', 'headShare', 'fromEye', 'fromShoulder', 'finger', 'fingerUp', 'fingerOut'] as const) show(k, rows, m => m[k])
}
console.log('curve of the rise:', kept.filter(r => r.curve).length, 'reaches')

/** A line through the medians of each person at each column, so whoever repeats a column does not weigh more. */
function line(rows: Row[], read: (r: Row) => number) {
  const own = new Map<string, Row[]>()
  for (const r of rows) own.set(r.person + r.group, [...own.get(r.person + r.group) ?? [], r])
  const cells = Array.from(own.values(), list => ({ person: list[0].person, x: quantile(list.map(r => r.azimuth), 0.5), y: quantile(list.map(read), 0.5) }))
  const fit = (points: typeof cells) => {
    const mean = (f: (p: (typeof cells)[number]) => number) => points.reduce((a, p) => a + f(p), 0) / points.length, mx = mean(p => p.x), my = mean(p => p.y)
    const slope = mean(p => (p.x - mx) * (p.y - my)) / mean(p => (p.x - mx) ** 2)
    return (x: number) => my + slope * (x - mx)
  }
  const whole = fit(cells)
  // Each person is foretold from the others.
  const errors = cells.map(c => c.y - fit(cells.filter(o => o.person !== c.person))(c.x)), flat = cells.map(c => c.y - cells.filter(o => o.person !== c.person).reduce((a, o, _, l) => a + o.y / l.length, 0))
  const rms = (v: number[]) => Math.sqrt(v.reduce((a, e) => a + e * e, 0) / v.length)
  return `${whole(0).toFixed(2)} + ${(whole(1) - whole(0)).toFixed(4)} x azimuth, ${cells.length} medians of ${people(rows)} people, azimuth ${Math.min(...cells.map(c => c.x)).toFixed(0)} to ${Math.max(...cells.map(c => c.x)).toFixed(0)}; error on people left out: half within ${quantile(errors.map(Math.abs), 0.5).toFixed(1)}, rms ${rms(errors).toFixed(1)}, against rms ${rms(flat).toFixed(1)} for one value for all`
}
console.log('turn towards the pointing side against the azimuth of the target')
for (const g of ['across', 'centre', 'near', 'far'] as const) show(g + ' azimuth', sets[g], m => m.azimuth)
for (const [name, rows] of [['same side', kept], ['any target', all]] as const) {
  console.log(' ', name, 'chest on pelvis:', line(rows, r => r.chest))
  console.log(' ', name, 'pelvis in the room:', line(rows, r => r.pelvis))
}
for (const row of [0, 1, 2]) { console.log('straight arm, row', row); for (const k of ['fromEye', 'finger', 'fingerUp', 'fingerOut'] as const) show(k, sets['same side, straight arm'].filter(r => r.row === row), m => m[k]) }
