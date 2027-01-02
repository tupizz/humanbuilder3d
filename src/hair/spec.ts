// Person record -> what grows on this head. Every draw is from the seed; the skin only says how likely a light colour is.
import { createRng, type Rng } from '../person/rng.ts'
import type { Person } from '../person/person.ts'
import { HAIR_TRAITS, type HairTrait, type Traits } from '../person/traits.ts'
import { SHADES, pigmentColor, type Rgb, type Shade } from './color.ts'
import { FIRST, LATER, READY, STYLES, STYLE_NAMES, type Style, type StyleName } from './styles.ts'

export const CURLS = ['straight', 'wavy', 'curly', 'coily'] as const
export const CUTS = ['bald', 'shaved', 'short', 'medium', 'long', 'tied', 'braids', 'locs'] as const
export const SHADE_NAMES = Object.keys(SHADES) as Shade[]
export const BEARDS = ['none', 'stubble', 'short', 'full', 'moustache', 'goatee'] as const

export type Curl = (typeof CURLS)[number]
export type Cut = (typeof CUTS)[number]
export type Beard = (typeof BEARDS)[number]

export interface HairSpec {
  curl: Curl
  cut: Cut
  /** which of the cuts of that length; 'bald' has none */
  style: StyleName | null
  shade: Shade
  beard: Beard
  color: Rgb
  /** as it grows, which shows at the roots, in brows and in the beard when the rest is dyed */
  natural: Rgb
  white: Rgb
  /** share of hairs that are white */
  grey: number
  /** follicles per cm2 and fibre diameter in micrometres */
  density: number
  diameter: number
  /** helix or wave: radius and length of one turn, mm */
  radius: number
  pitch: number
  /** mm */
  top: number
  side: number
  /** low at the back */
  nape: number
  /** where the sides start to shorten to skin, 0 none */
  fade: number
  /** x of the parting in mm, or null */
  parting: number | null
  /** where the seed has the parting, whether the cut shows one or not: -1 to 1, as the trait `part` counts it */
  place: number
  /** mm that the back end of the parting lies further out than usual, to its own side */
  slant: number
  /** what the person has of their own within the cut; all 0 for somebody without traits */
  own: Omit<Traits['hair'], 'part'>
  /** Is any of that said? Then hair also closes what the cut by itself leaves open along the forehead. A parting that was only put elsewhere leaves the rest as the seed has it. */
  owned: boolean
  /** Is it drawn the way of everybody made since the locks have a draw each? Hair saved before that is grown as it was, with its faults, so that nobody who was saved gets other locks. */
  steady: boolean
  /** how much larger the waves are, and how much longer one turn: 1 as the hair has them */
  waves: { size: number; turn: number }
  way: NonNullable<Style['way']>
  /** mm from the chin to where the ends are cut off, or null */
  level: number | null
  bangs: 'none' | 'full' | 'curtain'
  /** how much shorter the hair of the crown and next to the face is, and how much the ends break up; 0..1 */
  layers: number
  frame: number
  chop: number
  /** height and depth on the skull of the place it is tied, mm */
  tie: [number, number] | null
  bun: boolean
  /** how far the front stands up, 0..1 */
  lift: number
  /** male pattern: how far the temples and the front went back, how bare the crown is; 0..1 */
  recession: number
  crown: number
  /** thinning over the whole top (female pattern), 0..1 */
  thinning: number
  male: boolean
  /** 0 a child, 1 an adult */
  adult: number
  age: number
  /** how thick and dark the brows are, around 1 */
  brow: number
  beardLength: number
}

function weighted<T extends string>(random: Rng, table: Record<T, number>): T {
  const entries = Object.entries(table) as [T, number][]
  let draw = random.next() * entries.reduce((s, [, w]) => s + w, 0)
  for (const [name, w] of entries) if ((draw -= w) <= 0) return name
  return entries[entries.length - 1][0]
}

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], drawn: T): T =>
  allowed.includes(value as T) ? (value as T) : drawn

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** Per cent of people at 25, 35 .. 75 and 85, by where their forebears come from. */
interface Shares { europe: number[]; africa: number[]; eastAsia: number[] }

