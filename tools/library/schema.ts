/** The schema of a character file, as it lies in the package and on the site: one text for both. */
import { characterSchema } from '../../src/character/character.ts'

export const schemaText = (): string => `${JSON.stringify(characterSchema(), null, 2)}\n`
