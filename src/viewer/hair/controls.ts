// Three choices for the hair: kind, cut and colour.
import { greyOf } from '../../hair/color.ts'
import { CURLS, hairSpec, type Curl, type Cut } from '../../hair/spec.ts'
import { STYLES, type Style, type StyleName } from '../../hair/styles.ts'
import type { Person } from '../../person/person.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'

const TYPES: Record<Curl, string> = { straight: 'Liso', wavy: 'Ondulado', curly: 'Cacheado', coily: 'Crespo' }
const COLOURS = { black: 'Preto', darkbrown: 'Castanho escuro', brown: 'Castanho', lightbrown: 'Castanho claro', blond: 'Loiro', red: 'Ruivo', grey: 'Grisalho' }
const LENGTHS: Partial<Record<Cut, string>> = { shaved: 'Raspado', short: 'Curto', medium: 'Médio', long: 'Longo', tied: 'Preso', braids: 'Tranças', locs: 'Dreads' }
const CUTS: Record<StyleName, string> = {
  buzz: 'Máquina', crewcut: 'Militar', crop: 'Crop texturizado', brushed: 'Curto natural', sidepart: 'Risca lateral', slickback: 'Penteado para trás', quiff: 'Topete', curlytop: 'Cachos com degradê',
  coilfade: 'Crespo com degradê', pixie: 'Pixie', bixie: 'Bixie', curlycrop: 'Cachos curtos', coils: 'Crespo curto', curtains: 'Franja ao meio', flow: 'Solto para trás', mullet: 'Mullet', bob: 'Chanel',
  frenchbob: 'Chanel com franja', lob: 'Long bob', shag: 'Shag', rounded: 'Cachos redondos', afro: 'Black power', bigafro: 'Black power grande', long: 'Longo solto', layers: 'Em camadas', longbangs: 'Longo com franja',
  wolf: 'Wolf cut', ponytail: 'Rabo de cavalo', hightail: 'Rabo alto', bun: 'Coque', puff: 'Puff', boxbraids: 'Box braids', cornrows: 'Nagô', locs: 'Dreads longos', twists: 'Twists',
}

const suits = (style: StyleName, curl: Curl) => (STYLES[style] as Style).curls.includes(curl)

/** Fills the panel; returns the function that moves the choices to another person. */
export function hairControls({ store, panel }: Pick<Parameters<View['mount']>[0], 'store' | 'panel'>): (p: Person) => void {
  const row = document.createElement('div')
  row.className = 'choices'
  const add = (label: string, change: (value: string, hair: Person['hair']) => Person['hair']) => {
    const select = document.createElement('select')
    select.setAttribute('aria-label', say(label))
    select.style.cssText = 'flex:1;min-width:0;min-height:40px;font:inherit;border-radius:8px;padding:0 6px'
    select.addEventListener('change', () => store.set({ hair: change(select.value, store.get().hair) }))
    row.append(select)
    return select
  }
  const type = add('Tipo de cabelo', (value, { style, ...hair }) => ({ ...hair, type: value, ...(style && suits(style as StyleName, value as Curl) && { style }) }))
  const colour = add('Cor', (value, hair) => ({ ...hair, colour: value }))
  const cut = add('Corte', (value, { style: _style, length: _length, ...hair }) => ({ ...hair, ...(value === 'bald' ? { length: value } : { style: value }) }))
  // The names of the cuts are long, so they get a row of their own.
  cut.style.flex = '1 0 100%'
  for (const curl of CURLS) type.add(new Option(say(TYPES[curl]), curl))
  for (const [value, text] of Object.entries(COLOURS)) colour.add(new Option(say(text), value))
  // age turns hair white whatever colour was chosen: this says what is seen, and cannot be chosen
  const aged = new Option('', 'aged')
  aged.hidden = aged.disabled = true
  panel.append(row)

  const sync = (person: Person) => {
    const spec = hairSpec(person)
    type.value = spec.curl
    const white = spec.shade === 'grey' ? 0 : greyOf('head', spec, spec.grey)
    aged.text = say(white < 0.85 ? 'Grisalho' : 'Branco')
    if (white < 0.3) aged.remove()
    else colour.prepend(aged)
    colour.value = white < 0.3 ? spec.shade : 'aged'
    cut.replaceChildren(new Option(say('Careca'), 'bald'), ...Object.entries(LENGTHS).flatMap(([length, label]) => {
      const names = (Object.keys(CUTS) as StyleName[]).filter((name) => STYLES[name].cut === length && (suits(name, spec.curl) || name === spec.style))
      if (!names.length) return []
      const group = document.createElement('optgroup')
      group.label = say(label)
      group.append(...names.map((name) => new Option(say(CUTS[name]), name)))
      return [group]
    }))
    cut.value = spec.style ?? 'bald'
  }
  sync(store.get())
  return sync
}
