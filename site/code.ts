/** The code that makes one person again, as somebody would write it. */
import type { CastMember } from '../src/character/cast/index.ts'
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
  const query = toQuery(person), gives = (made: PersonOptions) => toQuery(createPerson(made)) === query
  // Today's seed draws somebody else than it did for an address of before, so a seed alone is only enough when it gives this person.
  const enough = [options, { seed: person.seed }].find((made) => made && gives(made))
  return enough ? literal(enough, 'const person = await people.add()'.length) : `fromQuery('${query}')`
}

/** A whole file for an empty project. */
export function program(person: Person, options?: PersonOptions, walks = false): string {
  const who = argument(person, options)
  return written(who, who.startsWith('fromQuery') ? 'fromQuery' : undefined, walks ? "\nperson.do('walk')" : '')
}
/** The same for a whole character, by the text of their link: with their name, clothes, mood and what they do. */
export const programOf = (link: string): string => written(`fromLink('${link}')`, 'fromLink')

/** The same for somebody of the cast, and what was changed about them. They stand until they are told to walk: whoever begins with the move of their file is soon out of the picture. */
export const programFrom = ({ id }: CastMember, said: PersonOptions = {}, walks = false): string => {
  const then = [...(Object.keys(said).length ? [`await people.change(${id}, ${literal(said, `await people.change(${id}, )`.length)})`] : []), ...(walks ? [`${id}.do('walk')`] : [])]
  return `import { cast } from 'humanbuilder3d/cast'\n${opened()}const { character } =
  cast.find(({ id }) => id === '${id}')!
const ${id} = await people.add({
  ...character, move: undefined,
})
${then.map((line) => `${line}\n`).join('')}`
}

const opened = (reads?: string) => `import { createStudio, ${reads ? `${reads}, ` : ''}People }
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

`
const written = (who: string, reads?: string, then = '') => `${opened(reads)}const person = await people.add(${who})${then}
`
export { fromQuery }