/**
 * Men whose hair went back clearly (Norwood III and worse), and those who keep only the ring at the sides (VI and VII).
 * Europe: Norwood 1975, 1000 men. Africa: Adamu, Shehu and Ogunbiyi 2020, 400 men of Kano, only ten of them past 70. East Asia: Su and Chen 2007, 740 men of Taiwan from 40 on, and Paik et al. 2001, Korea, before that.
 */
const BALD: Record<'gone' | 'ring', Shares> = {
  gone: { europe: [12, 38, 45, 52, 65, 64, 70], africa: [11, 12, 24, 27, 41, 50, 50], eastAsia: [2, 4, 16, 20, 34, 38, 38] },
  ring: { europe: [1, 3, 7, 10, 23, 22, 30], africa: [0, 2, 3, 7, 9, 20, 20], eastAsia: [0, 0, 1, 4, 7, 12, 12] },
}
/** Women whose hair is thin on top. Europe: Gan and Sinclair 2005, 717 women of Australia. East Asia: Paik et al. 2001, Korea. Africa: no count by age found, so the middle of the two, a guess. */
const THIN: Shares = { europe: [12, 17, 25, 28, 41, 54, 57], africa: [6, 10, 15, 18, 26, 39, 41], eastAsia: [0, 2, 4, 7, 12, 25, 25] }

/** 0..1. The Americas count as East Asia, the west of Asia as Europe: guesses, nobody counted them by age. */
function shareAt({ europe, westAsia, africa, eastAsia, americas }: Person['origins'], shares: Shares, age: number): number {
  const at = Math.max(0, Math.min(5.999, (age - 25) / 10)), i = Math.floor(at)
  // The counts fall by a point here and there; on one head nothing grows back.
  const most = (list: number[], n: number) => Math.max(...list.slice(0, n + 1))
  const of = (list: number[]) => most(list, i) + (most(list, i + 1) - most(list, i)) * (at - i)
  const all = europe + westAsia + africa + eastAsia + americas || 1
  return ((europe + westAsia) * of(shares.europe) + africa * of(shares.africa) + (eastAsia + americas) * of(shares.eastAsia)) / all / 100
}

/** How much hair a man has lost, 0..1: over 0.15 his temples are bare, from 0.35 on the crown thins too, over 0.7 only the ring is left. `rank` says which of a hundred men he is, the first loses most, and stays his for life. */
function lossOf(age: number, rank: number, origins: Person['origins']): number {
  const young = clamp01((age - 16) / 9), ring = young * shareAt(origins, BALD.ring, age), gone = young * shareAt(origins, BALD.gone, age)
  if (rank < ring) return 1 - 0.3 * (rank / ring)
  // Type III is the most common of these: 39 of the 65 men of type III to V in Kano, and in Korea at every age up to 70 (abstract). The curve is a guess.
  if (rank < gone) return 0.15 + 0.55 * (1 - (rank - ring) / (gone - ring)) ** 1.6
  return 0.15 * young * (1 - (rank - gone) / (1 - gone)) ** 2
}

/** A woman's hair starts to thin when the share of her age reaches her, and is as thin as it gets when the share has grown by this much more: some fifteen years, a guess. */
const SETTLES = 0.15

/** The loss that can be asked for: bare temples, a thin crown as well, or only the ring at the sides. */
const LOSSES = { none: 0, temples: 0.33, crown: 0.6, ring: 0.95 }
export const LOSS_NAMES = Object.keys(LOSSES) as (keyof typeof LOSSES)[]

/** What somebody without traits has of their own. */
const PLAIN = Object.fromEntries(HAIR_TRAITS.filter((name) => name !== 'part').map((name) => [name, 0])) as HairSpec['own']

/** Radius and turn length of each kind of hair, mm, by eye. */
const COIL: Record<Curl, [number, number]> = { straight: [0, 100], wavy: [4.5, 55], curly: [6, 24], coily: [1.9, 5.5] }

const middle = (name: StyleName) => (STYLES[name].top[0] + STYLES[name].top[1]) / 2

