// What the hair leaves on the skin itself: roots, the dark under a full head of hair, and the shadow of the beard.
// It replaces the shaved scalp that the skin paint draws on everybody.
import { lerp, smoothstep, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import type { Person } from '../person/person.ts'
import type { SkinPaint } from '../skin/paint.ts'
import { blackness, blondness, evenTone, paleness, toneOf, type Rgb } from './color.ts'
import { beardShare, browShade } from './facial.ts'
import { placesOf } from './places.ts'
import { before, island, nape, planted, scalpOf, shavedShare, sparse, temple, whisker, type Scalp } from './scalp.ts'
import { hairSpec } from './spec.ts'

/** mm to either side over which the tone under the hair beside a bare crown comes up. Over the two or three that the hair itself takes to stand full, it was a patch with an outline, toothed by the triangles of the head. */
const FADES = 28
/** how full it has to stand for the first of the tone: where the last locks thin out they stand on bare skin, and curls stand further apart */
const EDGE = 0.66, CURLED = 0.78
const ROUND: V3[] = [1, -1].flatMap((a) => [[a, 0, 0], [0, a, 0], [0, 0, a], ...[1, -1].flatMap((b): V3[] => [[0.6 * a, 0.6 * b, 0.53], [0.6 * a, 0.6 * b, -0.53]])] as V3[])
/** How full the hair stands around a point, 0..1: half at the edge of the crown, 1 from `FADES` inside it. Over ear and nape the hair ends in a way of its own, which does not count. */
const amid = ({ rim, inside }: Pick<Scalp, 'rim' | 'inside'>, q: V3) =>
  ROUND.reduce((sum, [x, y, z]) => { const p: V3 = [q[0] + FADES * x, q[1] + FADES * y, q[2] + FADES * z]; return sum + lerp(1, rim(p), smoothstep(12, 26, inside(p))) }, rim(q)) / (ROUND.length + 1)

/** Paints the roots into `paint`; `at` gives the vertex of `paint` for each vertex of the head. */
export function paintRoots(paint: Pick<SkinPaint, 'color' | 'stubble' | 'cavity' | 'oil'>, head: Head, person: Person, at: ArrayLike<number> | undefined): void {
  const spec = hairSpec(person)
  const places = placesOf(head)
  const scalp = scalpOf(places, spec, person.seed)
  // Before white hair the skin itself is what a gap may show; a dark one would be a hole.
  const pale = paleness(spec.grey)
  const gone = smoothstep(0, 0.12, spec.crown)
  // What shines back from under white hair is white. It lies in the shade of the hair, so it is never lighter than that.
  // Seen between pulled, clipped or flat hairs the colour of the hair alone would look orange on the skin.
  const flat = (spec.cut === 'medium' || spec.cut === 'long') && (spec.curl === 'straight' || spec.curl === 'wavy') && spec.parting !== null
  const plain = spec.cut === 'tied' ? 0.45 : spec.cut === 'short' ? 0.8 * smoothstep(22, 12, spec.top) : flat ? 0.85 : 0, even = evenTone(spec.color)
  // Light hair of any colour hands the light on from hair to hair: a gap in it is no darker than what lies round it.
  const fair = Math.max(pale, blondness(spec.color)), blond = fair * (1 - pale)
  // Drawn tight, light brown and red do so too: beside their shine a gap in the shade of the hair would be a black line.
  const airy = spec.cut === 'tied' ? Math.max(fair, 0.7 * smoothstep(0.025, 0.08, even)) : fair
  const cast = (k: number, deep: number) => lerp(1.5 * lerp(spec.color[k] ** 0.85, even, plain * (1 - 0.6 * fair)), spec.white[k] * lerp(0.6, 0.85, deep), pale)
  const light = spec.shade === 'blond' || spec.shade === 'lightbrown' || spec.shade === 'red', hairTone = Math.max(even, lerp(even, evenTone(spec.white), pale))
  const brow = browShade(places, spec, person.seed)
  const hung = spec.cut === 'long' && spec.curl !== 'coily'
  const roped = spec.cut === 'braids' || (spec.cut === 'locs' && spec.fade === 0)
  // Through a gap in long hair one sees more hair, not a black slit.
  // Hair that falls or is drawn back leaves the scalp at its edge open to view.
  const falls = spec.cut === 'medium' || spec.cut === 'long' || spec.cut === 'tied' || roped
  const twists = spec.cut === 'locs' && !roped
  const shaven = spec.male ? 0.2 * spec.adult : 0
  for (let i = 0; i < places.positions.length / 3; i++) {
    const to = at ? at[i] : i
    if (places.isEar(i)) {
      paint.stubble[to] = 0
      continue
    }
    const p: V3 = [places.positions[i * 3], places.positions[i * 3 + 1], places.positions[i * 3 + 2]]
    const q = scalp.local(p)
    const d = scalp.inside(q)
    const length = scalp.length(q)
    // Over the forehead and the temples the roots fade in further back than the hair itself, or their edge would show as a painted one.
    const bare = smoothstep(0, 40, q[2])
    // Under hair drawn up from the nape the skin is seen between the first hairs, and in front of the ear nothing but fine hair is left.
    const tied = spec.cut === 'tied', low = tied || (spec.cut === 'short' && spec.male) ? nape(q) : 0, wisps = tied && !spec.male ? 1 - 0.55 * whisker(spec, q) : 1
    // In front of the ear long hair falls clear of its first centimetres, and its shade would be a smudge on the bare temple.
    const clear = flat || hung ? 1 - smoothstep(-5, 15, q[2]) * smoothstep(28, 45, Math.abs(q[0])) * Math.max(smoothstep(22, 8, d), smoothstep(62, 45, q[1]) * smoothstep(28, 12, before(scalp, q))) : 1 - 0.85 * temple(spec, scalp, q)
    const density = clear * (spec.cut === 'shaved' ? shavedShare(scalp.density(q)) : scalp.density(q) * wisps * (roped ? planted(spec, q) : 1) * (tied ? smoothstep(-2, 11 + 15 * low, d) : smoothstep(-1 + 2 * bare, 10 + (roped ? 16 : 6) * bare + 12 * low, d)))
    // Where the crown has thinned white hairs stand on bare skin, and neither shade it nor light it. Dark ones shade it only where they already lie over it, or the shade would end before them as the edge of a cap.
    const cropped = spec.cut === 'short'
    const sown = (cropped && gone ? lerp(scalp.rim(q) > 0 ? smoothstep(spec.curl === 'curly' ? CURLED : EDGE, 1, amid(scalp, q)) * lerp(1, smoothstep(spec.curl === 'curly' ? 0.95 : 0.88, 1, scalp.rim(q)), smoothstep(26, 12, d)) : 0, scalp.rim(q) ** 4, pale) * (1 - island(spec, q)) : 1) * (cropped && q[2] > 0 ? 1 - Math.max(pale, gone) * smoothstep(35, 50, Math.abs(q[0])) * smoothstep(lerp(20, lerp(60, 52, pale), gone), lerp(6, lerp(10, 28, pale), gone), before(scalp, q)) : 1)
    // The first hairs of a white head stand on bare skin: painted white before the locks close over it, that is a band round the face.
    const roots = tied ? smoothstep(14, 32, d) : smoothstep(1, 8, d)
    const beard = beardShare(places, spec, p, i, person.seed)
    paint.stubble[to] = Math.max(density * sown * (tied ? lerp(1, roots, pale) : 1) * smoothstep(0, cropped ? 6 : 2, length) * (roped ? 0.4 : 1), beard * (spec.beard === 'none' ? shaven : 0.45 * (1 - 0.7 * smoothstep(1, 5, spec.beardLength)) * (1 - 0.9 * pale))) * (1 - 0.5 * pale * density) * (1 - 0.8 * (spec.cut === 'tied' ? airy * (1 - pale) : blond))
    const fromWhorl = Math.hypot(q[0] - scalp.whorl[0], q[1] - scalp.whorl[1], q[2] - scalp.whorl[2])
    // Beside the parting the locks have only begun, and between them one looks at the skin of the line itself.
    const line = flat ? Math.max(smoothstep(4, 14, Math.abs(scalp.parting(q))), smoothstep(-10, -40, q[2])) : smoothstep(0.5, 5, Math.abs(scalp.parting(q)))
    // Little light gets down to skin that hair covers, and what comes back has the colour of the hair.
    let under = (flat ? lerp(0.8, 0.95, smoothstep(30, 12, Math.abs(scalp.parting(q)))) : 0.8) * density * (1 - 0.8 * whisker(spec, q)) * smoothstep(1, falls ? 26 : 12, d) * smoothstep(1, 9, length) * (0.55 + 0.45 * Math.max(spec.curl === 'coily' ? 1 : 0, smoothstep(6, 18, length), smoothstep(40, 20, Math.hypot(q[0] - scalp.whorl[0], q[1] - scalp.whorl[1], q[2] - scalp.whorl[2])))) * line
    // Between braids one looks at the skin itself.
    if (roped) under *= 0.45
    // So one does between twists over the temple and at the whorl, where they part.
    const open = twists ? 1 - Math.max(0.65 * smoothstep(-15, 20, q[2]), 0.55 * smoothstep(75, 45, fromWhorl)) : 1
    under *= open
    // Where hair thins out its patches end before its density does, and white paint past the last of them is a haze.
    const there = lerp(1, smoothstep(0.35, 0.9, scalp.density(q)) * lerp(1, smoothstep(6, 20, d), smoothstep(40, 20, length) * bare), pale)
    const bared = 1 - 0.75 * sparse(spec, scalp, q)
    under *= there * sown * bared
    // Clipped blond hair hardly colours the skin it stands on.
    under *= 1 - 0.7 * blond * smoothstep(16, 6, length)
    // White hair lights the skin below in its own colour, and shades it little.
    const tinted = Math.max(under * (1 + 0.6 * pale), 0.9 * pale * density * there * sown * bared * roots * smoothstep(0.5, 3, length) * (1 - whisker(spec, q)) * line)
    under *= 1 - 0.65 * pale
    // At the whorl the hair parts, and one looks right down between it.
    const parts = twists ? 0 : density * sown * smoothstep(18, 28, length) * smoothstep(38, 20, fromWhorl) * (1 - 0.85 * pale)
    under += (0.95 - under) * parts
    paint.cavity[to] = Math.max(paint.cavity[to], under * (1 - 0.75 * airy))
    // And it has no shine of its own: the more hair lies over it, the less. The ramp is wider than the triangles of the head, or its edge would show them.
    const bearded = beard * smoothstep(1, 5, spec.beardLength), matt = Math.max(0.65 * bearded * smoothstep(0.2, 0.7, beard), density * sown * (1 - 0.8 * whisker(spec, q)) * smoothstep(8, 30, d) * smoothstep(3, 14, length) * line * (roped ? 0.45 : 1))
    paint.oil[to] *= 1 - matt
    const deeper = (1 - paint.cavity[to]) * matt * (1 - 0.75 * airy) * open * (falls ? 0.5 : 1)
    // The skin material darkens by 0.38 of the cavity; the colour below is dark enough already.
    const kept = (1 - 0.38 * paint.cavity[to]) / (1 - 0.38 * (paint.cavity[to] + deeper))
    paint.cavity[to] += deeper
    // Between the first short hairs the skin is a little darker already, so forehead and temples pass softly into the hair.
    const soft = tied ? 0.62 * (1 - 0.8 * pale) * smoothstep(-6 + 3 * low, 9 + 15 * low, d) * lerp(1, 0.25 + 0.75 * smoothstep(0, 30, q[1]), spec.male ? 0 : whisker(spec, q)) : spec.cut === 'short' ? 0.4 * (1 - 0.8 * pale) * smoothstep(-5, 11 + 12 * low, d) * lerp(1, sown, gone) : 0
    // Where long hair lies in many layers a gap between the locks shows the layer below, lit nearly as they are.
    const layers = hung ? smoothstep(25, 60, d) * smoothstep(12, 35, Math.abs(scalp.parting(q))) * (1 - parts) * (1 - pale) : tied ? 0.32 * smoothstep(12, 30, d) * (1 - pale) : 0
    // Curls that stand up shade each other, and the light of the page does not know that they shade the skin between them too.
    const shut = spec.curl === 'coily' || spec.curl === 'curly' ? 1 - 0.65 * pale * smoothstep(25, 60, length) * smoothstep(6, 24, d) : 1
    // A beard lies closer than drawn or clipped hair: between its hairs one sees its own colour, not the greyed one of the scalp.
    // Up the cheek the last hairs stand on bare skin: painted as far as they go, the tone would be a smear before them.
    const close = bearded * smoothstep(0.42, 0.9, beard)
    const chinned = lerp(0.68 * close ** 1.2 * (1 - 0.35 * blond), 0.92 * close, blackness(spec.color)) * (1 - pale), own = smoothstep(0, 0.3, chinned)
    const shade = Math.max(under, Math.min(1, tinted), soft, chinned, 0.8 * brow(p) * (1 - 0.6 * spec.grey))
    // Between the hairs of a white beard one sees those that lie below, and towards its edge the skin.
    const chin = 0.75 * pale * close ** 1.2
    if (chin > 0) for (let k = 0; k < 3; k++) paint.color[to * 3 + k] += (spec.white[k] - paint.color[to * 3 + k]) * chin
    const plain = [0, 1, 2].map((k) => paint.color[to * 3 + k]) as Rgb, bareTone = toneOf(plain)
    for (let k = 0; k < 3; k++) paint.color[to * 3 + k] *= (1 - shade * (1 - Math.min(1 + Math.max(100 * fair, 14 * layers), lerp(cast(k, smoothstep(0.5, 6, length) * smoothstep(3, falls ? 40 : 14, d)) * shut * (falls ? lerp(1.6, 1, pale) : 1) * (1 + 5 * layers) * (1 - 0.45 * parts), 1.5 * spec.color[k] ** 0.85, own) / paint.color[to * 3 + k]))) * kept
    // In a gap brown hair needs that lift, or it would be a black slit. Light hair is light by itself, and lifted it would glare: there the skin gives back no more than the hair does. Under no hair is it lighter than it is bare: in the sun that would be a white spot.
    const painted = [0, 1, 2].map((k) => paint.color[to * 3 + k]) as Rgb, lightest = Math.max(bareTone, hairTone), most = light ? lerp(lightest, hairTone, Math.min(1, shade)) : lightest
    const down = Math.min(1, most / toneOf(painted), light ? 1 : Math.max(...plain, hairTone) / Math.max(...painted))
    if (down < 1) for (let k = 0; k < 3; k++) paint.color[to * 3 + k] *= down
  }
}
