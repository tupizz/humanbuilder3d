// The cuts people wear now, as numbers. Names and shapes follow barbers and hairdressers (docs/SOURCES.md).
import type { Curl, Cut } from './spec.ts'

type Range = [number, number]

export interface Style {
  /** the length it counts as on the page */
  cut: Cut
  curls: Curl[]
  /** how often men and women wear it, against the others */
  men: number
  women: number
  /** how much more often at seventy than at thirty; 1 the same */
  older?: number
  /** what is left at sixty-five of how often it is worn up to forty-five; 1 the same */
  late?: number
  /** mm of hair on top, at the sides (as the top if left out) and low at the back (as the sides) */
  top: Range
  side?: Range
  nape?: Range
  /** where the sides start to shorten to skin, 0..1; none if left out */
  fade?: Range
  /** out of the whorl, forward, back over the head, or to both sides of a parting */
  way?: 'whorl' | 'forward' | 'back' | 'parted'
  /** mm from the middle, on either side */
  parting?: Range
  /** how far the front stands up */
  lift?: Range
  /** mm from the chin to the line where the ends are cut, down is negative */
  level?: Range
  bangs?: 'full' | 'curtain'
  /** how much shorter the hair of the crown is, and the hair next to the face; 0..1 */
  layers?: number
  frame?: number
  /** how much the ends break into tufts, 0..1 */
  chop?: number
  /** height and depth of the tie on the skull, mm */
  tie?: Range
  bun?: boolean
  /** body-mass index, kg/m2, up to which it is given unasked: on broader shoulders it was not seen to hang well */
  heaviest?: number
  /** kinds of hair that get it only when it is asked for */
  asked?: Curl[]
}

const soft: Curl[] = ['straight', 'wavy']
const loose: Curl[] = ['straight', 'wavy', 'curly']
const every: Curl[] = ['straight', 'wavy', 'curly', 'coily']

