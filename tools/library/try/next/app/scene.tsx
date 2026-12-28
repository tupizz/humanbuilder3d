'use client'
import { useEffect, useRef } from 'react'
import { createStudio, People, type Studio } from 'humanbuilder3d/three'

export default function Scene() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let gone = false, studio: Studio | undefined, people: People | undefined
    const end = () => { people?.dispose(); studio?.dispose() }
    void (async () => {
      studio = await createStudio(canvas.current!)
      if (gone) return end()
      people = await People.create({ renderer: studio.renderer, camera: studio.camera })
      if (gone) return end()
      studio.scene.add(people.object)
      studio.onFrame((ms) => people!.update(ms))
      const human = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64, age: 34 })
      Object.assign(window, { T: { ...studio, studio, people, human } })
    })()
    return () => { gone = true; end() }
  }, [])
  return <canvas ref={canvas} style={{ width: '100vw', height: '100vh', display: 'block' }} />
}
