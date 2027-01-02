/** Turns the files of docs/ into pages. The files are the only source: the site adds nothing to what they say. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { Marked } from 'marked'
import { REPO } from './address.ts'
import { box, type Lang } from './layout.ts'
import { addressOf, docs, EXAMPLES } from './pages.ts'
import { escape, paint } from './paint.ts'

export const root = join(import.meta.dirname, '..')
export const read = (file: string) => readFileSync(join(root, file), 'utf8')
/** As GitHub names the headings, so that one link works in both places. */
export const slug = (text: string) => text.replace(/<[^>]+>|`/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')

/** Where a link of a file in the repository leads on the site. `md` asks for the plain Markdown pages. */
export function lead(to: string, from: string, lang: Lang, md = false): string {
  if (/^(https?:|mailto:|#)/.test(to)) return to
  const [path, part] = to.split('#'), file = relative(root, join(root, dirname(from), path)).replace(/\/$/, ''), hash = part ? `#${part}` : ''
  const doc = docs.find((d) => d.file === file || d.pt?.file === file)
  if (doc) return addressOf(doc, doc.pt?.file === file ? 'pt' : lang === 'pt' && doc.pt ? 'pt' : 'en') + (md ? '.md' : '') + hash
  const example = EXAMPLES.find((e) => file === `examples/${e}`)
  if (example) return `/examples#${example}`
  if (file === 'examples' || file === 'examples/README.md') return '/examples'
  if (!existsSync(join(root, file))) throw new Error(`${from} links to ${to}, which does not exist`)
  return `${REPO}/blob/main/${file}${hash}`
}

/** Width and height of a WebP picture without alpha. */
const size = (webp: Buffer) => [webp.readUInt16LE(26) & 0x3fff, webp.readUInt16LE(28) & 0x3fff]

