/** SO_NA_FOTO=0 node tools/clothes/collar-photos.ts out/site 0,5,9 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { forward } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createCharacter } from '../../src/character/character.ts'
import { HIGH, LOW, SHORT, TRAINER } from '../../src/character/lists.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, data, plan } from '../levels/people.ts'
import { sockPoses, wearers } from './sock-poses.ts'
import type { Shot } from './show.ts'

const [dir, ids = '0,5,9', only] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const server = await createServer({ configFile: false, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: { width: 720, height: 720 } })
    page.on('pageerror', e => console.error(e.message))
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html?gl')
    await page.waitForFunction('!!window.show', undefined, { timeout: 90000 })
    for (const id of ids.split(',').map(Number)) {
      const person = wearers[id], { measures } = shapeWhole(data, base, plan, person)
      const film = sockPoses(person, measures)
      const scenes = [
        ['plain', 'stop180,walk150,full120,up126,down174'],
        ...(id === 0 ? [['low', 'stop180,walk150'], ['high', 'walk150']] : []),
        ...(id === 9 ? [['trainer', 'stop180,up126,run180,full120']] : []),
      ]
      for (const [style, names] of scenes) {
        const who = [createCharacter({ person, clothes: {
          bottom: { piece: SHORT, color: '#334260' },
          ...(style === 'low' || style === 'high' ? { socks: { piece: style === 'low' ? LOW : HIGH, color: '#eeddb4' } } : {}),
          shoes: { piece: style === 'trainer' || style === 'high' ? TRAINER : 'shoes', color: '#9c3929' },
        } })]
        for (const name of names.split(',')) for (const level of [0, 1, 2] as const) {
          const key = 'sock-' + style + '-' + person.seed + '-' + name + '-' + level
          if (only && !new RegExp(only).test(key)) continue
          const { pose } = film.find(f => f.name + f.frame === name)!
          const { position } = forward([...measures.rest!], pose)
          const [x, y, z] = position[bone(style === 'high' ? 'calf_l' : 'foot_l')]
          for (const angle of [0, 90, 180]) {
            const aim: Shot['aim'] = [angle === 90 ? x : 0, y + (style === 'high' ? -0.08 : 0.045), z]
            const spec: Shot = { who, pose, level, angle, aim, wide: angle === 90 ? 0.32 : 0.43 }
            const shot = await page.evaluate(s => window.show(s), spec)
            if (shot.levels[0] !== level) throw new Error('Level ' + shot.levels)
            const file = dir + '/' + key + '-' + angle + '.png'
            writeFileSync(file, Buffer.from(shot.image.split(',')[1], 'base64'))
            console.log(file)
          }
        }
      }
    }
  } finally { await browser.close() }
} finally { await server.close() }
