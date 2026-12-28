/** Colors code for the pages, when they are built and while a visitor changes a person. Small on purpose: it knows what our own pages show. */
export const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const SCRIPT = /(\/\/[^\n]*|\/\*[^]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(import|from|export|default|const|let|await|async|return|new|if|for|of|function|type|interface|extends|class|null|true|false|undefined|void)\b|(\b\d[\d_.]*\b)/g
const MARKUP = /(<!--[^]*?-->)|("[^"]*")|(<\/?[\w-]+|\/?>)|(\b\d[\d.]*\b)/g
const SHELL = /(^|\s)(#[^\n]*)/g
const KINDS = ['note', 'text', 'word', 'number']

export function paint(code: string, lang: string): string {
  // a long address goes on in the next line after a slash, not inside a word
  if (lang === 'sh') return escape(code).replace(/(?<!\/)\/(?=\w)/g, '/<wbr>').replace(SHELL, '$1<i class="note">$2</i>')
  const rule = lang === 'html' ? MARKUP : SCRIPT
  let out = '', last = 0
  for (const found of code.matchAll(rule)) {
    const kind = KINDS[found.slice(1).findIndex((part) => part !== undefined)]
    out += `${escape(code.slice(last, found.index))}<i class="${kind}">${escape(found[0])}</i>`
    last = found.index + found[0].length
  }
  return out + escape(code.slice(last))
}
