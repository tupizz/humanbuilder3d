/** The few controls every view uses. They put the labels in the language of the page. */
import { say } from './language.ts'

export function slider(panel: HTMLElement, options: { label: string; min: number; max: number; step: number; value: number; show?: (v: number) => string; input: (v: number) => void }) {
  const row = document.createElement('label')
  row.className = 'row'
  const name = document.createElement('span')
  name.textContent = say(options.label)
  const range = document.createElement('input')
  range.type = 'range'
  range.min = String(options.min)
  range.max = String(options.max)
  range.step = String(options.step)
  range.value = String(options.value)
  const value = document.createElement('output')
  const show = options.show ?? String
  value.textContent = show(options.value)
  range.addEventListener('input', () => {
    value.textContent = show(Number(range.value))
    options.input(Number(range.value))
  })
  row.append(name, range, value)
  panel.append(row)
  return {
    row,
    set(v: number, min = Number(range.min), max = Number(range.max)) {
      range.min = String(min)
      range.max = String(max)
      range.value = String(v)
      value.textContent = show(v)
    },
  }
}

export function choices(panel: HTMLElement, options: { id: string; label: string }[], value: string, pick: (id: string) => void) {
  const row = document.createElement('div')
  row.className = 'choices'
  const buttons = options.map((o) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = say(o.label)
    button.setAttribute('aria-pressed', String(o.id === value))
    button.addEventListener('click', () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
      button.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
      pick(o.id)
    })
    row.append(button)
    return button
  })
  panel.append(row)
  // the chosen one is in sight from the start
  const chosen = buttons.find((b) => b.getAttribute('aria-pressed') === 'true')
  if (chosen) row.scrollLeft = chosen.offsetLeft - row.offsetLeft + chosen.offsetWidth / 2 - row.clientWidth / 2
  return row
}
