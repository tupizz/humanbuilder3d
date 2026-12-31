/** The code that makes one person again, as somebody would write it. */
import { createPerson, fromQuery, toQuery, type Person, type PersonOptions } from '../src/index.ts'

/** Lines no longer than this, so that they are read whole beside the person and on a phone. */
const WIDE = 42
const literal = (value: unknown, before = 0, deep = ''): string => {
  if (typeof value !== 'object' || !value) return typeof value === 'string' ? `'${value}'` : String(value)
  const parts = Object.entries(value), short = `{ ${parts.map(([key, v]) => `${key}: ${literal(v)}`).join(', ')} }`
  if (deep.length + before + short.length <= WIDE) return short
  const inner = `${deep}  `
  return `{\n${parts.map(([key, v]) => `${inner}${key}: ${literal(v, key.length + 3, inner)},\n`).join('')}${deep}}`
}

/** What `people.add` takes to give exactly this person: the options when they are enough, or else the text of their address. */
export function argument(person: Person, options?: PersonOptions): string {
  const query = toQuery(person)
  if (options && toQuery(createPerson(options)) === query) return literal(options, 'const person = await people.add()'.length)
  return query === `s=${person.seed}` ? literal({ seed: person.seed }) : `fromQuery('${query}')`
}

/** A whole file for an empty project. */
export function program(person: Person, options?: PersonOptions, walks = false): string {
  const who = argument(person, options)
  return written(who, who.startsWith('fromQuery') ? 'fromQuery' : undefined, walks ? "\nperson.do('walk')" : '')
}
/** The same for a whole character, by the text of their link: with their name, clothes, mood and what they do. */
export const programOf = (link: string): string => written(`fromLink('${link}')`, 'fromLink')

const written = (who: string, reads?: string, then = '') => `import { createStudio, ${reads ? `${reads}, ` : ''}People }
  from 'humanbuilder3d/three'

const canvas =
  document.querySelector('canvas')
const studio = await createStudio(canvas!)
const people = await People.create({
  renderer: studio.renderer,
  camera: studio.camera,
})
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const person = await people.add(${who})${then}
`
export { fromQuery }