/** The finished cuts of a length, or the finished one nearest to it where hair of this kind has none. Braids and locs are more than a length: whoever asks for them gets them in any hair. */
function ofLength(length: string | undefined, worn: (name: StyleName) => boolean): StyleName[] {
  const all = STYLE_NAMES.filter((name) => STYLES[name].cut === length), ready = all.filter((name) => READY.has(name))
  const plaited = (name: StyleName) => ['braids', 'locs'].includes(STYLES[name].cut)
  if (!all.length || all.some(plaited)) return ready
  // Whoever asks for a shaved head means that and no other cut, finished or not.
  if (length === 'shaved') return ready.length ? ready : all
  if (ready.some(worn)) return ready.filter(worn)
  const like = all.some(worn) ? all.filter(worn) : all, target = like.reduce((sum, name) => sum + middle(name) / like.length, 0)
  const off = (name: StyleName) => Math.abs(middle(name) - target)
  // Medium is worn loose; what is tied up stands in only for long.
  const kind = (name: StyleName) => !plaited(name) && !(length === 'medium' && STYLES[name].cut === 'tied')
  return [...READY].filter((name) => worn(name) && kind(name)).sort((a, b) => off(a) - off(b)).slice(0, 1)
}

/** The traits that show in a cut: waves need hair that bends, and a parting, volume and locks a cut that has them. */
export function hairTraitsOf({ style, cut, curl, way }: Pick<HairSpec, 'style' | 'cut' | 'curl' | 'way'>): HairTrait[] {
  if (!style || cut === 'shaved' || cut === 'bald' || style === 'cornrows' || style === 'twists') return []
  const roped = cut === 'braids' || cut === 'locs', shows: Record<HairTrait, boolean> = {
    part: way === 'parted', partAngle: way === 'parted',
    waveSize: !roped && curl !== 'straight', waveRate: !roped && curl !== 'straight' && curl !== 'coily',
    volumeTop: !roped && cut !== 'tied', volumeSides: !roped && cut !== 'tied', volumeBack: !roped && cut !== 'tied',
    fall: !roped && cut !== 'tied' && curl !== 'coily', layering: !roped && cut !== 'tied', taper: !roped && cut !== 'tied' && curl !== 'coily', tips: !roped && cut !== 'tied', clumps: !roped && cut !== 'tied',
  }
  return HAIR_TRAITS.filter((name) => shows[name])
}

/** A number nearer to 0 than this is at rest: half of a step of 0.01, so that a file whose numbers were rounded is drawn like the one before. */
const REST = 0.005
/** The numbers as the cut takes them: one it cannot show is kept with the person for another cut, and is at rest here. */
function shownIn(worn: Parameters<typeof hairTraitsOf>[0], traits: Traits['hair'] | undefined, place: number): Traits['hair'] {
  const out: Traits['hair'] = { part: place, ...PLAIN }
  if (traits) for (const name of hairTraitsOf(worn)) if (name === 'part' || Math.abs(traits[name]) >= REST) out[name] = traits[name]
  return out
}

/** mm by which the back end of the parting goes aside when `partAngle` is 1 */
const SLANT = 18

