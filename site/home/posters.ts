/** What a person can be and do: large words, and people in front of them. site/media.ts draws the people, and the words too where they move. */
import { describe } from '../../src/index.ts'
import type { Lang } from '../layout.ts'

interface Told { word: string; title: string }
export interface Poster extends Record<Lang, Told> { id: string; color: string; /** pixels of the picture or film */ size: [width: number, height: number] }
/** Films have their word in the picture, so each language has its own. */
export const FILMS: Poster[] = [
  { id: 'walk', color: '#efc22e', size: [1440, 720], en: { word: 'Walk', title: 'People walk with the steps of recorded people, fitted to each body' }, pt: { word: 'Andar', title: 'As pessoas andam com passos de pessoas gravadas, ajustados a cada corpo' } },
  { id: 'look', color: '#a11d5a', size: [1440, 1440], en: { word: 'Look', title: 'Eyes and head follow a point, an object or another person' }, pt: { word: 'Olhar', title: 'Olhos e cabeça seguem um ponto, um objeto ou outra pessoa' } },
  { id: 'feel', color: '#0a6b4c', size: [1440, 1440], en: { word: 'Feel', title: 'A face smiles, laughs, doubts, worries and calms down' }, pt: { word: 'Sentir', title: 'O rosto sorri, ri, duvida, se preocupa e se acalma' } },
]
/** Counted when the site is built, so the words follow the library. */
const CUTS = describe().finishedStyles.length
export const RANGES: Poster[] = [
  { id: 'body', color: '#f0a3bf', size: [2400, 900], en: { word: '1.40 to 2.08 m', title: 'Height from 1.40 to 2.08 m, and the weight that a body of that height can have' }, pt: { word: '1,40 a 2,08 m', title: 'Altura de 1,40 a 2,08 m, e o peso que um corpo dessa altura pode ter' } },
  { id: 'age', color: '#2340d9', size: [2400, 1000], en: { word: '18 to 90', title: 'The same person at 22, 45 and 75. Ages go from 18 to 90' }, pt: { word: '18 a 90', title: 'A mesma pessoa aos 22, 45 e 75 anos. As idades vão de 18 a 90' } },
  { id: 'hair', color: '#5a35c9', size: [2400, 760], en: { word: `${CUTS} haircuts`, title: `${CUTS} haircuts, from straight to coily` }, pt: { word: `${CUTS} cortes`, title: `${CUTS} cortes de cabelo, do liso ao crespo` } },
  { id: 'skin', color: '#f4efe4', size: [2400, 860], en: { word: 'Every skin', title: 'Skin from very light to very dark' }, pt: { word: 'Toda pele', title: 'Pele da mais clara à mais escura' } },
]
