/**
 * Who stands on the start. Three people for now: when the cast of the library is there, `CAST` becomes that list and nothing else changes.
 * site/media.ts draws their pictures, so run `node site/media.ts cast` when somebody changes.
 */
import { createPerson, toQuery, type PersonOptions } from '../../src/index.ts'

/** A character as the library writes one down. */
interface Character {
  format: 'humanbuilder3d'
  version: 1
  name: string
  person: PersonOptions & { seed: number }
  clothes: { top: Cloth; bottom: Cloth; shoes: Cloth }
  mood: { name: 'calm' | 'smile' | 'grin' | 'laugh' | 'attention' | 'doubt' | 'worry' | 'tired'; strength: number }
  move: { name: string; speed?: number }
}
interface Cloth { piece: string; color: string }
/** Somebody of the cast, and the color they stand on. */
export interface Star { character: Character; color: string }

const star = (color: string, name: string, person: Character['person'], [top, bottom]: [string, string], mood: Character['mood']): Star => ({ color, character: { format: 'humanbuilder3d', version: 1, name, person, clothes: { top: { piece: 'tshirt', color: top }, bottom: { piece: 'trousers', color: bottom }, shoes: { piece: 'shoes', color: '#35322f' } }, mood, move: { name: 'walk' } } })

export const CAST: Star[] = [
  star('#0b7680', 'Zuri', { seed: 980, sex: 'female', age: 35, height: 1.74, weight: 84, origins: { africa: 1 }, skin: { melanin: 0.75 }, hair: { style: 'afro', type: 'coily', color: 'black' } }, ['#ff7d6b', '#20304a'], { name: 'grin', strength: 0.8 }),
  star('#d63a2f', 'Tadao', { seed: 967, sex: 'male', age: 57, height: 1.7, weight: 72, origins: { eastAsia: 1 }, skin: { melanin: 0.28 }, hair: { style: 'sidepart', type: 'wavy', color: 'gray', loss: 'none', beard: 'none' } }, ['#20222b', '#c9b896'], { name: 'smile', strength: 0.8 }),
  star('#2340d9', 'Naira', { seed: 907, sex: 'female', age: 27, height: 1.7, weight: 62, origins: { africa: 1, europe: 1 }, skin: { melanin: 0.6 }, hair: { style: 'curlycrop', type: 'curly' } }, ['#f4c93a', '#27324f'], { name: 'grin', strength: 0.7 }),
]

/** What names their files and their place on the page. */
export const idOf = ({ character }: Star) => character.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '')
/** Where the demo shows them. */
export const linkOf = ({ character }: Star, lang: 'en' | 'pt') => `/demo?${toQuery(createPerson(character.person))}&lang=${lang}`
export const clothesOf = ({ character: { clothes } }: Star) => ({ shirt: clothes.top.color, trousers: clothes.bottom.color })
