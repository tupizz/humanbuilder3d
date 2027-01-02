/** The schema of a character file, as it lies in the package and on the site: one text for both. */
import { characterSchema } from '../../src/character/character.ts'

export const schemaText = (version: 1 | 2): string => `${JSON.stringify(characterSchema(version), null, 2)}\n`
