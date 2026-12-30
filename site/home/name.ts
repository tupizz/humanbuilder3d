/** What the scene is called, for whoever hears the page instead of seeing it: who is there and what they do. */
import type { Person } from '../../src/index.ts'
import type { Lang } from '../layout.ts'

export function nameOf({ age, height }: Person, walks: boolean, lang: Lang): string {
  const years = Math.round(age), tall = height.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return lang === 'pt' ? `Pessoa 3D de ${years} anos, ${tall} m de altura, ${walks ? 'andando' : 'em pé'}` : `3D person, ${years} years old, ${tall} m tall, ${walks ? 'walking' : 'standing'}`
}
