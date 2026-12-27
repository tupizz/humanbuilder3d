// Three choices for the hair: kind, length and colour.
import { hairSpec } from '../../hair/spec.ts'
import type { Person } from '../../person/person.ts'
import type { View } from '../shell/view.ts'

const CHOICES = [
  { key: 'type', label: 'Tipo de cabelo', field: 'curl', options: { straight: 'Liso', wavy: 'Ondulado', curly: 'Cacheado', coily: 'Crespo' } },
  { key: 'length', label: 'Comprimento', field: 'cut', options: { bald: 'Careca', shaved: 'Raspado', short: 'Curto', medium: 'Médio', long: 'Longo', tied: 'Preso', braids: 'Tranças', locs: 'Dreads' } },
  { key: 'colour', label: 'Cor', field: 'shade', options: { black: 'Preto', darkbrown: 'Castanho escuro', brown: 'Castanho', lightbrown: 'Castanho claro', blond: 'Loiro', red: 'Ruivo', grey: 'Grisalho' } },
] as const

/** Fills the panel; returns the function that moves the choices to another person. */
export function hairControls({ store, panel }: Pick<Parameters<View['mount']>[0], 'store' | 'panel'>): (p: Person) => void {
  const row = document.createElement('div')
  row.className = 'choices'
  const selects = CHOICES.map(({ key, label, options }) => {
    const select = document.createElement('select')
    select.setAttribute('aria-label', label)
    select.style.cssText = 'flex:1;min-width:0;min-height:40px;font:inherit;border-radius:8px;padding:0 6px'
    for (const [value, text] of Object.entries(options)) select.add(new Option(text, value))
    select.addEventListener('change', () => store.set({ hair: { ...store.get().hair, [key]: select.value } }))
    row.append(select)
    return select
  })
  panel.append(row)
  const sync = (person: Person) => {
    const spec = hairSpec(person)
    CHOICES.forEach(({ field }, i) => (selects[i].value = spec[field]))
  }
  sync(store.get())
  return sync
}
