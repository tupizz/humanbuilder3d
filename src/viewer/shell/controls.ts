/** The few controls every view uses. */
export function slider(panel: HTMLElement, options: { label: string; min: number; max: number; step: number; value: number; show?: (v: number) => string; input: (v: number) => void }) {
  const row = document.createElement('label')
  row.className = 'row'
  const name = document.createElement('span')
  name.textContent = options.label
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
    button.textContent = o.label
    button.setAttribute('aria-pressed', String(o.id === value))
    button.addEventListener('click', () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
      pick(o.id)
    })
    row.append(button)
    return button
  })
  panel.append(row)
  return row
}
