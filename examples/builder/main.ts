import { createCharacter } from 'humanbuilder3d'
import { createBuilder } from 'humanbuilder3d/builder'

const query = new URLSearchParams(location.search)
const character = query.has('character') || query.has('s')
  ? location.href
  : createCharacter({ name: 'Rosa', person: { seed: 82, sex: 'female', height: 1.54 } })
createBuilder(document.querySelector('main')!, {
  character,
  onChange(next) {
    document.title = next.name ?? 'Character builder'
  },
})