export function hairSpec(person: Person): HairSpec {
  // What only some people of some ages need comes from `aged`: drawn from `random` it would shift every draw after it, and a birthday would move the parting.
  const random = createRng(person.seed, 'hair.spec'), aged = createRng(person.seed, 'hair.aged')
  const male = person.sex >= 0.5
  const age = person.age
  const wanted = person.hair

  const curl = pick(wanted.type, CURLS, weighted<Curl>(random, { straight: 0.3, wavy: 0.32, curly: 0.23, coily: 0.15 }))

  // Pattern loss: share of men and of women who show it by age (docs/SOURCES.md).
  const lossDraw = random.next()
  const crownDraw = random.next()
  const thinDraw = male ? 0 : random.next(), thinDepth = aged.next(), greyDepth = aged.next()
  const asks = Object.hasOwn(LOSSES, wanted.loss ?? '') ? LOSSES[wanted.loss as keyof typeof LOSSES] : undefined
  const loss = male ? asks ?? lossOf(age, lossDraw, person.origins) : 0
  // Women lose it evenly over the top, so of the loss that can be asked for they get that.
  const thinning = male ? 0 : asks !== undefined ? asks && 0.45 : clamp01((clamp01((age - 16) / 9) * shareAt(person.origins, THIN, age) - thinDraw) / SETTLES) * (0.15 + thinDepth * 0.3 + Math.max(0, age - 45) * 0.01)

  const older = clamp01((age - 30) / 40), late = clamp01((age - 45) / 20)
  const bare = wanted.length === 'bald' && !wanted.style
  const usual = (name: StyleName) => {
    const s: Style = STYLES[name]
    return s.curls.includes(curl) ? (male ? s.men : s.women) * (1 + ((s.older ?? 1) - 1) * older) * (1 + ((s.late ?? 1) - 1) * late) : 0
  }
  const asked = ofLength(wanted.length, (name) => usual(name) > 0 && !(STYLES[name] as Style).asked?.includes(curl))
  // A man who has lost much of it keeps the rest short.
  const suits = (name: StyleName) => !(STYLES[name] as Style).asked?.includes(curl) && person.muscle / (1 - person.fat) <= ((STYLES[name] as Style).heaviest ?? Infinity)
  const free = !asked.length && loss <= 0.5
  const from = asked.length ? asked : free ? STYLE_NAMES.filter((name) => FIRST.has(name) && suits(name)) : (['crewcut', 'coilfade'] as const)
  const some = from.some((name) => usual(name) > 0)
  const fits = from.some((name) => (STYLES[name].curls as Curl[]).includes(curl))
  const chances = Object.fromEntries(from.map((name) => [name, some ? usual(name) : !fits || (STYLES[name].curls as Curl[]).includes(curl) ? 1 : 0]))
  let drawn = weighted(random, chances) as StyleName, before = Object.values(chances).reduce((a, b) => a + b)
  // As likely in the end as if all had been drawn from together.
  if (free) for (const name of LATER.filter(suits)) {
    before += usual(name)
    if (createRng(person.seed, `hair.style.${name}`).next() * before < usual(name)) drawn = name
  }
  const style = bare ? null : pick(wanted.style, STYLE_NAMES, drawn)
  const cut: Cut = style ? STYLES[style].cut : 'bald'

  // Blond, red and light brown on dark skin come out of a bottle: rare unless they are asked for.
  const fair = clamp01((0.7 - person.skin.melanin) / 0.45), light = 0.03 + 1.82 * fair ** 3
  const shadeDraw = weighted<Shade>(random, { black: 0.42, darkbrown: 0.3, brown: 0.05 + 0.13 * fair, lightbrown: 0.07 * light, blond: 0.04 * light, red: 0.02 * light, grey: 0 })
  const shade = pick(wanted.colour, SHADE_NAMES, shadeDraw)
  // The first white hairs come at an age of one's own, men a little earlier, and from there on they spread, slowly at first. Tuned to Panhard et al. 2012: 74 % of people of 45 to 65 have some, 27 % of their hair, and 6 to 23 % of people of 50, by where they are from, have half of it white (abstract read). In 200 people of ours: 63 %, 32 % and 7 %. The curve and what comes after 65 are guesses.
  const greyYears = Math.max(0, age - 25 + (male ? 3 : 0) - 45 * random.next())
  const greyShare = (greyYears / 32) ** 2 * (0.35 + greyDepth * 1.1)
  const grey = shade === 'grey' ? 0.85 : clamp01(greyShare)
  const [eu, pheo] = SHADES[shade === 'grey' ? 'darkbrown' : shade]
  const jitter = Math.exp(random.normal() * 0.15)
  // Then brows, beard and the roots keep what grows there by itself.
  const dyed = ['lightbrown', 'blond', 'red'].includes(shade) && person.skin.melanin > 0.5
  const [ownEu, ownPheo] = dyed ? SHADES.darkbrown : [eu, pheo]

  const [radius, pitch] = COIL[curl]
  const coil = Math.exp(random.normal() * 0.12)
  const coily = curl === 'coily'
  const shape: Style = style ? STYLES[style] : { cut: 'bald', curls: [], men: 0, women: 0, top: [6, 6] }
  // Drawn one after the other, whether the cut uses them or not, so that a new cut leaves the rest of the person alone.
  const draw = (range?: [number, number]) => { const t = random.next(); return range ? range[0] + (range[1] - range[0]) * t : undefined }
  const way = shape.way ?? 'whorl'
  const thin = loss > 0.35 ? clamp01((loss - 0.35) * (1.4 + 0.8 * crownDraw)) : 0
  // Who still ties it back has hair on the crown to tie: a bald one would show as a bright slit between two locks.
  const crown = cut === 'bald' ? 1 : cut === 'shaved' ? 0 : cut === 'tied' ? Math.min(0.2, thin) : thin
  // Over a crown that shows, long hair would stand up in spikes, so it is worn shorter.
  const top = draw(shape.top)! * (cut === 'short' ? 1 - 0.5 * clamp01(crown * 1.3) : 1), side = draw(shape.side) ?? top, nape = draw(shape.nape) ?? side
  const fade = draw(shape.fade) ?? 0, lift = draw(shape.lift) ?? 0, level = draw(shape.level) ?? null
  const hand = random.next() < 0.5 ? -1 : 1, along = random.next(), place = hand * along
  const said = person.traits?.hair, each = said?.draw === 2, { part, draw: _, ...own } = !said || each ? shownIn({ style, cut, curl, way }, said, place) : said, range = shape.parting, aside = part < 0 ? -1 : 1
  const parting = way === 'parted' && range ? (range[0] + (range[1] - range[0]) * Math.abs(part)) * aside : null
  // Where the parting lies does not count: that is a place and no amount, and the seed has it somewhere for everybody. In hair saved before it did.
  const owned = (!each && part !== place) || Object.values(own).some(Boolean)
  // Wider than this for its length a wave folds over itself.
  const turn = Math.exp(-0.5 * own.waveRate), size = own.waveSize || own.waveRate ? Math.min(Math.exp(0.6 * own.waveSize), 1.55 * turn) : 1

  // Full beard, moustache and goatee are not good enough yet and have to be asked for.
  const beardDraw = weighted<Beard>(random, { none: 0.45, stubble: 0.25, short: 0.14, full: 0, moustache: 0, goatee: 0 })
  const beard = male && age >= 18 ? pick(wanted.beard, BEARDS, beardDraw) : 'none'
  const beardLength = { none: 0, stubble: 0.8, short: 6, full: 22, moustache: 9, goatee: 9 }[beard]

  return {
    curl, cut, style, shade, beard,
    color: pigmentColor(eu * jitter, pheo * jitter),
    natural: pigmentColor(ownEu * jitter, ownPheo * jitter),
    white: pigmentColor(...SHADES.grey).map((c) => c * 0.62) as Rgb,
    grey,
    // Hairs per cm2 and diameter of Brazilians of 18 to 35 (Loussouarn et al. 2016); the fall with age is a guess.
    density: (coily ? 194 : 231) * (1 - 0.0025 * Math.max(0, age - 35)) * (0.9 + random.next() * 0.2),
    diameter: 69 + random.next() * 16 - (age > 60 ? 7 : 0),
    radius: radius * coil * size,
    pitch: pitch * coil * turn,
    top, side, nape, fade, way, parting, place, slant: SLANT * own.partAngle * aside, own, owned, steady: owned && each, waves: { size, turn }, lift, level,
    bangs: shape.bangs ?? 'none', layers: shape.layers ?? 0, frame: shape.frame ?? 0, chop: shape.chop ?? 0, tie: shape.tie ?? null, bun: shape.bun ?? false,
    recession: male && asks !== 0 ? clamp01(loss * 1.2 + clamp01((age - 25) / 100) * 0.3) : 0,
    crown,
    thinning,
    male,
    adult: clamp01((age - 8) / 10),
    age,
    brow: (male ? 1.12 : 0.9) * Math.exp(random.normal() * 0.3),
    beardLength,
  }
}
