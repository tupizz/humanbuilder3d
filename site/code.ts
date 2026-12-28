/** The code that makes one person again, as somebody would write it. */
import { createPerson, fromQuery, toQuery, type Person, type PersonOptions } from '../src/index.ts'

const literal = (value: unknown): string =>
  typeof value === 'object' && value ? `{ ${Object.entries(value).map(([key, v]) => `${key}: ${literal(v)}`).join(', ')} }` : typeof value === 'string' ? `'${value}'` : String(value)

/** What `people.add` takes to give exactly this person: the options when they are enough, or else the text of their address. */
export function argument(person: Person, options?: PersonOptions): string {
  const query = toQuery(person)
  if (options && toQuery(createPerson(options)) === query) return literal(options)
  return query === `s=${person.seed}` ? literal({ seed: person.seed }) : `fromQuery('${query}')`
}

/** A whole file for an empty project. */
export function program(person: Person, options?: PersonOptions, walks = false): string {
  const who = argument(person, options), reads = who.startsWith('fromQuery')
  return `import { createStudio, ${reads ? 'fromQuery, ' : ''}People } from 'humanbuilder3d/three'

const studio = await createStudio(document.querySelector('canvas')!)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))

const person = await people.add(${who})${walks ? "\nperson.do('walk')" : ''}
`
}
export { fromQuery }
