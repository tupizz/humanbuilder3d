import { element } from './elements.ts'

/** Lines of a name and the pixels of its letters, from the first choice to the last. All of them fit in the height of a button. */
const LOOKS = [[1, 17], [1, 15], [2, 15], [2, 13], [2, 12], [3, 12], [3, 11]] as const

/** The name of the character. A long one goes on in the next line, so that all of it is read beside the buttons. */
export function nameField(bar: HTMLElement) {
  const field = element('textarea', 'name')
  field.rows = 1
  field.autocomplete = 'off'
  field.spellcheck = false
  const fits = ([lines, size]: (typeof LOOKS)[number]) => {
    field.style.setProperty('--lines', String(lines))
    field.style.setProperty('--size', `${size}px`)
    return field.scrollHeight <= field.clientHeight + 1
  }
  /** Call it when the name or what stands beside it has changed. */
  const fit = () => {
    bar.classList.remove('long')
    // nothing has a size while the page hides the builder
    if (!field.clientWidth || fits(LOOKS[0])) return
    // the pencil and the word beside the folder give their room to the name
    bar.classList.add('long')
    LOOKS.some(fits)
  }
  // `:focus` is still true while `blur` is told, and the name is measured then
  field.addEventListener('focus', () => bar.classList.add('writing'))
  field.addEventListener('blur', () => bar.classList.remove('writing'))
  const sized = new ResizeObserver(fit)
  sized.observe(bar)
  return { field, fit, dispose: () => sized.disconnect() }
}
