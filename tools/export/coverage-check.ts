/** Run after compare.ts --hair. See coverage.md for the protocol and limits. */
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const names = ['sample-08', 'short-dark', 'short-light', 'stubble', 'full', 'gray']
interface Row { source: string; view: string; cutoff?: number; scores: { region: string; skin: number }[]; skin: number }
const csv = ['file,light,cm,page,before,now,absoluteGap,mustachePage,mustacheBefore,mustacheNow,chinPage,chinBefore,chinNow,jawPage,jawBefore,jawNow']
const baseline = process.argv.includes('--baseline')
for (const [view, cm] of [['beard', 19], ['face', 40], ['far', 120]] as const) {
  const gaps = []
  for (const name of baseline ? names : [...names, 'salt-pepper']) {
    const rows: Row[] = JSON.parse(readFileSync('out/pr/' + name + (baseline ? '-sweep' : '-hair') + '.json', 'utf8'))
    const sources = rows.filter(row => row.view === view && (!baseline || row.source === 'page' || row.cutoff === 0.32))
    if (baseline) sources.push(sources[1])
    assert.equal(sources.length, 3)
    for (const row of sources) {
      assert.deepEqual(row.scores.map(s => s.region), ['mustache', 'chin', 'jaw'])
      assert(row.skin >= 0 && row.skin <= 100)
    }
    const [page, , now] = sources
    const gap = Math.abs(page.skin - now.skin)
    if (names.includes(name)) gaps.push(gap)
    else if (gap > 10) process.exitCode = 1
    const numbers = [...sources.map(s => s.skin), gap, ...page.scores.flatMap((_, i) => sources.map(s => s.scores[i].skin))]
    for (const light of ['studio', 'neutral']) {
      const file = [name, light, view].join('-') + '.png'
      if (!baseline) assert(readFileSync('out/pr/' + file).length > 10000)
      csv.push([file, light, cm, ...numbers.map(v => v.toFixed(2))].join(','))
    }
    console.log(name, cm, 'cm', numbers.slice(0, 4).map(v => v.toFixed(2)).join(' '))
  }
  const mean = gaps.reduce((a, b) => a + b) / gaps.length
  console.log(cm, 'cm mean gap', mean.toFixed(2), 'max', Math.max(...gaps).toFixed(2))
  if (mean > 5 || Math.max(...gaps) > 10) process.exitCode = 1
}
if (!baseline) writeFileSync('out/pr/coverage.csv', csv.join('\n') + '\n')
