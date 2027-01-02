import { element } from './elements.ts'

/** Lines of a name and the pixels of its letters, from the first choice to the last. All of them fit in the height of a button. Letters under 16 px are only read: a phone goes nearer to a field that has them, and does not come back. */
const LOOKS = [[1, 17], [1, 16], [2, 15], [2, 13], [3, 12], [3, 11]] as const

/** The name of the character: a field of one line, and over it, while nobody writes, the whole of a name that is longer than the field. */
export function nameField(bar: HTMLElement) {
  const box = element('span', 'called'), field = element('input', 'name'), whole = element('span', 'whole'), text = element('span')
  field.autocomplete = 'off'
  whole.setAttribute('aria-hidden', 'true')
  whole.append(text)
  box.append(field, whole)
  let writing = false
  const fits = ([lines, size]: (typeof LOOKS)[number]) => {
    box.style.setProperty('--lines', String(lines))
    box.style.setProperty('--size', `${size}px`)
    return text.scrollHeight <= text.clientHeight + 1
  }
  /** Call it when the name or what stands beside it has changed. Nothing moves under somebody who writes. */
  const fit = () => {
    if (writing) return
    bar.classList.remove('long')
    box.classList.remove('lines')
    text.textContent = field.value
    // nothing has a size while the page hides the builder
    if (!field.clientWidth || fits(LOOKS[0])) return
    // the pencil and the word beside the folder give their room to the name
    bar.classList.add('long')
    // what the last of them does not hold ends in three dots
    const look = LOOKS.find(fits) ?? LOOKS.at(-1)!
    box.classList.toggle('lines', look[0] > 1)
  }
  /** Puts other letters in the field without moving the cursor of whoever writes. */
  const put = (value: string) => {
    if (field.value === value) return
    const at = writing ? field.selectionStart : null
    field.value = value
    if (at !== null) field.setSelectionRange(at, at)
  }
  field.addEventListener('focus', () => { writing = true })
  field.addEventListener('blur', () => { writing = false })
  // a browser makes a space or nothing of a break in the line, also of the one at the end
  field.addEventListener('paste', (event) => {
    const copied = event.clipboardData?.getData('text/plain') ?? ''
    if (!/[\r\n]/.test(copied)) return
    event.preventDefault()
    const line = copied.replace(/^\s*[\r\n]\s*|\s*[\r\n]\s*$/g, '').replace(/\s*[\r\n]\s*/g, ' ')
    // the old command is the only way in that the browser can undo
    if (line && !document.execCommand('insertText', false, line)) {
      field.setRangeText(line, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  const sized = new ResizeObserver(fit)
  sized.observe(bar)
  return { box, field, fit, put, dispose: () => sized.disconnect() }
}
