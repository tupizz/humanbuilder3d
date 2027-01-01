/**
 * The colors around somebody, all from the one color they stand on, and what the scene has to be told so that the screen shows them.
 * The studio draws everything through its own curve, so a color of the page is taken back through it first. The numbers are those of src/render/light.ts; `node site/home/check.ts` fails when the picture and the page around it are no longer of one color.
 */
const TOE = 0.5, EXPOSURE = 1.2, COLOUR = 0.88, START = 0.76, REST = 1 - START

type Three = [red: number, green: number, blue: number]
const each = (c: Three, f: (v: number, i: number) => number) => c.map(f) as Three
const LUMINANCE: Three = [0.2126, 0.7152, 0.0722]
const luminance = (c: Three) => c[0] * LUMINANCE[0] + c[1] * LUMINANCE[1] + c[2] * LUMINANCE[2]
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const encoded = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
/** What the page writes, from 0 to 1. */
const read = (hex: string): Three => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Three
const write = (c: Three) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`

/** The curve of the studio: from light to the screen, both linear. */
function through(light: Three): Three {
  const all = each(light, (v) => Math.max(0, v * EXPOSURE)), grey = luminance(all), lit = each(all, (v) => grey + (v - grey) * COLOUR), low = Math.min(...lit)
  const c = each(lit, (v) => v - (low < 0.08 ? low - 6.25 * low * low : 0.04) * TOE), peak = Math.max(...c)
  if (peak < START) return c
  const top = 1 - REST ** 2 / (peak + REST - START), share = 1 / ((peak - top) * 0.15 + 1)
  return each(c, (v) => top + ((v * top) / peak - top) * share)
}
/** The curve backwards. Light is never less than none, so the strongest colors come out as the nearest that can be shown. */
function before(shown: Three): Three {
  const top = Math.min(0.97, Math.max(...shown))
  let c = shown
  if (top >= START) {
    const peak = REST ** 2 / (1 - top) - REST + START, share = 1 / ((peak - top) * 0.15 + 1)
    c = each(shown, (v) => (((Math.min(v, top) - top) / share + top) * peak) / top)
  }
  const least = Math.max(0, Math.min(...c)), dark = (Math.sqrt(25 * TOE * least + (1 - TOE) ** 2) - (1 - TOE)) / (12.5 * TOE), up = (dark < 0.08 ? dark : least + 0.04 * TOE) - least
  const lit = each(c, (v) => Math.max(0, v) + up), grey = luminance(lit)
  return each(lit, (v) => Math.max(0, (grey + (v - grey) / COLOUR) / EXPOSURE))
}
/** The light for a color of the page. */
export const lightOf = (hex: string): Three => before(each(read(hex), linear))
/** The nearest color that the studio can show. */
const possible = (hex: string) => write(each(through(lightOf(hex)), encoded))
/** A color of the page between two others. */
export const between = (a: string, b: string, share: number) => { const to = read(b); return write(each(read(a), (v, i) => v + (to[i] - v) * share)) }

/** Lightness, colorfulness and hue in degrees, in OKLCH. */
function toLch(hex: string): Three {
  const [r, g, b] = each(read(hex), linear), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, y), ((Math.atan2(y, a) * 180) / Math.PI + 360) % 360]
}
function fromLch([light, colorful, hue]: Three): string {
  const a = colorful * Math.cos((hue * Math.PI) / 180), b = colorful * Math.sin((hue * Math.PI) / 180), l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3
  const c: Three = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  // outside of what a screen shows it gives up color, never lightness
  return colorful > 0 && c.some((v) => v < -1e-4 || v > 1.0001) ? fromLch([light, Math.max(0, colorful - 0.004), hue]) : write(each(c, (v) => encoded(Math.max(0, v))))
}
export const contrast = (a: string, b: string) => { const [x, y] = [a, b].map((hex) => luminance(each(read(hex), linear)) + 0.05); return Math.max(x, y) / Math.min(x, y) }

/** Words need this much between them and what they stand on. */
const READABLE = 4.5, LARGE = 3.05
const LIGHT = '#ffffff', DARK = '#17120f'
const wordsOn = (ground: string) => (contrast(LIGHT, ground) >= READABLE ? LIGHT : DARK)

/** The most light that a name may have. The hair in front of it has about 0.02. */
const SHINES = 0.85
export interface Tones { /** the ground they stand on */ field: string; /** their name */ ink: string; /** words on the ground, and words on their color */ text: string; onInk: string }
/** Everything from one color: a dark one gets a light name of a warmer neighbor, a light one a deep name of its own hue. `text` is for words on it, where somebody has chosen that already. */
export function tonesOf(color: string, text?: string): Tones {
  const [light, colorful, hue] = toLch(color), deep = light < 0.68
  let field = color
  // a color in the middle goes down until white can be read on it, or up for black
  for (let l = light; ; l += deep ? -0.005 : 0.005) {
    field = possible(fromLch([l, colorful, hue]))
    if (contrast(deep ? LIGHT : DARK, field) >= READABLE) break
  }
  let ink = possible(fromLch([0.42, 0.17, hue - 60]))
  // The name also stands behind hair, which lets a quarter of a pixel through here and there: a brighter one shines through as points.
  if (deep) for (let c = 0.085; ; c -= 0.005) {
    for (let l = 0.9; ; l -= 0.005) {
      ink = possible(fromLch([l, c, hue + (hue > 100 && hue < 250 ? 160 : 60)]))
      if (Math.max(...lightOf(ink)) <= SHINES) break
    }
    // with less color the same light is easier to read
    if (contrast(ink, field) >= LARGE || c < 0.01) break
  }
  return { field, ink, text: text ?? wordsOn(field), onInk: wordsOn(ink) }
}
