/** &prova=1: eight pairs of the same scene, before and after in an order nobody is told. The answers stay on this page. */
import { say } from '../shell/language.ts'

interface Scene {
  /** the same people from the start, in one of many stories */
  side(alive: boolean, story: number): void
  roll(x: number, z: number): void
  run(on: boolean): void
  marked(): number
}

const PAIRS = 8, LASTS = 15
// chosen for the wait before this one; in the learned one something happens in all of them
const STORIES = [2, 5, 6, 7, 8, 10, 12, 13]
const ROLLS: [number, number][] = [[-1.2, -1.4], [1.3, 0.8], [0.9, -1.6], [-1.2, 0.9], [0.2, 1.5], [1.6, -0.9], [-1.5, -0.6], [0, -1.7]]

export function proof(panel: HTMLElement, scene: Scene) {
  // which of the two comes first is drawn on the page and is never part of a person
  const order = Array.from({ length: PAIRS }, () => crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0)
  const answers: boolean[] = []
  const marks: string[] = []
  let pair = 0, clip = 0, rolled = false, playing = false
  const seen = [false, false]

  const button = (label: string, press: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.addEventListener('click', press)
    return b
  }
  const heading = document.createElement('div')
  heading.className = 'readout'
  const row = document.createElement('div')
  row.className = 'choices'
  panel.append(heading, row)

  const isAfter = (which: number) => order[pair] === (which === 0)
  const play = (which: number) => {
    clip = which
    rolled = false
    playing = true
    scene.side(isAfter(which), STORIES[pair])
    scene.run(true)
    draw()
  }
  const answer = (which: number) => {
    answers.push(isAfter(which))
    pair++
    seen[0] = seen[1] = false
    if (pair < PAIRS) play(0)
    else finish()
  }
  const draw = () => {
    const both = seen[0] && seen[1] && !playing
    heading.textContent = both ? `${pair + 1} ${say('de')} ${PAIRS} - ${say('Qual parece gente de verdade?')}` : `${pair + 1} ${say('de')} ${PAIRS}`
    row.replaceChildren(...[0, 1].map((which) => {
      const b = button(`${say('Ver')} ${which + 1}`, () => play(which))
      b.setAttribute('aria-pressed', String(playing && clip === which))
      return b
    }))
    if (both) row.append(button(`${say('É a')} 1`, () => answer(0)), button(`${say('É a')} 2`, () => answer(1)))
  }
  const finish = () => {
    scene.run(false)
    const right = answers.filter(Boolean).length
    const text = `${say('Depois')}: ${right} ${say('de')} ${PAIRS}${marks.length ? ` | ${say('incomodou')}: ${marks.join(', ')}` : ''}`
    heading.textContent = text
    row.replaceChildren(button(say('Copiar'), () => void navigator.clipboard.writeText(text)))
  }

  return {
    /** the people are there */
    begin: () => play(0),
    mark() {
      if (pair < PAIRS && playing) marks.push(`${say('par')} ${pair + 1} ${say(isAfter(clip) ? 'depois' : 'antes')} ${scene.marked().toFixed(1)} s`)
    },
    tick(seconds: number) {
      if (pair >= PAIRS || !playing) return
      if (!rolled && seconds > 6) {
        rolled = true
        scene.roll(...ROLLS[pair])
      }
      if (seconds < LASTS) return
      playing = false
      seen[clip] = true
      scene.run(false)
      if (!seen[1]) play(1)
      else draw()
    },
  }
}
