import { StrictMode, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { createCharacter, fromLink } from 'humanbuilder3d'
import { createBuilder } from 'humanbuilder3d/builder'

function CharacterEditor() {
  const host = useRef<HTMLElement>(null)
  useEffect(() => {
    const character = new URLSearchParams(location.search).has('character')
      ? fromLink(location.href)
      : createCharacter({ name: 'Caio', person: { seed: 59, age: 38 } })
    const editor = createBuilder(host.current!, {
      character,
      initialPart: 'face',
      onChange(next) { document.title = next.name ?? 'Character builder' },
    })
    return () => editor.dispose()
  }, [])

  return <main ref={host} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CharacterEditor />
  </StrictMode>,
)
