import { personOf, weigh, type Character } from '../index.ts'
import { zoneColor } from '../skin/tone/tone.ts'
import { catalog, changeType, cutsFor, editBody, editShape, newFace, palette, rangeOf, shapeRange, shapesOf, shapeValue, type Part } from './edit.ts'
import { button, choices, element, icon, select } from './elements.ts'

interface Editor {
  current(): Character
  set(next: Character, group?: string): void
  end(): void
  say(key: string): string
}

/** Sliders update in place so that a pointer stays on the same input throughout a drag. */
export function controls(panel: HTMLElement, part: Part, { current, set, end, say }: Editor) {
  const sync: (() => void)[] = []
  const update = () => sync.forEach((show) => show())
  const refresh = () => {
    const active = panel.getRootNode() as ShadowRoot
    const focused = active.activeElement?.getAttribute('aria-label'), top = panel.scrollTop
    panel.replaceChildren()
    sync.length = 0
    fill()
    update()
    panel.scrollTop = top
    if (focused) Array.from(panel.querySelectorAll<HTMLElement>('[aria-label]')).find((node) => node.getAttribute('aria-label') === focused)?.focus({ preventScroll: true })
  }

  function slider(key: string, read: () => number, change: (value: number) => Character, range: () => readonly number[], step: number, show: (n: number) => string) {
    const label = element('label', 'slider'), output = element('span', 'value'), input = element('input')
    input.type = 'range'
    const pigment = key.startsWith('skin.') ? key.slice(5) : undefined
    if (pigment) {
      input.className = 'pigment'
      output.hidden = true
    }
    input.setAttribute('aria-label', say(key))
    label.append(element('span', '', say(key)), input, output)
    panel.append(label)
    input.oninput = () => set(change(input.valueAsNumber), key)
    input.onchange = input.onblur = end
    sync.push(() => {
      const [min, max] = range(), value = read()
      input.min = String(min)
      input.max = String(max)
      input.step = String(step)
      input.value = String(value)
      // What goes both ways is filled from its middle.
      const at = (n: number) => `${(100 * (n - min)) / (max - min)}%`, from = Math.min(Math.max(min, 0), max)
      input.style.setProperty('--from', at(Math.min(from, value)))
      input.style.setProperty('--fill', at(Math.max(from, value)))
      const text = show(value)
      if (pigment) {
        const { skin } = current().person
        const swatch = (amount: number) => {
          const rgb = zoneColor({ ...skin, [pigment]: amount }, 'face')
          return `color(srgb-linear ${rgb.map((n) => n.toFixed(5)).join(' ')})`
        }
        // Sample the same nonlinear pigment curve used to paint the face.
        const stops = Array.from({ length: 9 }, (_, i) => swatch(min + (max - min) * i / 8))
        input.style.setProperty('--tones', `linear-gradient(to right,${stops.join(',')})`)
        input.style.setProperty('--tone', swatch(value))
      } else output.textContent = text
      input.setAttribute('aria-valuetext', text)
    })
  }

  const percent = (n: number) => Math.round(n * 100) + '%'
  function body(key: string) {
    const [group, attr] = key.split('.')
    const read = () => {
      const { person } = current()
      if (key === 'weight') return weigh(personOf(current()))
      const values = attr ? person[group as 'proportions' | 'skin'] : person
      return Number(Reflect.get(values, attr ?? key))
    }
    const format: Record<string, (n: number) => string> = {
      age: (n) => Math.round(n) + ' ' + say('years'), height: (n) => Math.round(n * 100) + ' cm', weight: (n) => Math.round(n) + ' kg',
      sex: (n) => n === 0 || n === 1 ? say(n ? 'Male' : 'Female') : percent(n), muscle: (n) => n.toFixed(1) + ' kg/m²',
    }
    const step = key === 'age' ? 1 : ['muscle', 'weight'].includes(key) || group === 'proportions' ? 0.1 : 0.01
    slider(key, read, (v) => editBody(current(), key, v), () => rangeOf(current(), key), step, format[key] ?? (group === 'proportions' ? (n) => n.toFixed(1) : percent))
  }

  const signed = (text: string, n: number) => (n > 0 ? '+' : '') + text
  function shapes(part: 'face' | 'hair') {
    for (const [title, keys] of shapesOf(current(), part)) {
      panel.append(element('h3', '', say(title)))
      for (const key of keys) {
        const both = shapeRange(key)[0] < 0, aside = key === 'hair.part' || key.startsWith('sides.')
        slider(key, () => shapeValue(current(), key), (v) => editShape(current(), key, v), () => shapeRange(key), key.startsWith('face.') ? 0.1 : 0.01,
          key.startsWith('face.') ? (n) => signed(n.toFixed(1), Math.round(n * 10)) : aside ? (n) => (Math.round(n * 100) ? `${say(n > 0 ? 'Left' : 'Right')} ${percent(Math.abs(n))}` : '0%') : both ? (n) => signed(percent(n), Math.round(n * 100)) : percent)
      }
    }
  }

  function fill() {
    const { person, mood, move, clothes } = current()
    switch (part) {
      case 'body':
        for (const field of ['age', 'height', 'weight', 'sex', 'fat', 'muscle', 'fatPattern']) body(field)
        panel.append(element('h3', '', say('Proportions')))
        for (const name of catalog.proportions) body(name)
        break
      case 'face':
        for (const name of catalog.skin) body(name)
        panel.append(button(say('New face'), () => {
          set(newFace(current()))
        }, 'dice'))
        shapes('face')
        break
      case 'hair': {
        const hair = person.hair, cuts = cutsFor(hair)
        for (const [key, title] of [['style', 'Cut'], ['loss', 'Hair loss'], ['type', 'Hair type'], ['color', 'Color'], ['beard', 'Beard']] as const) {
          if (key === 'beard' && person.sex < 0.5) continue
          const values = key === 'style' ? cuts.ready : catalog.hair[key]
          select(panel, say, title, key === 'loss' ? ['', ...values] : values, hair[key] ?? '', (value) => {
            // as they are now: a slider may have moved since the panel was filled
            const { person } = current(), { hair } = person, next = key === 'type' ? changeType(hair, value as typeof hair.type) : { ...hair, [key]: value || undefined }
            // The chosen cut must be visible even on a head that has lost its hair with age.
            if (key === 'style' && value !== 'bald') next.loss = 'none'
            set({ ...current(), person: { ...person, hair: next } })
          }, key === 'style' ? cuts.unfinished : undefined)
        }
        shapes('hair')
        break
      }
      case 'clothes':
        for (const { name, pieces, optional } of catalog.places) {
          // The place and the closed shoes both have the key 'shoes'.
          const title = name === 'shoes' ? 'Shoes' : name, garment = clothes[name]
          if (pieces.length > 1 || optional) select(panel, say, title, optional ? ['', ...pieces] : pieces, garment?.piece ?? '', (piece) => {
            const character = current(), { clothes } = character
            set({ ...character, clothes: { ...clothes, [name]: piece ? { color: palette[0], ...clothes[name], piece } : undefined } })
          })
          else panel.append(element('h3', '', say(title)))
          if (!garment) continue
          const row = element('div', 'colors')
          const color = (color: string, group?: string) => {
            const { clothes } = current()
            set({ ...current(), clothes: { ...clothes, [name]: { ...clothes[name], color } } }, group)
          }
          const input = element('input')
          input.type = 'color'
          input.setAttribute('aria-label', say(title) + ' · ' + say('Color'))
          input.value = garment.color
          input.oninput = () => color(input.value, name)
          input.onchange = end
          for (const shade of palette) {
            const chip = button(say(title) + ' ' + shade, () => color(shade), undefined, false)
            const swatch = element('span')
            swatch.style.background = shade
            swatch.append(icon('check'))
            chip.append(swatch)
            sync.push(() => chip.setAttribute('aria-pressed', String(current().clothes[name]?.color === shade)))
            row.append(chip)
          }
          row.append(input)
          panel.append(row)
        }
        break
      case 'mood':
        choices(panel, say, ['Rest', ...catalog.moods], mood?.name ?? 'Rest', (key) => {
          const name = catalog.moods.find((name) => name === key)
          set({ ...current(), mood: name ? { name, strength: current().mood?.strength ?? 1 } : undefined })
        })
        if (mood) slider('Strength', () => current().mood!.strength, (strength) => ({ ...current(), mood: { ...mood, strength } }), () => [0, 1], 0.01, percent)
        break
      case 'move': {
        choices(panel, say, ['Stand', ...catalog.moves.map((m) => m.name)], move?.name ?? 'Stand', (key) => {
          const action = catalog.moves.find((m) => m.name === key)
          set({ ...current(), move: action ? { name: action.name } : undefined })
        })
        const active = catalog.moves.find((m) => m.name === move?.name)
        if (active && move) for (const { name, min, max, unit } of active.options) {
          const value = () => Reflect.get(current().move!, name)
          slider(name, () => value() ?? (unit ? (min + max) / 2 : max), (v) => ({ ...current(), move: { ...current().move!, [name]: v } }), () => [min, max], 0.01,
            (v) => value() === undefined ? say('Default') : unit ? v.toFixed(2) + ' ' + unit : percent(v))
        }
        break
      }
    }
  }
  refresh()
  return { refresh, update }
}
