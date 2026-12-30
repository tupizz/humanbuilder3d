/** npx vitest run --reporter=json --outputFile=out/tests.json && node tools/test-times.ts out/tests.json: writes how long each test file takes, by which tools/sequence.ts shares them out. */
import { readFileSync, writeFileSync } from 'node:fs'
import { relative } from 'node:path'

interface Report { testResults: { name: string; startTime: number; endTime: number }[] }
const { testResults } = JSON.parse(readFileSync(process.argv[2] ?? 'out/tests.json', 'utf8')) as Report
const rows = testResults.map((f): [string, number] => [relative(process.cwd(), f.name).replaceAll('\\', '/'), Math.max(0.1, Math.round((f.endTime - f.startTime) / 100) / 10)]).sort((a, b) => b[1] - a[1])
writeFileSync(new URL('test-times.json', import.meta.url), `${JSON.stringify(Object.fromEntries(rows), null, 1)}\n`)
console.log(`${rows.length} files, ${Math.round(rows.reduce((sum, [, s]) => sum + s, 0))} s`)
