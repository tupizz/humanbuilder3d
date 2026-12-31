/** Who was looked for: eight people as far apart as people are, and for each of them the seeds and cuts that were tried. The seed gives the face, so a brief is met by looking. */
import { createCharacter, type Character, type CharacterMood, type CharacterMove, type PersonOptions } from '../../src/index.ts'

interface Brief { person: PersonOptions; cuts: NonNullable<PersonOptions['hair']>[]; clothes: [top: string, bottom: string, shoes: string]; mood: CharacterMood; move: CharacterMove }
export const BRIEFS: Record<string, Brief> = {
  Lila: {
    person: { sex: 'female', age: 19, height: 1.58, weight: 49, skin: { melanin: 0.74 }, origins: { africa: 0.8, europe: 0.2 } },
    cuts: [{ type: 'coily', style: 'afro', color: 'black' }, { type: 'coily', style: 'boxbraids', color: 'black' }, { type: 'coily', style: 'coils', color: 'darkbrown' }],
    clothes: ['#e0a526', '#2c3f63', '#f0ece2'], mood: { name: 'grin', strength: 0.7 }, move: { name: 'walk', speed: 1.55 },
  },
  Clara: {
    person: { sex: 'female', age: 34, height: 1.65, weight: 92, skin: { melanin: 0.42 }, origins: { europe: 0.5, africa: 0.3, americas: 0.2 } },
    cuts: [{ type: 'curly', style: 'rounded', color: 'darkbrown' }, { type: 'wavy', style: 'long', color: 'brown' }, { type: 'curly', style: 'long', color: 'darkbrown' }],
    clothes: ['#a83c4a', '#3b3a40', '#5a3a2c'], mood: { name: 'smile', strength: 0.75 }, move: { name: 'walk', speed: 1.2 },
  },
  Iris: {
    person: { sex: 'female', age: 45, height: 1.78, weight: 61, skin: { melanin: 0.22 }, origins: { eastAsia: 0.9, europe: 0.1 } },
    cuts: [{ type: 'straight', style: 'bob', color: 'black' }, { type: 'straight', style: 'lob', color: 'black' }, { type: 'straight', style: 'ponytail', color: 'black' }],
    clothes: ['#24544e', '#d3c8b4', '#2b2a2c'], mood: { name: 'attention', strength: 0.45 }, move: { name: 'walk', speed: 1.45 },
  },
  Alma: {
    person: { sex: 'female', age: 80, height: 1.5, weight: 53, skin: { melanin: 0.14 }, origins: { europe: 0.8, westAsia: 0.2 } },
    cuts: [{ type: 'wavy', style: 'pixie', color: 'gray' }, { type: 'curly', style: 'curlycrop', color: 'gray' }, { type: 'wavy', style: 'bob', color: 'gray' }],
    clothes: ['#7f6aa3', '#5a5f69', '#6b3b36'], mood: { name: 'smile', strength: 0.45 }, move: { name: 'walk', speed: 0.75 },
  },
  Hugo: {
    person: { sex: 'male', age: 24, height: 1.95, weight: 77, skin: { melanin: 0.07 }, origins: { europe: 1 } },
    cuts: [{ type: 'curly', style: 'curlytop', color: 'red', beard: 'none' }, { type: 'wavy', style: 'quiff', color: 'red', beard: 'stubble' }, { type: 'wavy', style: 'brushed', color: 'red', beard: 'none' }],
    clothes: ['#5f7f5a', '#6f5b45', '#e9e4da'], mood: { name: 'smile', strength: 0.5 }, move: { name: 'walk', speed: 1.35 },
  },
  Nilo: {
    person: { sex: 'male', age: 37, height: 1.73, weight: 90, muscle: 23, skin: { melanin: 0.93 }, origins: { africa: 1 } },
    cuts: [{ type: 'coily', style: 'coilfade', color: 'black', beard: 'short' }, { type: 'coily', style: 'crewcut', color: 'black', beard: 'goatee' }, { type: 'coily', style: 'locs', color: 'black', beard: 'short' }],
    clothes: ['#e8e1d3', '#4a5a45', '#8a4f2e'], mood: { name: 'calm', strength: 1 }, move: { name: 'walk', speed: 1.1 },
  },
  Oscar: {
    person: { sex: 'male', age: 64, height: 1.84, weight: 121, skin: { melanin: 0.2 }, origins: { europe: 0.7, westAsia: 0.3 } },
    cuts: [{ type: 'wavy', style: 'sidepart', color: 'gray', beard: 'full', loss: 'temples' }, { type: 'straight', style: 'slickback', color: 'gray', beard: 'short', loss: 'temples' }, { type: 'wavy', style: 'crop', color: 'gray', beard: 'full' }],
    clothes: ['#3f6c9b', '#3a3632', '#4a3226'], mood: { name: 'laugh', strength: 0.4 }, move: { name: 'walk', speed: 0.95 },
  },
  Dario: {
    person: { sex: 'male', age: 51, height: 1.66, weight: 64, skin: { melanin: 0.5 }, origins: { americas: 0.85, europe: 0.15 } },
    cuts: [{ type: 'straight', style: 'crop', color: 'black', beard: 'none' }, { type: 'straight', style: 'brushed', color: 'black', beard: 'mustache' }, { type: 'straight', style: 'sidepart', color: 'black', beard: 'none' }],
    clothes: ['#c4622d', '#2f3437', '#7b6a55'], mood: { name: 'doubt', strength: 0.35 }, move: { name: 'walk', speed: 1.25 },
  },
}

/** The nth who was tried for a part. */
export function candidate(name: string, n: number): Character {
  const { person, cuts, clothes: [top, bottom, shoes], mood, move } = BRIEFS[name]
  return createCharacter({ name, person: { seed: 1000 * (Object.keys(BRIEFS).indexOf(name) + 1) + n, ...person, hair: cuts[n % cuts.length] }, clothes: { top: { color: top }, bottom: { color: bottom }, shoes: { color: shoes } }, mood, move })
}
