/** Large words as drawings: the page has them before any script or font, and the scene draws the same ones behind the person. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

interface Letters { /** how tall a capital is */ capital: number; kern: Record<string, number>; letters: Record<string, [advance: number, outline: string]> }
const read = () => JSON.parse(readFileSync(join(import.meta.dirname, 'letters.json'), 'utf8')) as Letters

/** How far accents go over a capital, and the tail of a cedilla under it. */
const ACCENT = 244, TAIL = 310
/** One line of capitals, as wide and as tall as the ink of the letters, and the line they stand on, counted from the top. */
export function word(text: string): { width: number; height: number; line: number; paths: [x: number, outline: string][] } {
  const { capital, kern, letters } = read(), all = [...text.toUpperCase()], side = 16
  let x = -side
  const paths = all.map((letter, i): [number, string] => {
    const found = letters[letter]
    if (!found) throw new Error(`site/home/letters.json has no "${letter}" for "${text}". Add it in tools/letters/outlines.py.`)
    const at = x
    x += found[0] + (kern[letter + (all[i + 1] ?? '')] ?? 0)
    return [at, found[1]]
  })
  const line = capital + (/[ÁÂÃÀÉÊÍÓÔÕÚÜÑ]/.test(all.join('')) ? ACCENT : 0)
  return { width: x - side, height: line + (all.includes('Ç') ? TAIL : 0), line, paths }
}
/** The outlines moved to their place, so that one path is the whole word. */
export const drawing = (text: string) => { const { width, height, line, paths } = word(text); return { width, height, inner: paths.map(([x, d]) => d && `<path transform="translate(${x} ${line})" d="${d}"/>`).join('') } }
export function lettering(text: string, attrs = ''): string {
  const { width, height, inner } = drawing(text)
  return `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true" ${attrs}>${inner}</svg>`
}
