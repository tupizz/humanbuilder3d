'use client'
import { createStudio, People, type Studio } from 'humanbuilder3d/three'
import { useEffect, useRef } from 'react'

export default function Scene() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let gone = false
    let studio: Studio | undefined
    let people: People | undefined
    const end = () => {
      people?.dispose()
      studio?.dispose()
    }
    const start = async () => {
      studio = await createStudio(canvas.current!)
      if (gone) return end()
      people = await People.create({
        renderer: studio.renderer,
        camera: studio.camera,
      })
      if (gone) return end()
      studio.scene.add(people.object)
      studio.onFrame((ms) => people!.update(ms))
      const ana = await people.add(
        { seed: 7, sex: 'female', height: 1.68, weight: 64 },
        { at: [-1, 0, 0] },
      )
      ana.do('walk', { to: [0.4, 0, -0.4] })
    }
    // whoever is still being made when the page is left
    // ends in an error that nobody needs
    start().catch((error) => { if (!gone) throw error })
    return () => {
      gone = true
      end()
    }
  }, [])

  const style = { display: 'block', width: '100%', height: '100vh' }
  return <canvas ref={canvas} style={style} />
}
