import { createCharacter, fromLink } from 'humanbuilder3d'
import { createBuilder } from 'humanbuilder3d/builder'

const character = createCharacter({ name: 'Rosa', person: { seed: 82, sex: 'female', height: 1.54 } })
const editor = createBuilder(document.querySelector('main')!, {
  character,
  onChange(next) {
    document.title = next.name ?? 'Character builder'
  },
})

// A link copied from this page opens the whole character here.
if (new URLSearchParams(location.search).has('character')) editor.open(fromLink(location.href))
