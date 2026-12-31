import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

test('the Portuguese movement guide includes the same gesture examples as the English guide', () => {
  const guide = (lang: string) => readFileSync(new URL('../../docs/guide/' + lang + 'movement.md', import.meta.url), 'utf8')
  const examples = (s: string) => [...s.matchAll(/```ts\n([\s\S]*?)```/g)].map(m => m[1]).filter(t => /do\('(wave|point|talk)'/.test(t))
  const english = examples(guide(''))
  expect(english).toHaveLength(3)
  expect(examples(guide('pt/').split('## Andar')[1].split('## Virar')[0])).toEqual(english)
})
