/** node tools/clothes/motion-sheets.ts after motion-photos.ts live, old and now. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  mkdirSync('out/pr', { recursive: true })
  const versions = { prior: 'Before b12e79d8', live: 'Main 774695ce', old: 'Before 91207e6c', now: 'Now' }
  function cell(version: keyof typeof versions, key: string, title: string) {
    const png = readFileSync('out/c/' + version + '/' + key + '.png')
    return { title: versions[version] + '  /  ' + title, url: 'data:image/png;base64,' + png.toString('base64') }
  }
  async function sheet(file: string, cols: number, cells: ReturnType<typeof cell>[]) {
    const data = await page.evaluate(async ({ cols, cells }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 440 * cols
      canvas.height = 490 * cells.length / cols
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#1c2938'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = 'white'
      ctx.font = '16px sans-serif'
      for (const [i, cell] of cells.entries()) {
        const x = (i % cols) * 440, y = Math.floor(i / cols) * 490
        const image = new Image()
        image.src = cell.url
        await image.decode()
        ctx.fillText(cell.title, x + 12, y + 23)
        ctx.drawImage(image, x, y + 34)
      }
      return canvas.toDataURL().split(',')[1]
    }, { cols, cells })
    writeFileSync('out/pr/' + file + '.png', Buffer.from(data, 'base64'))
  }
  if (process.argv[2]) {
    const versions = ['prior', 'now'] as const
    await sheet(process.argv[2], 3, process.argv.slice(3).flatMap(request => {
      const [, seed, , scene, tick] = request.split(':')
      return versions.flatMap(v => [60, 30, 20].map(rate => cell(v, request.replaceAll(':', '-') + '-' + rate,
        seed + ' · ' + scene + ' #' + tick + ' · ' + rate + ' Hz')))
    }))
  } else {
    for (const [shot, label, frames] of [
      ['up', 'Upstairs', [198, 199, 200]], ['down', 'Downstairs', [232, 233, 234]],
      ['stop', 'After running', [245, 246, 247]], ['crouch', 'Crouch', [44, 46, 48, 90]],
    ] as const) {
      await sheet('motion-' + shot, 3, frames.flatMap(i => (['live', 'old', 'now'] as const).map(v =>
        cell(v, shot + '-0-' + i, label + ' #' + (shot === 'stop' ? i - 240 : i)))))
    }
    const pair = ['old', 'now'] as const
    await sheet('motion-hem', 2, ['walk', 'run', 'stairs'].flatMap(name => pair.map(v =>
      cell(v, name + '-1-' + (name === 'stairs' ? 178 : 148), name + ' · body 15'))))
    await sheet('motion-collar', 2, ['', '-far'].flatMap(s => pair.map(v =>
      cell(v, 'collar-2-1' + s, s ? '10 m' : '10 m · detail'))))
    const looks = ['T-shirt + trousers', 'T-shirt + shorts', 'Turtleneck + trousers', 'Turtleneck + shorts']
    await sheet('motion-box', 4, [116, 224].flatMap(i => pair.flatMap(v =>
      looks.map((look, j) => cell(v, 'box-' + j + '-' + i, look + ' #' + i)))))
  }
} finally {
  await browser.close()
}
