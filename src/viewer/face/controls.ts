// The controls of a face: eight sliders and the button.
import type { Person } from '../../person/person.ts'
import { traitRange, type FaceTrait } from '../../person/traits.ts'
import type { MoodName } from '../../head/moods.ts'
import { choices, slider } from '../shell/controls.ts'
import { say } from '../shell/language.ts'
import type { View } from '../shell/view.ts'
import { hairControls } from '../hair/controls.ts'
import { choice, choose, wishOf } from '../person/feelings.ts'

// Only age reads as a number; the rest is judged by looking at the face.
const silent = () => ''
const NAMES: Record<MoodName, string> = { calm: 'Tranquilo', smile: 'Sorriso leve', grin: 'Sorriso aberto', laugh: 'Riso', attention: 'Atenção', doubt: 'Dúvida', worry: 'Preocupação', tired: 'Cansaço' }

/** Fills the panel; returns the function that moves the controls to another person. */
export function faceControls({ store, panel, feel }: Pick<Parameters<View['mount']>[0], 'store' | 'panel'> & { feel(mood: MoodName | null, amount: number): void }): (p: Person) => void {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = say('Outra pessoa')
  button.addEventListener('click', () => store.shuffle())
  const bar = document.createElement('div')
  bar.className = 'choices'
  bar.append(button)
  panel.append(bar)
  let { mood, amount: force } = choice() ?? wishOf(new URLSearchParams(location.search))
  feel(mood, force)
  const tell = () => {
    strength.hidden = !mood
    choose({ mood, amount: force })
    store.feel(mood ? { name: mood, strength: force } : undefined)
    feel(mood, force)
  }
  choices(panel, [{ id: '', label: 'Repouso' }, ...Object.entries(NAMES).map(([id, label]) => ({ id, label }))], mood ?? '', (id) => {
    mood = (id || null) as MoodName | null
    tell()
  })
  const { row: strength } = slider(panel, { label: 'Força', min: 0, max: 1, step: 0.01, value: force, show: silent, input: (v) => { force = v; tell() } })
  strength.hidden = !mood
  const hair = hairControls({ store, panel })

  const person = store.get()
  const share = (label: string, value: number, min: number, max: number, input: (v: number) => void, show: (v: number) => string) =>
    slider(panel, { label, min, max, step: 0.01, value, input, show })
  const faceSlider = (label: string, name: FaceTrait) => {
    const [min, max] = traitRange('face', name)
    return slider(panel, { label, min, max, step: 0.01, value: person.traits?.face[name] ?? 0, show: silent, input: (v) => store.shape({ face: { [name]: v } }) })
  }
  const sliders = {
    melanin: share('Pele', person.skin.melanin, 0, 1, (v) => store.set({ skin: { melanin: v } }), silent),
    sex: share('Sexo', person.sex, 0, 1, (v) => store.set({ sex: v }), (v) => say(v < 0.3 ? 'mulher' : v > 0.7 ? 'homem' : 'meio')),
    age: slider(panel, { label: 'Idade', min: 18, max: 90, step: 1, value: person.age, input: (v) => store.set({ age: v }), show: (v) => `${v} ${say('anos')}` }),
    fat: share('Gordura', person.fat, 0.08, 0.45, (v) => store.set({ fat: v }), silent),
    width: faceSlider('Rosto', 'width'),
    jaw: faceSlider('Mandíbula', 'jaw'),
    noseWidth: faceSlider('Nariz', 'noseWidth'),
    eyes: faceSlider('Olhos', 'eyes'),
  }
  return (p: Person) => {
    hair(p)
    sliders.melanin.set(p.skin.melanin)
    sliders.sex.set(p.sex)
    sliders.age.set(p.age)
    sliders.fat.set(p.fat)
    for (const name of ['width', 'jaw', 'noseWidth', 'eyes'] as const) sliders[name].set(p.traits?.face[name] ?? 0)
  }
}