const plainText = (cell: string) => cell.replace(/`|\]\([^)]*\)|\[/g, '')
/** Characters up to which the values of a column stand beside the others of their row on a phone. */
const SHORT = 44
/** What stands in a picture when it is not both ends of the range: said under it, one for each column. */
const SHOWN: Record<string, string[]> = { 'skin.blood': ['0.3', '0.7'] }
export interface Part { depth: number; id: string; text: string }
export interface Page { title: string; about: string; html: string; parts: Part[]; /** what the search reads, by heading */ words: { id: string; text: string; body: string }[] }

export function render(file: string, lang: Lang): Page {
  const parts: Part[] = [], copy = lang === 'pt' ? 'Copiar' : 'Copy', words: Page['words'] = []
  /** What an option does, at both ends of it: made by site/media.ts. */
  const seen = (option: string, range: string, columns: number) => {
    const name = option.replace(/`/g, ''), picture = `site/media/option-${name}.webp`
    if (!/^[\w.]+$/.test(name) || !file.endsWith('parameters.md') || !existsSync(join(root, picture))) return ''
    const [width, height] = size(readFileSync(join(root, picture))), shown = SHOWN[name], values = shown?.join(', ') ?? range.replace(/`/g, '')
    const under = shown ? `<div class="values" style="--of: ${shown.length}">${shown.map((v) => `<span>${v}</span>`).join('')}</div>` : ''
    return `<tr class="seen"><td colspan="${columns}"><img src="/${picture}" alt="${escape(`${name}: ${values}`)}" width="${width / 2}" height="${height / 2}" loading="lazy" />${under}</td></tr>`
  }
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens), text = html.replace(/<[^>]+>/g, '')
        let id = slug(html)
        for (let n = 1; parts.some((p) => p.id === id); n++) id = `${slug(html)}-${n}`
        parts.push({ depth, id, text })
        return depth === 1 ? `<h1 id="${id}">${html}</h1>` : `<h${depth} id="${id}"><a href="#${id}">${html}</a></h${depth}>`
      },
      code: ({ text, lang: kind = '' }) => (kind === 'ts signature' ? `<pre class="signature" tabindex="0"><code>${paint(text, 'ts')}</code></pre>` : box(paint(text, kind), copy, kind === 'sh' ? ' data-kind="sh"' : '')),
      // code without a space goes on in the next line after one of its commas, not in the middle of a word
      codespan: ({ text }) => `<code>${escape(text).replace(/,(?=\S)/g, ',<wbr>')}</code>`,
      link({ href, tokens }) {
        return `<a href="${escape(lead(href, file, lang))}">${this.parser.parseInline(tokens)}</a>`
      },
      image: ({ href, text }) => `<img src="${/^https?:/.test(href) ? href : `/${relative(root, join(root, dirname(file), href))}`}" alt="${escape(text)}" loading="lazy" />`,
      table(token) {
        // a column where nothing is said is left out
        const kept = token.header.map((_, i) => i).filter((i) => !i || token.rows.some((r) => r[i].text)), pick = (cells: typeof token.header) => kept.map((i) => cells[i])
        const header = pick(token.header), rows = token.rows.map(pick), long = (text: string) => plainText(text).length
        /** Options: a table of five columns where there is room for it, and below that a list. */
        const wide = header.length === 5, longest = header.map((_, i) => Math.max(...rows.map((r) => long(r[i].text))))
        /** Any other table with more in a row than a phone has room for is a list there too: the first cell is its title. */
        const stack = !wide && (header.length > 3 || (header.length > 2 && Math.max(...longest) > SHORT) || longest.reduce((a, b) => a + b) > 105 || rows.some((r) => /^`[^`]{19,}`$/.test(r[0].text) || /\S{40}/.test(r[1].text)))
        /** In a list a column of sentences explains itself and has the whole width; any other says its name before each value. */
        const told = header.map((_, i) => longest[i] > SHORT || rows.some((r) => r[i].text.endsWith('.')))
        const named = (i: number) => (wide ? i === 4 : stack && header.length > 2 && i && !told[i]) ? `<span class="of">${escape(plainText(header[i].text))}: </span>` : ''
        const kind = (text: string, i: number) => (wide ? (i === 2 && text.includes('`') ? 'list' : i === 4 ? (text === 'from the seed' ? 'same' : 'rest') : '') : stack ? (i && told[i] ? 'whole' : '') : i && text.length < 9 ? 'short' : '')
        const row = (cells: typeof header) => `<tr>${cells.map((c, i) => {
          const how = kind(c.text, i), unit = wide && cells[3].text
          // a list of values has no unit, and takes its place
          if (i === 3 && !c.text && wide && kind(cells[2].text, 2) === 'list') return ''
          const inside = this.parser.parseInline(c.tokens), text = how === 'list' ? inside.replace(/<code>[^<]*<\/code>,/g, '<span class="short">$&</span>') : inside
          return `<td${how && ` class="${how}"`}${how === 'list' && !unit ? ' colspan="2"' : ''}>${c.text && named(i)}${text}${i === 2 && unit ? `<span class="unit"> ${escape(unit)}</span>` : ''}</td>`
        }).join('')}</tr>`
        return `<div class="table${wide ? ' options' : stack ? ` stack${header.length === 2 ? ' pair' : ''}` : ''}" tabindex="0"><table><thead><tr>${header.map((h) => `<th>${this.parser.parseInline(h.tokens)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => row(r) + seen(r[0].text, r[2]?.text ?? '', header.length)).join('')}</tbody></table></div>`
      },
    },
  })
  const text = read(file).replace(/<!--[^]*?-->\n*/g, ''), html = marked.parse(text) as string
  // the search reads whole sentences, so it is given the text between two headings
  const pieces = html.split(/(?=<h[1-6] id=")/)
  for (const piece of pieces) {
    const id = piece.match(/^<h[1-6] id="([^"]*)"/)?.[1]
    if (id === undefined) continue
    const plain = piece.replace(/<button[^]*?<\/button>|<span class="(of|unit)">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
    words.push({ id, text: parts.find((p) => p.id === id)!.text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'), body: plain.slice(0, 1200) })
  }
  const first = text.split('\n').find((l) => l && !/^[#!<`|-]/.test(l)) ?? ''
  return { title: parts[0]?.text ?? '', about: first.replace(/[`*]|\[([^\]]*)\]\([^)]*\)/g, '$1'), html, parts, words }
}

/** The same file as plain Markdown, with links that lead to other plain pages. */
export const plain = (file: string, lang: Lang) => read(file).replace(/<!--[^]*?-->\n*/g, '').replace(/(\]\()([^)\s]+)(\))/g, (_, a, to, b) => a + lead(to, file, lang, true) + b)
