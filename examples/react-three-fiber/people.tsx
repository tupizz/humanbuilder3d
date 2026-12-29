import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import {
  type AddOptions,
  type Human,
  People,
  type PersonOptions,
} from 'humanbuilder3d/three'
import type { WebGPURenderer } from 'three/webgpu'

export interface Guest {
  who: PersonOptions
  options?: AddOptions
  onReady?: (human: Human) => void
}

/**
 * Everybody in the scene. Keep `guests` in a constant or in state:
 * a new list makes new people.
 */
export function Crowd({ guests }: { guests: Guest[] }) {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer
  const camera = useThree((state) => state.camera)
  const [people, setPeople] = useState<People>()

  useEffect(() => {
    let gone = false
    let made: People | undefined
    const make = async () => {
      made = await People.create({ renderer, camera })
      if (gone) return made.dispose()
      setPeople(made)
      await Promise.all(guests.map(async ({ who, options, onReady }) => {
        const human = await made!.add(who, options)
        onReady?.(human)
      }))
    }
    // whoever is still being made when the component goes
    // ends in an error that nobody needs
    make().catch((error) => { if (!gone) throw error })
    return () => {
      gone = true
      made?.dispose()
    }
  }, [renderer, camera, guests])

  useFrame((_, seconds) => people?.step(Math.min(seconds, 0.1)))
  return people ? <primitive object={people.object} /> : null
}
