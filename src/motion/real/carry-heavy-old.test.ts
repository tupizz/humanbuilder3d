/** A box in both hands, for everybody whom carry-man-small-tall.test.ts does not ask. */
import { held, WHO } from './testing-carry.ts'

held(WHO.filter((name) => !['man', 'small', 'tall'].includes(name)))
