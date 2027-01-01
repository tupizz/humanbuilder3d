/** SO_NA_FOTO=0 node tools/clothes/sock-photos.ts out/before 0,1,2 [wearer] */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { forward } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createCharacter } from '../../src/character/character.ts'
import { HIGH, SHORT, TRAINER } from '../../src/character/lists.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, data, plan } from '../levels/people.ts'
import { sockPoses, wearers } from './sock-poses.ts'
import type { Shot } from './show.ts'

const [dir, levels = '0', id = '0', only = ''] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const person = wearers[+id], { measures } = shapeWhole(data, base, plan, person)
const who = [createCharacter({ person, clothes: {
  bottom: { piece: SHORT, color: '#334260' }, socks: { piece: HIGH, color: '#eeddb4' }, shoes: { piece: TRAINER, color: '#9c3929' },
} })]
const frames = sockPoses(person, measures)
const take = [...frames.filter(s => s.name === 'walk' && (s.frame / 6) % 3 !== 0),
  ...frames.filter(s => (s.name === 'full' && s.frame === 120) || (['up', 'down'].includes(s.name) && s.frame === 144) || s.name === 'stop')]
const server = await createServer({ configFile: false, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: { width: 776, height: 800 } })
    page.on('pageerror', e => console.error(e.message))
    page.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0, 500)) })
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html?gl')
    await page.waitForFunction('!!window.show', undefined, { timeout: 90000 })
    for (const level of levels.split(',').map(Number) as (0 | 1 | 2)[]) for (const { name, pose, frame } of take) {
      const key = name + frame
      if (only && !only.split(',').includes(key)) continue
      const { position } = forward([...measures.rest!], pose)
      const joints = ['calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r'].map(b => position[bone(b)])
      const top = Math.max(...joints.map(j => j[1])) + 0.12
      const z = joints.map(j => j[2]), near = Math.max(...z) + 0.16, far = Math.min(...z) - 0.14
      for (const angle of [0, 90, 180]) {
        const spec: Shot = { who, pose, level, angle, aim: [0, (top - 0.06) / 2, (far + near) / 2], wide: Math.max(top + (['walk138', 'walk168', 'walk174'].includes(key) ? 0.22 : 0.1), angle === 90 ? (near - far) * 1.18 : 0.54) }
        const shot = await page.evaluate(s => window.show(s), spec)
        if (shot.levels[0] !== level) throw new Error('Level ' + shot.levels)
        const file = dir + '/sock-' + person.seed + '-' + level + '-' + key + '-' + angle + '.png'
        writeFileSync(file, Buffer.from(shot.image.split(',')[1], 'base64'))
        console.log(file)
      }
    }
  } finally { await browser.close() }
} finally { await server.close() }
