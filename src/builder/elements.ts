export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

const paths = {
  body: 'M10 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 8l6 1v5l-2 8m10 0-2-8V9l6-1m-9 7v7',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  face: 'M5 10c0-5 3-8 7-8s7 3 7 8v3c0 4-4 9-7 9s-7-5-7-9zM9 11v1m6-1v1m-5 4q2 1 4 0',
  hair: 'M4 14C1 7 6 2 12 2c6 0 10 5 8 12l1 6-5 1M8 21l-5-1zM4 14c5-1 8-4 10-9 0 5 3 7 6 9M7 14q1 6 5 6t5-6',
  clothes: 'M8 3 2 7l3 5 2-1v10h10V11l2 1 3-5-6-4q-4 6-8 0Z',
  mood: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M8 10V9m8 1V9m-9 5q5 7 10 0',
  move: 'M14 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 11l4-4 5 1 3 5h5M13 8l-3 6 5 3v5M3 20l4-1 3-5',
  undo: 'M9 5 3 11l6 6M3 11h11q7 0 7 8',
  redo: 'M15 5l6 6-6 6m6-6H10q-7 0-7 8',
  random: 'M3 6h2c5 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3m6-7q1-2 4-2h2m-3-3 3 3-3 3',
  dice: 'M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4ZM8 8v.5m4 3.25v.5M16 16v.5',
  file: 'M3 7V5q0-2 2-2h5l3 3h6q2 0 2 2v10q0 2-2 2H5q-2 0-2-2zM3 10h18',
  close: 'M6 6l12 12M6 18 18 6',
  save: 'M12 2v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  open: 'M12 15V2m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  device: 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2Zm3 17h2',
  link: 'M10 14l4-4m-2-3 3-3a4 4 0 0 1 6 6l-4 4M12 17l-3 3a4 4 0 0 1-6-6l4-4',
  code: 'M6 7l-5 5 5 5M18 7l5 5-5 5M14 3l-4 18',
  check: 'M5 12l5 5L20 7',
}
export type Icon = keyof typeof paths
export function icon(name: Icon) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
export function button(label: string, click: () => void, glyph?: Icon, text = true) {
  const control = element('button')
  control.type = 'button'
  control.setAttribute('aria-label', label)
  if (glyph) control.append(icon(glyph))
  if (text) control.append(element('span', '', label))
  else control.title = label
  control.onclick = click
  return control
}

// These controls outlive the language they first appeared in.
export function buttons(say: (key: string) => string) {
  return (key: string, click: () => void, glyph?: Icon, text = true) => {
    const control = button(say(key), click, glyph, text)
    control.dataset.word = key
    return control
  }
}
export function translateButtons(root: HTMLElement, say: (key: string) => string) {
  for (const control of root.querySelectorAll<HTMLButtonElement>('button[data-word]')) {
    const label = say(control.dataset.word!), span = control.querySelector('span')
    control.setAttribute('aria-label', label)
    if (span) span.textContent = label
    else control.title = label
  }
}

export function select(panel: HTMLElement, say: (key: string) => string, key: string, choices: string[], value: string, select: (name: string) => void, unfinished?: string[]) {
  const row = element('label', 'select'), input = element('select')
  input.setAttribute('aria-label', say(key))
  for (const name of choices) {
    const label = key === 'Hair loss' ? (name === 'none' ? 'No loss' : name || 'By age') : name || 'none'
    input.add(new Option(say(label), name))
  }
  if (unfinished?.length) {
    const group = element('optgroup')
    group.label = say('Unfinished')
    for (const name of unfinished) group.append(new Option(say(name), name))
    input.append(group)
  }
  input.value = value
  input.onchange = () => select(input.value)
  row.append(element('span', '', say(key)), input)
  panel.append(row)
}

export function choices(panel: HTMLElement, say: (key: string) => string, values: string[], value: string, pick: (choice: string) => void) {
  const group = element('div', values.length === 4 ? 'choices four' : 'choices')
  for (const name of values) {
    const option = button(say(name), () => pick(name))
    option.setAttribute('aria-pressed', String(name === value))
    group.append(option)
  }
  panel.append(group)
}
