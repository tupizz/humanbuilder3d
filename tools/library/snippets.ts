/**
 * Takes every piece of code out of README.md and docs/, so that tests can compile and run what a reader would copy.
 * `ts` and `tsx` are code. With an `import` a piece is a program of its own; without one it is said to somebody who already has a scene with people in it.
 * `ts signature` only shows a type. `sh`, `html`, `css`, `js` and `json` are checked by the tests in their own ways.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
/** The pages for people who use the library; the others in docs/ are for people who work on it. */
export const PAGES = ['README.md', 'CONTRIBUTING.md', 'examples/README.md', ...['agents', 'api', 'builder', 'character', 'export', 'install', 'parameters', 'serving-files', 'troubleshooting', 'webgl-renderer', ...['start', 'people', 'face', 'movement', 'life', 'light', 'many'].flatMap((p) => [`guide/${p}`, `guide/pt/${p}`]), ...['install', 'serving-files', 'troubleshooting', 'webgl-renderer'].map((p) => `pt/${p}`)].map((p) => `docs/${p}.md`)]
export const portuguese = (page: string) => page.includes('/pt/')

export interface Snippet { page: string; line: number; lang: string; code: string; whole: boolean }

export function snippets(): Snippet[] {
  return PAGES.flatMap((page) => {
    const out: Snippet[] = [], lines = readFileSync(join(root, page), 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const open = lines[i].match(/^```(.*)$/)
      if (!open) continue
      const from = i + 1
      while (lines[++i] !== '```') if (i >= lines.length) throw new Error(`${page}:${from} opens code and never closes it`)
      const code = lines.slice(from, i).join('\n')
      if (!open[1]) throw new Error(`${page}:${from} does not say what language its code is in`)
      if (open[1] !== 'ts signature') out.push({ page, line: from, lang: open[1], code, whole: /^import /m.test(code) })
    }
    return out
  })
}

/** What a piece without an `import` may count on. */
const BEFORE = `import { changePerson, CharacterError, characterSchema, clothesOf, createCharacter, createPerson, createStudio, describe, fromLink, fromQuery, lamps, People, personOf, readCharacter, room, toLink, toQuery, weigh, weightLimits, writeCharacter, type Human, type Vec3 } from 'humanbuilder3d/three'
import * as THREE from 'three/webgpu'
const canvas = document.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: location.search.includes('webgl') }), { renderer, scene, camera } = studio
const people = await People.create({ renderer, camera })
scene.add(people.object)
studio.onFrame((ms) => people.update(ms))
const ana: Human = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 })
void [changePerson, CharacterError, characterSchema, clothesOf, createCharacter, createPerson, describe, fromLink, fromQuery, lamps, personOf, readCharacter, room, toLink, toQuery, weigh, weightLimits, writeCharacter, THREE, ana, [0, 0, 0] satisfies Vec3]
`
const CAST = `import { cast } from 'humanbuilder3d/cast'\nvoid cast\n`
/** What a piece about a crowd counts on besides. */
const CROWD = `import { Crowd, CrowdLists, GLSL, openStreet } from 'humanbuilder3d/crowd'
const crowd = await Crowd.create({ renderer, camera, data: '/street.bin' }), one = crowd.add({ at: [0, 0, -20] })
scene.add(crowd.object)
void [CrowdLists, GLSL, openStreet, one]
`
export const program = ({ code, whole }: Snippet) => `${whole ? `${code}\nexport {}` : `${BEFORE}${/\bcrowd\b|Crowd/.test(code) ? CROWD : ''}${/\bcast\b/.test(code) ? CAST : ''}{\n${code}\n}\nawait new Promise((ok) => setTimeout(ok, 500))`}\n;(globalThis as { DONE?: boolean }).DONE = true\n`

/** Links to files, with the page they stand on. */
export const links = () => ['CONTRIBUTING.md', ...PAGES, 'THIRD_PARTY.md'].flatMap((page) => {
  const text = readFileSync(join(root, page), 'utf8').replace(/^```[^]*?^```$/gm, '')
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(([, to]) => ({ page, to }))
})
export const pagesIn = (dir: string) => readdirSync(join(root, dir))
