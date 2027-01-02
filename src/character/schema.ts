/** The table of a character as a JSON Schema, for the editors of whoever writes one by hand. */
import { COLOR, PLAIN } from './check.ts'
import { SHAPES, VERSION, type Fields, type Rule, type Version } from './shape.ts'

type Json = Record<string, unknown>
const object = ({ fields, free }: Fields, about: string, by?: [string, string]): Json => ({
  type: 'object', description: about,
  properties: { ...(by && { [by[0]]: { const: by[1] } }), ...Object.fromEntries(Object.entries(fields).map(([key, rule]) => [key, schemaOf(rule)])) },
  required: [...(by ? [by[0]] : []), ...Object.keys(fields).filter((key) => !free.includes(key))],
  additionalProperties: false,
})
function schemaOf(rule: Rule): Json {
  const description = rule.about
  switch (rule.is) {
    case 'number': return { type: rule.whole ? 'integer' : 'number', minimum: rule.range[0], maximum: rule.range[1], description: `${description}${rule.unit ? ` In ${rule.unit}.` : ''}${rule.of ? ' The range depends on the sex.' : ''}` }
    case 'name': return { type: 'string', enum: rule.names, description }
    // JSON Schema has no flag for small and capital letters
    case 'color': return { type: 'string', pattern: COLOR.source.replace('0-9a-f', '0-9a-fA-F'), description: `${description} # and six digits.` }
    case 'text': return { type: 'string', minLength: 1, maxLength: rule.most, pattern: PLAIN, description }
    case 'just': return { const: rule.value, description }
    case 'fields': return object(rule, description)
    case 'kinds': return { description, anyOf: Object.entries(rule.kinds).map(([name, kind]) => object(kind, kind.about, [rule.by, name])) }
  }
}

export function schema(version: Version = VERSION): Json {
  const { type, description, properties, required, additionalProperties } = object(SHAPES[version], SHAPES[version].about) as { [key: string]: Json }
  return { $schema: 'http://json-schema.org/draft-07/schema#', title: `humanbuilder3d character, version ${version}`, description, type, properties: { $schema: { type: 'string', description: 'Where an editor finds this schema. The library never opens it.' }, ...properties }, required, additionalProperties }
}
