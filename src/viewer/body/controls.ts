/** The controls that shape a person, the same on every tab. */
import { limits, weightOf, type Person } from '../../person/person.ts'
import { bodyRange, inRange, weightRange, withFat, withSex, withWeight } from '../../person/range.ts'
import { slider } from '../shell/controls.ts'
import { locale, say } from '../shell/language.ts'
import type { PersonStore } from '../shell/store.ts'

const number = (v: number, digits = 0) => v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
const sexName = (v: number) => (v === 0 ? say('mulher') : v === 1 ? say('homem') : `${number(v * 100)}%`)
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits

export function bodyControls(panel: HTMLElement, store: PersonStore) {
  let person = inRange(store.get())
  // while one slider is dragged it starts from the person it found, so going back gives that person back
  let held: { by: string; person: Person } | undefined
  const change = (by: string, make: (from: Person) => Person) => {
    if (held?.by !== by) held = { by, person }
    const { sex, height, fat, muscle, fatPattern } = make(held.person)
    store.set({ sex, height, fat: round(fat, 4), muscle: round(muscle, 3), fatPattern: round(fatPattern, 3) })
  }
  const tall = (p: Person) => limits(30, p.sex).height.map((v) => v * 100) as [number, number], share = (p: Person) => bodyRange(p.sex).fat.map((v) => v * 100) as [number, number]
  // from the least to the most this body can carry
  const strength = (p: Person) => { const [least, most] = bodyRange(p.sex).muscle; return ((p.muscle - least) / (most - least)) * 100 }
  const withStrength = (p: Person, share: number): Person => { const [least, most] = bodyRange(p.sex).muscle; return { ...p, muscle: least + ((most - least) * share) / 100 } }
  const start = person
  const height = slider(panel, { label: 'Altura', min: tall(start)[0], max: tall(start)[1], step: 1, value: start.height * 100, show: (v) => `${number(v)} cm`, input: (v) => change('height', (p) => ({ ...p, height: v / 100 })) })
  const weight = slider(panel, { label: 'Peso', min: Math.ceil(weightRange(start)[0]), max: Math.floor(weightRange(start)[1]), step: 1, value: weightOf(start), show: (v) => `${number(v)} kg`, input: (v) => change('weight', (p) => withWeight(p, v)) })
  const fat = slider(panel, { label: 'Gordura', min: share(start)[0], max: share(start)[1], step: 1, value: start.fat * 100, show: (v) => `${number(v)}%`, input: (v) => change('fat', (p) => withFat(p, v / 100)) })
  const muscle = slider(panel, { label: 'Músculo', min: 0, max: 100, step: 1, value: strength(start), show: (v) => `${number(v)}%`, input: (v) => change('muscle', (p) => withStrength(p, v)) })
  const sex = slider(panel, { label: 'Sexo', min: 0, max: 1, step: 0.05, value: start.sex, show: sexName, input: (v) => change('sex', (p) => withSex(p, v)) })
  return {
    /** the person as shown, brought inside the learned bodies */
    show(p: Person): Person {
      if (p.seed !== person.seed) held = undefined
      person = inRange(p)
      const kg = weightRange(person)
      height.set(person.height * 100, ...tall(person))
      weight.set(weightOf(person), Math.ceil(kg[0]), Math.floor(kg[1]))
      fat.set(person.fat * 100, ...share(person))
      muscle.set(strength(person))
      sex.set(person.sex)
      return person
    },
  }
}

export function anotherPerson(panel: HTMLElement, store: PersonStore): void {
  const row = document.createElement('div'), button = document.createElement('button')
  row.className = 'choices another'
  button.type = 'button'
  button.textContent = say('Outra pessoa')
  button.addEventListener('click', () => store.shuffle())
  row.append(button)
  panel.append(row)
}