export const STYLES = {
  buzz: { cut: 'shaved', curls: every, men: 8, women: 1, older: 2, top: [0.5, 3] },
  crewcut: { cut: 'short', curls: loose, men: 7, women: 0, older: 1.5, top: [13, 19], side: [6, 9], fade: [0.2, 0.5] },
  crop: { cut: 'short', curls: soft, men: 15, women: 0, older: 0.3, top: [34, 48], side: [9, 13], fade: [0.35, 0.75], way: 'forward', chop: 0.9 },
  brushed: { cut: 'short', curls: soft, men: 14, women: 0, top: [28, 50], side: [10, 17], fade: [0.15, 0.5], lift: [0, 0.7], chop: 0.4 },
  sidepart: { cut: 'short', curls: soft, men: 9, women: 0, older: 2, top: [62, 78], side: [15, 22], fade: [0.05, 0.3], way: 'parted', parting: [27, 34], lift: [0.2, 0.5] },
  slickback: { cut: 'short', curls: soft, men: 6, women: 0, top: [85, 105], side: [10, 16], fade: [0.25, 0.55], way: 'back', lift: [0, 0.15] },
  quiff: { cut: 'short', curls: soft, men: 7, women: 0, older: 0.4, top: [60, 74], side: [9, 14], fade: [0.35, 0.65], way: 'back', lift: [1.2, 1.7], chop: 0.6 },
  curlytop: { cut: 'short', curls: ['curly'], men: 34, women: 0, older: 0.5, top: [38, 56], side: [8, 13], fade: [0.35, 0.75], way: 'forward' },
  coilfade: { cut: 'short', curls: ['coily'], men: 50, women: 3, top: [9, 32], side: [5, 9], fade: [0.35, 0.8] },
  pixie: { cut: 'short', curls: soft, men: 0, women: 5, older: 4, top: [50, 62], side: [24, 32], lift: [0, 0.2], chop: 0.45 },
  bixie: { cut: 'short', curls: soft, men: 0, women: 5, older: 3, top: [95, 125], side: [66, 85], way: 'parted', parting: [24, 34], bangs: 'curtain', layers: 0.2, chop: 0.6 },
  curlycrop: { cut: 'short', curls: ['curly'], men: 6, women: 9, older: 3, top: [45, 60], side: [28, 40] },
  coils: { cut: 'short', curls: ['coily'], men: 6, women: 16, older: 1.5, top: [20, 44], side: [17, 36] },

  curtains: { cut: 'medium', curls: soft, men: 7, women: 0, older: 0.1, top: [118, 145], side: [20, 32], way: 'parted', parting: [0, 5], lift: [0.2, 0.5] },
  flow: { cut: 'medium', curls: soft, men: 7, women: 0, top: [150, 185], side: [110, 140], way: 'back', layers: 0.15, chop: 0.3 },
  mullet: { cut: 'medium', curls: soft, men: 5, women: 1, older: 0.2, top: [48, 62], side: [13, 22], nape: [110, 150], way: 'forward', chop: 0.9 },
  bob: { cut: 'medium', curls: soft, men: 0, women: 11, older: 1.6, top: [330, 330], way: 'parted', parting: [0, 34], level: [-12, 6] },
  frenchbob: { cut: 'medium', curls: soft, men: 0, women: 5, top: [300, 300], way: 'parted', parting: [0, 4], level: [6, 22], bangs: 'full' },
  lob: { cut: 'medium', curls: soft, men: 0, women: 11, top: [380, 380], way: 'parted', parting: [18, 36], level: [-70, -40], frame: 0.1 },
  shag: { cut: 'medium', curls: soft, men: 1, women: 8, older: 0.6, top: [250, 300], way: 'parted', parting: [0, 8], bangs: 'curtain', layers: 0.7, frame: 0.5, chop: 0.9 },
  rounded: { cut: 'medium', curls: ['curly'], men: 0, women: 22, top: [290, 340], way: 'parted', parting: [10, 34], level: [-35, -10], layers: 0.35 },
  afro: { cut: 'medium', curls: ['coily'], men: 6, women: 24, older: 0.6, top: [70, 130] },

  bigafro: { cut: 'long', curls: ['coily'], men: 2, women: 5, older: 0.4, top: [150, 215] },
  long: { cut: 'long', curls: loose, men: 3, women: 15, late: 0.05, top: [370, 490], way: 'parted', parting: [0, 34], asked: ['curly'] },
  layers: { cut: 'long', curls: soft, men: 0, women: 13, older: 0.35, top: [340, 440], way: 'parted', parting: [0, 6], bangs: 'curtain', layers: 0.4, frame: 0.5, chop: 0.5 },
  longbangs: { cut: 'long', curls: soft, men: 0, women: 6, older: 0.3, top: [330, 440], way: 'parted', parting: [0, 5], bangs: 'full' },
  wolf: { cut: 'long', curls: soft, men: 2, women: 5, older: 0.1, top: [300, 350], way: 'parted', parting: [0, 6], bangs: 'curtain', layers: 0.85, frame: 0.5, chop: 1 },

  ponytail: { cut: 'tied', curls: loose, men: 1, women: 7, older: 0.6, top: [280, 400], tie: [40, -122] },
  hightail: { cut: 'tied', curls: loose, men: 0, women: 4, older: 0.2, top: [300, 420], tie: [98, -94] },
  bun: { cut: 'tied', curls: loose, men: 3, women: 7, older: 1.5, top: [300, 300], tie: [48, -116], bun: true },
  puff: { cut: 'tied', curls: ['coily'], men: 0, women: 14, older: 0.5, top: [130, 130], tie: [80, -104] },

  boxbraids: { cut: 'braids', curls: ['coily'], men: 4, women: 16, late: 0.05, top: [180, 420], way: 'parted', parting: [0, 30], heaviest: 25 },
  cornrows: { cut: 'braids', curls: ['coily'], men: 7, women: 7, older: 0.3, top: [60, 200], way: 'back' },
  locs: { cut: 'locs', curls: ['coily'], men: 5, women: 6, late: 0.05, top: [215, 340], way: 'parted', parting: [0, 30], heaviest: 22 },
  twists: { cut: 'locs', curls: ['coily'], men: 7, women: 2, older: 0.2, top: [38, 58], side: [8, 12], fade: [0.4, 0.7], way: 'whorl' },
} satisfies Record<string, Style>

export type StyleName = keyof typeof STYLES
/** The first cuts that were good enough for a person who asks for none, drawn from together. The list is closed: one more in it would give other people a new cut too. */
export const FIRST = new Set<StyleName>(['crewcut', 'crop', 'brushed', 'sidepart', 'slickback', 'quiff', 'curlytop', 'coilfade', 'pixie', 'curlycrop', 'coils', 'afro', 'bob', 'lob', 'rounded', 'long', 'boxbraids', 'cornrows', 'locs'])
/** Those that became good enough later, in that order; the next goes to the end. Each has a draw of its own, takes its share of the people and leaves the others as they were. */
export const LATER: StyleName[] = ['ponytail', 'bun']
/** The others are not good enough yet; each can still be asked for, by name or by length. */
export const READY = new Set<StyleName>([...FIRST, ...LATER])
export const STYLE_NAMES = Object.keys(STYLES) as StyleName[]
