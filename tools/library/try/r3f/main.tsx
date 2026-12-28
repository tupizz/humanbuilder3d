import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three/webgpu'
import { People, type PersonOptions } from 'humanbuilder3d/three'

function Crowd({ who }: { who: PersonOptions[] }) {
  const renderer = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer, camera = useThree((s) => s.camera), state = useThree()
  const [people, setPeople] = useState<People>()
  useEffect(() => {
    let gone = false, made: People | undefined
    People.create({ renderer, camera }).then(async (p) => {
      if (gone) return p.dispose()
      setPeople((made = p))
      const all = await Promise.all(who.map((w, i) => p.add(w, { at: [i - (who.length - 1) / 2, 0, 0] })))
      Object.assign(window, { T: { renderer, scene: state.scene, camera, people: p, human: all[0], THREE } })
    }).catch((e) => { if (!gone) throw e })
    return () => { gone = true; made?.dispose() }
  }, [renderer])
  useFrame((_, seconds) => people?.step(Math.min(seconds, 0.1)))
  return people ? <primitive object={people.object} /> : null
}
const WHO: PersonOptions[] = [{ seed: 7, sex: 'female', height: 1.68, weight: 64, age: 34 }, { seed: 12, sex: 'male', height: 1.82, weight: 90 }]
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Canvas shadows camera={{ position: [0, 1.4, 4], fov: 35 }} onCreated={({ camera }) => camera.lookAt(0, 0.9, 0)} gl={async (props) => { const r = new THREE.WebGPURenderer(props as never); await r.init(); return r as never }}>
      <color attach="background" args={['#d9d6d0']} />
      <hemisphereLight args={['#ffffff', '#8a8178', 1.5]} />
      <directionalLight position={[2, 4, 3]} intensity={3} castShadow shadow-normalBias={0.02} shadow-mapSize={[2048, 2048]} shadow-camera-left={-2} shadow-camera-right={2} shadow-camera-top={2.5} shadow-camera-bottom={-2} />
      <Crowd who={WHO} />
    </Canvas>
  </StrictMode>,
)
